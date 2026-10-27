#!/usr/bin/env node
'use strict';
// ---------------------------------------------------------------------------
// falha-de-ambiente.js — a suíte falhou por falta de ambiente, não por código?
//
//   node falha-de-ambiente.js <log>
//   exit 0 + motivo no stdout: falha de ambiente (o gate BLOQUEIA como ambiente)
//   exit 1: nenhuma assinatura de ambiente (segue a análise normal de suíte vermelha)
//
// Por que existe: em 14/09/2026, 114 suítes de integração do CoverPay-Backend
// falharam com "Could not find a working container runtime strategy" — o
// Testcontainers do Node do Windows não enxergava o Docker do WSL. A prova de
// pré-existente rodaria as mesmas suítes na base, falharia igual e marcaria tudo
// como "pré-existente": integração verde sem ter testado nada. Ambiente nunca é
// pré-existente nem verde.
// ---------------------------------------------------------------------------
const fs = require('fs');

const ASSINATURAS = [
  [/Could not find a working container runtime strategy/i, 'Testcontainers sem runtime de container (Docker inacessível)'],
  [/Cannot connect to the Docker daemon/i, 'Docker daemon inacessível'],
  [/connect ENOENT \/\/\.\/pipe\/docker_engine/i, 'Docker Desktop ausente (pipe docker_engine)'],
  [/connect ENOENT \/var\/run\/docker\.sock/i, 'socket do Docker ausente'],
  [/connect EACCES \/var\/run\/docker\.sock/i, 'sem permissão no socket do Docker'],
  [/DOCKER_HOST[^\n]*(ECONNREFUSED|ETIMEDOUT|ENOTFOUND)|(ECONNREFUSED|ETIMEDOUT)[^\n]*:(2375|2376)\b/i, 'DOCKER_HOST configurado e sem resposta'],
  [/Error response from daemon: [^\n]*(no space left on device|pull access denied|toomanyrequests)/i, 'Docker sem espaço ou sem conseguir baixar a imagem'],
];

function falhaDeAmbiente(texto) {
  const limpo = String(texto || '').replace(/\x1b\[[0-9;]*m/g, '');
  for (const [re, motivo] of ASSINATURAS) {
    const m = limpo.match(re);
    if (m) return { motivo, trecho: m[0].slice(0, 160), ocorrencias: limpo.split(re).length - 1 };
  }
  return null;
}

if (require.main === module) {
  const arq = process.argv[2];
  if (!arq || !fs.existsSync(arq)) {
    process.stderr.write('uso: node falha-de-ambiente.js <log>\n');
    process.exit(2);
  }
  const r = falhaDeAmbiente(fs.readFileSync(arq, 'utf8'));
  if (r) {
    process.stdout.write(`${r.motivo} — "${r.trecho}" (${r.ocorrencias}x)\n`);
    process.exit(0);
  }
  process.exit(1);
}

module.exports = { falhaDeAmbiente };
