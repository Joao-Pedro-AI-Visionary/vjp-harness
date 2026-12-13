---
paths:
  - "**/*"
---

<!-- GERADO por sync-rules.js a partir de core/30-execucao.md — não edite aqui: edite core/ e rode sync-rules. -->

# Execução unificada — uma regra por tema (R1–R9)

**R1 Paralelismo.** Padrão: **1 executor + 1 revisor**. Paralelize só com frentes independentes e contrato. **Teto Windows (~32 GB):** **2 sessões pesadas** (Claude+Codex), 1 dev server, 1 browser, 1 DB. Guard `vjp-sessao.ps1`; órfãos `vjp-orfaos.ps1`. Subagentes: 2 (3 se só lerem). Teto sobe só com Fase 0. Recurso compartilhado força sequência. Fan-in após os portões.

**R2 Worktree.** O Maestro (`bsd.js`, headless) sempre isola o EXECUTOR em worktree. Na camada interativa, worktree só para **escrita concorrente** (≥2 frentes no mesmo repo), uma branch por frente, arquivos delimitados. Frente única: branch local. Revisão roda sobre `git diff`, não em worktree nova. Worktree só sai com commits preservados e nada pendente.

**R3 Tentativas.** Teto de **2 tentativas de correção** por task ou portão: Maestro `maxRetries 2`, `test-gate`, `pr-review` e `/prepush`. Com orçamento mecânico (`VJP_CODEX=1` ou `VJP_TEST_BUDGET=1`), manda o contador `.bsd/test-budget.json`: Codex 1/1, ou por nível 0:0/0 · 1:1/1 · 2:2/1 · 3:2/2. Stop-continue não zera o contador. Esgotou: entregue se a prova viva estiver verde; senão, reporte **[Falhou]** com os blockers. Nunca "repita até passar".

**R4 Portões de conclusão (precedência).** Os quatro portões, do mais forte ao mais fraco:
1. **Sinal mecânico**: suíte, `test-gate`/prova viva no `HEAD`, `pre-push`. Vermelho bloqueia; nada o sobrepõe.
2. **Ponta a ponta**: `integration-verifier` (subagente) ou `fullstack-validate` (skill). Confere contrato, fluxo real na UI, linha persistida, caminhos ruins e performance. Obrigatório se cruza front→API→DB.
3. **Revisão independente**: `pr-review` e, quando couber, a revisão adversarial. Pode barrar, mas não aprova por cima de vermelho.
4. **Entrega verificada**: checklist "antes de concluir" + formato de resposta. Sem evidência, não está concluído.

Dial decide quais rodam (`40`). `gates.js` consolida a definição de pronto do pipeline: `spec-presente`, `adr-presente`, `saida-aberta` e `determinismo` bloqueiam; `prova-viva` avisa, e quem barra o push é o `pre-push`.

**R5 Browser e desktop.** E2E válido: `playwright test`. **Sem MCP global.** Perfis `machine/mcp/profiles/` (Playwright **ou** CDP; db; explorar; docs; planner/reviewer). Claude: `--strict-mcp-config` (`vjp-claude.mjs`). Codex: overlay `CODEX_HOME` (`vjp-codex.ps1`). Windows nativo: Claude **não** tem sandbox de Bash — `permissions.deny` no settings; nunca bypass. Codex: `windows.sandbox = "elevated"`. Não automatize login/OAuth nem grave token.

**R6 Versões.** Proibido `@latest` em config, MCP e instalação: tudo pinado e verificável (`registry.json`, `--doctor`). Pesquisar a versão mais nova (Fase 3) é recomendado; o escolhido entra **pinado**.

**R7 Arquivos de regra.** Gerados de `core/` por `sync-rules.js`: `AGENTS.md` (Codex, AGY, Cursor — bundle), `HARNESS.md` (núcleo curto ≤200 linhas), `.claude/rules/` com `paths:` (resto moved, nada apagado), `CLAUDE.md` (`@imports`), `~/.gemini/GEMINI.md`, `.agents/rules/`, `.cursor/rules/` e skills. Ninguém espelha à mão; `--check` acusa drift.

**R8 Git e remoto.** Push, branch remota, PR, merge, issue e comentário **só com autorização explícita**. Antes de push, rode `/prepush` (fetch+rebase, segredos, suíte) e revalide após integrar o remoto; nenhum check pendente. Sem force push, `reset --hard` nem limpeza de branch compartilhada sem autorização. Commits rastreáveis: `[jp] feat|fix|refactor|docs|test: …`.

**R9 Limpeza.** Encerre o que **esta** execução iniciou. Órfãos: `vjp-orfaos.ps1`. Nunca apague banco, volume, `.env` ou migração. Docker é opcional (Desktop: WSL2 ou Hyper-V).

**R10 Arquivo grande.** Código até **1500 linhas**; acima, divida antes de crescer. Arquivo com mais de 1500 linhas ou 100 KB não se lê inteiro: `rg -n` e leia só o intervalo. Saída montada se edita na fonte. `arquivo-grande.js` barra o que passar (detalhe em `tools/arquivo-grande.md`).
