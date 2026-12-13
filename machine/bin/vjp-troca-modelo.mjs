#!/usr/bin/env node
/**
 * troca-modelo — handoff barato quando a cota acaba.
 * Escreve um resumo curto em .bsd/handoff-<stamp>.md. A sessão NOVA lê só esse arquivo.
 * Nunca bloqueia /model na sessão atual (caro: re-cacheia o histórico).
 *
 * Uso:
 *   node vjp-troca-modelo.mjs --destino claude-haiku-5-5
 *   node vjp-troca-modelo.mjs --from-json <arquivo.json>
 * stdin JSON opcional: { objetivo, decisoes, arquivos, passoAtual, proximos, testesFalhando, destino }
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

export const SECTIONS = [
  'Objetivo',
  'Decisões',
  'Arquivos tocados',
  'Passo atual',
  'Próximos passos',
  'Testes falhando',
];

export function stamp(d = new Date()) {
  return d.toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

export function renderHandoff(input = {}) {
  const destino = input.destino || input.dest || 'modelo mais barato / outra CLI';
  const origem = input.origem || 'sessão atual';
  const lines = [
    `# Handoff — troca de modelo`,
    '',
    `Origem: ${origem}`,
    `Destino: ${destino}`,
    `Quando: ${input.quando || new Date().toISOString()}`,
    '',
    'A sessão nova deve ler **somente este arquivo** (e o working tree). Não cole o histórico.',
    '',
    `## Objetivo`,
    String(input.objetivo || input.goal || '(preencher)').trim(),
    '',
    `## Decisões`,
    formatList(input.decisoes || input.decisions),
    '',
    `## Arquivos tocados`,
    formatList(input.arquivos || input.files),
    '',
    `## Passo atual`,
    String(input.passoAtual || input.currentStep || '(preencher)').trim(),
    '',
    `## Próximos passos`,
    formatList(input.proximos || input.next),
    '',
    `## Testes falhando`,
    formatList(input.testesFalhando || input.failingTests),
    '',
  ];
  return lines.join('\n');
}

function formatList(v) {
  if (v == null || v === '') return '- (nenhum)';
  if (Array.isArray(v)) {
    const items = v.map((x) => String(x).trim()).filter(Boolean);
    return items.length ? items.map((x) => `- ${x}`).join('\n') : '- (nenhum)';
  }
  return String(v).trim();
}

export function writeHandoff(root, input = {}, { now } = {}) {
  const bsd = path.join(root, '.bsd');
  fs.mkdirSync(bsd, { recursive: true });
  const name = `handoff-${stamp(now)}.md`;
  const abs = path.join(bsd, name);
  const text = renderHandoff(input);
  fs.writeFileSync(abs, text.endsWith('\n') ? text : `${text}\n`);
  const latest = path.join(bsd, 'handoff.md');
  fs.writeFileSync(latest, fs.readFileSync(abs));
  return { abs, latest, text };
}

export function launchHint(destino) {
  const d = String(destino || '').toLowerCase();
  const file = '.bsd/handoff.md';
  if (d.includes('codex')) {
    return `Abra uma sessão NOVA do Codex e cole só: leia ${file} e continue o passo atual.`;
  }
  if (d.includes('claude') || d.includes('haiku') || d.includes('sonnet') || d.includes('opus')) {
    const model = /haiku/.test(d) ? 'claude-haiku-5-5' : /opus/.test(d) ? 'claude-opus-5-5' : 'claude-sonnet-5-5';
    return `Abra uma sessão NOVA: claude --model ${model}\nPrimeira mensagem: leia ${file} e continue o passo atual. Não use /continue da sessão antiga.`;
  }
  return `Abra uma sessão NOVA no destino escolhido. Primeira mensagem: leia ${file} e continue. Evite /model na sessão antiga (re-cacheia o histórico).`;
}

function gitTouched(cwd) {
  const r = spawnSync('git', ['status', '--porcelain'], { cwd, encoding: 'utf8' });
  if (r.status !== 0) return [];
  return String(r.stdout || '').split('\n').map((l) => l.slice(3).trim()).filter(Boolean);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const val = () => argv[++i];
    if (k === '--destino' || k === '--dest') out.destino = val();
    else if (k === '--origem') out.origem = val();
    else if (k === '--objetivo') out.objetivo = val();
    else if (k === '--passo') out.passoAtual = val();
    else if (k === '--from-json') out.fromJson = val();
    else if (k === '--root') out.root = val();
    else if (k === '--help' || k === '-h') out.help = true;
  }
  return out;
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log('uso: node vjp-troca-modelo.mjs [--destino <modelo|codex|claude>] [--objetivo "..."] [--passo "..."] [--from-json file] [--root dir]');
    return 0;
  }
  const root = path.resolve(args.root || process.cwd());
  let input = { destino: args.destino, origem: args.origem, objetivo: args.objetivo, passoAtual: args.passo };
  if (args.fromJson) {
    Object.assign(input, JSON.parse(fs.readFileSync(args.fromJson, 'utf8')));
  } else if (!process.stdin.isTTY) {
    try {
      const raw = fs.readFileSync(0, 'utf8').trim();
      if (raw.startsWith('{')) Object.assign(input, JSON.parse(raw));
    } catch { /* stdin vazio */ }
  }
  if (!input.arquivos && !input.files) input.arquivos = gitTouched(root);
  const { abs, latest } = writeHandoff(root, input);
  console.log(abs);
  console.log(latest);
  console.log(launchHint(input.destino));
  return 0;
}

if (process.argv[1] && /vjp-troca-modelo\.mjs$/.test(String(process.argv[1]).replace(/\\/g, '/'))) {
  process.exitCode = main();
}
