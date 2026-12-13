// v2.5.0 — modo enxuto: sem MCP global, teto 2, scripts Windows presentes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('versão 2.5.1 alinhada', () => {
  const v = fs.readFileSync(path.join(REPO, 'VERSION'), 'utf8').trim();
  assert.equal(v, '2.5.1');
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
    'machine/windows/NOTA-WSL.md',
  ]) assert.ok(fs.existsSync(path.join(REPO, f)), f);
  assert.ok(!fs.existsSync(path.join(REPO, 'machine/windows/.wslconfig')));
});

test('R1 cita teto 2 sessões e não máquina de 8 GB', () => {
  const t = fs.readFileSync(path.join(REPO, 'core/30-execucao.md'), 'utf8');
  assert.ok(t.includes('2 sessões pesadas'));
  assert.ok(!t.includes('máquina de 8 GB'));
});
