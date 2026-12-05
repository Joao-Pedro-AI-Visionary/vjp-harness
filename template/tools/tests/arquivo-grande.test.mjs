// arquivo-grande.js: limite de 1500 linhas por arquivo de código (R10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avaliar } from '../arquivo-grande.js';

const LIMITE = 1500;
const sem = new Set();

test('arquivo novo com 1501 linhas bloqueia', () => {
  const erros = avaliar({
    arquivos: [{ caminho: 'src/grande.ts', linhasHead: 1501, linhasBase: undefined }],
    limite: LIMITE,
    legado: sem,
  });
  assert.deepEqual(erros, ['BLOQUEADO src/grande.ts: 1501 linhas (limite 1500)']);
});

test('arquivo com exatamente 1500 linhas passa', () => {
  const erros = avaliar({
    arquivos: [{ caminho: 'src/limite.ts', linhasHead: 1500, linhasBase: undefined }],
    limite: LIMITE,
    legado: sem,
  });
  assert.deepEqual(erros, []);
});

test('legado com 2000 que vira 2001 bloqueia', () => {
  const erros = avaliar({
    arquivos: [{ caminho: 'src/velho.ts', linhasHead: 2001, linhasBase: 2000 }],
    limite: LIMITE,
    legado: new Set(['src/velho.ts']),
  });
  assert.deepEqual(erros, ['BLOQUEADO src/velho.ts: legado cresceu de 2000 para 2001 linhas']);
});

test('legado com 2000 que vira 1990 passa', () => {
  const erros = avaliar({
    arquivos: [{ caminho: 'src/velho.ts', linhasHead: 1990, linhasBase: 2000 }],
    limite: LIMITE,
    legado: new Set(['src/velho.ts']),
  });
  assert.deepEqual(erros, []);
});

test('extensão .md com 5000 linhas é ignorada', () => {
  const erros = avaliar({
    arquivos: [{ caminho: 'docs/guia.md', linhasHead: 5000, linhasBase: undefined }],
    limite: LIMITE,
    legado: sem,
  });
  assert.deepEqual(erros, []);
});

test('caminho node_modules/x.js é ignorado', () => {
  const erros = avaliar({
    arquivos: [{ caminho: 'node_modules/x.js', linhasHead: 5000, linhasBase: undefined }],
    limite: LIMITE,
    legado: sem,
  });
  assert.deepEqual(erros, []);
});
