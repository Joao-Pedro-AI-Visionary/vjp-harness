'use strict';
// node --test gate-lotes.test.js — prova de pré-existência em lotes (linha de comando do Windows)
//
// Erro reproduzido (gate de 27/10/2026, CoverPay-Front, branch jp-painel-boleto-aguarda-assinatura):
// 134 suítes vermelhas em HEAD iam numa linha só para a worktree da base. O npx é um shim .cmd e o
// cmd do Windows recusa linha acima de 8191 caracteres ("Linha de comando muito longa"); a base não
// rodava e a camada bloqueava "base nao avaliada", mesmo com as mesmas suítes vermelhas na base.
// Agora a base roda em lotes. O critério é o mesmo: cada suíte vermelha em HEAD tem de falhar na base.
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
// 150 nomes de ~80 caracteres: ~12 mil caracteres, acima do limite de 8191 do cmd.
const N = 150;
const nomeLongo = (i) => `test/suite-vermelha-com-nome-bem-comprido-para-estourar-a-linha-${String(i).padStart(3, '0')}.test.js`;

function fixture(nome, arquivosFeat) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), `gate-lotes-${nome}-`));
  const repo = path.join(raiz, `fx-${nome}`);
  fs.mkdirSync(path.join(repo, 'test'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'node_modules'));
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules\n');
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify(
    { name: 'fx', private: true, scripts: { build: 'node -e 0', test: 'node --test' }, devDependencies: { vite: '6.3.0' } }, null, 2));
  fs.writeFileSync(path.join(repo, 'test', 'soma.test.js'), TESTE_OK);
  for (let i = 0; i < N; i++) fs.writeFileSync(path.join(repo, nomeLongo(i)), TESTE_VERMELHO);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'base com suítes vermelhas');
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
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const r = spawnSync(BASH, [fwd(GATE), '--base', 'main', '--skip=estatico,colisao,cobertura', '--json', fwd(json)], {
    cwd: repo, encoding: 'utf8', timeout: 600_000,
    env: { ...env, ...ENV_GIT, TMPDIR: fwd(raiz), NO_COLOR: '1' },
  });
  assert.ok(fs.existsSync(json), `gate não gravou o JSON (rc ${r.status}):\n${r.stderr}`);
  return { ...r, res: JSON.parse(fs.readFileSync(json, 'utf8')) };
}

test('150 suítes vermelhas na base e em HEAD: prova a pré-existência (aviso), sem estourar a linha de comando', () => {
  const fx = fixture('pre', { 'test/outro.test.js': TESTE_OK });
  const g = rodarGate(fx);
  assert.doesNotMatch(g.stderr, /não consegui rodar a base/, g.stderr);
  assert.strictEqual(g.res.camadas.testes.status, 'aviso', g.stderr);
  // a nota do JSON é cortada em 300 caracteres; a lista inteira fica no arquivo do gate
  const pre = fs.readFileSync(path.join(fx.raiz, 'prepush-fx-pre', 'testes-preexistentes.txt'), 'utf8').split('\n').filter(Boolean);
  assert.deepStrictEqual(pre, Array.from({ length: N }, (_, i) => nomeLongo(i)));
  const base = fs.readFileSync(path.join(fx.raiz, 'prepush-fx-pre', 'testes-base.log'), 'utf8');
  assert.ok((base.match(/^### lote /gm) || []).length >= 2, 'a base rodou em mais de um lote');
});

test('lotes não afrouxam: suíte nova vermelha entre 150 pré-existentes continua bloqueando como NOVA', () => {
  const g = rodarGate(fixture('nova', { 'test/quebra-nova.test.js': TESTE_VERMELHO }));
  assert.strictEqual(g.res.camadas.testes.status, 'bloqueado', g.stderr);
  assert.match(g.res.camadas.testes.nota, /^novas: test\/quebra-nova\.test\.js$/, g.stderr);
  assert.strictEqual(g.res.resultado, 'bloqueado');
});
