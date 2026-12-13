import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { renderHandoff, writeHandoff, launchHint, SECTIONS } from '../../../machine/bin/vjp-troca-modelo.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('resumo tem as seções obrigatórias e não recusa /model', () => {
  const md = renderHandoff({
    objetivo: 'fechar o typecheck',
    decisoes: ['ficar no Nest'],
    arquivos: ['src/a.ts'],
    passoAtual: 'corrigir o DTO',
    proximos: ['rodar tsc', 'commit'],
    testesFalhando: ['npm test — 2 failing'],
    destino: 'claude-haiku-5-5',
  });
  for (const s of SECTIONS) assert.match(md, new RegExp(`## ${s}`));
  assert.match(md, /somente este arquivo/);
  assert.doesNotMatch(md, /proibido|bloquead/i);
});

test('writeHandoff grava stamp e latest em .bsd/', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vjp-handoff-'));
  const { abs, latest, text } = writeHandoff(root, { objetivo: 'x', destino: 'codex' }, { now: new Date('2026-12-13T15:00:00Z') });
  assert.ok(abs.endsWith('handoff-2026-12-13T15-00-00.md'));
  assert.equal(path.basename(latest), 'handoff.md');
  assert.equal(fs.readFileSync(latest, 'utf8'), text.endsWith('\n') ? text : `${text}\n`);
  assert.match(launchHint('codex'), /sessão NOVA do Codex/i);
  assert.match(launchHint('claude-haiku-5-5'), /claude --model claude-haiku-5-5/);
});

test('skill troca-modelo existe e não bloqueia /model', () => {
  const sk = fs.readFileSync(path.join(REPO, 'machine/export/skills/troca-modelo/SKILL.md'), 'utf8');
  assert.match(sk, /^name: troca-modelo/m);
  assert.match(sk, /Nunca bloqueia/);
  assert.match(sk, /\.bsd\/handoff\.md/);
  assert.match(sk, /Claude para Codex/);
});
