#!/usr/bin/env node
/** PostToolUse Edit|Write: eslint --fix se o projeto tiver config. Nunca bloqueia (exit 0). */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

function readStdin() {
  try { return fs.readFileSync(0, 'utf8'); } catch { return ''; }
}

function main() {
  try {
    let file = '';
    try {
      const j = JSON.parse(readStdin() || '{}');
      file = (j.tool_input && (j.tool_input.file_path || j.tool_input.path)) || '';
    } catch { process.exit(0); }
    file = String(file).replace(/\\/g, '/');
    if (!/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(file)) process.exit(0);
    const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
    try { process.chdir(root); } catch { process.exit(0); }
    const hasEslint = fs.readdirSync('.').some((n) => n.startsWith('eslint.config.') || n.startsWith('.eslintrc'));
    if (!hasEslint) process.exit(0);
    let exec = 'npx';
    let args = ['eslint', '--fix', file];
    if (fs.existsSync('pnpm-lock.yaml')) { exec = 'pnpm'; args = ['exec', 'eslint', '--fix', file]; }
    else if (fs.existsSync('yarn.lock')) { exec = 'yarn'; args = ['exec', 'eslint', '--fix', file]; }
    else if (fs.existsSync('bun.lock') || fs.existsSync('bun.lockb')) { exec = 'bunx'; args = ['eslint', '--fix', file]; }
    spawnSync(exec, args, { stdio: 'ignore' });
  } catch { /* never block */ }
  process.exit(0);
}

if (process.argv[1] && /post-lint\.mjs$/.test(process.argv[1].replace(/\\/g, '/'))) main();
