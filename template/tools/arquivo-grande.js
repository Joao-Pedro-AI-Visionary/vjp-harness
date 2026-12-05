#!/usr/bin/env node
/**
 * arquivo-grande.js: barra arquivo de código novo ou alterado acima do limite (R10).
 * Uso: node arquivo-grande.js [--base <ref>] [--limite <n>] [--legado <arquivo>]
 * Padrões: base = origin/main, limite = 1500, legado = .harness/arquivo-grande-legado.txt
 * Arquivo legado (um caminho por linha) já acima do limite pode existir, mas não pode crescer.
 * Módulo ESM (o pacote de ferramentas é "type": "module"): exporta avaliar e deveConferir.
 * Saída: 0 ok · 1 BLOQUEADO · 2 erro de uso. — João Pedro (V-JP)
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';

const EXTENSOES = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.go', '.rs', '.java', '.cs',
  '.html', '.css', '.scss', '.vue', '.svelte', '.sql', '.sh', '.ps1',
]);
const DIRS_IGNORADOS = /(^|\/)(node_modules|dist|build|vendor)\//;

// Só código conta: extensão de código, fora de pastas de saída/dependência, sem .min. nem lockfile.
export function deveConferir(caminho) {
  const c = caminho.replace(/\\/g, '/');
  if (DIRS_IGNORADOS.test(c)) return false;
  if (c.includes('.min.')) return false;
  if (c.endsWith('.lock') || c.endsWith('-lock.json')) return false;
  return EXTENSOES.has(path.posix.extname(c).toLowerCase());
}

// Função pura: arquivos = [{caminho, linhasHead, linhasBase}] (linhasBase undefined = não existia na base).
// Devolve a lista de mensagens BLOQUEADO; vazia = passou.
export function avaliar({ arquivos, limite, legado }) {
  const erros = [];
  for (const arq of arquivos) {
    if (!deveConferir(arq.caminho)) continue;
    const noLegado = legado.has(arq.caminho.replace(/\\/g, '/'));
    const acima = arq.linhasHead > limite;
    if (noLegado && arq.linhasBase !== undefined) {
      if (acima && arq.linhasHead > arq.linhasBase) {
        erros.push(`BLOQUEADO ${arq.caminho}: legado cresceu de ${arq.linhasBase} para ${arq.linhasHead} linhas`);
      }
      continue;
    }
    if (acima) {
      erros.push(`BLOQUEADO ${arq.caminho}: ${arq.linhasHead} linhas (limite ${limite})`);
    }
  }
  return erros;
}

function contarLinhas(texto) {
  if (texto === '') return 0;
  const partes = texto.split('\n');
  return texto.endsWith('\n') ? partes.length - 1 : partes.length;
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

function lerLegado(arquivo) {
  if (!fs.existsSync(arquivo)) return new Set();
  return new Set(
    fs.readFileSync(arquivo, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/\\/g, '/'))
      .filter((l) => l && !l.startsWith('#')),
  );
}

function parseArgs(argv) {
  const opts = { base: 'origin/main', limite: 1500, legado: '.harness/arquivo-grande-legado.txt' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const valor = () => {
      if (argv[i + 1] === undefined) throw new Error(`falta valor para ${a}`);
      return argv[++i];
    };
    if (a === '--base') opts.base = valor();
    else if (a === '--limite') {
      opts.limite = Number(valor());
      if (!Number.isInteger(opts.limite) || opts.limite <= 0) throw new Error('--limite deve ser inteiro positivo');
    } else if (a === '--legado') opts.legado = valor();
    else throw new Error(`argumento desconhecido: ${a}`);
  }
  return opts;
}

function main(argv) {
  const opts = parseArgs(argv);
  const alterados = git(['diff', '--name-only', '--diff-filter=AM', `${opts.base}...HEAD`])
    .split('\n').map((l) => l.trim()).filter(Boolean);
  const conferidos = alterados.filter(deveConferir);
  const arquivos = conferidos.map((caminho) => {
    const linhasHead = contarLinhas(git(['show', `HEAD:${caminho}`]));
    let linhasBase;
    try {
      linhasBase = contarLinhas(git(['show', `${opts.base}:${caminho}`]));
    } catch {
      linhasBase = undefined;
    }
    return { caminho, linhasHead, linhasBase };
  });
  const erros = avaliar({ arquivos, limite: opts.limite, legado: lerLegado(opts.legado) });
  if (erros.length) {
    for (const e of erros) console.error(e);
    return 1;
  }
  console.log(`OK arquivo-grande: ${conferidos.length} arquivos conferidos`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`arquivo-grande: ${err.message}`);
    process.exitCode = 2;
  }
}
