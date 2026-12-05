'use strict';
// node --test gate-vite.test.js — perfil vite: o runner é o que o repo declara
//
// Erro reproduzido (gate de 25/10/2026, projeto pessoal): o perfil vite rodava `vitest run` em todo repo com
// `vite` nas dependências. O projeto pessoal testa com `node --test` (npm test) e não tem vitest: o npx caiu
// em "Cannot find package 'vite'" e a camada testes bloqueou "runner saiu 1 sem suite" com a suíte
// real verde. Agora: com vitest → `vitest run`; sem vitest → o script test do repo, e a avaliação
// entende a saída do node --test (verde passa, vermelho aponta a suíte).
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
function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...ENV_GIT } });
  assert.strictEqual(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

const TESTE_OK = "const test = require('node:test');\nconst assert = require('node:assert');\ntest('soma', () => assert.strictEqual(1 + 1, 2));\n";
const TESTE_VERMELHO = "const test = require('node:test');\nconst assert = require('node:assert');\ntest('quebra', () => assert.strictEqual(1, 2));\n";

// Repo com base em origin/main (bare local, sem push) e a branch feat um commit à frente.
function fixture(nome, pkg, arquivosFeat) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), `gate-vite-${nome}-`));
  const repo = path.join(raiz, `fx-${nome}`);
  fs.mkdirSync(path.join(repo, 'test'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'node_modules'));
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules\nnpm-test-rodou\n');
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify(pkg, null, 2));
  fs.writeFileSync(path.join(repo, 'test', 'soma.test.js'), TESTE_OK);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'base');
  git(raiz, 'clone', '-q', '--bare', repo, 'remoto.git');
  git(repo, 'remote', 'add', 'origin', fwd(path.join(raiz, 'remoto.git')));
  git(repo, 'fetch', '-q', 'origin');
  git(repo, 'checkout', '-q', '-b', 'feat');
  for (const [rel, corpo] of Object.entries(arquivosFeat)) fs.writeFileSync(path.join(repo, rel), corpo);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'mudanca');
  return { raiz, repo };
}

function rodarGate({ raiz, repo }) {
  const json = path.join(raiz, 'gate.json');
  // Sem NODE_TEST_CONTEXT: herdado deste runner, o node --test da fixture pula os arquivos e sai 0.
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const r = spawnSync(BASH, [fwd(GATE), '--base', 'main', '--skip=estatico,colisao,cobertura', '--json', fwd(json)], {
    cwd: repo, encoding: 'utf8', timeout: 180_000,
    env: { ...env, ...ENV_GIT, TMPDIR: fwd(raiz), NO_COLOR: '1' },
  });
  assert.ok(fs.existsSync(json), `gate não gravou o JSON (rc ${r.status}):\n${r.stderr}`);
  return { ...r, res: JSON.parse(fs.readFileSync(json, 'utf8')) };
}

const pkgSemVitest = { name: 'fx', private: true, scripts: { build: 'node -e 0', test: 'node --test' }, devDependencies: { vite: '6.3.0' } };

test('vite sem vitest, node --test verde: camada testes ok pelo npm test do repo', () => {
  const g = rodarGate(fixture('verde', pkgSemVitest, { 'test/outro.test.js': TESTE_OK }));
  assert.strictEqual(g.res.perfil, 'vite');
  assert.match(g.stderr, /suíte completa: npm test/, g.stderr);
  assert.doesNotMatch(g.stderr, /vitest run/);
  assert.strictEqual(g.res.camadas.testes.status, 'ok', g.stderr);
  assert.match(g.stderr, /testes: .*pass 2/, 'resumo do node --test no ok');
});

test('vite sem vitest, node --test vermelho: bloqueia apontando a suíte', () => {
  const g = rodarGate(fixture('vermelho', pkgSemVitest, { 'test/quebra.test.js': TESTE_VERMELHO }));
  assert.strictEqual(g.res.camadas.testes.status, 'bloqueado', g.stderr);
  assert.match(g.res.camadas.testes.nota, /novas: test\/quebra\.test\.js/, g.stderr);
  assert.doesNotMatch(g.res.camadas.testes.nota, /sem suite/);
  assert.strictEqual(g.res.resultado, 'bloqueado');
});

test('vite com vitest: continua vitest run, sem rodar o script test', () => {
  const pkg = {
    name: 'fx', private: true,
    scripts: { build: 'node -e 0', test: "node -e \"require('fs').writeFileSync('npm-test-rodou','')\"" },
    devDependencies: { vite: '6.3.0', vitest: '3.2.0' },
  };
  const fx = fixture('vitest', pkg, { 'test/outro.test.js': TESTE_OK });
  const g = rodarGate(fx);
  assert.match(g.stderr, /suíte completa: vitest run/, g.stderr);
  assert.ok(!fs.existsSync(path.join(fx.repo, 'npm-test-rodou')), 'o script test do repo não pode rodar quando há vitest');
});
