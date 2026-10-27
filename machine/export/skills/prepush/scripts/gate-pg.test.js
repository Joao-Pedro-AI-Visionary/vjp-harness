'use strict';
// node --test gate-pg.test.js — suítes *.pg.test.ts no perfil nest
//
// Erro reproduzido (gates de 27/10/2026, CoverPay-Backend, PRs #606/#608/#609): o gate passa
// --testPathIgnorePatterns na linha de comando, o que substitui a lista do jest.config.ts que deixa
// os *.pg.test.ts de fora sem TESTES_PG_URL. Sem banco, as .pg falhavam por falta de banco e uma .pg
// nova do PR contava como "falha nova" só por não existir na base.
// Agora: com Docker, o gate sobe um Postgres descartável migrado e as .pg rodam de verdade
// (TESTES_PG_URL); sem banco possível, as .pg ficam NÃO VERIFICÁVEIS e a camada bloqueia como
// ambiente — nunca verde, nunca escondidas.
//
// O jest e o prisma da fixture são falsos (node_modules/.bin): o jest falso lista src/**/*.test.ts,
// respeita --testPathIgnorePatterns/--runTestsByPath e, numa .pg, só passa se TESTES_PG_URL
// aceitar conexão TCP. O Postgres do caso com Docker é real (pgvector/pgvector:pg16).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const net = require('net');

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

const JEST_FALSO = `'use strict';
const fs = require('fs'); const net = require('net'); const path = require('path');
const a = process.argv.slice(2); const ign = []; let porCaminho = false; const pos = [];
for (let i = 0; i < a.length; i++) {
  if (a[i] === '--testPathIgnorePatterns') { ign.push(a[++i]); continue; }
  if (a[i] === '--runTestsByPath') { porCaminho = true; continue; }
  if (['--testPathPattern', '--shard'].includes(a[i])) { i++; continue; }
  if (a[i].startsWith('-')) continue;
  pos.push(a[i]);
}
// sem ignore na linha de comando vale o do "jest.config": .pg fora sem TESTES_PG_URL
if (!ign.length && !process.env.TESTES_PG_URL) ign.push('\\\\.pg\\\\.test\\\\.ts$');
const todas = []; (function w(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
  const p = path.posix.join(d, e.name); if (e.isDirectory()) w(p); else if (/\\.test\\.ts$/.test(p)) todas.push(p); } })('src');
const alvo = porCaminho ? pos : todas.filter((p) => !ign.some((r) => new RegExp(r).test(p)));
const pode = (url) => new Promise((ok) => { if (!url) return ok(false);
  const u = new URL(url); const s = net.connect(Number(u.port), u.hostname); s.setTimeout(3000);
  s.on('connect', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); s.on('timeout', () => { s.destroy(); ok(false); }); });
(async () => { let f = 0;
  for (const p of alvo) {
    const pg = p.endsWith('.pg.test.ts');
    if (pg) fs.appendFileSync(path.join(__dirname, 'registro.log'), 'jest ' + process.cwd().split(path.sep).join('/') + ' ' + (process.env.TESTES_PG_URL || '-') + '\\n');
    if (pg && fs.readFileSync(p, 'utf8').includes('FALHA')) { f++; console.log('FAIL ' + p); continue; }
    if (/\\.pg\\.test\\.ts$/.test(p) && !(await pode(process.env.TESTES_PG_URL))) {
      f++; console.log('FAIL ' + p); console.log('  TESTES_PG_URL ausente: este teste só roda contra um Postgres descartável');
    } else console.log('PASS ' + p);
  }
  console.log('Test Suites: ' + f + ' failed, ' + (alvo.length - f) + ' passed, ' + alvo.length + ' total');
  process.exit(f ? 1 : 0); })();
`;

// prisma falso: registra onde rodou (cwd), em qual banco e o comando. Com PRISMA_FALSO_SEM_CREATE=1,
// `db execute` falha (servidor do ambiente sem permissão de CREATE DATABASE).
const PRISMA_FALSO = `const fs = require('fs'); const path = require('path');
const a = process.argv.slice(2); const i = a.indexOf('--url');
const url = i >= 0 ? a[i + 1] : process.env.DATABASE_URL;
fs.appendFileSync(path.join(__dirname, 'registro.log'), 'prisma ' + process.cwd().split(path.sep).join('/') + ' ' + url + ' ' + a.slice(0, 2).join('-') + '\\n');
if (a[0] === 'db' && process.env.PRISMA_FALSO_SEM_CREATE === '1') { console.error('permission denied to create database'); process.exit(1); }
`;

function bin(repo, nome, js) {
  const d = path.join(repo, 'node_modules', '.bin');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(repo, 'node_modules', `${nome}-falso.js`), js);
  fs.writeFileSync(path.join(d, nome), `#!/bin/sh\nexec node "$(dirname "$0")/../${nome}-falso.js" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(d, `${nome}.cmd`), `@node "%~dp0\\..\\${nome}-falso.js" %*\r\n`);
}

function fixture(nome, arquivosFeat, arquivosBase = {}) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), `gate-pg-${nome}-`));
  const repo = path.join(raiz, `fx-${nome}`);
  for (const d of ['src', 'prisma', '.github/scripts']) fs.mkdirSync(path.join(repo, d), { recursive: true });
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules\n');
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify(
    { name: 'fx', private: true, scripts: { build: 'node -e 0' }, dependencies: { '@nestjs/core': '10.0.0' } }, null, 2));
  fs.writeFileSync(path.join(repo, 'prisma', 'schema.prisma'), 'datasource db {\n  provider = "postgresql"\n  url      = env("DATABASE_URL")\n}\n');
  fs.writeFileSync(path.join(repo, '.github', 'scripts', 'verificar-di.js'), "console.log('DI ok: fx');\n");
  fs.writeFileSync(path.join(repo, 'src', 'soma.test.ts'), '// ok\n');
  for (const [rel, corpo] of Object.entries(arquivosBase)) fs.writeFileSync(path.join(repo, rel), corpo);
  bin(repo, 'jest', JEST_FALSO);
  bin(repo, 'prisma', PRISMA_FALSO);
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

// semDocker: docker e wsl.exe falsos na frente do PATH, os dois falham.
function rodarGate({ raiz, repo }, { semDocker = false } = {}) {
  const json = path.join(raiz, 'gate.json');
  const { NODE_TEST_CONTEXT, TESTES_PG_URL, DOCKER_HOST, ...env } = process.env;
  const extra = { ...ENV_GIT, TMPDIR: fwd(raiz), NO_COLOR: '1' };
  let pre = '';
  if (semDocker) {
    const d = path.join(raiz, 'sem-docker');
    fs.mkdirSync(d, { recursive: true });
    for (const n of ['docker', 'wsl.exe']) fs.writeFileSync(path.join(d, n), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    pre = `PATH="${fwd(d).replace(/^([A-Za-z]):/, (_, l) => `/${l.toLowerCase()}`)}:$PATH" `;
  }
  const r = spawnSync(BASH, ['-c', `${pre}exec bash "${fwd(GATE)}" --base main --skip=estatico,colisao,cobertura --json "${fwd(json)}"`], {
    cwd: repo, encoding: 'utf8', timeout: 600_000, env: { ...env, ...extra },
  });
  assert.ok(fs.existsSync(json), `gate não gravou o JSON (rc ${r.status}):\n${r.stderr}`);
  return { ...r, res: JSON.parse(fs.readFileSync(json, 'utf8')) };
}

test('com Docker: .pg nova do PR roda contra Postgres descartável e a camada fica verde', () => {
  const g = rodarGate(fixture('docker', { 'src/nova.pg.test.ts': '// pg\n' }));
  assert.strictEqual(g.res.camadas.testes.status, 'ok', g.stderr);
  assert.doesNotMatch(g.stderr, /falha NOVA/);
  assert.match(g.stderr, /Postgres descartável/, g.stderr);
});

test('sem Docker: .pg fica NÃO VERIFICÁVEL e bloqueia como ambiente, sem virar "falha nova" nem verde', () => {
  const g = rodarGate(fixture('semdocker', { 'src/nova.pg.test.ts': '// pg\n' }), { semDocker: true });
  assert.strictEqual(g.res.camadas.testes.status, 'bloqueado', g.stderr);
  assert.match(g.res.camadas.testes.nota, /ambiente/, g.res.camadas.testes.nota);
  assert.match(g.res.camadas.testes.nota, /src\/nova\.pg\.test\.ts/, g.res.camadas.testes.nota);
  assert.doesNotMatch(g.res.camadas.testes.nota, /^novas:/, g.res.camadas.testes.nota);
  assert.match(g.stderr, /não verificáve(l|is)/i, g.stderr);
  assert.strictEqual(g.res.resultado, 'bloqueado');
});

test('sem Docker não cria recibo verde: a rodada seguinte também bloqueia', () => {
  const fx = fixture('recibo', { 'src/nova.pg.test.ts': '// pg\n' });
  rodarGate(fx, { semDocker: true });
  const g = rodarGate(fx, { semDocker: true });
  assert.strictEqual(g.res.camadas.testes.status, 'bloqueado', g.stderr);
});

test('sem Docker e sem .pg: nada muda (verde)', () => {
  const g = rodarGate(fixture('sempg', { 'src/outro.test.ts': '// ok\n' }), { semDocker: true });
  assert.strictEqual(g.res.camadas.testes.status, 'ok', g.stderr);
});

test('.pg vermelha em HEAD e na base: a base roda num banco PRÓPRIO, migrado com as migrações da base', () => {
  // velha.pg falha sempre: só pode virar pré-existente depois de rodar num banco da base, não no de HEAD
  const fx = fixture('base-pg', { 'src/outro.test.ts': '// ok\n' }, { 'src/velha.pg.test.ts': '// FALHA\n' });
  const g = rodarGate(fx);
  assert.strictEqual(g.res.camadas.testes.status, 'aviso', g.stderr);
  const reg = fs.readFileSync(path.join(fx.repo, 'node_modules', 'registro.log'), 'utf8').trim().split('\n').map((l) => l.split(' '));
  const txt = reg.map((l) => l.join(' ')).join('\n');
  const head = reg.find(([k, cwd]) => k === 'jest' && !/base-wt/.test(cwd));
  const base = reg.find(([k, cwd]) => k === 'jest' && /base-wt/.test(cwd));
  assert.ok(head && base, txt);
  assert.notStrictEqual(base[2], '-', txt);
  assert.notStrictEqual(base[2], head[2], `a base não pode usar o banco de HEAD:\n${txt}`);
  assert.ok(reg.some(([k, cwd, url]) => k === 'prisma' && /base-wt/.test(cwd) && url === base[2]), `banco da base migrado na worktree da base:\n${txt}`);
});

// TESTES_PG_URL vinda do ambiente (gates do CoverPay-Backend de 27/10/2026): o "servidor" é um TCP
// local deste processo, então o gate roda com spawn assíncrono (spawnSync travaria o accept).
function rodarGateComUrl({ raiz, repo }, { semDocker = false, env: extraEnv = {} } = {}) {
  return new Promise((resolve, reject) => {
    const srv = net.createServer((s) => s.destroy());
    srv.listen(0, '127.0.0.1', () => {
      const urlHead = `postgresql://u:p@127.0.0.1:${srv.address().port}/ambiente?schema=public`;
      const json = path.join(raiz, 'gate.json');
      const { NODE_TEST_CONTEXT, TESTES_PG_URL, DOCKER_HOST, ...env } = process.env;
      let pre = '';
      if (semDocker) {
        const d = path.join(raiz, 'sem-docker');
        fs.mkdirSync(d, { recursive: true });
        for (const n of ['docker', 'wsl.exe']) fs.writeFileSync(path.join(d, n), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
        pre = `PATH="${fwd(d).replace(/^([A-Za-z]):/, (_, l) => `/${l.toLowerCase()}`)}:$PATH" `;
      }
      const p = spawn(BASH, ['-c', `${pre}exec bash "${fwd(GATE)}" --base main --skip=estatico,colisao,cobertura --json "${fwd(json)}"`], {
        cwd: repo, env: { ...env, ...ENV_GIT, TMPDIR: fwd(raiz), NO_COLOR: '1', TESTES_PG_URL: urlHead, ...extraEnv },
      });
      let stderr = '';
      p.stderr.on('data', (d) => { stderr += d; });
      p.stdout.on('data', () => {});
      const t = setTimeout(() => p.kill(), 600_000);
      p.on('error', reject);
      p.on('close', () => {
        clearTimeout(t); srv.close();
        if (!fs.existsSync(json)) return reject(new Error(`gate não gravou o JSON:\n${stderr}`));
        resolve({ stderr, urlHead, res: JSON.parse(fs.readFileSync(json, 'utf8')) });
      });
    });
  });
}
const registro = (repo) => fs.readFileSync(path.join(repo, 'node_modules', 'registro.log'), 'utf8').trim().split('\n').map((l) => l.split(' '));

test('TESTES_PG_URL do ambiente: a base NÃO reaproveita o banco de HEAD; ganha database próprio, migrado na base', async () => {
  const fx = fixture('base-pg-amb', { 'src/outro.test.ts': '// ok\n' }, { 'src/velha.pg.test.ts': '// FALHA\n' });
  const g = await rodarGateComUrl(fx, { semDocker: true });
  const reg = registro(fx.repo); const txt = reg.map((l) => l.join(' ')).join('\n');
  const head = reg.find(([k, cwd]) => k === 'jest' && !/base-wt/.test(cwd));
  const base = reg.find(([k, cwd]) => k === 'jest' && /base-wt/.test(cwd));
  assert.ok(head, txt);
  assert.strictEqual(head[2], g.urlHead, txt);
  assert.ok(base, `a base não rodou a .pg:\n${txt}\n${g.stderr}`);
  assert.notStrictEqual(base[2], g.urlHead, `a base não pode usar o banco de HEAD:\n${txt}`);
  assert.ok(reg.some(([k, cwd, url, cmd]) => k === 'prisma' && cmd === 'migrate-deploy' && /base-wt/.test(cwd) && url === base[2]), `banco da base migrado na worktree da base:\n${txt}`);
  assert.ok(!reg.some(([k, , url, cmd]) => k === 'prisma' && cmd === 'migrate-deploy' && url === g.urlHead), `o gate não migra o banco do ambiente:\n${txt}`);
  assert.strictEqual(g.res.camadas.testes.status, 'aviso', g.stderr);
});

test('TESTES_PG_URL do ambiente sem como isolar a base (sem CREATE DATABASE e sem Docker): base NÃO VERIFICÁVEL, bloqueia', async () => {
  const fx = fixture('base-pg-amb-sem', { 'src/outro.test.ts': '// ok\n' }, { 'src/velha.pg.test.ts': '// FALHA\n' });
  const g = await rodarGateComUrl(fx, { semDocker: true, env: { PRISMA_FALSO_SEM_CREATE: '1' } });
  const reg = registro(fx.repo); const txt = reg.map((l) => l.join(' ')).join('\n');
  assert.ok(!reg.some(([k, cwd]) => k === 'jest' && /base-wt/.test(cwd)), `a base não pode rodar a .pg no banco de HEAD:\n${txt}`);
  assert.strictEqual(g.res.camadas.testes.status, 'bloqueado', g.stderr);
  assert.match(g.res.camadas.testes.nota, /base nao avaliada/, g.res.camadas.testes.nota);
  assert.match(g.stderr, /não verificáve(l|is)/i, g.stderr);
  assert.strictEqual(g.res.resultado, 'bloqueado');
});
