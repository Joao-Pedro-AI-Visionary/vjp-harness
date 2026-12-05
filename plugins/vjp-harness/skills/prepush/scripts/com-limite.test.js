'use strict';
// node --test com-limite.test.js — o limite de tempo do gate não pode deixar processo vivo
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, 'com-limite.js');
const vivo = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test('estourar o limite sai 124 e mata o neto (árvore inteira)', async () => {
  const pidArq = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'com-limite-')), 'neto.pid');
  // filho node que cria um neto node e fica parado; o neto grava o próprio pid e dorme 2 min
  const neto = `require("fs").writeFileSync(${JSON.stringify(pidArq)}, String(process.pid)); setTimeout(() => {}, 120000)`;
  const filho = `require("child_process").spawn(process.execPath, ["-e", ${JSON.stringify(neto)}], { stdio: "ignore" }); setTimeout(() => {}, 120000)`;
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [SCRIPT, '0.05', process.execPath, '-e', filho], { encoding: 'utf8', timeout: 60_000 });
  assert.strictEqual(r.status, 124, r.stderr);
  assert.match(r.stderr, /passou de 0.05 min/);
  assert.ok(Date.now() - t0 < 30_000, 'demorou demais para encerrar');
  const pid = Number(fs.readFileSync(pidArq, 'utf8'));
  await new Promise((ok) => setTimeout(ok, 1500));
  assert.strictEqual(vivo(pid), false, `neto ${pid} continua vivo`);
});

test('dentro do limite devolve o código do comando', () => {
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT, '1', process.execPath, '-e', 'process.exit(3)']).status, 3);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT, '1', process.execPath, '-e', 'process.exit(0)']).status, 0);
});

test('argumento com espaço chega inteiro ao comando', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '1', process.execPath, '-e', 'console.log(JSON.stringify(process.argv.slice(1)))', 'a b', 'c&d'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(r.stdout.trim()), ['a b', 'c&d']);
});

test('comando inexistente não vira sucesso; uso inválido sai 2', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '1', 'comando-que-nao-existe-prepush-xyz'], { encoding: 'utf8' });
  assert.notStrictEqual(r.status, 0);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT, '0', 'node']).status, 2);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT, 'abc', 'node']).status, 2);
});
