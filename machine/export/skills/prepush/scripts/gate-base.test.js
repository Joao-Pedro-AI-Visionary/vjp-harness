'use strict';
// node --test gate-base.test.js — a base do gate sem --base: prepush.base → upstream de
// integração → primeira de homol/develop/main/master
//
// Erro reproduzido (29/11/2026, frontend): num repo com homol, a base era sempre a
// primeira de homol/develop/main/master que existisse. A branch de hotfix criada da main e que
// segue origin/main era comparada com a homol: "309 commits atrás" e segredo do histórico da homol
// barravam o push. Agora o upstream é a base quando é branch de integração; upstream de mesmo nome
// (o fluxo comum de feature) não conta e continua caindo na primeira de homol/develop/main/master
// (incidente de 12/09/2026: #129 entrou com a homol 8 commits à frente).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const GATE = path.join(__dirname, 'gate.sh');
const GIT_BASH = 'C:/Program Files/Git/usr/bin/bash.exe';
const BASH = process.platform === 'win32' && fs.existsSync(GIT_BASH) ? GIT_BASH : 'bash';
const fwd = (p) => p.replace(/\\/g, '/');

const ENV_GIT = {
  GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'fixture@example.com',
  GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.com',
};
// Sem NODE_TEST_CONTEXT: herdado deste runner, o node --test da fixture pula os arquivos e sai 0.
const { NODE_TEST_CONTEXT, ...ENV_BASE } = process.env;

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...ENV_BASE, ...ENV_GIT } });
  assert.strictEqual(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

const TESTE_OK = "const test = require('node:test');\nconst assert = require('node:assert');\ntest('soma', () => assert.strictEqual(1 + 1, 2));\n";

function commit(repo, msg, arquivo, corpo) {
  fs.writeFileSync(path.join(repo, arquivo), corpo);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', msg);
}

// Repo cujo origin (bare local, sem push — o pre-push global não roda aqui) tem main e homol,
// com a homol um commit à frente da main, como no frontend.
function fixture(nome) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), `gate-base-${nome}-`));
  const repo = path.join(raiz, `fx-${nome}`);
  fs.mkdirSync(path.join(repo, 'test'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({
    name: 'fx', private: true, scripts: { build: 'node -e 0', test: 'node --test' }, devDependencies: { vite: '6.3.0' },
  }, null, 2));
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules\n');
  fs.writeFileSync(path.join(repo, 'test', 'soma.test.js'), TESTE_OK);
  fs.writeFileSync(path.join(repo, 'a.txt'), 'base\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'base');
  git(repo, 'checkout', '-q', '-b', 'homol');
  commit(repo, 'homol à frente da main', 'b.txt', 'homol\n');
  git(repo, 'checkout', '-q', 'main');
  git(raiz, 'clone', '-q', '--bare', repo, 'remoto.git');
  // feat existe no remoto: é o upstream de mesmo nome do fluxo comum de feature
  git(path.join(raiz, 'remoto.git'), 'branch', '-q', 'feat', 'main');
  git(repo, 'remote', 'add', 'origin', fwd(path.join(raiz, 'remoto.git')));
  git(repo, 'fetch', '-q', 'origin');
  return { raiz, repo, remoto: path.join(raiz, 'remoto.git') };
}

// hotfix: criada da main, um commit à frente, seguindo origin/main (o caso do hotfix das páginas legais)
function branchHotfix(repo) {
  git(repo, 'checkout', '-q', '-b', 'hotfix', 'main');
  commit(repo, 'hotfix', 'c.txt', 'hotfix\n');
  git(repo, 'branch', '-q', '--set-upstream-to=origin/main', 'hotfix');
}
// feature: criada da main, seguindo origin/feat (mesmo nome) — está atrás da homol
function branchFeature(repo) {
  git(repo, 'checkout', '-q', '-b', 'feat', 'main');
  commit(repo, 'feature', 'd.txt', 'feature\n');
  git(repo, 'branch', '-q', '--set-upstream-to=origin/feat', 'feat');
}

function rodar(fx, args, timeout = 60_000) {
  const r = spawnSync(BASH, [fwd(GATE), ...args], {
    cwd: fx.repo, encoding: 'utf8', timeout, env: { ...ENV_BASE, ...ENV_GIT, TMPDIR: fwd(fx.raiz), NO_COLOR: '1' },
  });
  return r;
}
function base(fx, args = []) {
  const r = rodar(fx, ['--imprime-base', ...args]);
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  const m = r.stdout.match(/^PREPUSH_BASE=(.*)$/m);
  assert.ok(m, `gate não imprimiu a base:\n${r.stdout}\n${r.stderr}`);
  assert.doesNotMatch(r.stderr, /fetch/, '--imprime-base não pode fazer fetch');
  return m[1];
}

test('(i) branch com upstream origin/main num repo com homol → base main', () => {
  const fx = fixture('hotfix');
  branchHotfix(fx.repo);
  assert.strictEqual(base(fx), 'origin/main');
});

test('(ii) branch com upstream de mesmo nome (origin/feat) → base homol, a primeira que existe', () => {
  const fx = fixture('feature');
  branchFeature(fx.repo);
  assert.strictEqual(base(fx), 'origin/homol');
});

test('(iii) prepush.base vence o upstream: hotfix com prepush.base=homol → base homol', () => {
  const fx = fixture('config');
  branchHotfix(fx.repo);
  git(fx.repo, 'config', 'prepush.base', 'homol');
  assert.strictEqual(base(fx), 'origin/homol');
});

test('--base da linha de comando vence prepush.base e o upstream', () => {
  const fx = fixture('flag');
  branchHotfix(fx.repo);
  git(fx.repo, 'config', 'prepush.base', 'homol');
  assert.strictEqual(base(fx, ['--base', 'main']), 'origin/main');
});

test('(iv) branch sem upstream → base homol', () => {
  const fx = fixture('sem-upstream');
  git(fx.repo, 'checkout', '-q', '-b', 'avulsa', 'main');
  commit(fx.repo, 'avulsa', 'e.txt', 'avulsa\n');
  assert.strictEqual(base(fx), 'origin/homol');
});

test('upstream que é branch de integração mas não existe no remoto não conta: vale a primeira que existe', () => {
  const fx = fixture('upstream-sumiu');
  branchHotfix(fx.repo);
  // main some do remoto (branch apagada lá) e as refs locais ainda não foram buscadas de novo
  git(fx.remoto, 'branch', '-q', '-D', 'main');
  assert.strictEqual(base(fx), 'origin/main', 'com a ref local ainda presente, segue origin/main');
  git(fx.repo, 'fetch', '-q', '--prune', 'origin');
  assert.strictEqual(base(fx), 'origin/homol');
});

test('o gate inteiro, sem --base: o hotfix que segue origin/main é avaliado contra a main', () => {
  const fx = fixture('gate-inteiro');
  branchHotfix(fx.repo);
  const json = path.join(fx.raiz, 'gate.json');
  const r = rodar(fx, ['--hook', '--skip=estatico,colisao,cobertura', '--json', fwd(json)]);
  assert.ok(fs.existsSync(json), `gate não gravou o JSON (rc ${r.status}):\n${r.stderr}`);
  const res = JSON.parse(fs.readFileSync(json, 'utf8'));
  // o aviso vem logo depois da linha da base
  assert.match(r.stderr, /^ {2}base {3}: origin\/main\n[^\n]*⚠ base origin\/main vem do upstream; o fallback seria origin\/homol/m, r.stderr);
  assert.strictEqual(res.base, 'origin/main');
  assert.strictEqual(res.camadas.sync.status, 'ok', r.stderr);
  assert.strictEqual(res.resultado, 'ok', r.stderr);
});

test('o gate inteiro, sem --base: feature com upstream de mesmo nome, atrás da homol, o hook bloqueia como antes', () => {
  const fx = fixture('gate-feature');
  branchFeature(fx.repo);
  const json = path.join(fx.raiz, 'gate.json');
  const r = rodar(fx, ['--hook', '--skip=estatico,colisao,cobertura', '--json', fwd(json)]);
  assert.ok(fs.existsSync(json), `gate não gravou o JSON (rc ${r.status}):\n${r.stderr}`);
  const res = JSON.parse(fs.readFileSync(json, 'utf8'));
  assert.match(r.stderr, /^ {2}base {3}: origin\/homol$/m, r.stderr);
  assert.strictEqual(res.base, 'origin/homol');
  assert.strictEqual(res.camadas.sync.status, 'bloqueado', r.stderr);
  assert.match(res.camadas.sync.nota, /^atras da base$/, r.stderr);
  assert.strictEqual(res.resultado, 'bloqueado');
  assert.notStrictEqual(r.status, 0);
});

// ── Aviso de base (code review do Chefe, 29/11/2026) ────────────────────────────────────────
// `git switch -c feat origin/main` grava upstream origin/main. Num repo com homol e main, essa
// feature passa a ser avaliada contra a main e não é mais comparada com a homol: o gate avisa em
// 1 linha, sem bloquear. Base explícita, prepush.base ou upstream igual ao fallback: nenhum aviso.
const AVISO = /^⚠ base origin\/main vem do upstream; o fallback seria origin\/homol — .*\n/m;

// roda --imprime-base e devolve o stderr; o stdout segue com uma linha PREPUSH_BASE só
function stderrImprimeBase(fx, args = []) {
  const r = rodar(fx, ['--imprime-base', ...args]);
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.strictEqual((r.stdout.match(/^PREPUSH_BASE=.*$/gm) || []).length, 1, `stdout do --imprime-base:\n${r.stdout}`);
  return r.stderr;
}

test('aviso: `git switch -c feat origin/main` num repo com homol → base origin/main e 1 linha citando o fallback origin/homol', () => {
  const fx = fixture('aviso-main');
  git(fx.repo, '-c', 'branch.autoSetupMerge=true', 'switch', '-q', '-c', 'feat', 'origin/main');
  assert.strictEqual(git(fx.repo, 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}').trim(), 'origin/main');
  commit(fx.repo, 'feature', 'f.txt', 'feature\n');
  assert.strictEqual(base(fx), 'origin/main');
  const err = stderrImprimeBase(fx);
  assert.match(err, AVISO, err);
  assert.strictEqual(err.trim().split('\n').length, 1, `o aviso é 1 linha só:\n${err}`);
  // base explícita, igual ou diferente do fallback: o aviso é só para a base que vem do upstream
  git(fx.repo, 'config', 'prepush.base', 'homol');
  assert.strictEqual(base(fx), 'origin/homol');
  assert.doesNotMatch(stderrImprimeBase(fx), /vem do upstream/);
  assert.strictEqual(base(fx, ['--base', 'main']), 'origin/main');
  assert.doesNotMatch(stderrImprimeBase(fx, ['--base', 'main']), /vem do upstream/);
});

test('sem aviso: upstream origin/homol, branch sem upstream e upstream de mesmo nome caem no fallback', () => {
  const fx = fixture('sem-aviso');
  git(fx.repo, 'checkout', '-q', '-b', 'feat-homol', 'main');
  commit(fx.repo, 'feature', 'g.txt', 'feature\n');
  git(fx.repo, 'branch', '-q', '--set-upstream-to=origin/homol', 'feat-homol');
  assert.strictEqual(base(fx), 'origin/homol');
  assert.doesNotMatch(stderrImprimeBase(fx), /vem do upstream/);
  git(fx.repo, 'branch', '-q', '--unset-upstream', 'feat-homol');
  assert.strictEqual(base(fx), 'origin/homol');
  assert.doesNotMatch(stderrImprimeBase(fx), /vem do upstream/);
  git(fx.repo, 'branch', '-q', '--set-upstream-to=origin/feat', 'feat-homol');
  assert.strictEqual(base(fx), 'origin/homol');
  assert.doesNotMatch(stderrImprimeBase(fx), /vem do upstream/);
});
