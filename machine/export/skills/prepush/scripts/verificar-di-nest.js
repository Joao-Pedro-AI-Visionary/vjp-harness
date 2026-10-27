#!/usr/bin/env node
'use strict';
// ---------------------------------------------------------------------------
// verificar-di-nest.js — camada "sobe" do /prepush para repos NestJS (v1.22.0)
//
// Monta o grafo de injeção de dependências do Nest a partir do `dist`, sem abrir
// banco, Redis nem fila (`preview: true`). Pega o "Nest can't resolve
// dependencies", que passa em tsc, build e teste unitário e só aparece no boot.
// Foi o que derrubou a homol do CoverPay-Backend em 12/09/2026.
//
// Uso: node verificar-di-nest.js <raiz-do-repo>
// Procura dist/src/*app.module.js e dist/*app.module.js (AppModule, WorkerAppModule…).
// Mesma técnica do .github/scripts/verificar-di.js do CoverPay-Backend; o gate
// prefere o script do repo quando ele existe.
// Saída: "DI ok: <Modulo>" por módulo; "DI QUEBRADO: <erro>" e exit 1.
// ---------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');

const raiz = path.resolve(process.argv[2] || process.cwd());
let NestFactory;
try {
  ({ NestFactory } = require(require.resolve('@nestjs/core', { paths: [raiz] })));
} catch {
  console.error('DI QUEBRADO: @nestjs/core não encontrado em node_modules (rode a instalação de dependências)');
  process.exit(1);
}

const candidatos = [];
for (const dir of ['dist/src', 'dist']) {
  const abs = path.join(raiz, dir);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs)) {
    if (/(^|-)app\.module\.js$/.test(f)) candidatos.push(path.join(abs, f));
  }
  if (candidatos.length) break;
}
if (candidatos.length === 0) {
  console.error('DI QUEBRADO: nenhum dist/**/app.module.js — o build não gerou o módulo raiz');
  process.exit(1);
}

(async () => {
  for (const arquivo of candidatos) {
    const exportado = require(arquivo);
    const nomes = Object.keys(exportado).filter((k) => /Module$/.test(k) && typeof exportado[k] === 'function');
    if (nomes.length === 0) {
      console.error(`DI QUEBRADO: ${path.relative(raiz, arquivo)} não exporta nenhum *Module`);
      process.exit(1);
    }
    for (const nome of nomes) {
      try {
        const app = await NestFactory.create(exportado[nome], { preview: true, abortOnError: false, logger: false });
        await app.close();
        console.log(`DI ok: ${nome}`);
      } catch (erro) {
        console.error(`DI QUEBRADO: ${nome}: ${String(erro && erro.message).split('\n')[0]}`);
        process.exit(1);
      }
    }
  }
  process.exit(0);
})();
