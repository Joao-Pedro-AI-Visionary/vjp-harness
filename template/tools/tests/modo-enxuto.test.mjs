// v2.5.0 — modo enxuto: sem MCP global, teto 2, scripts Windows presentes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  applyEnxutoHome,
  mergeClaudeSettings,
  mergeCodexHooks,
  nodeHookCommand,
  upsertClaudeMd,
} from '../../../machine/windows/merge-enxuto.mjs';
import { checkBuffer } from '../../../machine/windows/check-ps1-encoding.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('versao 2.5.2 alinhada', () => {
  const v = fs.readFileSync(path.join(REPO, 'VERSION'), 'utf8').trim();
  assert.equal(v, '2.5.2');
  const man = JSON.parse(fs.readFileSync(path.join(REPO, 'core/manifest.json'), 'utf8'));
  assert.equal(man.version, v);
});

test('mcp-global sem servidores', () => {
  const g = JSON.parse(fs.readFileSync(path.join(REPO, 'template/config/mcp-global.json'), 'utf8'));
  assert.deepEqual(g.servers, {});
});

test('settings.template sem MCP global, sem proxy 3099, com deny e sem bypass', () => {
  const s = JSON.parse(fs.readFileSync(path.join(REPO, 'machine/export/settings.template.json'), 'utf8'));
  assert.ok(!s.mcpServers);
  assert.ok(!s.env);
  assert.equal(s.disableBypassPermissionsMode, true);
  assert.notEqual(s.permissionMode, 'bypass');
  assert.ok(s.permissions.deny.some((d) => /Read\(\*\*\/\.env/.test(d) || d.includes('Read(.env)')));
  assert.ok(s.permissions.deny.some((d) => d.includes('rm -rf')));
});

test('perfis MCP e troca-modelo presentes', () => {
  for (const f of ['front-qa.json', 'db.json', 'explorar.json', 'docs.json', 'planner.json', 'reviewer.json', 'nenhum.json']) {
    assert.ok(fs.existsSync(path.join(REPO, 'machine/mcp/profiles', f)), f);
  }
  const front = JSON.parse(fs.readFileSync(path.join(REPO, 'machine/mcp/profiles/front-qa.json'), 'utf8'));
  const chrome = JSON.parse(fs.readFileSync(path.join(REPO, 'machine/mcp/profiles/front-qa-chrome.json'), 'utf8'));
  assert.ok(front.mcpServers.playwright);
  assert.ok(!front.mcpServers['chrome-devtools']);
  assert.ok(chrome.mcpServers['chrome-devtools']);
  assert.ok(!chrome.mcpServers.playwright);
  assert.ok(fs.existsSync(path.join(REPO, 'machine/bin/vjp-troca-modelo.mjs')));
});

test('scripts PowerShell do modo enxuto existem', () => {
  for (const f of [
    'machine/windows/vjp-sessao.ps1',
    'machine/windows/vjp-orfaos.ps1',
    'machine/windows/aplicar-enxuto.ps1',
    'machine/windows/instalar-enxuto.ps1',
    'machine/windows/vjp-claude.ps1',
    'machine/windows/merge-enxuto.mjs',
    'machine/windows/check-ps1-encoding.mjs',
    'machine/windows/NOTA-WSL.md',
  ]) assert.ok(fs.existsSync(path.join(REPO, f)), f);
  assert.ok(!fs.existsSync(path.join(REPO, 'machine/windows/.wslconfig')));
});

test('.ps1 sem nao-ASCII sem BOM', () => {
  function walk(dir, acc = []) {
    for (const n of fs.readdirSync(dir, { withFileTypes: true })) {
      if (n.name === '.git' || n.name === 'node_modules') continue;
      const p = path.join(dir, n.name);
      if (n.isDirectory()) walk(p, acc);
      else if (n.isFile() && n.name.toLowerCase().endsWith('.ps1')) acc.push(p);
    }
    return acc;
  }
  const files = walk(REPO);
  assert.ok(files.length >= 8);
  for (const f of files) {
    const r = checkBuffer(fs.readFileSync(f));
    assert.ok(r.ok, f);
  }
});

test('R1 cita teto 2 sessoes e nao maquina de 8 GB', () => {
  const t = fs.readFileSync(path.join(REPO, 'core/30-execucao.md'), 'utf8');
  assert.ok(t.includes('2 sessões pesadas'));
  assert.ok(!t.includes('máquina de 8 GB'));
});

test('merge settings preserva chaves extras, attribution e hooks node absolutos', () => {
  const extra = {
    autoMode: true,
    enabledPlugins: { 'orca@x': true, 'guarda-gate@x': true },
    hooks: {
      PreToolUse: [
        { matcher: 'Bash', hooks: [{ type: 'command', command: 'node C:/orca/hook.mjs' }] },
        { matcher: 'Write|Edit', hooks: [{ type: 'command', command: 'bash %USERPROFILE%/.harness/machine/hooks/harness-guard.sh' }] },
      ],
      SessionStart: [
        { matcher: 'startup', hooks: [{ type: 'command', command: 'bash ~/.harness/machine/hooks/cli-session-start.sh claude' }] },
      ],
    },
    env: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:8790', FOO: 'bar' },
    mcpServers: { playwright: { command: 'npx' } },
    attribution: { commit: 'old', pr: 'old', includeCoAuthoredBy: true, extra: 1 },
    theme: 'dark',
  };
  const guard = nodeHookCommand('/tmp/harness-guard.mjs');
  const session = nodeHookCommand('/tmp/cli-session-start.mjs', ['claude']);
  const out = JSON.parse(mergeClaudeSettings(JSON.stringify(extra), { guardCommand: guard, sessionCommand: session }));
  assert.equal(out.autoMode, true);
  assert.equal(out.theme, 'dark');
  assert.deepEqual(out.enabledPlugins, extra.enabledPlugins);
  assert.equal(out.env.FOO, 'bar');
  assert.ok(!out.env.ANTHROPIC_BASE_URL);
  assert.ok(!out.mcpServers);
  assert.equal(out.attribution.commit, '');
  assert.equal(out.attribution.pr, '');
  assert.equal(out.attribution.includeCoAuthoredBy, false);
  assert.equal(out.attribution.extra, 1);
  const pre = out.hooks.PreToolUse.flatMap((g) => g.hooks.map((h) => h.command));
  assert.ok(pre.some((c) => c.includes('orca/hook.mjs')));
  assert.equal(pre.filter((c) => c.includes('harness-guard')).length, 1);
  assert.match(pre.find((c) => c.includes('harness-guard')), /^node /);
  assert.ok(!pre.some((c) => /bash|%USERPROFILE%/i.test(c) && c.includes('harness-guard')));
  const sess = out.hooks.SessionStart.flatMap((g) => g.hooks.map((h) => h.command));
  assert.equal(sess.filter((c) => c.includes('cli-session-start')).length, 1);
  assert.match(sess[0], /^node /);
});

test('merge Codex hooks.json usa node no campo command', () => {
  const prev = {
    hooks: {
      SessionStart: [{
        matcher: 'startup',
        hooks: [{
          type: 'command',
          command: 'exec bash ~/.vjp-harness/hooks/cli-session-start.sh codex',
          commandWindows: 'node C:/x/cli-session-start.mjs codex',
        }],
      }],
    },
  };
  const cmd = nodeHookCommand('/home/u/.harness/machine/hooks/cli-session-start.mjs', ['codex']);
  const out = JSON.parse(mergeCodexHooks(JSON.stringify(prev), { sessionCommand: cmd }));
  const h = out.hooks.SessionStart[0].hooks[0];
  assert.equal(h.command, cmd);
  assert.match(h.command, /^node /);
  assert.ok(!h.command.includes('bash'));
});

test('CLAUDE.md so atualiza bloco delimitado', () => {
  const prev = '# regras do usuario\n\n<!-- vjp-harness:start -->\nantigo\n<!-- vjp-harness:end -->\n\nrodape\n';
  const next = upsertClaudeMd(prev, '@HEADROOM.md\n@HARNESS.md\n');
  assert.match(next, /regras do usuario/);
  assert.match(next, /rodape/);
  assert.match(next, /@HARNESS.md/);
  assert.ok(!next.includes('antigo'));
});

test('applyEnxutoHome em HOME temporario preserva extras e faz backup', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vjp-enxuto-'));
  const dest = path.join(home, '.harness');
  fs.cpSync(path.join(REPO, 'machine'), path.join(dest, 'machine'), { recursive: true });
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
  const fat = {
    autoMode: { enabled: true },
    enabledPlugins: { 'orca@market': true },
    skipDangerousModePermissionPrompt: false,
    theme: 'light-ansi',
    env: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:8790', KEEP: '1' },
    mcpServers: { leftover: {} },
    hooks: {
      PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'node C:/terceiro/gate.mjs' }] }],
    },
  };
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify(fat, null, 2));
  fs.writeFileSync(path.join(home, '.claude', 'CLAUDE.md'), '# meu CLAUDE\n');
  fs.writeFileSync(path.join(home, '.codex', 'hooks.json'), JSON.stringify({
    hooks: { SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: 'bash foo.sh' }] }] },
  }));
  const r = applyEnxutoHome({ home, dest, stamp: 'testrun' });
  const settings = JSON.parse(fs.readFileSync(r.settingsPath, 'utf8'));
  assert.deepEqual(settings.autoMode, { enabled: true });
  assert.equal(settings.enabledPlugins['orca@market'], true);
  assert.equal(settings.theme, 'light-ansi');
  assert.equal(settings.env.KEEP, '1');
  assert.ok(!settings.env.ANTHROPIC_BASE_URL);
  assert.ok(!settings.mcpServers);
  assert.equal(settings.attribution.includeCoAuthoredBy, false);
  const cmds = settings.hooks.PreToolUse.flatMap((g) => g.hooks.map((h) => h.command));
  assert.ok(cmds.some((c) => c.includes('terceiro/gate.mjs')));
  assert.ok(cmds.some((c) => c.startsWith('node ') && c.includes('harness-guard.mjs')));
  assert.ok(!cmds.some((c) => /%USERPROFILE%/.test(c)));
  const md = fs.readFileSync(r.claudeMdPath, 'utf8');
  assert.match(md, /# meu CLAUDE/);
  assert.match(md, /<!-- vjp-harness:start -->/);
  const hooks = JSON.parse(fs.readFileSync(r.hooksPath, 'utf8'));
  const sc = hooks.hooks.SessionStart.flatMap((g) => g.hooks.map((h) => h.command));
  assert.ok(sc.some((c) => c.startsWith('node ') && c.includes('cli-session-start.mjs') && c.endsWith('codex')));
  assert.ok(sc.some((c) => c.includes('foo.sh')), 'hook alheio permanece');
  assert.ok(r.backups.length >= 3);
  fs.rmSync(home, { recursive: true, force: true });
});

test('pwsh instalar-enxuto.ps1 -HomeDir temporario (se pwsh existir)', () => {
  const pwsh = spawnSync('pwsh', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()'], { encoding: 'utf8' });
  if (pwsh.status !== 0) {
    assert.ok(true, 'pwsh ausente neste runner; merge Node ja cobriu o contrato');
    return;
  }
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vjp-ps1-'));
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  const fat = {
    autoMode: true,
    enabledPlugins: { orca: true },
    env: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:1', KEEP: 'sim' },
    mcpServers: { x: {} },
    extraKey: 42,
  };
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify(fat));
  const ps1 = path.join(REPO, 'machine', 'windows', 'instalar-enxuto.ps1');
  const r = spawnSync('pwsh', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1,
    '-RepoRoot', REPO, '-HomeDir', home,
  ], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const settings = JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'));
  assert.equal(settings.autoMode, true);
  assert.equal(settings.enabledPlugins.orca, true);
  assert.equal(settings.extraKey, 42);
  assert.equal(settings.env.KEEP, 'sim');
  assert.ok(!settings.env.ANTHROPIC_BASE_URL);
  assert.ok(!settings.mcpServers);
  assert.equal(settings.attribution.includeCoAuthoredBy, false);
  fs.rmSync(home, { recursive: true, force: true });
});
