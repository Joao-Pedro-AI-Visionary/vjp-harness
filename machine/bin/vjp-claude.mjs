#!/usr/bin/env node
/**
 * Claude Code com MCP só do perfil. Uso: node vjp-claude.mjs <perfil> [args...]
 * --strict-mcp-config (cli-reference). Economiza RAM/processos, não tokens (tool search adia definições).
 */
import fs from 'fs';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const PROFILES = path.join(ROOT, 'machine/mcp/profiles');
const MAP = {
  nenhum: 'nenhum.json',
  none: 'nenhum.json',
  'front-qa': 'front-qa.json',
  'front-qa-playwright': 'front-qa.json',
  'front-qa-chrome': 'front-qa-chrome.json',
  db: 'db.json',
  explorar: 'explorar.json',
  docs: 'docs.json',
  planner: 'planner.json',
  reviewer: 'reviewer.json',
};

const perfil = process.argv[2] || 'nenhum';
const extra = process.argv.slice(3);
if (!MAP[perfil]) {
  console.error(`perfil desconhecido: ${perfil}`);
  console.error(`use: ${Object.keys(MAP).filter((k, i, a) => a.indexOf(k) === i && k !== 'none' && k !== 'front-qa-playwright').join(' | ')}`);
  process.exit(2);
}
const cfg = path.join(PROFILES, MAP[perfil]);
if (!fs.existsSync(cfg)) {
  console.error(`perfil ausente: ${cfg}`);
  process.exit(2);
}

const sessao = process.platform === 'win32'
  ? path.join(ROOT, 'machine/windows/vjp-sessao.ps1')
  : path.join(ROOT, 'machine/bin/vjp-sessao.sh');
if (process.platform === 'win32') {
  spawnSync('powershell', ['-File', sessao, 'acquire'], { stdio: 'inherit' });
} else {
  spawnSync('bash', [sessao, 'acquire'], { stdio: 'inherit' });
}

const child = spawn('claude', ['--strict-mcp-config', '--mcp-config', cfg, ...extra], { stdio: 'inherit', shell: process.platform === 'win32' });
child.on('exit', (c) => process.exit(c == null ? 1 : c));
