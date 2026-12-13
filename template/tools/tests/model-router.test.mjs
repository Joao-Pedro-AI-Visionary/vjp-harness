import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  applyModels,
  recommendMidSessionHandoff,
  checkAgentSources,
  claudeModel,
  codexModel,
  cursorModel,
  phaseOfAgent,
  readFrontmatter,
  renderCodexAgent,
  renderCursorAgent,
  wantsCache1h,
  AGY_MODEL,
  AGY_FALLBACK,
  AGENTS_SRC,
} from '../model-router.js';

test('Claude Code: Opus só no review; Sonnet na execução; Haiku no simples', () => {
  for (const id of ['reviewer', 'integration-verifier', 'revisor-evidencias']) {
    assert.equal(claudeModel(id), 'claude-opus-5-5', id);
  }
  for (const id of ['planner', 'nfr-planner', 'nfr-performance-planner', 'executor', 'executor:backend',
    'backend-specialist', 'frontend-specialist', 'db-migration-specialist']) {
    assert.equal(claudeModel(id), 'claude-sonnet-5-5', id);
  }
  assert.equal(claudeModel('researcher'), 'claude-haiku-5-5');
  assert.equal(phaseOfAgent('contract'), null);
  assert.equal(claudeModel('contract'), null);
});

test('revisor-evidencias: só leitura, effort high; Cursor readonly; Codex effort high', () => {
  const md = fs.readFileSync(path.join(AGENTS_SRC, 'revisor-evidencias.md'), 'utf8');
  const fm = readFrontmatter(md);
  assert.equal(fm.fields.effort, 'high');
  const tools = fm.fields.tools.split(',').map((t) => t.trim());
  for (const t of ['Write', 'Edit', 'Bash', 'NotebookEdit']) assert.equal(tools.includes(t), false, t);
  assert.match(md, /\| Afirmação \| Veredito \| Fonte \| Correção \|/);
  assert.match(renderCursorAgent(md), /^readonly: true$/m);
  assert.match(renderCodexAgent(md), /model_reasoning_effort = "high"/);
  // quem escreve não ganha readonly no Cursor
  assert.doesNotMatch(renderCursorAgent(fs.readFileSync(path.join(AGENTS_SRC, 'executor.md'), 'utf8')), /readonly/);
});

test('cache de 1h só em quem espera teste/build', () => {
  for (const id of ['executor', 'backend-specialist', 'frontend-specialist', 'db-migration-specialist', 'integration-verifier']) {
    assert.equal(wantsCache1h(id), true, id);
  }
  for (const id of ['planner', 'reviewer', 'researcher', 'nfr-performance-planner']) {
    assert.equal(wantsCache1h(id), false, id);
  }
});

test('fontmatter versionado bate com a tabela e não cita fable', () => {
  const errors = checkAgentSources();
  assert.deepEqual(errors, []);
  const blob = fs.readdirSync(AGENTS_SRC).filter((f) => f.endsWith('.md')).map((f) => fs.readFileSync(path.join(AGENTS_SRC, f), 'utf8')).join('\n');
  assert.equal(/fable/i.test(blob), false);
});

test('Cursor e Codex recebem o par documentado da fase', () => {
  assert.equal(cursorModel('planner'), 'claude-sonnet-5-5');
  assert.equal(cursorModel('reviewer'), 'claude-opus-5-5');
  assert.equal(cursorModel('executor'), 'claude-sonnet-5-5');
  assert.equal(cursorModel('researcher'), 'claude-haiku-5-5');
  assert.deepEqual(codexModel('reviewer'), { model: 'gpt-6.1-sol', model_reasoning_effort: 'medium' });
  assert.deepEqual(codexModel('researcher'), { model: 'gpt-6-luna', model_reasoning_effort: 'high' });
  assert.equal(AGY_MODEL.applied, false);
  assert.equal(AGY_MODEL.default, 'gemini');
  assert.equal(AGY_FALLBACK.model, 'gemini-pro-orchestrator-neon');
});

test('render Cursor não leva cacheTtl; Codex leva model e effort', () => {
  const md = fs.readFileSync(path.join(AGENTS_SRC, 'executor.md'), 'utf8');
  const cursor = renderCursorAgent(md);
  assert.match(cursor, /"claude-sonnet-5-5"/);
  assert.equal(cursor.includes('cacheTtl'), false);
  assert.equal(cursor.includes('experimental'), false);
  const codex = renderCodexAgent(md);
  assert.match(codex, /model = "gpt-6-luna"/);
  assert.match(codex, /model_reasoning_effort = "high"/);
  assert.equal(codex.includes('cacheTtl'), false);
});

test('troca no meio da sessão é recomendação de handoff, nunca bloqueio', () => {
  const r = recommendMidSessionHandoff('claude-sonnet-5-5', 'claude-haiku-5-5');
  assert.equal(r.block, false);
  assert.equal(r.switch, true);
  assert.equal(r.recommendHandoff, true);
  assert.match(r.reason, /handoff/);
  assert.equal(recommendMidSessionHandoff('claude-sonnet-5-5', 'claude-sonnet-5-5').switch, false);
});

test('apply grava as três CLIs e o Claude conserva o cache de 1h', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vjp-models-'));
  const written = applyModels(root);
  assert.ok(written.length >= 10 * 3);
  const execClaude = fs.readFileSync(path.join(root, '.claude', 'agents', 'executor.md'), 'utf8');
  const fm = readFrontmatter(execClaude);
  assert.equal(fm.fields.model, 'claude-sonnet-5-5');
  assert.equal(fm.fields.experimental.cacheTtl, '1h');
  const planCursor = fs.readFileSync(path.join(root, '.cursor', 'agents', 'planner.md'), 'utf8');
  assert.match(planCursor, /claude-sonnet-5-5/);
  assert.equal(planCursor.includes('cacheTtl'), false);
  const revCodex = fs.readFileSync(path.join(root, '.codex', 'agents', 'reviewer.toml'), 'utf8');
  assert.match(revCodex, /model = "gpt-6\.1-sol"/);
  assert.equal(fs.existsSync(path.join(root, '.gemini')), false);
});

