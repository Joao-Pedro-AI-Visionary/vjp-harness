#!/usr/bin/env node
/**
 * Remove MCPs legados do escopo user. Rode com o Claude Code FECHADO.
 * Não usa bash/jq. Backup de ~/.claude.json.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';

const STALE = ['playwright', 'postgres', 'filesystem', 'memory', 'sequential-thinking', 'brave-search', 'browserbase', 'stitch', 'obsidian-vault'];
const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
const claudeJson = path.join(home, '.claude.json');

function claudeRunning() {
  if (process.platform === 'win32') {
    const r = spawnSync('tasklist', ['/FI', 'IMAGENAME eq claude.exe'], { encoding: 'utf8' });
    return /claude\.exe/i.test(r.stdout || '');
  }
  const r = spawnSync('pgrep', ['-f', 'claude'], { encoding: 'utf8' });
  return r.status === 0;
}

if (claudeRunning() && process.argv.includes('--force') === false) {
  console.error('⚠️  Parece haver uma sessão do Claude Code aberta. Feche-a e rode de novo.');
  console.error('    (prosseguir: node cleanup-stale-mcps.mjs --force)');
  process.exit(1);
}

if (fs.existsSync(claudeJson)) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '').slice(0, 15);
  fs.copyFileSync(claudeJson, `${claudeJson}.pre-mcp-cleanup.${stamp}`);
  console.log('backup criado');
}

for (const name of STALE) {
  const r = spawnSync('claude', ['mcp', 'remove', '--scope', 'user', name], { encoding: 'utf8' });
  console.log(r.status === 0 ? `removido: ${name}` : `já ausente: ${name}`);
}

console.log('\n✅ Limpeza concluída. Rotacione chaves que estavam nesses configs.');
