#!/usr/bin/env node
/**
 * build-plugin.js — V-JP Harness: gera o plugin do Claude Code (plugins/vjp-harness) e o
 * marketplace (.claude-plugin/marketplace.json) a partir das fontes do repo.
 * Node >= 18, zero dependência, determinístico (ordem fixa, LF, JSON com 2 espaços).
 *
 * Gerado (não edite à mão):  .claude-plugin/marketplace.json, plugins/vjp-harness/.claude-plugin/plugin.json,
 *                            plugins/vjp-harness/{skills,agents,regras}/, plugins/vjp-harness/.mcp.json,
 *                            plugins/vjp-harness/hooks/harness-guard.mjs
 * Escrito à mão:             plugins/vjp-harness/{hooks/hooks.json,hooks/regras.mjs,bin/}
 *
 * Fontes: machine/export/skills/ (skills), template/agents/ (agentes), machine/export/HARNESS.md
 * (regras, já geradas de core/ pelo sync-rules), template/config/mcp-global.json (MCPs),
 * machine/hooks/harness-guard.sh, VERSION.
 *
 * Opções: --check (não escreve; sai 1 se houver drift) · --repo-root <dir> · --quiet
 * Saída: 0 ok · 1 drift (--check) · 2 erro.                                  — João Pedro (V-JP)
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const PLUGIN = 'vjp-harness';
export const MARKETPLACE = 'vjp';
// Pastas inteiras que pertencem ao gerador: arquivo a mais nelas é drift.
export const OWNED_DIRS = ['skills', 'agents', 'regras'];

const json = (o) => `${JSON.stringify(o, null, 2)}\n`;
const lf = (t) => String(t).replace(/\r\n?/g, '\n');
const TEXT = /\.(md|sh|mjs|js|json|ya?ml|txt|py)$/i;

// Caminhos da máquina de origem que não podem ir para quem instala o plugin.
export function sanitize(text) {
  return lf(text).replace(/\\\\wsl\$\\[^\\`\s]+\\home\\[^\\`\s]+/g, '\\\\wsl$\\<distro>\\home\\<usuario>');
}

// No plugin a skill mora em outro lugar: o caminho fixo da própria skill vira ${CLAUDE_SKILL_DIR}.
// Skill irmã também não mora em ~/.claude/skills: o teste de existência vira "disponível".
export function transformSkill(text, name) {
  return sanitize(text)
    .split(`~/.claude/skills/${name}/`).join('${CLAUDE_SKILL_DIR}/')
    .replace(/Se `~\/\.claude\/skills\/([a-z0-9-]+)` existir/g, 'Se a Skill `$1` estiver disponível');
}

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

export function planPlugin(root) {
  const version = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim();
  const dest = path.join(root, 'plugins', PLUGIN);
  const ops = [];
  const add = (p, content) => ops.push({ path: p, content });

  const description = 'Método V-JP: teste verde manda sobre LLM. Regras, portões (prepush, test-gate, pr-review), agentes por papel e MCPs pinados.';
  add(path.join(root, '.claude-plugin', 'marketplace.json'), json({
    name: MARKETPLACE,
    owner: { name: 'João Pedro (V-JP)', url: 'https://github.com/Joao-Pedro-AI-Visionary' },
    description: 'Harness V-JP de engenharia com IA, empacotado para o Claude Code.',
    plugins: [{ name: PLUGIN, source: `./plugins/${PLUGIN}`, description, version, license: 'MIT' }],
  }));
  add(path.join(dest, '.claude-plugin', 'plugin.json'), json({
    name: PLUGIN,
    version,
    description,
    author: { name: 'João Pedro (V-JP)', url: 'https://github.com/Joao-Pedro-AI-Visionary' },
    homepage: 'https://github.com/Joao-Pedro-AI-Visionary/vjp-harness',
    repository: 'https://github.com/Joao-Pedro-AI-Visionary/vjp-harness',
    license: 'MIT',
    keywords: ['harness', 'tdd', 'quality-gates', 'agents', 'pt-br'],
  }));

  add(path.join(dest, 'regras', 'HARNESS.md'), sanitize(fs.readFileSync(path.join(root, 'machine', 'export', 'HARNESS.md'), 'utf8')));
  const rulesSrc = path.join(root, 'machine', 'export', 'claude-rules');
  if (fs.existsSync(rulesSrc)) {
    for (const name of fs.readdirSync(rulesSrc).sort()) {
      add(path.join(dest, 'regras', 'rules', name), sanitize(fs.readFileSync(path.join(rulesSrc, name), 'utf8')));
    }
  }

  const skillsSrc = path.join(root, 'machine', 'export', 'skills');
  for (const name of fs.readdirSync(skillsSrc).sort()) {
    const dir = path.join(skillsSrc, name);
    if (!fs.existsSync(path.join(dir, 'SKILL.md'))) continue;
    for (const f of walk(dir)) {
      const rel = path.relative(dir, f);
      const target = path.join(dest, 'skills', name, rel);
      if (!TEXT.test(f)) { add(target, fs.readFileSync(f)); continue; }
      const raw = fs.readFileSync(f, 'utf8');
      add(target, rel === 'SKILL.md' ? transformSkill(raw, name) : sanitize(raw));
    }
  }

  for (const f of walk(path.join(root, 'template', 'agents')).filter((x) => x.endsWith('.md'))) {
    add(path.join(dest, 'agents', path.basename(f)), sanitize(fs.readFileSync(f, 'utf8')));
  }

  // MCPs: a mesma lista pinada que o mcp-sync leva às outras CLIs; o lançador resolve npx no Windows.
  const servers = JSON.parse(fs.readFileSync(path.join(root, 'template', 'config', 'mcp-global.json'), 'utf8')).servers;
  add(path.join(dest, '.mcp.json'), json({
    mcpServers: Object.fromEntries(Object.entries(servers).map(([n, s]) => [n, { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/bin/npx-mcp.mjs', s.package] }])),
  }));

  add(path.join(dest, 'hooks', 'harness-guard.mjs'), sanitize(fs.readFileSync(path.join(root, 'machine', 'hooks', 'harness-guard.mjs'), 'utf8')));
  return ops;
}

const same = (p, content) => {
  if (!fs.existsSync(p)) return false;
  const cur = fs.readFileSync(p);
  return Buffer.isBuffer(content) ? cur.equals(content) : lf(cur.toString('utf8')) === content;
};

export function applyPlugin(root, { check = false } = {}) {
  const ops = planPlugin(root);
  const changed = [];
  for (const o of ops) {
    if (same(o.path, o.content)) continue;
    changed.push({ path: o.path, action: fs.existsSync(o.path) ? 'atualiza' : 'cria' });
    if (!check) { fs.mkdirSync(path.dirname(o.path), { recursive: true }); fs.writeFileSync(o.path, o.content); }
  }
  const wanted = new Set(ops.map((o) => path.resolve(o.path)));
  for (const d of OWNED_DIRS) {
    for (const f of walk(path.join(root, 'plugins', PLUGIN, d))) {
      if (wanted.has(path.resolve(f))) continue;
      changed.push({ path: f, action: 'remove' });
      if (!check) fs.rmSync(f);
    }
  }
  return { total: ops.length, changed };
}

export function main(argv = process.argv.slice(2)) {
  let check = false, quiet = false, root = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--check') check = true;
    else if (argv[i] === '--quiet') quiet = true;
    else if (argv[i] === '--repo-root') root = argv[++i];
    else { console.error(`build-plugin: opção desconhecida ${argv[i]}`); return 2; }
  }
  root = path.resolve(root || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
  if (!fs.existsSync(path.join(root, 'machine', 'export'))) { console.error(`build-plugin: ${root} não é o repo vjp-harness`); return 2; }
  const { total, changed } = applyPlugin(root, { check });
  if (!quiet) for (const c of changed) console.log(`${check ? 'DRIFT' : c.action.padEnd(9)} ${path.relative(root, c.path)}`);
  if (check && changed.length) { console.error(`✗ build-plugin --check: ${changed.length}/${total} arquivo(s) do plugin fora das fontes. Rode sem --check.`); return 1; }
  console.log(`✔ build-plugin${check ? ' --check' : ''}: ${check ? total : changed.length} de ${total} arquivo(s) ${check ? 'em dia' : 'gravado(s)'}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
