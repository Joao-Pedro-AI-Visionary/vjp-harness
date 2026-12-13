#!/usr/bin/env node
/**
 * Instala hooks Node no projeto. Uso: node install-hooks.mjs [dir]
 * Idempotente; merge de .claude/settings.json.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const target = path.resolve(process.argv[2] || process.cwd());
const pkg = path.join(target, 'package.json');
if (!fs.existsSync(pkg)) {
  console.error(`⚠️  ${target} não tem package.json — hooks são para projetos Node/TS.`);
  process.exit(1);
}

const dest = path.join(target, '.claude', 'hooks');
fs.mkdirSync(dest, { recursive: true });
for (const f of ['stop-typecheck.mjs', 'post-lint.mjs', 'gbrain-decision-reminder.sh']) {
  const src = path.join(HERE, f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dest, f));
}

const settingsPath = path.join(target, '.claude', 'settings.json');
let cfg = {};
if (fs.existsSync(settingsPath)) {
  try { cfg = JSON.parse(fs.readFileSync(settingsPath, 'utf8')); } catch {
    console.error('.claude/settings.json inválido');
    process.exit(1);
  }
}
cfg.hooks = cfg.hooks || {};
function ensure(event, entry) {
  const lst = cfg.hooks[event] || [];
  const sig = JSON.stringify(entry);
  if (!lst.some((e) => JSON.stringify(e) === sig)) lst.push(entry);
  cfg.hooks[event] = lst;
}
const nodeCmd = (name) => `node "\${CLAUDE_PROJECT_DIR}/.claude/hooks/${name}"`;
ensure('PostToolUse', {
  matcher: 'Edit|Write',
  hooks: [{ type: 'command', command: nodeCmd('post-lint.mjs') }],
});
ensure('Stop', { hooks: [{ type: 'command', command: nodeCmd('stop-typecheck.mjs') }] });
ensure('Stop', { hooks: [{ type: 'command', command: '${CLAUDE_PROJECT_DIR}/.claude/hooks/gbrain-decision-reminder.sh' }] });
fs.writeFileSync(settingsPath, `${JSON.stringify(cfg, null, 2)}\n`);
console.log(`hooks registrados em ${settingsPath}`);
console.log(`✅ Pronto. Na próxima sessão do Claude Code em ${target}:`);
console.log('   - Stop bloqueado enquanto o typecheck falhar (só quando houver TS mexido)');
console.log('   - eslint --fix automático em cada arquivo editado (se o projeto tiver ESLint)');
