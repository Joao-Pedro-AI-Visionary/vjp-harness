'use strict';
// node --test falha-de-ambiente.test.js — falha de ambiente nunca vira pré-existente nem verde
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { falhaDeAmbiente } = require('./falha-de-ambiente');

const SCRIPT = path.join(__dirname, 'falha-de-ambiente.js');
const LOG_REAL = [
  'FAIL src/modules/document-intake/infrastructure/prisma/apply-domain-projections.integration.test.ts (13.737 s)',
  '  ● Domain projection services (PostgreSQL) › vincula a rota ao primeiro progresso e trata replay exato',
  '',
  '    \x1b[31mCould not find a working container runtime strategy\x1b[39m',
  '',
  '    > 22 |     this.container = await new PostgreSqlContainer(',
].join('\n');

test('Testcontainers sem Docker (log real de 14/09/2026) é ambiente', () => {
  const r = falhaDeAmbiente(LOG_REAL);
  assert.ok(r);
  assert.match(r.motivo, /sem runtime de container/);
});

test('outras assinaturas de Docker inacessível são ambiente', () => {
  for (const linha of [
    'Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?',
    'Error: connect ENOENT //./pipe/docker_engine',
    'Error: connect EACCES /var/run/docker.sock',
    'connect ECONNREFUSED 127.0.0.1:2375',
  ]) assert.ok(falhaDeAmbiente(linha), linha);
});

test('falha de código não é ambiente', () => {
  for (const linha of [
    '  ● PayoutEstado › não rebaixa estado final\n    expect(received).toBe(expected)',
    "PrismaClientKnownRequestError: Invalid `prisma.client.create()` invocation: Unique constraint failed",
    'TypeError: Cannot read properties of undefined (reading \'id\')',
  ]) assert.strictEqual(falhaDeAmbiente(linha), null, linha);
});

test('CLI: exit 0 com motivo para ambiente, 1 para código, 2 sem arquivo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'falha-amb-'));
  const amb = path.join(dir, 'amb.log');
  const cod = path.join(dir, 'cod.log');
  fs.writeFileSync(amb, LOG_REAL);
  fs.writeFileSync(cod, 'FAIL x.test.ts\n  ● caso › expect(1).toBe(2)');
  const r1 = spawnSync(process.execPath, [SCRIPT, amb], { encoding: 'utf8' });
  assert.strictEqual(r1.status, 0);
  assert.match(r1.stdout, /Testcontainers sem runtime de container/);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT, cod]).status, 1);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT, path.join(dir, 'nao-existe.log')]).status, 2);
});
