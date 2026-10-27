'use strict';
// node --test gate-pipefail.test.js — `grep -q` em pipe com pipefail não pode decidir o gate
//
// Erro reproduzido (gate de 14/09/2026, CoverPay-Backend): a prova de pré-existente rodou as
// suítes na base, mas `sem_cor log | grep -qE …` com `set -o pipefail` saiu 141 (o grep -q fecha
// o pipe na 1ª linha e o sed toma SIGPIPE) e o gate disse "não consegui rodar a base".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const GATE = path.join(__dirname, 'gate.sh');
const GIT_BASH = 'C:/Program Files/Git/usr/bin/bash.exe';
const BASH = process.platform === 'win32' && fs.existsSync(GIT_BASH) ? GIT_BASH : 'bash';
const bash = (script) => spawnSync(BASH, ['-c', script], { encoding: 'utf8', timeout: 60_000 });

function logGrande() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-pipefail-'));
  const arq = path.join(dir, 'integracao-base.log');
  // resultado de suíte logo no começo e muito texto depois: maior que o buffer do pipe
  const corpo = `PASS src/modules/indicacao/indicacao.integration.test.ts (14.352 s)\n${'  linha de log do jest sem importância\n'.repeat(150_000)}`;
  fs.writeFileSync(arq, corpo);
  return { dir, arq: arq.replace(/\\/g, '/') };
}
const SEM_COR = "sem_cor() { sed 's/\\x1b\\[[0-9;]*m//g' \"$1\"; }";

test('reproduz o erro antigo: grep -q em pipe com pipefail sai 141 mesmo achando a linha', () => {
  const { arq } = logGrande();
  const r = bash(`set -o pipefail; ${SEM_COR}; sem_cor '${arq}' | grep -qE '^[[:space:]]*(PASS|FAIL)[[:space:]]'; echo "rc=$?"`);
  assert.match(r.stdout, /rc=(141|1)\b/, `esperava falso negativo do padrão antigo, veio: ${r.stdout} ${r.stderr}`);
});

test('a checagem que está no gate.sh reconhece a base que rodou', () => {
  const { dir, arq } = logGrande();
  const linha = fs.readFileSync(GATE, 'utf8').split('\n').find((l) => l.includes('-base.log') && l.includes('grep -cE'));
  assert.ok(linha, 'gate.sh sem a checagem por contagem na prova da base');
  const script = [
    'set -uo pipefail',
    SEM_COR,
    `LOGDIR='${dir.replace(/\\/g, '/')}'; camada=integracao`,
    `f() {\n${linha}\n  return 0\n}`,
    'f; echo "rc=$?"',
  ].join('\n');
  assert.ok(fs.existsSync(arq));
  const r = bash(script);
  assert.match(r.stdout, /rc=0\b/, `a base que rodou foi tratada como não rodada: ${r.stdout} ${r.stderr}`);
});

test('base sem nenhuma suíte continua sendo "não rodou"', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-pipefail-vazio-'));
  fs.writeFileSync(path.join(dir, 'integracao-base.log'), 'Error: Cannot find module\n');
  const linha = fs.readFileSync(GATE, 'utf8').split('\n').find((l) => l.includes('-base.log') && l.includes('grep -cE'));
  const r = bash(['set -uo pipefail', SEM_COR, `LOGDIR='${dir.replace(/\\/g, '/')}'; camada=integracao`, `f() {\n${linha}\n  return 0\n}`, 'f; echo "rc=$?"'].join('\n'));
  assert.match(r.stdout, /rc=2\b/, r.stdout + r.stderr);
});

test('gate.sh não tem nenhum `| grep -q` (a mesma classe de erro)', () => {
  // pipe de verdade (`cmd | grep -q`), não o OU lógico (`|| grep -qs arquivo`, que lê arquivo e não tem pipe)
  const linhas = fs.readFileSync(GATE, 'utf8').split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /(^|[^|])\|\s*grep\s+-q/.test(l) && !/^\s*#/.test(l));
  assert.deepStrictEqual(linhas, []);
});
