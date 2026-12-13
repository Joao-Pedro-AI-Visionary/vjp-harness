import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { evaluateChecklist, formatChecklist, liveProbes, parseVersion, runCommand, versionBelow, pinsFromRegistry, STATUS, skillsFix } from '../checklist.js';

const pins = pinsFromRegistry({
  components: [
    { id: 'headroom', version: '0.39.1' },
    { id: 'gbrain', version: '0.35.1.0' },
    { id: 'repomix', version: '1.16.0' },
    { id: 'playwright-mcp', version: '0.0.75' },
    { id: 'postgres-mcp-pro', version: '0.3.0' },
  ],
});

function probes(overrides = {}) {
  const commands = overrides.commands || {};
  return {
    platform: overrides.platform || 'linux',
    harnessDir: overrides.harnessDir || '/harness',
    home: overrides.home || '/home/user',
    env: overrides.env || {},
    command(bin, args) {
      const key = `${bin} ${args.join(' ')}`;
      if (Object.prototype.hasOwnProperty.call(commands, key)) return commands[key];
      return { ok: false, stdout: '' };
    },
    exists: overrides.exists || (() => false),
    readJson: overrides.readJson || (() => null),
  };
}

const okNode = { 'node --version': { ok: true, stdout: 'v22.14.0\n' } };
const okPy = { 'python3 --version': { ok: true, stdout: 'Python 3.13.1\n' } };
const okGit = { 'git --version': { ok: true, stdout: 'git version 2.45.0\n' } };

test('parseVersion e mínimo do Node', () => {
  assert.deepEqual(parseVersion('v18.0.0'), [18, 0, 0]);
  assert.equal(versionBelow([17, 9, 9], [18, 0, 0]), true);
  assert.equal(versionBelow([18, 0, 0], [18, 0, 0]), false);
});

test('Node abaixo de 18 é FALTA com comando da plataforma', () => {
  const r = evaluateChecklist(probes({
    platform: 'win32',
    commands: { 'node --version': { ok: true, stdout: 'v16.20.0\n' } },
  }), { pins });
  const node = r.rows.find((x) => x.id === 'node');
  assert.equal(node.status, STATUS.FALTA);
  assert.match(node.fix, /OpenJS\.NodeJS\.LTS/);
  assert.ok(r.fail.some((x) => x.id === 'node'));
});

test('Python e git ausentes são AVISO e não bloqueiam', () => {
  const r = evaluateChecklist(probes({ commands: { ...okNode } }), { pins });
  assert.equal(r.rows.find((x) => x.id === 'python').status, STATUS.AVISO);
  assert.equal(r.rows.find((x) => x.id === 'git').status, STATUS.AVISO);
  assert.equal(r.fail.length, 1);
  assert.equal(r.fail[0].id, 'repomix');
});

test('--strict promove AVISO a falha de saída, sem trocar o rótulo', () => {
  const r = evaluateChecklist(probes({ commands: { ...okNode, ...okPy, ...okGit } }), { strict: true, pins });
  const py = r.rows.find((x) => x.id === 'python');
  assert.equal(py.status, STATUS.OK);
  assert.ok(r.fail.some((x) => x.status === STATUS.AVISO));
});

test('Repomix no pin é OK; versão errada é FALTA', () => {
  const readJson = (p) => {
    if (p.endsWith(`${path.join('tools', 'node_modules', 'repomix', 'package.json')}`)) return { version: '1.16.0' };
    if (p.endsWith('mcp.json')) return { mcpServers: { playwright: {}, postgres: {} } };
    return null;
  };
  const r = evaluateChecklist(probes({
    commands: { ...okNode, ...okPy, ...okGit },
    readJson,
  }), { pins });
  assert.equal(r.rows.find((x) => x.id === 'repomix').status, STATUS.OK);
  assert.equal(r.fail.length, 0);
});

test('não vaza valor de chave, URI nem beacon', () => {
  const marcador = 'valor-de-teste-que-nao-pode-vazar';
  const uri = 'postgresql://example:example@localhost/db';
  const r = evaluateChecklist(probes({
    commands: { ...okNode, ...okPy, ...okGit },
    env: { CURSOR_API_KEY: marcador, DATABASE_URI: uri, HEADROOM_BEACON: 'ligado-nao-imprimir' },
    readJson: (p) => (p.endsWith('mcp.json')
      ? { mcpServers: { postgres: { env: { DATABASE_URI: uri } } } }
      : p.endsWith('package.json') ? { version: '1.16.0' } : null),
  }), { pins });
  const blob = JSON.stringify(r) + formatChecklist(r);
  assert.equal(blob.includes(marcador), false);
  assert.equal(blob.includes(uri), false);
  assert.equal(blob.includes('example:example'), false);
  assert.equal(blob.includes('ligado-nao-imprimir'), false);
  assert.match(blob, /definida/);
});

test('Claude Code abaixo de 2.1.346 é AVISO (não FALTA)', () => {
  const r = evaluateChecklist(probes({
    commands: {
      ...okNode, ...okPy, ...okGit,
      'claude --version': { ok: true, stdout: '2.1.300 (Claude Code)\n' },
      'codex --version': { ok: true, stdout: 'codex-cli 0.177.4\n' },
    },
  }), { pins });
  const claude = r.rows.find((x) => x.id === 'cli-claude');
  assert.equal(claude.status, STATUS.AVISO);
  assert.match(claude.detail, /2\.1\.346/);
  const codex = r.rows.find((x) => x.id === 'cli-codex');
  assert.equal(codex.status, STATUS.OK);
});

test('CLI ausente traz o comando oficial da plataforma', () => {
  const r = evaluateChecklist(probes({
    platform: 'darwin',
    commands: { ...okNode, ...okPy, ...okGit },
  }), { pins });
  const claude = r.rows.find((x) => x.id === 'cli-claude');
  assert.equal(claude.status, STATUS.AVISO);
  assert.match(claude.fix, /claude\.ai\/install\.sh/);
  const cursor = r.rows.find((x) => x.id === 'cli-cursor');
  assert.match(cursor.fix, /cursor\.com\/install/);
});

test('Headroom fora do pin é AVISO com o uv tool install pinado', () => {
  const r = evaluateChecklist(probes({
    commands: {
      ...okNode, ...okPy, ...okGit,
      'headroom --version': { ok: true, stdout: 'headroom 0.1.0\n' },
    },
  }), { pins });
  const hr = r.rows.find((x) => x.id === 'headroom');
  assert.equal(hr.status, STATUS.AVISO);
  assert.match(hr.fix, /headroom-ai\[proxy,code\]==0\.39\.1/);
});

test('runCommand recusa metacaractere de shell', () => {
  assert.equal(runCommand('node', ['--version;whoami']).ok, false);
  assert.equal(runCommand('node & calc', ['--version']).ok, false);
});

test('probe ao vivo não imprime valor de ambiente e reconhece o Node', () => {
  const r = evaluateChecklist(liveProbes());
  assert.equal(r.rows.find((x) => x.id === 'node').status, STATUS.OK);
  const blob = JSON.stringify(r);
  for (const key of ['DATABASE_URI', 'CURSOR_API_KEY', 'SUPABASE_ACCESS_TOKEN']) {
    const val = process.env[key];
    if (val && val.length > 8) assert.equal(blob.includes(val), false, key);
  }
});

test('superpowers ausente indica vendor.js + marketplace local do Claude Code', () => {
  const fix = skillsFix(['superpowers'], 'linux');
  assert.match(fix, /vendor\.js --only superpowers/);
  assert.match(fix, /claude plugin marketplace add ~\/\.claude\/plugins\/superpowers/);
  assert.match(fix, /claude plugin install superpowers@superpowers-dev/);
  assert.equal(fix.includes('sync-rules'), false);
  assert.match(skillsFix(['prepush', 'superpowers'], 'win32'), /sync-rules/);
});

test('gbrain vendorizado no clone do repo (../.harness/tools/gbrain) conta como OK', () => {
  const r = evaluateChecklist(probes({
    commands: { ...okNode, ...okPy, ...okGit },
    exists: (p) => p.replace(/\\/g, '/').endsWith('.harness/tools/gbrain'),
  }), { pins });
  assert.equal(r.rows.find((x) => x.id === 'gbrain').status, STATUS.OK);
});

test('VJP_LLM_API_KEY saiu do checklist (camada LLM removida na v2.2.0)', () => {
  const r = evaluateChecklist(probes({ commands: { ...okNode, ...okPy, ...okGit } }), { pins });
  assert.equal(r.rows.some((x) => x.id === 'env-llm'), false);
});
