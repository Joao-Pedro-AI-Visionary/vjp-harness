/**
 * SessionStart do plugin vjp-harness: entrega as regras V-JP (regras/HARNESS.md) ao modelo.
 * Uso: node regras.mjs <parte> — o hooks.json chama as partes 1..PARTES.
 *
 * Por que em partes: o Claude Code entrega inline até 10.000 caracteres de additionalContext
 * por hook; acima disso grava em arquivo e o modelo só vê uma prévia (medido na 2.1.309).
 * As regras têm ~23 mil, então cada hook leva um pedaço de até MAX, cortado em título.
 *
 * Se a sentinela já chega por CLAUDE.md (instalação pelo sync-rules), devolve {} para não
 * pagar as regras duas vezes. VJP_PLUGIN_REGRAS=0 desliga; =1 força (teste).
 * stdout: um JSON. exit 0 sempre.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

export const SENTINELA = 'Sentinela V-JP v2';
export const PARTES = 4;
export const MAX = 9500;
const here = path.dirname(fileURLToPath(import.meta.url));

const ler = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

// Corta antes de um título (# ou ##) sem passar de max; parágrafo gigante sem título corta seco.
export function dividir(texto, max = MAX) {
  const blocos = texto.split(/(?=^#{1,2} )/m);
  const out = [];
  let atual = '';
  for (const b of blocos) {
    if (atual && (atual + b).length > max) { out.push(atual); atual = ''; }
    atual += b;
    while (atual.length > max) { out.push(atual.slice(0, max)); atual = atual.slice(max); }
  }
  if (atual) out.push(atual);
  return out;
}

// Lê o arquivo e os @imports dele (um nível basta para CLAUDE.md -> HARNESS.md).
function temSentinela(arquivo, home) {
  const texto = ler(arquivo);
  if (texto.includes(SENTINELA)) return true;
  for (const m of texto.matchAll(/^@(\S+)\s*$/gm)) {
    const alvo = m[1].startsWith('~/') ? path.join(home, m[1].slice(2)) : path.resolve(path.dirname(arquivo), m[1]);
    if (ler(alvo).includes(SENTINELA)) return true;
  }
  return false;
}

export function saida(parte, entrada, env = process.env) {
  if (env.VJP_PLUGIN_REGRAS === '0') return {};
  const home = env.USERPROFILE || env.HOME || os.homedir();
  const root = env.CLAUDE_PLUGIN_ROOT || path.resolve(here, '..');
  // O Claude Code carrega CLAUDE.md do cwd e de cada pasta acima dele, até a raiz.
  const candidatos = [path.join(home, '.claude', 'CLAUDE.md')];
  // VJP_REGRAS_TETO limita a subida (teste hermético; no Windows o tmp fica dentro da HOME real).
  const teto = env.VJP_REGRAS_TETO ? path.resolve(env.VJP_REGRAS_TETO) : null;
  for (let d = path.resolve(entrada.cwd || process.cwd()); ; d = path.dirname(d)) {
    candidatos.push(path.join(d, 'CLAUDE.md'), path.join(d, '.claude', 'CLAUDE.md'), path.join(d, 'CLAUDE.local.md'));
    if (path.dirname(d) === d || d === teto) break;
  }
  const jaCarregadas = candidatos.some((f) => temSentinela(f, home));
  if (jaCarregadas && env.VJP_PLUGIN_REGRAS !== '1') return {};
  const pedacos = dividir(ler(path.join(root, 'regras', 'HARNESS.md')));
  const texto = pedacos[parte - 1];
  if (!texto) return {};
  const cabeca = `<!-- Regras V-JP, parte ${parte}/${pedacos.length}: leia as partes na ordem do número. -->\n`;
  return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: cabeca + texto } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let out = {};
  try {
    let entrada = {};
    try { entrada = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { entrada = {}; }
    out = saida(Number(process.argv[2]) || 1, entrada);
  } catch { out = {}; }
  process.stdout.write(`${JSON.stringify(out)}\n`);
  process.exit(0);
}
