// v2.4.0 — skills-terceiros.js: skills de terceiros (HyperFrames, ui-ux-pro-max, impeccable) instaladas da
// fonte original, no commit fixado em template/config/skills-terceiros.json. Upstream simulado por repo git local.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { lerSkill, planTerceiros, aplicar, main } from '../skills-terceiros.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vjp-terc-'));
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
const silence = (fn) => { const l = console.log; const e = console.error; console.log = () => {}; console.error = () => {}; try { return fn(); } finally { console.log = l; console.error = e; } };

// Upstream com duas versões da skill; devolve { repo, v1, v2 }.
function upstream() {
  const repo = tmp();
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 't@t');
  git(repo, 'config', 'user.name', 't');
  fs.mkdirSync(path.join(repo, 'skills/demo/scripts'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'skills/demo/SKILL.md'), '---\nname: demo\n---\npython "${CLAUDE_PLUGIN_ROOT}/skills/demo/scripts/run.py"\n');
  fs.writeFileSync(path.join(repo, 'skills/demo/scripts/run.py'), 'print(1)\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'v1');
  const v1 = git(repo, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(repo, 'skills/demo/scripts/run.py'), 'print(2)\n');
  git(repo, 'commit', '-qam', 'v2');
  return { repo, v1, v2: git(repo, 'rev-parse', 'HEAD') };
}

const fonte = (u, commit) => ({
  repo: u.repo, commit, skills: { demo: 'skills/demo' },
  troca: [['python "${CLAUDE_PLUGIN_ROOT}/skills/demo/', 'python3 "{DIR}/']],
});

test('lerSkill pega o conteúdo do commit fixado, não o mais novo', () => {
  const u = upstream();
  const arq = lerSkill(u.repo, u.v1, 'skills/demo');
  assert.equal(arq.find((a) => a.rel === 'scripts/run.py').conteudo.toString(), 'print(1)\n');
});

test('lerSkill recusa link simbólico (não resolve atalho do upstream às cegas)', () => {
  const u = upstream();
  const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: u.repo, input: '../../x' }).toString().trim();
  git(u.repo, 'update-index', '--add', '--cacheinfo', `120000,${blob},skills/demo/link`);
  git(u.repo, 'commit', '-q', '-m', 'link');
  assert.throws(() => lerSkill(u.repo, git(u.repo, 'rev-parse', 'HEAD'), 'skills/demo'), /link simbólico/);
});

test('instala em ~/.claude/skills e em ~/.agents/skills, com o caminho trocado pelo destino real', () => {
  const u = upstream();
  const home = tmp();
  fs.mkdirSync(path.join(home, '.claude'));
  fs.mkdirSync(path.join(home, '.codex'));
  const ops = planTerceiros(home, [fonte(u, u.v1)], { cacheDir: tmp() });
  assert.deepEqual(ops.map((o) => path.relative(home, o.destino)).sort(), [path.join('.agents', 'skills', 'demo'), path.join('.claude', 'skills', 'demo')]);
  silence(() => aplicar(ops));
  const dest = path.join(home, '.claude/skills/demo');
  assert.equal(fs.readFileSync(path.join(dest, 'SKILL.md'), 'utf8').split('\n')[3], `python3 "${dest.replace(/\\/g, '/')}/scripts/run.py"`);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dest, '.vjp-terceiros.json'), 'utf8')).commit, u.v1);
});

test('sem CLI que leia ~/.agents, não cria ~/.agents', () => {
  const u = upstream();
  const home = tmp();
  fs.mkdirSync(path.join(home, '.claude'));
  const ops = planTerceiros(home, [fonte(u, u.v1)], { cacheDir: tmp() });
  assert.equal(ops.length, 1);
});

test('skill da pessoa (sem marcador) não é sobrescrita: vira aviso e o --check sai 1', () => {
  const u = upstream();
  const home = tmp();
  const dest = path.join(home, '.claude/skills/demo');
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(path.join(dest, 'SKILL.md'), 'minha versão\n');
  const cfg = path.join(tmp(), 'cfg.json');
  fs.writeFileSync(cfg, JSON.stringify({ fontes: [fonte(u, u.v1)] }));
  assert.equal(silence(() => main(['--home', home, '--config', cfg, '--cache', tmp()])), 0);
  assert.equal(fs.readFileSync(path.join(dest, 'SKILL.md'), 'utf8'), 'minha versão\n');
  assert.equal(silence(() => main(['--check', '--home', home, '--config', cfg, '--cache', tmp()])), 1);
});

test('skill mantida fora do instalador (sem marcador, listada na config) não é tocada e o --check sai 0', () => {
  const u = upstream();
  const home = tmp();
  const dest = path.join(home, '.claude/skills/demo');
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(path.join(dest, 'SKILL.md'), 'versão da pessoa\n');
  const cfg = path.join(tmp(), 'cfg.json');
  fs.writeFileSync(cfg, JSON.stringify({ mantidasForaDoInstalador: ['demo'], fontes: [fonte(u, u.v1)] }));
  assert.equal(silence(() => main(['--check', '--home', home, '--config', cfg, '--cache', tmp()])), 0);
  assert.equal(silence(() => main(['--home', home, '--config', cfg, '--cache', tmp()])), 0);
  assert.equal(fs.readFileSync(path.join(dest, 'SKILL.md'), 'utf8'), 'versão da pessoa\n');
  assert.ok(!fs.existsSync(path.join(dest, '.vjp-terceiros.json')));
});

test('--check acusa versão velha; reinstalar troca para o commit novo e remove arquivo que saiu', () => {
  const u = upstream();
  const home = tmp();
  fs.mkdirSync(path.join(home, '.claude'));
  const cache = tmp();
  const cfg = path.join(tmp(), 'cfg.json');
  fs.writeFileSync(cfg, JSON.stringify({ fontes: [fonte(u, u.v1)] }));
  silence(() => main(['--home', home, '--config', cfg, '--cache', cache]));
  fs.writeFileSync(path.join(home, '.claude/skills/demo/sobra.txt'), 'x');
  fs.writeFileSync(cfg, JSON.stringify({ fontes: [fonte(u, u.v2)] }));
  assert.equal(silence(() => main(['--check', '--home', home, '--config', cfg, '--cache', cache])), 1);
  assert.equal(silence(() => main(['--home', home, '--config', cfg, '--cache', cache])), 0);
  assert.equal(silence(() => main(['--check', '--home', home, '--config', cfg, '--cache', cache])), 0);
  const dest = path.join(home, '.claude/skills/demo');
  assert.equal(fs.readFileSync(path.join(dest, 'scripts/run.py'), 'utf8'), 'print(2)\n');
  assert.ok(!fs.existsSync(path.join(dest, 'sobra.txt')));
});

test('config do repo: todo commit é hash completo de 40 caracteres', () => {
  const cfg = JSON.parse(fs.readFileSync(new URL('../../config/skills-terceiros.json', import.meta.url), 'utf8'));
  assert.ok(cfg.fontes.length >= 3);
  for (const f of cfg.fontes) assert.match(f.commit, /^[0-9a-f]{40}$/, f.repo);
});
