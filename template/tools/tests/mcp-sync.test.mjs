// v2.3.0 — mcp-sync.js: os MCPs globais (template/config/mcp-global.json) chegam a cada CLI instalada,
// no formato dela, sem sobrescrever servidor que a pessoa já tem e sem criar pasta de CLI ausente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planMcp, applyMcp, launch, main } from '../mcp-sync.js';

const SERVERS = { context7: { package: '@upstash/context7-mcp@3.2.0' }, 'chrome-devtools': { package: 'chrome-devtools-mcp@1.10.1' } };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vjp-mcp-'));
const silence = (fn) => { const l = console.log, e = console.error; console.log = () => {}; console.error = () => {}; try { return fn(); } finally { console.log = l; console.error = e; } };
const lerJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

test('launch usa cmd /c npx no Windows e npx direto no resto', () => {
  assert.deepEqual(launch('pkg@1.0.0', 'win32'), { command: 'cmd', args: ['/c', 'npx', '-y', 'pkg@1.0.0'] });
  assert.deepEqual(launch('pkg@1.0.0', 'linux'), { command: 'npx', args: ['-y', 'pkg@1.0.0'] });
});

test('recusa pacote sem versão exata', () => {
  assert.throws(() => planMcp(tmp(), { x: { package: 'pkg@latest' } }, 'linux'), /versão exata/);
});

test('cada CLI instalada recebe os servidores no formato dela', () => {
  const home = tmp();
  for (const d of ['.codex', '.gemini', '.qwen', '.cursor', '.config/opencode', '.config/kilo']) fs.mkdirSync(path.join(home, d), { recursive: true });
  fs.writeFileSync(path.join(home, '.codex/config.toml'), 'model = "gpt-5"\n\n[mcp_servers.chrome-devtools]\ncommand = "meu"\n');
  fs.writeFileSync(path.join(home, '.qwen/settings.json'), JSON.stringify({ mcpServers: { 'chrome-devtools': { command: 'meu' } }, theme: 'x' }));
  fs.writeFileSync(path.join(home, '.config/opencode/opencode.jsonc'), JSON.stringify({ model: 'm', mcp: { notion: { type: 'remote', url: 'u' } } }, null, 2));
  applyMcp(planMcp(home, SERVERS, 'linux'));

  const toml = fs.readFileSync(path.join(home, '.codex/config.toml'), 'utf8');
  assert.match(toml, /\[mcp_servers\.context7\]\ncommand = "npx"\nargs = \["-y", "@upstash\/context7-mcp@3\.2\.0"\]/);
  assert.equal(toml.match(/\[mcp_servers\.chrome-devtools\]/g).length, 1, 'não duplica tabela que já existe');
  assert.ok(toml.includes('command = "meu"'));

  assert.deepEqual(lerJson(path.join(home, '.gemini/settings.json')).mcpServers.context7, { command: 'npx', args: ['-y', '@upstash/context7-mcp@3.2.0'] });
  const qwen = lerJson(path.join(home, '.qwen/settings.json'));
  assert.equal(qwen.mcpServers['chrome-devtools'].command, 'meu', 'servidor da pessoa fica intacto');
  assert.equal(qwen.theme, 'x');
  assert.ok(qwen.mcpServers.context7);
  assert.ok(lerJson(path.join(home, '.cursor/mcp.json')).mcpServers['chrome-devtools']);

  const oc = lerJson(path.join(home, '.config/opencode/opencode.jsonc'));
  assert.deepEqual(oc.mcp.context7, { type: 'local', command: ['npx', '-y', '@upstash/context7-mcp@3.2.0'], enabled: true });
  assert.equal(oc.mcp.notion.url, 'u');
  assert.ok(lerJson(path.join(home, '.config/kilo/kilo.json')).mcp.context7, 'sem arquivo, cria <cli>.json');
  assert.ok(!fs.existsSync(path.join(home, '.config/mimocode')), 'CLI ausente fica de fora');

  assert.equal(applyMcp(planMcp(home, SERVERS, 'linux'), { check: true }).changed.length, 0, 'idempotente');
});

test('JSONC com comentário não é reescrito: vira aviso, nunca perda de comentário', () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, '.config/mimocode'), { recursive: true });
  const original = '{\n  // meu comentário\n  "model": "x"\n}\n';
  fs.writeFileSync(path.join(home, '.config/mimocode/mimocode.jsonc'), original);
  const plan = planMcp(home, SERVERS, 'linux');
  assert.ok(plan.find((o) => o.cli === 'mimocode').skip);
  applyMcp(plan);
  assert.equal(fs.readFileSync(path.join(home, '.config/mimocode/mimocode.jsonc'), 'utf8'), original);
});

test('TOML do Codex: reconhece o servidor da pessoa em qualquer forma de cabeçalho', () => {
  for (const cab of ["[mcp_servers.'context7']", '[ mcp_servers . context7 ]', '[mcp_servers."context7"]', '﻿[mcp_servers.context7]', '[mcp_servers.context7.env]']) {
    const home = tmp();
    fs.mkdirSync(path.join(home, '.codex'));
    fs.writeFileSync(path.join(home, '.codex/config.toml'), `${cab}\ncommand = "meu"\n`);
    const o = planMcp(home, SERVERS, 'linux').find((x) => x.cli === 'codex');
    assert.deepEqual(o.novos, ['chrome-devtools'], `cabeçalho ${JSON.stringify(cab)}`);
  }
});

test('TOML do Codex com mcp_servers inline ou pontilhado: pula e avisa, nunca grava duplicado', () => {
  for (const corpo of ["[mcp_servers]\ncontext7 = { command = 'x' }\n", 'mcp_servers.context7.command = "x"\n']) {
    const home = tmp();
    fs.mkdirSync(path.join(home, '.codex'));
    fs.writeFileSync(path.join(home, '.codex/config.toml'), corpo);
    const o = planMcp(home, SERVERS, 'linux').find((x) => x.cli === 'codex');
    assert.ok(o.skip, `deveria pular: ${JSON.stringify(corpo)}`);
    applyMcp([o]);
    assert.equal(fs.readFileSync(path.join(home, '.codex/config.toml'), 'utf8'), corpo);
  }
});

test('JSON com BOM é lido (editor do Windows), e a versão precisa estar ancorada', () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, '.cursor'));
  fs.writeFileSync(path.join(home, '.cursor/mcp.json'), '﻿{"mcpServers":{}}');
  assert.ok(!planMcp(home, SERVERS, 'linux')[0].skip);
  assert.throws(() => planMcp(home, { x: { package: 'pkg@1.2.3 && rm' } }, 'linux'), /versão exata/);
});

test('--check com CLI pulada não sai verde (unknown ≠ green)', () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, '.config/kilo'), { recursive: true });
  fs.writeFileSync(path.join(home, '.config/kilo/kilo.jsonc'), '{\n  // nota\n}\n');
  assert.equal(silence(() => main(['--check', '--home', home])), 1);
});

test('servidor marcado "so": ["claude"] fica fora das outras CLIs (custo de contexto)', () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, '.config/opencode'), { recursive: true });
  const servers = { context7: SERVERS.context7, 'chrome-devtools': { ...SERVERS['chrome-devtools'], so: ['claude'] } };
  const o = planMcp(home, servers, 'linux').find((x) => x.cli === 'opencode');
  assert.deepEqual(o.novos, ['context7']);
});

test('lista global vazia (v2.5): --check verde sem acrescentar servidor', () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, '.cursor'));
  assert.equal(silence(() => main(['--check', '--home', home])), 0);
  assert.ok(!fs.existsSync(path.join(home, '.cursor/mcp.json')) || Object.keys(lerJson(path.join(home, '.cursor/mcp.json')).mcpServers || {}).length === 0);
});
