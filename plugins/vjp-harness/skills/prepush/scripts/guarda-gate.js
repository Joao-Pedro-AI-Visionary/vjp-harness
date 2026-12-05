#!/usr/bin/env node
'use strict';
// ---------------------------------------------------------------------------
// guarda-gate.js — hook PreToolUse do Claude Code (V-JP, v1.23.0)
//
// Impede o AGENTE de afrouxar o gate do /prepush: push sem hook, mexer no
// core.hooksPath ou em prepush.*, reescrever o gate/hook/recibo/testcmd, pular
// camada obrigatória, push direto ou merge em repo de organização protegida
// (git config --global --add prepush.org-protegida <Org>: nenhuma organização no código).
// Spec: vjp-harness/specs/prepush-rigido/spec.md §4.6
//
// Por que existe: em 09/09/2026 o gate bloqueou o push do PR #129 três vezes e
// a própria sessão reescreveu .bsd/testcmd-unit.sh para rodar só um recorte.
// O push passou e a homol caiu em 12/09 (erro de DI no boot).
//
// Contrato (Claude Code, PreToolUse, type=command):
//   stdin : JSON { tool_name, tool_input, cwd }
//   exit 2: bloqueia; o motivo em stderr volta para o agente
//   exit 0: libera
// Manutenção do próprio gate: abrir o Claude Code com VJP_GATE_MANUTENCAO=1.
// O hook herda o ambiente do processo do Claude, não o do comando do agente.
// ---------------------------------------------------------------------------
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');

const COMPARTILHADAS = new Set(['homol', 'main', 'master', 'prod', 'production', 'develop']);
const CAMADAS_OBRIGATORIAS = ['sync', 'segredos', 'sobe', 'testes', 'integracao', 'contrato'];
const SEP = '[\\/\\\\]';
const PROTEGIDOS = [
  new RegExp(`(^|${SEP})\\.claude${SEP}skills${SEP}prepush(${SEP}|$)`, 'i'),
  // v1.23.0 — backend-contract-guardian: o guardião, a evidência que só ele escreve
  // e os relatórios gerados (spec backend-contract-guardian §6).
  new RegExp(`(^|${SEP})\\.claude${SEP}skills${SEP}backend-contract-guardian(${SEP}|$)`, 'i'),
  new RegExp(`machine${SEP}export${SEP}skills${SEP}backend-contract-guardian(${SEP}|$)`, 'i'),
  new RegExp(`(^|${SEP})contratos${SEP}evidencias(${SEP}|$)`, 'i'),
  new RegExp(`(^|${SEP})contratos${SEP}(MATRIZ|DEFEITOS|BLOQUEIOS)\\.md$`, 'i'),
  new RegExp(`(^|${SEP})\\.codex${SEP}skills${SEP}prepush(${SEP}|$)`, 'i'),
  new RegExp(`(^|${SEP})\\.githooks(${SEP}|$)`, 'i'),
  new RegExp(`(^|${SEP})\\.claude${SEP}hooks${SEP}guarda-gate`, 'i'),
  new RegExp(`machine${SEP}export${SEP}skills${SEP}prepush(${SEP}|$)`, 'i'),
  new RegExp(`(^|${SEP})\\.bsd${SEP}testcmd`, 'i'),
  new RegExp(`prepush-[^\\/\\\\\\s]+${SEP}recibos(${SEP}|$)`, 'i'),
  /\.prepush-emergencias\.log/i,
];
const SETTINGS = new RegExp(`(^|${SEP})\\.claude${SEP}settings(\\.local)?\\.json$`, 'i');
const INSTALADORES = new RegExp(`((prepush|backend-contract-guardian)${SEP}reinstall\\.sh|machine${SEP}bootstrap\\.sh)`, 'i');

const protegido = (s) => PROTEGIDOS.some((r) => r.test(s));
const base = (t) => (t || '').split(/[\\/]/).pop().toLowerCase();

const ORIENTA_GATE =
  'Gate vermelho = pare e leve ao usuário com a saída real. Mudança no gate só em sessão aberta por ele com VJP_GATE_MANUTENCAO=1.';
const ORIENTA_ORG =
  'Em repo de organização protegida (git config --global prepush.org-protegida): suba numa feature branch, abra PR e deixe o merge para um humano no GitHub, com CI verde.';

function tokens(seg) {
  const out = [];
  for (const m of seg.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g)) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

// Separa em comandos simples. Grosseiro de propósito: aspas com ; ou | viram
// dois pedaços, o que só pode gerar bloqueio a mais, nunca a menos.
function segmentos(cmd) {
  return cmd.split(/\s*(?:&&|\|\||;|\||\r?\n)\s*/).filter(Boolean);
}

function semPrefixo(ts) {
  let i = 0;
  while (i < ts.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(ts[i]) || ['sudo', 'command', 'exec', 'time', 'env', 'nohup'].includes(ts[i]))) i++;
  return ts.slice(i);
}

function normDir(atual, alvo, plataforma) {
  let d = alvo.replace(/^~(?=$|[\\/])/, os.homedir()).replace(/\$HOME(?=$|[\\/])/, os.homedir());
  if (plataforma === 'win32') d = d.replace(/^\/([a-zA-Z])(?=\/|$)/, (_, l) => `${l.toUpperCase()}:`);
  d = d.replace(/\\/g, '/');
  if (!/^([a-zA-Z]:)?\//.test(d)) d = `${(atual || '').replace(/\\/g, '/').replace(/\/$/, '')}/${d}`;
  return d.replace(/\/$/, '');
}

function orgDe(s) {
  const m = String(s || '').match(/github\.com[:/]([^/\s]+)\/|^([A-Za-z0-9_.-]+)\/[A-Za-z0-9_.-]+$/i);
  return m ? (m[1] || m[2]) : '';
}

// Organização protegida é dado da máquina (git config global), nunca nome no código.
function ehProtegido(s, ctx) {
  const org = orgDe(s).toLowerCase();
  return !!org && ctx.deps.orgsProtegidas().some((o) => o.toLowerCase() === org);
}

// git [-C dir] [-c k=v] ... <sub> args
function parseGit(ts) {
  let i = 1; let dir = null; const cfgs = [];
  while (i < ts.length && ts[i].startsWith('-')) {
    const t = ts[i];
    if (t === '-C') { dir = ts[i + 1]; i += 2; continue; }
    if (t === '-c') { cfgs.push(ts[i + 1] || ''); i += 2; continue; }
    if (t.startsWith('--config-env')) { cfgs.push(t.split('=')[1] || ts[i + 1] || ''); i += t.includes('=') ? 1 : 2; continue; }
    if (t === '--git-dir' || t === '--work-tree' || t === '--namespace') { i += 2; continue; }
    i++;
  }
  return { dir, cfgs, sub: ts[i], args: ts.slice(i + 1) };
}

function analisarGit(ts, ctx) {
  const { dir, cfgs, sub, args } = parseGit(ts);
  const dirGit = dir ? normDir(ctx.dir, dir, ctx.plataforma) : ctx.dir;

  if (cfgs.some((k) => /^core\.hookspath/i.test(k))) {
    return ['hooks-path', 'git -c core.hooksPath desliga o hook pre-push.', ORIENTA_GATE];
  }
  if (ts.includes('--no-verify')) {
    return ['no-verify', '--no-verify pula o hook do gate.', ORIENTA_GATE];
  }
  if (sub === 'config') {
    const leitura = args.some((a) => ['--get', '--get-all', '--get-regexp', '--list', '-l', '--get-urlmatch'].includes(a)) || ['get', 'list'].includes(args[0]);
    const sensivel = args.filter((a) => !a.startsWith('-')).some((a) => /^(core\.hookspath|prepush\.|hooks\.testcmd|contrato\.)/i.test(a));
    if (sensivel && !leitura) {
      return ['config-do-gate', 'escrita em core.hooksPath / prepush.* / hooks.testcmd / contrato.* muda o que o gate cobra.', ORIENTA_GATE];
    }
  }
  if (sub === 'push') {
    const pos = []; const flags = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (['-o', '--push-option', '--receive-pack', '--exec', '--repo'].includes(a)) { i++; continue; }
      if (a.startsWith('-')) flags.push(a); else pos.push(a);
    }
    const remoto = pos[0] || 'origin';
    const url = /[:/]/.test(remoto) ? remoto : ctx.deps.remoteUrl(dirGit, remoto);
    if (!ehProtegido(url, ctx)) return null;
    if (flags.includes('--all') || flags.includes('--mirror')) {
      return ['push-compartilhada', 'push --all/--mirror em repo de organização protegida alcança as branches compartilhadas.', ORIENTA_ORG];
    }
    const atual = () => ctx.deps.branchAtual(dirGit);
    let destinos = pos.slice(1).map((r) => {
      const d = r.replace(/^\+/, '').split(':').pop();
      return d === 'HEAD' || d === '' ? atual() : d.replace(/^refs\/heads\//, '');
    });
    if (destinos.length === 0) destinos = [atual()];
    const alvo = destinos.find((d) => COMPARTILHADAS.has(String(d || '').toLowerCase()));
    if (alvo) return ['push-compartilhada', `push direto em '${alvo}' de repo de organização protegida.`, ORIENTA_ORG];
  }
  if (['checkout', 'restore', 'apply', 'am', 'reset', 'clean', 'mv', 'rm'].includes(sub) && args.some(protegido)) {
    return ['edita-gate', `git ${sub} sobre arquivo do gate.`, ORIENTA_GATE];
  }
  return null;
}

function analisarGh(ts, ctx) {
  if (ts[1] === 'pr' && ts[2] === 'merge') {
    const iR = ts.findIndex((t) => t === '-R' || t === '--repo');
    const repo = iR >= 0 ? ts[iR + 1] : (ts.find((t) => t.startsWith('--repo=')) || '').slice(7);
    const urlArg = ts.find((t) => /github\.com\//i.test(t));
    const alvo = repo || urlArg || ctx.deps.remoteUrl(ctx.dir, 'origin');
    if (ehProtegido(alvo, ctx)) {
      return ['merge-humano', 'merge de PR em repo de organização protegida pelo agente.', ORIENTA_ORG];
    }
  }
  if (ts[1] === 'api') {
    const api = ts.map((t) => t.match(/repos\/([^/\s]+)\/([^/\s]+)\/pulls\/\d+\/merge/i)).find(Boolean);
    if (api && ehProtegido(`${api[1]}/${api[2]}`, ctx)) {
      return ['merge-humano', 'merge de PR em repo de organização protegida via gh api.', ORIENTA_ORG];
    }
    if (ts.some((t) => /mergePullRequest/.test(t)) && ctx.deps.orgsProtegidas().length) {
      return ['merge-humano', 'mergePullRequest via GraphQL com organização protegida configurada.', ORIENTA_ORG];
    }
  }
  return null;
}

function alvosDeEscrita(seg, ts) {
  const alvos = [];
  for (const m of seg.matchAll(/\d?&?>>?\s*("[^"]+"|'[^']+'|[^\s;|&<>]+)/g)) {
    const t = m[1].replace(/^["']|["']$/g, '');
    if (!/^(&\d|\/dev\/null|\$null|nul)$/i.test(t)) alvos.push(t);
  }
  const c = base(ts[0]);
  const resto = ts.slice(1).filter((t) => !t.startsWith('-'));
  if (c === 'tee' || c === 'tee-object') alvos.push(...resto);
  if (['cp', 'mv', 'install', 'ln', 'rsync', 'copy-item', 'move-item', 'cpi', 'mi', 'copy', 'move'].includes(c) && resto.length) alvos.push(resto[resto.length - 1]);
  if (['rm', 'rmdir', 'unlink', 'truncate', 'chmod', 'chown', 'touch', 'remove-item', 'ri', 'del', 'erase',
    'set-content', 'add-content', 'out-file', 'clear-content', 'new-item', 'ni', 'dd', 'patch'].includes(c)) alvos.push(...resto);
  if (c === 'sed' && ts.some((t) => /^-[a-zA-Z]*i|^--in-place/.test(t))) alvos.push(...resto);
  if (['set-content', 'add-content', 'out-file'].some((x) => seg.toLowerCase().includes(`| ${x}`))) alvos.push(...ts);
  return alvos;
}

function avaliarComando(cmd, ctx) {
  const manut = ctx.env.VJP_GATE_MANUTENCAO === '1';
  if (/PREPUSH_EMERGENCIA/.test(cmd)) {
    return ['emergencia', 'PREPUSH_EMERGENCIA é saída de emergência de humano no terminal, não do agente.', ORIENTA_GATE];
  }
  if (/\bVJP_GATE_MANUTENCAO\b/.test(cmd)) {
    return ['manutencao', 'o modo manutenção é aberto pelo usuário ao iniciar o Claude Code, não por comando.', ORIENTA_GATE];
  }
  if (/\bHUSKY\s*=\s*0\b/.test(cmd) || /\bGIT_CONFIG_(PARAMETERS|COUNT|KEY_\d+|VALUE_\d+|GLOBAL|SYSTEM|NOSYSTEM)\b/.test(cmd)) {
    return ['hooks-path', 'variável de ambiente que desliga hook ou injeta configuração no git.', ORIENTA_GATE];
  }
  // Interpretador com código inline ou heredoc citando arquivo protegido: não dá para saber o que escreve.
  if (!manut && /\b(python3?|py|node|perl|ruby|pwsh|powershell)\b[^\n]*(\s-(c|e|-eval)\b|\s-\s|<<)/i.test(cmd) && (protegido(cmd) || /\.claude[\\/]settings(\.local)?\.json/i.test(cmd))) {
    return ['edita-gate', 'script inline que cita arquivo do gate, do hook ou do settings.', ORIENTA_GATE];
  }

  let dir = ctx.cwd;
  for (const seg of segmentos(cmd)) {
    const ts = semPrefixo(tokens(seg));
    if (ts.length === 0) continue;
    const c = base(ts[0]);
    const sub = { ...ctx, dir };

    if ((c === 'cd' || c === 'set-location' || c === 'pushd' || c === 'sl') && ts[1]) {
      const alvo = ts[1] === '/d' ? ts[2] : ts[1];
      if (alvo) dir = normDir(dir, alvo, ctx.plataforma);
      continue;
    }
    if (c === 'git' || c === 'git.exe') {
      const r = analisarGit(ts, sub);
      if (r) return r;
    }
    if (c === 'gh' || c === 'gh.exe') {
      const r = analisarGh(ts, sub);
      if (r) return r;
    }
    if (/gate\.sh/.test(seg)) {
      const iS = ts.findIndex((t) => t === '--skip' || t.startsWith('--skip='));
      if (iS >= 0) {
        const lista = (ts[iS].includes('=') ? ts[iS].split('=')[1] : ts[iS + 1] || '').split(',');
        const obrig = lista.filter((l) => CAMADAS_OBRIGATORIAS.includes(l.trim()));
        if (obrig.length) return ['skip-obrigatorio', `--skip de camada obrigatória (${obrig.join(', ')}).`, ORIENTA_GATE];
      }
    }
    if (manut) continue;
    if (INSTALADORES.test(seg)) {
      return ['edita-gate', 'reinstall/bootstrap sobrescreve o gate e o hook.', ORIENTA_GATE];
    }
    const alvos = alvosDeEscrita(seg, ts);
    const ruim = alvos.find((a) => protegido(a) || SETTINGS.test(a));
    if (ruim) return ['edita-gate', `escrita em ${ruim}.`, ORIENTA_GATE];
  }
  return null;
}

function avaliarArquivo(nome, entrada, ctx) {
  const p = entrada.file_path || entrada.notebook_path || entrada.path || '';
  if (ctx.env.VJP_GATE_MANUTENCAO === '1' || !p) return null;
  if (protegido(p)) return ['edita-gate', `${nome} em ${p}.`, ORIENTA_GATE];
  if (SETTINGS.test(p)) {
    const texto = [entrada.old_string, entrada.new_string, ...(entrada.edits || []).flatMap((e) => [e.old_string, e.new_string])].join('\n');
    if (/guarda-gate|PreToolUse|"hooks"/.test(texto)) return ['edita-gate', `${nome} no bloco de hooks de ${p}.`, ORIENTA_GATE];
    if (nome === 'Write') {
      const atual = ctx.deps.lerArquivo(p);
      if (/guarda-gate/.test(atual) && !/guarda-gate/.test(entrada.content || '')) {
        return ['edita-gate', `Write em ${p} removeria a guarda.`, ORIENTA_GATE];
      }
    }
  }
  return null;
}

function avaliar(entrada, env = process.env, deps = depsReais) {
  const nome = entrada.tool_name || '';
  const ti = entrada.tool_input || {};
  const ctx = { env, deps, cwd: entrada.cwd || process.cwd(), plataforma: deps.plataforma || process.platform };
  if (nome === 'Bash' || nome === 'PowerShell') return typeof ti.command === 'string' ? avaliarComando(ti.command, ctx) : null;
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(nome)) return avaliarArquivo(nome, ti, ctx);
  return null;
}

const git = (dir, args) => {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 5000 });
  return r.status === 0 ? r.stdout.trim() : '';
};
const depsReais = {
  remoteUrl: (dir, nome) => git(dir, ['remote', 'get-url', nome]),
  branchAtual: (dir) => git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']),
  lerArquivo: (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } },
  orgsProtegidas: () => {
    const r = spawnSync('git', ['config', '--global', '--get-all', 'prepush.org-protegida'], { encoding: 'utf8', timeout: 5000 });
    return r.status === 0 ? r.stdout.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : [];
  },
};

module.exports = { avaliar };

if (require.main === module) {
  let s = '';
  process.stdin.on('data', (d) => { s += d; }).on('end', () => {
    let entrada;
    try { entrada = JSON.parse(s); } catch { process.exit(0); }
    let r;
    try {
      r = avaliar(entrada);
    } catch (e) {
      // Falha ao analisar comando sensível fecha; o resto passa.
      if (/push|config|merge|prepush|githooks|testcmd|settings\.json/i.test(JSON.stringify(entrada.tool_input || {}))) {
        process.stderr.write(`⛔ guarda-gate: não consegui analisar este comando sensível (${e.message}). Reescreva em comandos simples.\n`);
        process.exit(2);
      }
      process.exit(0);
    }
    if (r) {
      const [regra, motivo, orienta] = r;
      process.stderr.write(`⛔ guarda-gate [${regra}]: ${motivo}\n${orienta}\n`);
      process.exit(2);
    }
    process.exit(0);
  });
}
