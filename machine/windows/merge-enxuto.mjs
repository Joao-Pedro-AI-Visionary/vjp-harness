#!/usr/bin/env node
/**
 * Merge do modo enxuto no HOME do usuario.
 * Nao sobrescreve settings.json / CLAUDE.md / hooks.json: preserva chaves e
 * texto fora dos marcadores; so aplica attribution, hooks do harness e
 * remocoes do modo enxuto (mcpServers globais e ANTHROPIC_BASE_URL).
 *
 * Uso:
 *   node merge-enxuto.mjs --home <dir> --dest <dir .harness> [--stamp <s>] [--node <path>]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const CLAUDE_START = '<!-- vjp-harness:start -->';
export const CLAUDE_END = '<!-- vjp-harness:end -->';

const GUARD_MARK = 'harness-guard';
const SESSION_MARK = 'cli-session-start';

export function posixPath(p) {
  return String(p || '').replace(/\\/g, '/');
}

export function nodeHookCommand(scriptAbs, extraArgs = []) {
  const q = posixPath(path.resolve(scriptAbs));
  const args = extraArgs.length ? ` ${extraArgs.join(' ')}` : '';
  return `node ${q}${args}`;
}

export function hookKind(command) {
  const c = String(command || '');
  if (c.includes(GUARD_MARK) || c.includes('Guard V-JP')) return 'guard';
  if (c.includes(SESSION_MARK)) return 'session';
  if (c.includes('.harness/machine/hooks/') || c.includes('.harness\\machine\\hooks\\')) {
    if (/harness-guard/.test(c)) return 'guard';
    if (/cli-session-start/.test(c)) return 'session';
  }
  return null;
}

function deepClone(v) {
  return JSON.parse(JSON.stringify(v));
}

export function applyAttribution(obj) {
  const prev = obj.attribution && typeof obj.attribution === 'object' ? obj.attribution : {};
  obj.attribution = { ...prev, commit: '', pr: '', includeCoAuthoredBy: false };
  return obj;
}

export function stripEnxutoRemovals(obj) {
  if (obj && Object.prototype.hasOwnProperty.call(obj, 'mcpServers')) {
    delete obj.mcpServers;
  }
  if (obj.env && typeof obj.env === 'object') {
    delete obj.env.ANTHROPIC_BASE_URL;
    if (Object.keys(obj.env).length === 0) delete obj.env;
  }
  return obj;
}

function upsertHookGroup(hooksRoot, event, matcher, kind, command) {
  hooksRoot[event] = Array.isArray(hooksRoot[event]) ? hooksRoot[event] : [];
  let replaced = false;
  const nextGroups = [];
  for (const group of hooksRoot[event]) {
    const inner = [];
    for (const h of group.hooks || []) {
      if (hookKind(h.command) === kind) {
        if (replaced) continue;
        inner.push({ ...h, type: 'command', command });
        replaced = true;
        continue;
      }
      inner.push(h);
    }
    if (inner.length) nextGroups.push({ ...group, hooks: inner });
  }
  if (!replaced) {
    nextGroups.push({ matcher, hooks: [{ type: 'command', command }] });
  }
  hooksRoot[event] = nextGroups;
}

export function mergeClaudeSettings(existingText, { guardCommand, sessionCommand }) {
  let obj = {};
  if (existingText && String(existingText).trim()) {
    try { obj = JSON.parse(existingText); } catch (e) {
      throw new Error(`settings.json invalido (nao sobrescrevo): ${e.message}`);
    }
  }
  obj = deepClone(obj);
  obj.hooks = obj.hooks && typeof obj.hooks === 'object' ? obj.hooks : {};
  upsertHookGroup(obj.hooks, 'PreToolUse', 'Write|Edit', 'guard', guardCommand);
  upsertHookGroup(obj.hooks, 'SessionStart', 'startup|resume|clear|compact|fork', 'session', sessionCommand);
  applyAttribution(obj);
  stripEnxutoRemovals(obj);
  return `${JSON.stringify(obj, null, 2)}\n`;
}

export function mergeCodexHooks(existingText, { sessionCommand }) {
  let obj = {};
  if (existingText && String(existingText).trim()) {
    try { obj = JSON.parse(existingText); } catch (e) {
      throw new Error(`hooks.json invalido (nao sobrescrevo): ${e.message}`);
    }
  }
  obj = deepClone(obj);
  obj.hooks = obj.hooks && typeof obj.hooks === 'object' ? obj.hooks : {};
  upsertHookGroup(obj.hooks, 'SessionStart', 'startup|resume|clear|compact|fork', 'session', sessionCommand);
  for (const event of Object.keys(obj.hooks)) {
    for (const group of obj.hooks[event] || []) {
      for (const h of group.hooks || []) {
        if (hookKind(h.command) === 'session') {
          h.command = sessionCommand;
          if (h.commandWindows) h.commandWindows = sessionCommand;
        }
      }
    }
  }
  return `${JSON.stringify(obj, null, 2)}\n`;
}

export function upsertClaudeMd(existing, inner) {
  const block = `${CLAUDE_START}\n${String(inner).replace(/\n*$/, '')}\n${CLAUDE_END}`;
  const cur = existing == null ? '' : String(existing).replace(/\r\n?/g, '\n');
  const i = cur.indexOf(CLAUDE_START);
  const j = i >= 0 ? cur.indexOf(CLAUDE_END, i) : -1;
  if (i >= 0 && j >= 0) return cur.slice(0, i) + block + cur.slice(j + CLAUDE_END.length);
  if (!cur.trim()) return `${block}\n`;
  return `${cur.replace(/\n*$/, '')}\n\n${block}\n`;
}

export function backupIfExists(filePath, stamp) {
  if (!fs.existsSync(filePath)) return null;
  const dest = `${filePath}.bak-${stamp}`;
  fs.copyFileSync(filePath, dest);
  return dest;
}

export function applyEnxutoHome({ home, dest, stamp, nodeBin = 'node' }) {
  void nodeBin;
  const claudeDir = path.join(home, '.claude');
  const codexDir = path.join(home, '.codex');
  fs.mkdirSync(claudeDir, { recursive: true });
  fs.mkdirSync(codexDir, { recursive: true });

  const guardMjs = path.join(dest, 'machine', 'hooks', 'harness-guard.mjs');
  const sessionMjs = path.join(dest, 'machine', 'hooks', 'cli-session-start.mjs');
  if (!fs.existsSync(guardMjs)) throw new Error(`ausente: ${guardMjs}`);
  if (!fs.existsSync(sessionMjs)) throw new Error(`ausente: ${sessionMjs}`);

  const guardCommand = nodeHookCommand(guardMjs);
  const sessionClaude = nodeHookCommand(sessionMjs, ['claude']);
  const sessionCodex = nodeHookCommand(sessionMjs, ['codex']);

  const settingsPath = path.join(claudeDir, 'settings.json');
  const claudeMdPath = path.join(claudeDir, 'CLAUDE.md');
  const hooksPath = path.join(codexDir, 'hooks.json');
  const exportClaude = path.join(dest, 'machine', 'export', 'CLAUDE.md');

  const backups = [];
  for (const p of [settingsPath, claudeMdPath, hooksPath]) {
    const b = backupIfExists(p, stamp);
    if (b) backups.push(b);
  }

  const settingsIn = fs.existsSync(settingsPath) ? fs.readFileSync(settingsPath, 'utf8') : '';
  fs.writeFileSync(settingsPath, mergeClaudeSettings(settingsIn, {
    guardCommand,
    sessionCommand: sessionClaude,
  }));

  const userClaude = fs.existsSync(claudeMdPath) ? fs.readFileSync(claudeMdPath, 'utf8') : '';
  const inner = fs.existsSync(exportClaude)
    ? fs.readFileSync(exportClaude, 'utf8')
    : '@HARNESS.md\n';
  fs.writeFileSync(claudeMdPath, upsertClaudeMd(userClaude, inner));

  const hooksIn = fs.existsSync(hooksPath) ? fs.readFileSync(hooksPath, 'utf8') : '';
  fs.writeFileSync(hooksPath, mergeCodexHooks(hooksIn, { sessionCommand: sessionCodex }));

  return {
    settingsPath,
    claudeMdPath,
    hooksPath,
    backups,
    guardCommand,
    sessionClaude,
    sessionCodex,
  };
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--home') out.home = argv[++i];
    else if (a === '--dest') out.dest = argv[++i];
    else if (a === '--stamp') out.stamp = argv[++i];
    else if (a === '--node') out.nodeBin = argv[++i];
  }
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (!args.home || !args.dest) {
    console.error('uso: node merge-enxuto.mjs --home <dir> --dest <.harness> [--stamp s] [--node path]');
    process.exit(2);
  }
  const stamp = args.stamp || new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const r = applyEnxutoHome({ ...args, stamp });
  console.log(JSON.stringify({ ok: true, backups: r.backups, guardCommand: r.guardCommand, sessionClaude: r.sessionClaude, sessionCodex: r.sessionCodex }));
}
