#!/usr/bin/env node

/**
 * Verificador Adversarial - Gate das 5 Evidências (Metodologia V-JP)
 * Uso: node verify-adversarial-gate.js <evidencias.json>
 */

const fs = require('fs');
const path = require('path');

const filePath = process.argv[2];

if (!filePath) {
  console.log(`
Uso: node verify-adversarial-gate.js <arquivo-evidencias.json>

Exemplo de schema esperado no arquivo:
{
  "feature": "diagnostico-rural",
  "evidencias": {
    "contrato": { "passou": true, "detalhe": "Status 201 e schema validado" },
    "ui_playwright": { "passou": true, "detalhe": "Console 0 erros, network 0 falhas" },
    "db_select_real": { "passou": true, "detalhe": "Linha id=123 confirmada no postgres" },
    "caminhos_ruins": { "passou": true, "detalhe": "401 e 400 testados e respondidos" },
    "performance_n1": { "passou": true, "detalhe": "Query única com join, 120ms" }
  }
}
`);
  process.exit(1);
}

try {
  const data = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), filePath), 'utf8'));
  const ev = data.evidencias || {};

  const itens = [
    { key: 'contrato', label: '1. Contrato de API (Status & Payload Schema)' },
    { key: 'ui_playwright', label: '2. UI Playwright / DevTools (Console & Network limpos)' },
    { key: 'db_select_real', label: '3. Persistência PostgreSQL (SELECT real comprovado)' },
    { key: 'caminhos_ruins', label: '4. Caminhos Ruins (401/403 e 400 tratados)' },
    { key: 'performance_n1', label: '5. Performance & Ausência de N+1 queries' }
  ];

  let falhas = 0;
  console.log(`\n======================================================`);
  console.log(`   GATE ADVERSARIAL V-JP — EVIDÊNCIAS DE SHIP`);
  console.log(`   Feature: ${data.feature || 'Não informada'}`);
  console.log(`======================================================\n`);

  itens.forEach(item => {
    const registro = ev[item.key];
    if (registro && registro.passou === true) {
      console.log(` [PASS] ${item.label}`);
      if (registro.detalhe) console.log(`        └─ Evidência: ${registro.detalhe}`);
    } else {
      console.log(` [FAIL] ${item.label}`);
      console.log(`        └─ Motivo: ${registro ? registro.detalhe : 'Evidência ausente ou não comprovada'}`);
      falhas++;
    }
  });

  console.log(`\n------------------------------------------------------`);
  if (falhas > 0) {
    console.error(`❌ SHIP BLOQUEADO: ${falhas} de 5 evidências falharam ou estão pendentes.`);
    console.error(`Lembrete V-JP: Aprovação de LLM não substitui evidência concreta.`);
    process.exit(1);
  } else {
    console.log(`✅ SHIP APROVADO: Todas as 5 evidências foram comprovadas com sucesso!`);
    process.exit(0);
  }

} catch (err) {
  console.error(`[ERRO] Falha ao processar arquivo de evidências: ${err.message}`);
  process.exit(1);
}
