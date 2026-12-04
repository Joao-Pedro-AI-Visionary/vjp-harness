# Execução unificada — uma regra por tema (R1–R9)

**R1 Paralelismo.** O padrão é **1 executor + 1 revisor independente**. Paralelize só com frentes independentes e contrato definido antes; nunca em tarefa pequena. Número de agentes = o menor entre frentes independentes, teto de hardware e orçamento de tokens. **Teto de hardware padrão: 2 subagentes simultâneos** (3 se todos só lerem; máquina de 8 GB, sessão ociosa custa 400–600 MB). O teto só sobe com medição da Fase 0. Um servidor de dev por vez. Recurso compartilhado (browser CDP, banco, arquivo) força sequência. Fan-in só depois dos portões de cada frente.

**R2 Worktree.** O Maestro (`bsd.js`, headless) sempre isola o EXECUTOR em worktree. Na camada interativa, worktree só para **escrita concorrente** (≥2 frentes no mesmo repo), uma branch por frente, arquivos delimitados. Frente única: branch local, sem worktree. Revisão roda sobre `git diff`, não em worktree nova. Worktree só sai com commits preservados e nada pendente.

**R3 Tentativas.** Teto de **2 tentativas de correção** por task ou portão: Maestro `maxRetries 2`, `test-gate`, rodadas de `pr-review` e `/prepush`. Com orçamento mecânico (`VJP_CODEX=1` ou `VJP_TEST_BUDGET=1`), manda o contador `.bsd/test-budget.json`: Codex 1/1, ou por nível 0:0/0 · 1:1/1 · 2:2/1 · 3:2/2. O stop-continue não zera o contador. Esgotou: entregue se a prova viva estiver verde; senão, reporte **[Falhou]** com os blockers. Nunca "repita até passar".

**R4 Portões de conclusão (precedência).** Os quatro portões, do mais forte ao mais fraco:
1. **Sinal mecânico**: suíte, `test-gate`/prova viva no `HEAD`, `pre-push`. Vermelho bloqueia sempre e nada o sobrepõe.
2. **Ponta a ponta**: `integration-verifier` (subagente) ou `fullstack-validate` (skill). Confere contrato, fluxo real na UI, linha persistida, caminhos ruins e performance. Obrigatório se cruza front→API→DB.
3. **Revisão independente**: `pr-review` e, quando couber, a revisão adversarial. Pode barrar, mas não aprova por cima de vermelho.
4. **Entrega verificada**: checklist "antes de concluir" + formato de resposta. Sem evidência, não está concluído.

O Dial decide quais rodam (`40`). `gates.js` consolida a definição de pronto do pipeline: `spec-presente`, `adr-presente`, `saida-aberta` e `determinismo` bloqueiam; `prova-viva` avisa, e quem barra o push é o `pre-push`.

**R5 Browser.** E2E que vale como sinal roda pelo runner (`playwright test`). O **Playwright MCP** é pinado e **local do projeto** (`.harness/tools`, `config/mcp.json`), nunca global. O **chrome-devtools MCP** (CDP) é a inspeção visual global (screenshot, console, network). Automação de sessão própria só com autorização explícita. Nunca automatize login, contorne OAuth, limite ou pagamento, nem grave token ou cookie em artefato.

**R6 Versões.** Proibido `@latest` em config, MCP e instalação: tudo pinado e verificável (`registry.json`, `--doctor`). Pesquisar a versão mais nova (Fase 3) é recomendado; o escolhido entra **pinado**.

**R7 Arquivos de regra.** Gerados de `core/` por `sync-rules.js`: `AGENTS.md` (Codex, AGY, Cursor), `~/.codex/AGENTS.md`, `CLAUDE.md` (`@imports`), `~/.claude/HARNESS.md`, `~/.gemini/GEMINI.md`, `.agents/rules/`, `.cursor/rules/` e skills. Ninguém espelha à mão; `--check` acusa drift.

**R8 Git e remoto.** Push, branch remota, PR, merge, issue e comentário **só com autorização explícita**. Antes de push, rode `/prepush` (fetch+rebase, segredos, suíte) e revalide após integrar o remoto; nenhum check pendente. Sem force push, `reset --hard` ou limpeza de branch compartilhada sem autorização. Commits rastreáveis, com mensagem `[jp] feat|fix|refactor|docs|test: …`.

**R9 Limpeza.** Encerre só o que **esta** execução iniciou: processos Node/Python, containers temporários, portas, browsers automatizados (sem tocar em sessão pessoal), workers e modelos locais ociosos. **Nunca** apague banco, volume, `.env`, migração ou dado persistente para liberar memória. Registre o encerrado e o ativo.

**R10 Arquivo grande.** Código até **1500 linhas**; acima, divida antes de crescer. Arquivo com mais de 1500 linhas ou 100 KB não se lê inteiro: `rg -n` e leia só o intervalo. Saída montada se edita na fonte. `arquivo-grande.js` barra o que passar (detalhe em `tools/arquivo-grande.md`).
