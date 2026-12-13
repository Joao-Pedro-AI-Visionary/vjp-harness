#!/usr/bin/env node
/**
 * Stop hook: typecheck se houver .ts/.tsx no working tree. Codex: no máximo 1 continue; test-budget intacto (NÃO chama --reset).
 * exit 0 ok/skip; exit 2 bloqueia o Stop.
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

function isCodex() {
  const env = process.env;
  return env.VJP_CODEX === '1' || /codex/i.test(env.CODEX_HOME || '') || /codex/i.test(process.env.TERM_PROGRAM || '');
}

function budgetExhausted() {
  try {
    const j = JSON.parse(fs.readFileSync('.bsd/test-budget.json', 'utf8'));
    return j && (j.exhausted === true || j.left === 0);
  } catch { return false; }
}

function porcelainTs() {
  const r = spawnSync('git', ['status', '--porcelain', '--', '*.ts', '*.tsx'], { encoding: 'utf8' });
  return r.status === 0 && String(r.stdout || '').trim().length > 0;
}

function runner() {
  if (fs.existsSync('pnpm-lock.yaml')) return { run: 'pnpm', exec: 'pnpm', execArgs: ['exec'] };
  if (fs.existsSync('yarn.lock')) return { run: 'yarn', exec: 'yarn', execArgs: ['exec'] };
  if (fs.existsSync('bun.lock') || fs.existsSync('bun.lockb')) return { run: 'bun', exec: 'bunx', execArgs: [] };
  return { run: 'npm', exec: 'npx', execArgs: [] };
}

function typecheckCmd() {
  try {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    if (pkg.scripts && pkg.scripts.typecheck) {
      const r = runner();
      if (r.run === 'pnpm') return ['pnpm', ['run', 'typecheck']];
      if (r.run === 'yarn') return ['yarn', ['typecheck']];
      if (r.run === 'bun') return ['bun', ['run', 'typecheck']];
      return ['npm', ['run', 'typecheck']];
    }
  } catch { /* no package.json scripts */ }
  if (fs.existsSync('tsconfig.json')) {
    const r = runner();
    return [r.exec, [...r.execArgs, 'tsc', '--noEmit']];
  }
  return null;
}

function main() {
  const cwd = process.env.CLAUDE_PROJECT_DIR;
  if (cwd) {
    try { process.chdir(cwd); } catch { process.exit(0); }
  }
  if (isCodex() && budgetExhausted()) process.exit(0);
  const mark = path.join('.bsd', 'typecheck-stop-continue.json');
  if (isCodex() && fs.existsSync(mark)) process.exit(0);
  if (!porcelainTs()) process.exit(0);
  const cmd = typecheckCmd();
  if (!cmd) process.exit(0);
  const r = spawnSync(cmd[0], cmd[1], { encoding: 'utf8' });
  if (r.status === 0) process.exit(0);
  if (isCodex()) {
    fs.mkdirSync('.bsd', { recursive: true });
    fs.writeFileSync(mark, '{"continued":1,"note":"stop-typecheck: no máximo 1 continue; test-budget intacto"}\n');
  }
  const out = String(r.stdout || '') + String(r.stderr || '');
  const tail = out.split('\n').slice(-30).join('\n');
  process.stderr.write(`BLOQUEADO: '${cmd[0]} ${cmd[1].join(' ')}' falhou — corrija antes de finalizar.\n${tail}\n`);
  process.exit(2);
}

if (process.argv[1] && /stop-typecheck\.mjs$/.test(process.argv[1].replace(/\\/g, '/'))) main();
