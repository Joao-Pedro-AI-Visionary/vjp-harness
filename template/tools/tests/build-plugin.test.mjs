// v2.3.0 — build-plugin.js: o plugin do Claude Code (plugins/vjp-harness) é gerado das fontes do repo.
// Prova determinismo, --check, troca de caminho fixo por ${CLAUDE_SKILL_DIR} e ausência de dado pessoal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { planPlugin, transformSkill, sanitize, main } from '../build-plugin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..', '..', '..');
const IN_REPO = fs.existsSync(path.join(REPO, 'machine/export')) && fs.existsSync(path.join(REPO, 'plugins'));
const onlyRepo = { skip: IN_REPO ? false : 'só no repo vjp-harness (precisa de machine/ e plugins/)' };
const silence = (fn) => { const l = console.log, e = console.error; console.log = () => {}; console.error = () => {}; try { return fn(); } finally { console.log = l; console.error = e; } };

test('transformSkill troca o caminho fixo da própria skill por ${CLAUDE_SKILL_DIR}', () => {
  const src = 'bash ~/.claude/skills/prepush/scripts/gate.sh\nse ~/.claude/skills/test-gate existir';
  const out = transformSkill(src, 'prepush');
  assert.ok(out.includes('bash ${CLAUDE_SKILL_DIR}/scripts/gate.sh'));
  assert.ok(out.includes('~/.claude/skills/test-gate'), 'caminho de outra skill fica como está');
});

test('sanitize tira o usuário da máquina do caminho do WSL', () => {
  const out = sanitize('Copiar para `\\\\wsl$\\Ubuntu-24.04\\home\\jpdev\\.claude\\skills\\`');
  assert.ok(!/jpdev/i.test(out));
  assert.ok(out.includes('<usuario>'));
});

test('plano é determinístico e cobre manifesto, marketplace, regras, skills e agentes', onlyRepo, () => {
  const a = planPlugin(REPO), b = planPlugin(REPO);
  assert.deepEqual(a.map((o) => [o.path, String(o.content)]), b.map((o) => [o.path, String(o.content)]));
  const rel = a.map((o) => path.relative(REPO, o.path).replace(/\\/g, '/'));
  for (const p of [
    '.claude-plugin/marketplace.json',
    'plugins/vjp-harness/.claude-plugin/plugin.json',
    'plugins/vjp-harness/regras/HARNESS.md',
    'plugins/vjp-harness/skills/prepush/SKILL.md',
    'plugins/vjp-harness/skills/test-gate/SKILL.md',
    'plugins/vjp-harness/agents/reviewer.md',
    'plugins/vjp-harness/hooks/harness-guard.mjs',
    'plugins/vjp-harness/.mcp.json',
  ]) assert.ok(rel.includes(p), `falta ${p}`);
  const mcp = JSON.parse(a.find((o) => o.path.endsWith('.mcp.json')).content);
  const fonte = JSON.parse(fs.readFileSync(path.join(REPO, 'template/config/mcp-global.json'), 'utf8')).servers;
  assert.deepEqual(Object.keys(mcp.mcpServers), Object.keys(fonte), 'plugin e mcp-sync usam a mesma lista');
  const version = fs.readFileSync(path.join(REPO, 'VERSION'), 'utf8').trim();
  const plugin = JSON.parse(a.find((o) => o.path.endsWith('plugin.json')).content);
  const market = JSON.parse(a.find((o) => o.path.endsWith('marketplace.json')).content);
  assert.equal(plugin.version, version);
  assert.equal(market.plugins[0].version, version);
  assert.equal(market.plugins[0].source, './plugins/vjp-harness');
});

test('nada gerado carrega caminho pessoal, @latest ou chave', onlyRepo, () => {
  for (const o of planPlugin(REPO)) {
    const t = String(o.content);
    assert.ok(!/JPDEV|jpdev|\/home\/jp\b/.test(t), `caminho pessoal em ${o.path}`);
    assert.ok(!/@latest\b/.test(t) || /proibido|nunca|Proibido/i.test(t), `@latest em ${o.path}`);
    assert.ok(!/BSA[A-Za-z0-9_-]{20,}|sk-ant-[A-Za-z0-9]/.test(t), `chave em ${o.path}`);
  }
});

test('SKILL.md gerado não aponta mais para ~/.claude/skills/<ela mesma>/', onlyRepo, () => {
  for (const o of planPlugin(REPO).filter((x) => /skills[\\/][^\\/]+[\\/]SKILL\.md$/.test(x.path))) {
    const name = path.basename(path.dirname(o.path));
    assert.ok(!String(o.content).includes(`~/.claude/skills/${name}/`), `${name} ainda cita o caminho fixo`);
    assert.ok(!/Se `~\/\.claude\/skills\/[a-z-]+` existir/.test(String(o.content)), `${name} testa skill irmã por caminho que o plugin não cria`);
  }
});

test('--check passa no repo depois de gerado (plugin em dia com as fontes)', onlyRepo, () => {
  assert.equal(silence(() => main(['--check', '--repo-root', REPO])), 0);
});

test('--check acusa drift quando um arquivo gerado é editado à mão', onlyRepo, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vjp-plugin-'));
  for (const d of ['VERSION', 'machine', 'template', 'plugins', '.claude-plugin']) {
    const s = path.join(REPO, d);
    if (fs.existsSync(s)) fs.cpSync(s, path.join(tmp, d), { recursive: true, filter: (p) => !p.includes('node_modules') });
  }
  fs.appendFileSync(path.join(tmp, 'plugins/vjp-harness/agents/reviewer.md'), '\nmexi à mão\n');
  assert.equal(silence(() => main(['--check', '--repo-root', tmp])), 1);
  assert.equal(silence(() => main(['--repo-root', tmp])), 0);
  assert.equal(silence(() => main(['--check', '--repo-root', tmp])), 0);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('hook de regras: injeta o HARNESS.md e se cala quando a sentinela já está no CLAUDE.md', onlyRepo, () => {
  const hook = path.join(REPO, 'plugins/vjp-harness/hooks/regras.mjs');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vjp-home-'));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'vjp-cwd-'));
  const env = { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_PLUGIN_ROOT: path.join(REPO, 'plugins/vjp-harness'), VJP_REGRAS_TETO: cwd };
  const run = (parte = 1) => spawnSync(process.execPath, [hook, String(parte)], { input: JSON.stringify({ cwd, source: 'startup' }), env, encoding: 'utf8' });

  const r1 = run();
  assert.equal(r1.status, 0);
  const ctx = JSON.parse(r1.stdout).hookSpecificOutput.additionalContext;
  assert.ok(ctx.includes('Sentinela V-JP v2'));
  // Cada parte fica abaixo dos 10.000 caracteres que o Claude Code entrega inline por hook.
  const partes = [1, 2, 3, 4].map((n) => JSON.parse(run(n).stdout).hookSpecificOutput?.additionalContext || '');
  for (const p of partes) assert.ok(p.length < 10000, `parte com ${p.length} caracteres`);
  const harness = fs.readFileSync(path.join(REPO, 'plugins/vjp-harness/regras/HARNESS.md'), 'utf8');
  assert.equal(partes.map((p) => p.replace(/^<!-- Regras V-JP, parte .*-->\n/, '')).join(''), harness, 'as partes somadas são o HARNESS.md inteiro');

  fs.mkdirSync(path.join(home, '.claude'));
  fs.writeFileSync(path.join(home, '.claude', 'CLAUDE.md'), '@HARNESS.md\n');
  fs.writeFileSync(path.join(home, '.claude', 'HARNESS.md'), '> Sentinela V-JP v2: já carregado\n');
  assert.deepEqual(JSON.parse(run().stdout), {});

  // Sessão aberta numa subpasta de projeto cujo CLAUDE.md (na raiz) já traz as regras.
  fs.rmSync(path.join(home, '.claude'), { recursive: true, force: true });
  fs.writeFileSync(path.join(cwd, 'CLAUDE.md'), '> Sentinela V-JP v2: do projeto\n');
  const sub = path.join(cwd, 'src', 'modulo');
  fs.mkdirSync(sub, { recursive: true });
  const rSub = spawnSync(process.execPath, [hook, '1'], { input: JSON.stringify({ cwd: sub }), env, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(rSub.stdout), {}, 'sobe até a raiz procurando CLAUDE.md');

  const r3 = spawnSync(process.execPath, [hook], { input: '{lixo', env, encoding: 'utf8' });
  assert.equal(r3.status, 0, 'entrada ruim nunca trava a sessão');
  fs.rmSync(home, { recursive: true, force: true });
  fs.rmSync(cwd, { recursive: true, force: true });
});
