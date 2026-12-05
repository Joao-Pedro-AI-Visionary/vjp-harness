#!/usr/bin/env node
'use strict';
// ---------------------------------------------------------------------------
// com-limite.js — roda um comando com limite de tempo (prepush v1.23.0)
//
//   node com-limite.js <minutos> <comando> [args...]
//
// Estourou: mata a ÁRVORE inteira do comando e sai com 124. Não iniciou: 127.
// Senão devolve o código do comando. Quem chama trata 124 como bloqueio.
//
// Por que em node: no Windows a cadeia de processos do Git Bash se quebra (um
// processo faz exec e o pai morre), e `taskkill /T` a partir do bash deixa jest e
// os workers órfãos — medido em 14/09/2026. Daqui o filho é nativo (node → cmd →
// node), a cadeia não se quebra e o taskkill /T alcança todos. No Linux, grupo de
// processos próprio e kill(-pgid).
// ---------------------------------------------------------------------------
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');

const [minArg, comando, ...args] = process.argv.slice(2);
const minutos = Number(minArg);
if (!comando || !Number.isFinite(minutos) || minutos <= 0) {
  process.stderr.write('uso: node com-limite.js <minutos> <comando> [args...]\n');
  process.exit(2);
}

const win = process.platform === 'win32';

// Windows: .exe roda direto (o node cita os argumentos pelas regras do Windows);
// só shim .cmd/.bat (npx, pnpm, npm) passa pelo cmd, e aí argumento com espaço ou
// caractere especial vai entre aspas.
function iniciarNoWindows() {
  let alvo = comando;
  if (!/\.(exe|cmd|bat)$/i.test(alvo)) {
    if (fs.existsSync(`${alvo}.exe`)) alvo = `${alvo}.exe`;
    else {
      const onde = spawnSync('where', [alvo], { encoding: 'utf8' });
      const achados = onde.status === 0 ? onde.stdout.split(/\r?\n/).filter(Boolean) : [];
      alvo = achados.find((a) => /\.exe$/i.test(a)) || achados.find((a) => /\.(cmd|bat)$/i.test(a)) || alvo;
    }
  }
  if (/\.exe$/i.test(alvo)) return spawn(alvo, args, { stdio: 'inherit', windowsHide: true });
  const citar = (a) => (/[\s&|<>^()%!"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
  return spawn([alvo, ...args].map(citar).join(' '), { stdio: 'inherit', shell: true, windowsHide: true });
}

const filho = win ? iniciarNoWindows() : spawn(comando, args, { stdio: 'inherit', detached: true });

let estourou = false;
function matarArvore() {
  if (!filho.pid) return;
  if (win) spawnSync('taskkill', ['/PID', String(filho.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try {
      process.kill(-filho.pid, 'SIGKILL');
    } catch {
      try {
        filho.kill('SIGKILL');
      } catch {
        /* já saiu */
      }
    }
  }
}

const relogio = setTimeout(() => {
  estourou = true;
  process.stderr.write(`\n✖ com-limite: passou de ${minutos} min — encerrando "${comando}" e todos os processos filhos\n`);
  matarArvore();
}, minutos * 60_000);

for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sinal, () => {
    matarArvore();
    process.exit(130);
  });
}
filho.on('error', (e) => {
  clearTimeout(relogio);
  process.stderr.write(`✖ com-limite: não consegui iniciar "${comando}": ${e.message}\n`);
  process.exit(127);
});
filho.on('exit', (codigo, sinal) => {
  clearTimeout(relogio);
  if (estourou) process.exit(124);
  process.exit(codigo ?? (sinal ? 128 : 1));
});
