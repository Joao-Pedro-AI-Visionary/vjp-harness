'use strict';
// node --test gate-motor.test.js — perfil nest: excluir as suítes do motor sem apagar as exclusões do jest.config.* do repo
//
// Motivo (10/12/2026, projeto com testes do motor Prumo): `--testPathIgnorePatterns` na linha de comando do jest troca a
// lista inteira `testPathIgnorePatterns` do jest.config.* do repo testado, inclusive o `/node_modules/` padrão, e faz
// voltar a rodar suítes que o repo excluía. As suítes `*.motor.test.ts` e `*.motor.pg.test.ts` só passam com o motor no
// ar (PRUMO_MOTOR_DIR). Sem a variável o gate as exclui, repetindo antes a lista do repo, lida com `jest --showConfig`.
// Com a variável definida ficam só `*.integration.test.ts` mais a lista do repo. A leitura usa só builtins do bash e o node:
// o Git Bash pode ser aberto sem coreutils no PATH.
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
const INTEGRACAO = '\\.integration\\.test\\.ts$';
const MOTOR = '\\.motor\\.(pg\\.)?test\\.ts$';

// Fixtures escritos à mão no formato de `jest --showConfig` observado no Windows com jest 27.5.1 e 30.5.2 (mesmo formato):
// {configs, globalConfig, version}, com os caminhos como o jest os imprime depois de normalizar o config (barras invertidas
// dobradas no JSON). Os nomes de arquivos e diretórios são inventados; não é uma captura de saída real.
const MOSTRA_CONFIG_WIN = {
  configs: [{ testPathIgnorePatterns: ['\\\\node_modules\\\\', 'C:\\\\repo\\\\src\\\\excluido\\\\', '.pg.test.ts$', '.redis.test.ts$|.ia.test.ts$'] }],
  globalConfig: {},
  version: '30.5.2',
};
// Os mesmos padrões como ficariam escritos no jest.config.* (sem a normalização do Windows; a saída do Linux não foi capturada).
const MOSTRA_CONFIG_POSIX = {
  configs: [{ testPathIgnorePatterns: ['/node_modules/', '/repo/src/excluido/', '\\.pg\\.test\\.ts$', '\\.redis\\.test\\.ts$|\\.ia\\.test\\.ts$'] }],
  globalConfig: {},
  version: '27.5.1',
};
// A mesma saída sem o padrão `*.pg.test.ts`: isola o que sai pelo gate (a lista acima também pega *.motor.pg.test.ts).
const MOSTRA_CONFIG_SEM_PG = {
  ...MOSTRA_CONFIG_WIN,
  configs: [{ testPathIgnorePatterns: MOSTRA_CONFIG_WIN.configs[0].testPathIgnorePatterns.filter((p) => !p.includes('.pg.')) }],
};

// A função como está no gate.sh, sem edição: da assinatura até o `}` na coluna 1.
function funcaoDoGate(nome) {
  const linhas = fs.readFileSync(GATE, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  const ini = linhas.findIndex((l) => new RegExp(`^${nome}\\(\\) \\{`).test(l));
  assert.ok(ini >= 0, `gate.sh sem a função ${nome}`);
  const fim = linhas.findIndex((l, i) => i > ini && l === '}');
  assert.ok(fim > ini, `${nome} sem \`}\` sozinho na coluna 1`);
  return linhas.slice(ini, fim + 1).join('\n');
}

// O ambiente do teste sem o PATH: quem chama passa o PATH explícito (o herdado ou um reduzido). A variável do dev nunca vaza.
const AMBIENTE = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^prumo_motor_dir$|^path$/i.test(k)));
// No PATH só o diretório do node: no Windows o Git Bash vem por caminho absoluto (BASH acima) e fica fora; nos outros sistemas
// o bash só é achado pelo nome, então o diretório dele entra também.
function pathSoNode() {
  if (BASH !== 'bash') return path.dirname(process.execPath);
  const r = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8', env: AMBIENTE });
  assert.strictEqual(r.status, 0, `bash não achado no PATH: ${r.stderr}`);
  return [path.dirname(r.stdout.trim()), path.dirname(process.execPath)].join(path.delimiter);
}

// Roda as funções reais do gate no perfil nest. com_limite e X só repassam os argumentos (no-op aqui). O jest é um eco,
// exceto no `--showConfig`: responde com o arquivo `mostra` (ou falha quando o arquivo não existe) e conta a chamada.
// O script só usa builtins do bash e o node: roda também com PATH sem coreutils.
function rodarGate(dir, env, mostra, chamadas = 1) {
  const contagem = path.join(dir, 'showconfig.txt');
  const script = [
    'set -uo pipefail',
    funcaoDoGate('ignuras_do_config'),
    funcaoDoGate('rodar_unit'),
    funcaoDoGate('desc_unit'),
    'say() { printf "%s\\n" "$*" >&2; }',
    'warn() { say "$*"; }',
    'com_limite() { shift; "$@"; }',
    'X() { "$@"; }',
    'jest() { if [ "$1" = --showConfig ]; then printf "1\\n" >> "$CONTAGEM"; [ -r "$MOSTRA" ] || return 1; printf "%s\\n" "$( < "$MOSTRA" )"; else printf "%s\\n" "$@"; fi; }',
    `PERFIL=nest; VITE_RUNNER=; LIMITE_TESTES_MIN=240; IGNORA_CONFIG_DIR=; IGNORA_CONFIG_VAL=; RST=; CONTAGEM='${fwd(contagem)}'; MOSTRA='${fwd(mostra || "")}'; ${env}`,
    ...Array.from({ length: chamadas }, () => `rodar_unit '${fwd(dir)}'`),
  ].join('\n');
  const r = spawnSync(BASH, ['-c', script], { encoding: 'utf8', timeout: 60_000, env: { ...AMBIENTE, PATH: process.env.PATH, ...env } });
  assert.strictEqual(r.status, 0, `rodar_unit saiu ${r.status}:\n${r.stderr}`);
  const args = r.stdout.split('\n');
  const i = args.indexOf('--testPathIgnorePatterns');
  assert.ok(i >= 0, `o jest não recebeu --testPathIgnorePatterns; argumentos:\n${r.stdout}`);
  const vezes = fs.existsSync(contagem) ? fs.readFileSync(contagem, 'utf8').trim().split('\n').length : 0;
  return { padrao: args[i + 1], stderr: r.stderr, vezes };
}

// O jest compila cada padrão recebido com `new RegExp` e o aplica ao caminho da suíte: o teste faz o mesmo.
function regexDo(padrao) {
  let re;
  assert.doesNotThrow(() => { re = new RegExp(padrao); }, `o jest recebeu --testPathIgnorePatterns "${padrao}", que não compila`);
  assert.ok(!re.test('foo.unit.test.ts'), `o jest recebeu --testPathIgnorePatterns "${padrao}"; ele exclui foo.unit.test.ts`);
  return re;
}
function casam(re, nomes) {
  for (const n of nomes) assert.ok(re.test(n), `o jest recebeu --testPathIgnorePatterns "${re.source}"; esperava que excluísse ${n}`);
}
function naoCasam(re, nomes) {
  for (const n of nomes) assert.ok(!re.test(n), `o jest recebeu --testPathIgnorePatterns "${re.source}"; ${n} não podia ser excluído`);
}

// Com PRUMO_MOTOR_DIR ausente ou vazia: as suítes do motor ficam de fora e as exclusões do repo continuam valendo.
for (const [titulo, env] of [['ausente', {}], ['vazia', { PRUMO_MOTOR_DIR: '' }]]) {
  test(`sem PRUMO_MOTOR_DIR (${titulo}): exclui *.integration, *.motor e *.motor.pg e mantém o que o jest.config.* já excluía`, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-motor-'));
    try {
      const mostra = path.join(dir, 'showconfig.json');
      fs.writeFileSync(mostra, JSON.stringify(MOSTRA_CONFIG_WIN));
      const { padrao, vezes } = rodarGate(dir, env, mostra);
      assert.strictEqual(vezes, 1, 'o jest --showConfig deveria rodar uma vez antes da suíte');
      const re = regexDo(padrao);
      casam(re, ['foo.integration.test.ts', 'src/modules/foo.integration.test.ts', 'foo.motor.test.ts', 'prumo-motor/foo.motor.test.ts', 'foo.motor.pg.test.ts']);
      casam(re, ['foo.pg.test.ts', 'foo.redis.test.ts', 'foo.ia.test.ts', 'C:\\repo\\src\\excluido\\x.test.ts', 'C:\\repo\\node_modules\\x.test.ts']);
      naoCasam(re, ['foo.unit.test.ts', 'src/foo.unit.test.ts', 'C:\\repo\\src\\foo.unit.test.ts', '/repo/src/foo.unit.test.ts', 'foo.motor.test.tsx', 'foo.motor.ts', 'foo.motor.test.ts.bak']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

test('sem PRUMO_MOTOR_DIR: serve a lista do repo com os padrões como estão no jest.config.*', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-motor-'));
  try {
    const mostra = path.join(dir, 'showconfig.json');
    fs.writeFileSync(mostra, JSON.stringify(MOSTRA_CONFIG_POSIX));
    const re = regexDo(rodarGate(dir, {}, mostra).padrao);
    casam(re, ['foo.integration.test.ts', 'foo.motor.test.ts', 'foo.motor.pg.test.ts', 'foo.pg.test.ts', 'foo.redis.test.ts', 'foo.ia.test.ts', '/repo/src/excluido/x.test.ts', '/repo/node_modules/x.test.ts']);
    naoCasam(re, ['foo.unit.test.ts', '/repo/src/foo.unit.test.ts', 'foo.motor.test.tsx']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('com PRUMO_MOTOR_DIR=/qualquer: não exclui o motor; *.integration e a lista do repo continuam', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-motor-'));
  try {
    const mostra = path.join(dir, 'showconfig.json');
    fs.writeFileSync(mostra, JSON.stringify(MOSTRA_CONFIG_SEM_PG));
    const { padrao } = rodarGate(dir, { PRUMO_MOTOR_DIR: '/qualquer' }, mostra);
    const re = regexDo(padrao);
    assert.ok(padrao.startsWith(INTEGRACAO), `o jest recebeu --testPathIgnorePatterns "${padrao}"; esperava que começasse por ${INTEGRACAO}`);
    assert.ok(!padrao.includes('\\.motor\\.'), `o jest recebeu --testPathIgnorePatterns "${padrao}"; o padrão do motor não podia estar lá`);
    casam(re, ['foo.integration.test.ts', 'foo.redis.test.ts', 'foo.ia.test.ts', 'C:\\repo\\src\\excluido\\x.test.ts']);
    naoCasam(re, ['foo.motor.test.ts', 'foo.motor.pg.test.ts', 'foo.unit.test.ts']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('sem PRUMO_MOTOR_DIR: *.motor.pg.test.ts sai pelo gate mesmo quando o repo não o exclui', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-motor-'));
  try {
    const mostra = path.join(dir, 'showconfig.json');
    fs.writeFileSync(mostra, JSON.stringify(MOSTRA_CONFIG_SEM_PG));
    const { padrao } = rodarGate(dir, {}, mostra);
    assert.ok(padrao.includes(MOTOR), `o jest recebeu --testPathIgnorePatterns "${padrao}"; esperava que contivesse ${MOTOR}`);
    const re = regexDo(padrao);
    casam(re, ['foo.motor.test.ts', 'foo.motor.pg.test.ts', 'foo.integration.test.ts', 'foo.redis.test.ts']);
    naoCasam(re, ['foo.motor.test.tsx', 'foo.unit.test.ts']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Sem a lista do repo a suíte rodaria com o `--testPathIgnorePatterns` do gate sozinho e voltaria a rodar o que está em
// node_modules: a leitura falhada, por qualquer motivo, deixa o `/node_modules/` do jest junto das exclusões do gate e avisa
// no log com o código de saída. Uma alternância vazia no fim (`...|`) casaria todo caminho e o jest não rodaria suíte nenhuma.
// No Windows o jest troca `/` por `\\` ao ler cada padrão (replacePathSepForRegex, igual no jest 27 e 30), então o `/node_modules/`
// literal também vale lá para `C:\repo\node_modules\...`; o teste aplica `new RegExp` no padrão cru e não simula essa troca.
test('jest --showConfig falha ou não traz a lista: fica o /node_modules/ do jest com as exclusões do gate e avisa no log', () => {
  for (const [titulo, conteudo, arquivo, env, rc] of [
    ['falhou (rc 1)', null, 'nao-existe.json', {}, 1],
    ['saída sem JSON', 'ts-jest[deprecation] (linha 1)', 'showconfig.json', {}, 1],
    ['JSON sem o campo (rc 0, lista vazia)', JSON.stringify({ configs: [{ rootDir: '/repo' }], version: '30.5.2' }), 'showconfig.json', {}, 0],
    ['node fora do PATH (rc 127)', JSON.stringify(MOSTRA_CONFIG_WIN), 'showconfig.json', { PATH: '' }, 127],
  ]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-motor-'));
    try {
      const mostra = path.join(dir, arquivo);
      if (conteudo !== null) fs.writeFileSync(mostra, conteudo);
      const { padrao, stderr } = rodarGate(dir, env, mostra);
      const re = regexDo(padrao);
      assert.ok(!padrao.endsWith('|'), `o jest recebeu --testPathIgnorePatterns "${padrao}"; alternância vazia no fim exclui tudo`);
      casam(re, ['foo.integration.test.ts', 'foo.motor.test.ts', 'foo.motor.pg.test.ts', '/repo/node_modules/foo.test.ts']);
      naoCasam(re, ['foo.pg.test.ts', 'foo.redis.test.ts', 'foo.unit.test.ts']);
      assert.match(stderr, /showConfig/, `${titulo}: faltou o aviso de que a lista do repo não foi lida`);
      assert.ok(stderr.includes(`(rc ${rc})`), `${titulo}: o aviso devia trazer o código de saída ${rc}; log:\n${stderr}`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

// Na prova de pré-existência a rodar_unit roda um lote por vez no mesmo diretório: a lista do repo é lida uma vez só.
test('a lista do repo é lida uma vez por diretório', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-motor-'));
  try {
    const mostra = path.join(dir, 'showconfig.json');
    fs.writeFileSync(mostra, JSON.stringify(MOSTRA_CONFIG_WIN));
    assert.strictEqual(rodarGate(dir, {}, mostra, 3).vezes, 1, 'três rodar_unit no mesmo diretório leram o --showConfig mais de uma vez');
    const outro = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-motor-outro-'));
    try {
      const { vezes } = rodarGate(outro, {}, mostra, 2);
      assert.strictEqual(vezes, 1, 'outro diretório deveria ter a própria leitura');
    } finally {
      fs.rmSync(outro, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a lista do repo é montada sem utilitário do coreutils: só builtins do bash e o node', () => {
  for (const nome of ['ignuras_do_config', 'rodar_unit']) {
    assert.ok(!/(^|[^-\w])paste([^-\w]|$)/.test(funcaoDoGate(nome)), `${nome} no gate.sh chama paste; o Git Bash pode ser aberto sem coreutils no PATH`);
  }
});

// O cenário real do nit: Git Bash aberto com o PATH sem coreutils. Se o PATH de teste ainda tiver algum (bash e coreutils no
// mesmo diretório, fora do Windows), o teste declara que o cenário não foi exerciciado em vez de fingir que passou.
test('com PATH sem coreutils (só o diretório do node) a lista do repo ainda chega ao jest e a falha ainda avisa', (t) => {
  const PATH_DIR = pathSoNode();
  const acha = spawnSync(BASH, ['-c', 'command -v paste cat sed grep'], { encoding: 'utf8', env: { ...AMBIENTE, PATH: PATH_DIR } });
  if (acha.status === 0) t.diagnostic(`o PATH de teste ainda tem coreutils (${acha.stdout.trim().split('\n').join(', ')}): cenário sem coreutils não exerciciado neste ambiente`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-motor-'));
  try {
    const mostra = path.join(dir, 'showconfig.json');
    fs.writeFileSync(mostra, JSON.stringify(MOSTRA_CONFIG_WIN));
    const re = regexDo(rodarGate(dir, { PATH: PATH_DIR }, mostra).padrao);
    casam(re, ['foo.motor.test.ts', 'foo.motor.pg.test.ts', 'foo.integration.test.ts', 'foo.pg.test.ts', 'C:\\repo\\node_modules\\x.test.ts']);
    naoCasam(re, ['foo.unit.test.ts', 'foo.motor.test.tsx']);
    const sem = rodarGate(dir, { PATH: PATH_DIR }, path.join(dir, 'nao-existe.json'));
    assert.match(sem.stderr, /showConfig/, 'com PATH sem coreutils e --showConfig falho, faltou o aviso');
    casam(regexDo(sem.padrao), ['foo.motor.test.ts', '/repo/node_modules/foo.test.ts']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('desc_unit diz o que o gate exclui: o motor só quando PRUMO_MOTOR_DIR está vazia', () => {
  const linhas = fs.readFileSync(GATE, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  assert.ok(!linhas.some((l) => /^PRUMO_MOTOR_DIR=/.test(l)), 'gate.sh não pode definir PRUMO_MOTOR_DIR');
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^prumo_motor_dir$/i.test(k)));
  for (const [env, esperado] of [
    [{}, 'jest (tudo menos *.integration.test.ts, *.motor.test.ts e *.motor.pg.test.ts)'],
    [{ PRUMO_MOTOR_DIR: '' }, 'jest (tudo menos *.integration.test.ts, *.motor.test.ts e *.motor.pg.test.ts)'],
    [{ PRUMO_MOTOR_DIR: '/qualquer' }, 'jest (tudo menos *.integration.test.ts)'],
  ]) {
    const script = `set -uo pipefail\n${funcaoDoGate('desc_unit')}\nPERFIL=nest; VITE_RUNNER=; desc_unit`;
    const r = spawnSync(BASH, ['-c', script], { encoding: 'utf8', timeout: 60_000, env: { ...base, ...env } });
    assert.strictEqual(r.status, 0, `desc_unit saiu ${r.status}:\n${r.stderr}`);
    assert.strictEqual(r.stdout.trim(), esperado);
  }
});
