#!/usr/bin/env node
/**
 * harness-guard.mjs — avisa (nunca bloqueia) ao editar código num projeto sem .harness/.
 * PreToolUse Write|Edit. stdin JSON. stdout JSON { systemMessage }. exit 0 sempre.
 * Normaliza "\\" → "/" antes de comparar. Não reescreve comandos Bash (2.1.341 recusa duplicar barra).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { createHash } from 'crypto';

const SRC = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rb|rs|java|kt|php|cs|cpp|c|h|sql|sh|vue|svelte)$/;
const TEST = /(\.test\.|\.spec\.|\/__tests__\/|\/test\/|\/tests\/|\/e2e\/|\/__mocks__\/)/;

function readStdin() {
  try { return fs.readFileSync(0, 'utf8'); } catch { return ''; }
}

function posix(p) {
  return String(p || '').replace(/\\/g, '/');
}

function gitRoot(dir) {
  const r = spawnSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (r.status !== 0) return '';
  return posix(String(r.stdout || '').trim());
}

export function shouldWarn({ filePath, sessionId, stateDir, exists, hasHarness, hasOptOut, gitTop }) {
  const file = posix(filePath);
  if (!file) return { warn: false };
  if (TEST.test(file) || !SRC.test(file)) return { warn: false };
  const dir = path.posix.dirname(file);
  const root = gitTop != null ? posix(gitTop) : gitRoot(dir.replace(/\//g, path.sep));
  if (!root) return { warn: false };
  const winRoot = root.replace(/\//g, path.sep);
  if (hasHarness != null ? hasHarness : fs.existsSync(path.join(winRoot, '.harness'))) return { warn: false };
  if (hasOptOut != null ? hasOptOut : fs.existsSync(path.join(winRoot, '.harness-opt-out'))) return { warn: false };
  if (exists === false) return { warn: false };
  const session = sessionId || 'nosession';
  const dirState = stateDir || path.join(os.tmpdir(), 'vjp-harness-guard');
  const key = createHash('sha256').update(`${session}|${root}`).digest('hex').slice(0, 32);
  const mark = path.join(dirState, key);
  try { fs.mkdirSync(dirState, { recursive: true }); } catch { return { warn: false }; }
  if (fs.existsSync(mark)) return { warn: false };
  try { fs.writeFileSync(mark, ''); } catch { /* still warn */ }
  return { warn: true, root, proj: path.basename(root) };
}

export function systemMessage(root, proj) {
  return `⚠  PROJETO SEM HARNESS — ${proj}

Você está editando código em um projeto sem .harness/ — sem portões (definição de pronto),
sem spec-driven, sem registro de decisão. O método V-JP não está ativo aqui.

Para instalar:
  node %USERPROFILE%/.harness/install.mjs --target "${root}" --name "${proj}" --yes
  (Linux/macOS: bash ~/.local/share/vjp-harness/install.sh --target "${root}" --name "${proj}" --yes)

Para silenciar neste projeto (ex.: repo de terceiro):
  touch "${root}/.harness-opt-out"

(a edição continua normalmente — este guard nunca bloqueia)`;
}

function main() {
  try {
    const raw = readStdin();
    if (!raw.trim()) process.exit(0);
    let j = {};
    try { j = JSON.parse(raw); } catch { process.exit(0); }
    const file = (j.tool_input && (j.tool_input.file_path || j.tool_input.path)) || '';
    const r = shouldWarn({
      filePath: file,
      sessionId: j.session_id,
      stateDir: process.env.VJP_GUARD_STATE_DIR,
    });
    if (r.warn) process.stdout.write(JSON.stringify({ systemMessage: systemMessage(r.root, r.proj) }));
  } catch { /* never block */ }
  process.exit(0);
}

const invoked = process.argv[1] && /harness-guard\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (invoked) main();
