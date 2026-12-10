'use strict';
// node --test gate-motor.test.js — perfil nest: sem PRUMO_MOTOR_DIR o jest do gate também ignora *.motor.test.ts
//
// Erro reproduzido (10/12/2026, CoverPay-Backend): o `--testPathIgnorePatterns` que o gate passa na linha de
// comando substitui a lista `testPathIgnorePatterns` do jest.config.ts do repo testado. Lá `*.motor.test.ts`
// (prumo-motor/referencia-prumo.motor.test.ts, 17 testes) sobe o serviço Python do motor e só entra com
// PRUMO_MOTOR_DIR; com a lista trocada, a suíte rodava sem o motor e falhava em toda máquina sem a variável.
// Agora: sem PRUMO_MOTOR_DIR o padrão ganha `\.motor\.test\.ts$`; com ela, continua só `\.integration\.test\.ts$`.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const GATE = path.join(__dirname, 'gate.sh');
const GIT_BASH = 'C:/Program Files/Git/usr/bin/bash.exe';
const BASH = process.platform === 'win32' && fs.existsSync(GIT_BASH) ? GIT_BASH : 'bash';
const fwd = (p) => p.replace(/\\/g, '/');
const INTEGRACAO = '\\.integration\\.test\\.ts$';
const MOTOR = '\\.motor\\.test\\.ts$';

// A função rodar_unit como está no gate.sh, sem edição: da assinatura até o `}` na coluna 1.
function rodarUnit() {
  const linhas = fs.readFileSync(GATE, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  const ini = linhas.findIndex((l) => /^rodar_unit\(\) \{/.test(l));
  assert.ok(ini >= 0, 'gate.sh sem a função rodar_unit');
  const fim = linhas.findIndex((l, i) => i > ini && l === '}');
  assert.ok(fim > ini, 'rodar_unit sem `}` sozinho na coluna 1');
  return linhas.slice(ini, fim + 1).join('\n');
}

// Roda a rodar_unit real no perfil nest e devolve o valor que chegou ao --testPathIgnorePatterns do jest.
// com_limite (limite de tempo) e X (`npx --no-install`) só repassam os argumentos: aqui são no-op, e o jest
// é um eco. O ambiente vem explícito: a variável do dev nunca vaza para o teste.
function padraoDoJest(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-motor-'));
  const script = [
    'set -uo pipefail',
    rodarUnit(),
    'com_limite() { shift; "$@"; }',
    'X() { "$@"; }',
    'jest() { printf "%s\\n" "$@"; }',
    `PERFIL=nest; LIMITE_TESTES_MIN=240; rodar_unit '${fwd(dir)}'`,
  ].join('\n');
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^prumo_motor_dir$/i.test(k)));
  const r = spawnSync(BASH, ['-c', script], { encoding: 'utf8', timeout: 60_000, env: { ...base, ...env } });
  assert.strictEqual(r.status, 0, `rodar_unit saiu ${r.status}:\n${r.stderr}`);
  const args = r.stdout.split('\n');
  const i = args.indexOf('--testPathIgnorePatterns');
  assert.ok(i >= 0, `o jest não recebeu --testPathIgnorePatterns; argumentos:\n${r.stdout}`);
  return args[i + 1];
}

function contem(padrao, pedaco) {
  assert.ok(padrao.includes(pedaco), `o jest recebeu --testPathIgnorePatterns "${padrao}"; esperava que contivesse ${pedaco}`);
}
function naoContem(padrao, pedaco) {
  assert.ok(!padrao.includes(pedaco), `o jest recebeu --testPathIgnorePatterns "${padrao}"; ${pedaco} não podia estar lá`);
}

test('sem PRUMO_MOTOR_DIR (ausente): o jest ignora *.integration.test.ts e *.motor.test.ts', () => {
  const p = padraoDoJest({});
  contem(p, INTEGRACAO);
  contem(p, MOTOR);
});

test('com PRUMO_MOTOR_DIR vazia: vale como ausente e *.motor.test.ts também fica de fora', () => {
  const p = padraoDoJest({ PRUMO_MOTOR_DIR: '' });
  contem(p, INTEGRACAO);
  contem(p, MOTOR);
});

test('com PRUMO_MOTOR_DIR=/qualquer: o padrão não exclui *.motor.test.ts, só *.integration.test.ts', () => {
  const p = padraoDoJest({ PRUMO_MOTOR_DIR: '/qualquer' });
  contem(p, INTEGRACAO);
  naoContem(p, MOTOR);
});
