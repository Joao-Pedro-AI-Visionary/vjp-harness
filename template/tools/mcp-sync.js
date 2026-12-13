#!/usr/bin/env node
/**
 * mcp-sync.js — V-JP Harness: lista em template/config/mcp-global.json (v2.5: servers vazio;
 * MCP é por perfil em machine/mcp/). Se a lista tiver pacotes, leva a cada CLI
 * instalada, no formato dela. Node >= 18, zero dependência.
 *
 * CLI        arquivo                                   formato
 * codex      ~/.codex/config.toml                      [mcp_servers.<nome>] command/args
 * gemini     ~/.gemini/settings.json                   mcpServers.<nome> {command,args}
 * qwen       ~/.qwen/settings.json                     mcpServers.<nome> {command,args}
 * cursor     ~/.cursor/mcp.json                        mcpServers.<nome> {command,args}
 * opencode   ~/.config/opencode/opencode.json(c)       mcp.<nome> {type:local,command:[...],enabled}
 * mimocode   ~/.config/mimocode/mimocode.json(c)       idem (derivado do opencode)
 * kilo       ~/.config/kilo/kilo.json(c)               idem (derivado do opencode)
 * O Claude Code recebe os MCPs pelo plugin (plugins/vjp-harness/.mcp.json), não por aqui.
 *
 * Regras: só CLI com pasta de config existente; só acrescenta servidor que falta (o da pessoa
 * nunca é sobrescrito); JSONC com comentário ou vírgula sobrando não é reescrito (vira aviso).
 * TOML do Codex com mcp_servers inline ou pontilhado também vira aviso.
 * Opções: --check (sai 1 se faltar servidor ou se alguma CLI foi pulada) · --home <dir> · --only <cli,cli> · --quiet
 * Saída: 0 ok · 1 faltando (--check) · 2 erro.                              — João Pedro (V-JP)
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE = path.resolve(here, '..', 'config', 'mcp-global.json');

export function launch(pkg, platform = process.platform) {
  return platform === 'win32'
    ? { command: 'cmd', args: ['/c', 'npx', '-y', pkg] }
    : { command: 'npx', args: ['-y', pkg] };
}

export function loadServers(file = SOURCE) {
  return JSON.parse(fs.readFileSync(file, 'utf8')).servers;
}

const json = (o) => `${JSON.stringify(o, null, 2)}\n`;
const BOM = '﻿';
const ler = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null);
const semBom = (t) => (t && t.startsWith(BOM) ? t.slice(1) : t);
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const VERSAO_EXATA = /^(@[^@\s/]+\/)?[^@\s]+@\d+\.\d+\.\d+(-[\w.]+)?$/;

// JSON puro passa; comentário ou vírgula sobrando lança: não reescrevemos o que perderia conteúdo.
function parseConfig(texto, p) {
  texto = semBom(texto);
  if (texto == null || !texto.trim()) return {};
  try { return JSON.parse(texto); } catch (e) { throw new Error(`${p} não é JSON puro (comentário ou vírgula sobrando?): ${e.message}`); }
}

function mergeJson(p, chave, entradas) {
  const atual = parseConfig(ler(p), p);
  const mapa = { ...(atual[chave] || {}) };
  const novos = Object.keys(entradas).filter((n) => !(n in mapa));
  for (const n of novos) mapa[n] = entradas[n];
  return { novos, content: novos.length ? json({ ...atual, [chave]: mapa }) : ler(p) };
}

// Só acrescenta tabelas [mcp_servers.<nome>]. Se a pessoa declarou mcp_servers inline ou com
// chave pontilhada, uma tabela nova pode redefinir a dela e invalidar o TOML: pula e avisa.
function mergeToml(p, servers, platform) {
  const bruto = ler(p) || '';
  const atual = semBom(bruto);
  if (/^\s*\[\s*mcp_servers\s*\]\s*(#.*)?$/m.test(atual) || /^\s*mcp_servers\s*\./m.test(atual)) {
    throw new Error(`${p} declara mcp_servers inline ou pontilhado: adicione os servidores à mão`);
  }
  const existe = (n) => new RegExp(`^\\s*\\[\\s*mcp_servers\\s*\\.\\s*(["']?)${escapar(n)}\\1\\s*[\\].]`, 'm').test(atual);
  const novos = Object.keys(servers).filter((n) => !existe(n));
  if (!novos.length) return { novos, content: bruto };
  const blocos = novos.map((n) => {
    const { command, args } = launch(servers[n].package, platform);
    return `# vjp-harness:mcp\n[mcp_servers.${n}]\ncommand = ${JSON.stringify(command)}\nargs = [${args.map((a) => JSON.stringify(a)).join(', ')}]\n`;
  });
  const base = bruto && !bruto.endsWith('\n') ? `${bruto}\n` : bruto;
  return { novos, content: `${base}${atual ? '\n' : ''}${blocos.join('\n')}` };
}

function opencodeFile(dir, nome) {
  for (const ext of ['jsonc', 'json']) {
    const p = path.join(dir, `${nome}.${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return path.join(dir, `${nome}.json`);
}

export function planMcp(home, todos, platform = process.platform) {
  // "so": ["claude"] = só no plugin, onde as ferramentas entram sob demanda. As CLIs daqui
  // carregam todas as ferramentas de MCP em toda requisição.
  const servers = Object.fromEntries(Object.entries(todos).filter(([, s]) => !s.so || s.so.includes('outras')));
  for (const [n, s] of Object.entries(servers)) {
    if (!VERSAO_EXATA.test(s.package || '')) throw new Error(`MCP ${n}: informe pacote@versão exata (${s.package})`);
  }
  const padrao = Object.fromEntries(Object.entries(servers).map(([n, s]) => [n, launch(s.package, platform)]));
  const opencode = Object.fromEntries(Object.entries(padrao).map(([n, l]) => [n, { type: 'local', command: [l.command, ...l.args], enabled: true }]));
  const alvos = [
    { cli: 'codex', dir: '.codex', file: 'config.toml', toml: true },
    { cli: 'gemini', dir: '.gemini', file: 'settings.json', chave: 'mcpServers', entradas: padrao },
    { cli: 'qwen', dir: '.qwen', file: 'settings.json', chave: 'mcpServers', entradas: padrao },
    { cli: 'cursor', dir: '.cursor', file: 'mcp.json', chave: 'mcpServers', entradas: padrao },
    { cli: 'opencode', dir: '.config/opencode', nome: 'opencode', chave: 'mcp', entradas: opencode },
    { cli: 'mimocode', dir: '.config/mimocode', nome: 'mimocode', chave: 'mcp', entradas: opencode },
    { cli: 'kilo', dir: '.config/kilo', nome: 'kilo', chave: 'mcp', entradas: opencode },
  ];
  const plano = [];
  for (const a of alvos) {
    const dir = path.join(home, a.dir);
    if (!fs.existsSync(dir)) continue;
    const p = a.nome ? opencodeFile(dir, a.nome) : path.join(dir, a.file);
    try {
      const r = a.toml ? mergeToml(p, servers, platform) : mergeJson(p, a.chave, a.entradas);
      plano.push({ cli: a.cli, path: p, novos: r.novos, content: r.content });
    } catch (e) {
      plano.push({ cli: a.cli, path: p, novos: [], skip: e.message });
    }
  }
  return plano;
}

export function applyMcp(plano, { check = false } = {}) {
  const changed = plano.filter((o) => !o.skip && o.novos.length);
  if (!check) for (const o of changed) { fs.mkdirSync(path.dirname(o.path), { recursive: true }); fs.writeFileSync(o.path, o.content); }
  return { changed, skipped: plano.filter((o) => o.skip) };
}

export function main(argv = process.argv.slice(2)) {
  let check = false, quiet = false, home = os.homedir(), only = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--check') check = true;
    else if (argv[i] === '--quiet') quiet = true;
    else if (argv[i] === '--home') home = argv[++i];
    else if (argv[i] === '--only') only = new Set(argv[++i].split(','));
    else { console.error(`mcp-sync: opção desconhecida ${argv[i]}`); return 2; }
  }
  let plano;
  try { plano = planMcp(home, loadServers()); } catch (e) { console.error(`mcp-sync: ${e.message}`); return 2; }
  if (only) plano = plano.filter((o) => only.has(o.cli));
  const { changed, skipped } = applyMcp(plano, { check });
  if (!quiet) {
    for (const o of changed) console.log(`${check ? 'FALTA' : 'adiciona'} ${o.cli.padEnd(9)} ${o.novos.join(', ')} → ${o.path}`);
    for (const o of skipped) console.log(`⚠ pula    ${o.cli.padEnd(9)} ${o.skip}`);
  }
  if (check && changed.length) { console.error(`✗ mcp-sync --check: ${changed.length} CLI(s) sem os MCPs do harness.`); return 1; }
  // Pulada = não verificável: no --check isso não pode virar verde.
  if (check && skipped.length) { console.error(`✗ mcp-sync --check: ${skipped.length} CLI(s) não verificável(is); ajuste à mão (motivo acima).`); return 1; }
  console.log(`✔ mcp-sync${check ? ' --check' : ''}: ${plano.length} CLI(s) vistas, ${skipped.length} pulada(s)`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
