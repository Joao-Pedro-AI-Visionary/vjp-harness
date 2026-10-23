---
name: vjp-tdd-library
description: Motor de desenvolvimento Library-First e Test-First estrito da Metodologia V-JP. Cria funcionalidades como bibliotecas standalone com interface de linha de comando (CLI stdin/args/stdout/JSON), executa o ciclo TDD com falha prévia obrigatória e cobertura mínima >=70%, barrando abstrações prematuras e aplicando simplicidade (YAGNI).
---

# V-JP: Library-First & Test-First Engine (vjp-tdd-library)

> **Regras Constitucionais da Metodologia V-JP:**
> - **Artigo I (Library-First):** Feature nasce como lib standalone; cruzar 2+ domínios sem ser lib exige ADR.
> - **Artigo II (CLI Interface):** Toda lib expõe CLI (`stdin`/args $\rightarrow$ `stdout`, erros $\rightarrow$ `stderr`, JSON + humano).
> - **Artigo III (Test-First estrito 🚫):** Teste falha ANTES, passa DEPOIS. PR só com código e sem teste = **bloqueado**. Cobertura $\ge 70\%$ em libs core, $\ge 50\%$ em UI; mínimo 1 teste por handler de erro.
> - **Artigo VII (Simplicidade / YAGNI):** $\le 3$ packages no repo. "Vai precisar" é proibido. Nada que não esteja num requisito de hoje.
> - **Artigo VIII (Anti-Abstração):** Framework direto, sem wrapper "pra caso troque". Repository pattern sem 2+ implementações concretas = proibido. Abstração prematura é a doença nº1 de código gerado por IA.

Inspirado no **Claude Code in Action (Claude Academy - Notas 02 e 03: Agentic Loop de TDD)** e no **AI Fluency for Builders (Nota 12)**.

---

## 1. O Loop Agentic de TDD Estrito

O ciclo de desenvolvimento de qualquer funcionalidade deve seguir rigorosamente as 5 etapas:

```mermaid
flowchart TD
    E1["1. SCAFFOLD DA LIB<br/>Estruturar lib standalone com CLI (Artigos I e II)"]
    E2["2. TEST-FIRST (RED)<br/>Escrever testes unitários e confirmar falha prévia"]
    E3["3. IMPLEMENTAÇÃO MÍNIMA (GREEN)<br/>Escrever código direto sem abstrações extras (YAGNI)"]
    E4["4. REFATORAÇÃO & CLEAN CODE<br/>Tratar erros explicitamente e formatar saídas"]
    E5["5. AUDITORIA DE COBERTURA<br/>Garantir coverage >= 70% e 1 teste por erro"]

    E1 --> E2
    E2 --> E3
    E3 --> E4
    E4 --> E5
```

---

## 2. Anatomia de uma Biblioteca V-JP

Toda lib isolada gerada por esta skill possui a estrutura:

```text
minha-lib/
├── src/
│   ├── index.ts        # Ponto de entrada programático (exporta funções e tipos)
│   ├── cli.ts          # Interface de terminal (lê flags/stdin e cospe JSON no stdout)
│   ├── core.ts         # Regra de negócio pura e livre de dependências de infra
│   └── errors.ts       # Erros de domínio tipados
├── tests/
│   ├── core.test.ts    # Testes unitários do domínio
│   └── cli.test.ts     # Testes de integração da interface CLI
├── package.json        # Declaração do binário (bin) e scripts de test/coverage
└── README.md           # Exemplos de uso programático e via terminal
```

---

## 3. Padrão da Interface CLI (Artigo II)

A CLI de qualquer biblioteca deve:
- Aceitar entrada tanto por argumentos de linha de comando quanto por pipeline `stdin`:
  ```bash
  cat dados.json | minha-lib --format=json
  # ou
  minha-lib --input=dados.json
  ```
- Escrever os dados processados formatados em JSON no `stdout`.
- Direcionar mensagens de erro ou logs de depuração exclusivamente para o `stderr`.
- Retornar código de saída `0` para sucesso e `>0` para falha.

---

## 4. Scaffold Rápido de Biblioteca

Para criar o esqueleto de uma nova lib já em conformidade:
```bash
node ~/.claude/skills/vjp-tdd-library/scripts/scaffold-library.js <nome-da-lib>
```
