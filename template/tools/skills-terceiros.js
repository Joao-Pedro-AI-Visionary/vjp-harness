#!/usr/bin/env node
/**
 * skills-terceiros.js — V-JP Harness: instala skills de terceiros direto da fonte original, no commit
 * fixado em template/config/skills-terceiros.json (sem copiar o código delas para este repo).
 * Node >= 18, zero dependência; precisa de git no PATH.
 *
 * Destinos: ~/.claude/skills/<skill> (se ~/.claude existe) e ~/.agents/skills/<skill> (se alguma CLI que
 * lê essa pasta existe: Codex, opencode, mimo, kilo, qwen). Cada skill instalada ganha .vjp-terceiros.json
 * com repo e commit; pasta sem esse marcador é da pessoa e nunca é sobrescrita (vira aviso).
 * "troca": pares [de, para] aplicados nos .md; "{DIR}" vira o caminho absoluto do destino, que é o que
 * a skill instalada fora de plugin precisa (ex.: ui-ux-pro-max chama scripts/search.py).
 *
 * Opções: --check (sai 1 se faltar, estiver em outra versão ou foi pulada) · --home <d> · --config <arq>
 *         --cache <d> (clones; padrão ~/.cache/vjp-harness/terceiros) · --quiet
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MARCADOR = '.vjp-terceiros.json';
const LEEM_AGENTS = ['.codex', '.config/opencode', '.config/mimocode', '.config/kilo', '.qwen'];
const git = (cwd, args, opts = {}) => execFileSync('git', args, { cwd, maxBuffer: 1 << 28, ...opts });

// Arquivos de <caminho> no <commit> do repositório git em <gitDir>: [{ rel, conteudo, exec }].
export function lerSkill(gitDir, commit, caminho) {
  const saida = git(gitDir, ['ls-tree', '-r', '-z', `${commit}:${caminho}`]).toString();
  return saida.split('\0').filter(Boolean).map((linha) => {
    const [meta, rel] = linha.split('\t');
    const [modo, tipo, hash] = meta.split(' ');
    if (modo === '120000') throw new Error(`${caminho}/${rel} é link simbólico no upstream: fixe outro commit ou copie à mão`);
    if (tipo !== 'blob') throw new Error(`${caminho}/${rel}: tipo ${tipo} não suportado (submódulo?)`);
    return { rel, conteudo: git(gitDir, ['cat-file', 'blob', hash]), exec: modo === '100755' };
  });
}

// Cache por repo com só o commit fixado: uma busca rasa (--depth 1), sem histórico nem
// busca preguiçosa de arquivo por arquivo.
function clonar(fonte, cacheDir) {
  const dir = path.join(cacheDir, crypto.createHash('sha1').update(fonte.repo).digest('hex').slice(0, 12));
  if (!fs.existsSync(path.join(dir, 'HEAD'))) {
    fs.mkdirSync(dir, { recursive: true });
    git(dir, ['init', '-q', '--bare']);
    git(dir, ['config', 'gc.auto', '0']);
  }
  try { git(dir, ['cat-file', '-e', `${fonte.commit}^{commit}`], { stdio: 'ignore' }); } catch {
    git(dir, ['-c', 'protocol.version=2', 'fetch', '-q', '--depth', '1', fonte.repo, fonte.commit], { stdio: ['ignore', 'ignore', 'pipe'] });
  }
  return dir;
}

export function planTerceiros(home, fontes, { cacheDir, mantidas = [] }) {
  const raizes = [];
  if (fs.existsSync(path.join(home, '.claude'))) raizes.push(path.join(home, '.claude', 'skills'));
  if (LEEM_AGENTS.some((d) => fs.existsSync(path.join(home, d)))) raizes.push(path.join(home, '.agents', 'skills'));
  const ops = [];
  for (const fonte of fontes) {
    if (!/^[0-9a-f]{40}$/.test(fonte.commit || '')) throw new Error(`${fonte.repo}: commit precisa ser hash completo`);
    let gitDir = null;
    for (const [nome, caminho] of Object.entries(fonte.skills)) {
      for (const raiz of raizes) {
        const destino = path.join(raiz, nome);
        ops.push({
          nome, destino, repo: fonte.repo, commit: fonte.commit,
          arquivos: () => { gitDir ??= clonar(fonte, cacheDir); return lerSkill(gitDir, fonte.commit, caminho); },
          troca: fonte.troca || [],
          mantida: mantidas.includes(nome),
        });
      }
    }
  }
  return ops;
}

function marcador(destino) {
  try { return JSON.parse(fs.readFileSync(path.join(destino, MARCADOR), 'utf8')); } catch { return null; }
}

// Estado de cada op: 'ok' (commit certo), 'faltando', 'velha' (outro commit), 'da-pessoa' (sem marcador)
// ou 'mantida' (sem marcador, mas listada em mantidasForaDoInstalador: existe fora do instalador e não é tocada).
export function estado(op) {
  if (!fs.existsSync(op.destino)) return 'faltando';
  const m = marcador(op.destino);
  if (!m) return op.mantida ? 'mantida' : 'da-pessoa';
  return m.commit === op.commit && m.repo === op.repo ? 'ok' : 'velha';
}

export function aplicar(ops, { quiet = false } = {}) {
  const pulados = [];
  for (const op of ops) {
    const st = estado(op);
    if (st === 'ok' || st === 'mantida') continue;
    if (st === 'da-pessoa') { pulados.push(op); console.error(`⚠ pula    ${op.nome} → ${op.destino}: pasta existente sem ${MARCADOR} (não é do harness)`); continue; }
    const arquivos = op.arquivos();
    const dirDest = op.destino.replace(/\\/g, '/');
    const tmpDir = `${op.destino}.vjp-novo`;
    fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const a of arquivos) {
      const alvo = path.join(tmpDir, a.rel);
      fs.mkdirSync(path.dirname(alvo), { recursive: true });
      let conteudo = a.conteudo;
      if (a.rel.endsWith('.md') && op.troca.length) {
        let texto = conteudo.toString('utf8');
        for (const [de, para] of op.troca) texto = texto.split(de).join(para.split('{DIR}').join(dirDest));
        conteudo = Buffer.from(texto, 'utf8');
      }
      fs.writeFileSync(alvo, conteudo, { mode: a.exec ? 0o755 : 0o644 });
    }
    fs.writeFileSync(path.join(tmpDir, MARCADOR), `${JSON.stringify({ repo: op.repo, commit: op.commit }, null, 2)}\n`);
    // Troca inteira: arquivo que saiu do upstream não sobra na pasta instalada.
    fs.rmSync(op.destino, { recursive: true, force: true });
    fs.renameSync(tmpDir, op.destino);
    if (!quiet) console.log(`${st === 'faltando' ? 'instala ' : 'atualiza'} ${op.nome} @ ${op.commit.slice(0, 7)} → ${op.destino}`);
  }
  return pulados;
}

export function main(argv = process.argv.slice(2)) {
  const opt = { check: false, quiet: false, home: os.homedir(), config: path.join(__dirname, '..', 'config', 'skills-terceiros.json'), cache: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--check') opt.check = true;
    else if (k === '--quiet') opt.quiet = true;
    else if (k === '--home') opt.home = path.resolve(argv[++i]);
    else if (k === '--config') opt.config = path.resolve(argv[++i]);
    else if (k === '--cache') opt.cache = path.resolve(argv[++i]);
    else { console.error(`opção desconhecida: ${k}`); return 2; }
  }
  const cacheDir = opt.cache || path.join(opt.home, '.cache', 'vjp-harness', 'terceiros');
  let ops;
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(opt.config, 'utf8')); ops = planTerceiros(opt.home, cfg.fontes, { cacheDir, mantidas: cfg.mantidasForaDoInstalador || [] }); } catch (e) { console.error(`✗ skills-terceiros: ${e.message}`); return 1; }
  if (opt.check) {
    const ruins = ops.map((o) => [o, estado(o)]).filter(([, s]) => s !== 'ok' && s !== 'mantida');
    for (const [o, s] of ruins) console.error(`${s.toUpperCase().padEnd(9)} ${o.nome} → ${o.destino}`);
    if (ruins.length) { console.error(`✗ skills-terceiros --check: ${ruins.length} de ${ops.length} fora do commit fixado (ou não verificável).`); return 1; }
    console.log(`✔ skills-terceiros --check: ${ops.length} instalação(ões) no commit fixado`);
    return 0;
  }
  try {
    const pulados = aplicar(ops, { quiet: opt.quiet });
    console.log(`✔ skills-terceiros: ${ops.length - pulados.length} de ${ops.length} no commit fixado${pulados.length ? `, ${pulados.length} pulada(s)` : ''}`);
  } catch (e) { console.error(`✗ skills-terceiros: ${e.message}`); return 1; }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
