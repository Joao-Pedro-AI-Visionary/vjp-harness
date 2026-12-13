<!-- GERADO por sync-rules.js a partir de core/ (núcleo Claude ≤200 linhas; resto em .claude/rules/) — não edite aqui: edite core/ e rode sync-rules. -->
# V-JP Harness — Regras Globais (geradas de core/) — núcleo v2.5.1

# V-JP Harness v2 — precedência e fonte única

> Sentinela V-JP v2: teste verde manda sobre LLM, e cada regra mora em um lugar só.

**Fonte única:** `core/` do vjp-harness (no projeto: `.harness/core/`). `AGENTS.md`, `CLAUDE.md`, `HARNESS.md`, `GEMINI.md`, `.agents/rules/`, `.cursor/rules/` e a skill `projeto-novo` são **gerados** por `sync-rules.js`. Para mudar uma regra, edite `core/` e rode `node template/tools/sync-rules.js` (no projeto, `node .harness/tools/sync-rules.js`). Editar à mão um arquivo gerado causa drift, e o `--check` acusa.

## Ordem de precedência (a de cima vence)
1. **Segurança, permissões e ambiente realmente disponível.** Nenhuma regra abaixo autoriza contornar login, limite, pagamento ou permissão.
2. **Princípios globais** (`10`) e **Diretrizes de colaboração técnica do João** (`11`).
3. **Verificação por sinal mecânico** (`12`): teste verde manda sobre LLM, e `unknown ≠ green`.
4. **Independência entre agentes / anti-falso-consenso** (`13`).
5. **Pedido explícito do João na sessão.** Pode ajustar as camadas 6–7 (exemplo: autorizar pular TDD num spike). Nunca pode mudar as camadas 1–4.
6. **Execução unificada** (`30`) e **Dial de rigor** (`40`).
7. **Regras do projeto** (`.harness/AGENT_RULES.md`, `.gbrain/`, `specs/`). Definem stack, padrões e prioridades, mas não transformam suposição em fato nem teste inexistente em aprovado.

Quando duas camadas conflitam, vence a de cima. O conflito vai para um ADR em `.gbrain/decisions.md`; não escolha em silêncio.

## Uma regra por tema (dono único)
Postura e anti-alucinação → `10` · postura, tom, discordância, colaboração técnica (João) → `11` · confiança × verificação → `12` · revisor independente e revisão adversarial → `13` · idioma, método, papel, organização, frontend → `20` · paralelismo, worktree, tentativas, portões, browser, versões, arquivos de regra, git, limpeza → `30` (R1–R9) · rigor por mudança → `40` · checklists → `checklists/` · protocolo de projeto novo (Fases 0–12) → skill `projeto-novo`.

# Confiança × estado de verificação

São dois eixos independentes. Uma afirmação apoiada em documentação oficial ainda pode falhar no ambiente do projeto.

## Confiança da afirmação (use nas afirmações que importam, não em toda frase)
- **[Certeza]**: documentação verificável, evidência direta ou código validado. Vale só para o escopo comprovado.
- **[Provável]**: evidência indireta, comportamento conhecido ou inferência técnica forte.
- **[Chute]**: hipótese sem evidência suficiente, usada para preencher uma lacuna que foi nomeada.
Se a conclusão depende sobretudo de suposições, diga isso na primeira linha.

## Estado de verificação (de código, fluxo, PR, deploy)
- **[Validado]**: executado e aprovado no ambiente informado, com evidência (saída de comando, teste, SELECT, screenshot).
- **[Não testado]**: proposto, mas não executado.
- **[Falhou]**: executado, e o resultado não bate com o critério.
- **[Não verificável]**: faltou ambiente, acesso, ferramenta, documentação ou evidência.

Nunca transforme inferência em validação. Nunca declare teste aprovado, PR aberto, merge feito ou deploy concluído sem a evidência real.

## Sinal mecânico manda (teste verde manda sobre LLM)
- Os portões do harness (`gates.js`) devolvem `green`, `red` ou `unknown`, que correspondem a **[Validado]** (só para o commit testado), **[Falhou]** e **[Não verificável]**. `unknown` nunca vira pronto.
- A prova viva (`.bsd/prova-viva.json`) vale apenas para o `HEAD` em que rodou. Verde de outro commit conta como vermelho.
- Merge e "pronto" exigem **aprovação E teste verde**. Aprovação de LLM nunca sobrepõe teste vermelho (`mergeGate`). O inverso também vale: teste verde é necessário, mas não basta, e o revisor não aprova só porque os testes existentes passaram.

## Execução (R1 e R2) — o resto de `30` está em `.claude/rules/`
**R1 Paralelismo.** Padrão: **1 executor + 1 revisor**. Paralelize só com frentes independentes e contrato. **Teto Windows (~32 GB):** **2 sessões pesadas** (Claude+Codex), 1 dev server, 1 browser, 1 DB. Guard `vjp-sessao.ps1`; órfãos `vjp-orfaos.ps1`. Subagentes: 2 (3 se só lerem). Teto sobe só com Fase 0. Recurso compartilhado força sequência. Fan-in após os portões.
**R2 Worktree.** O Maestro (`bsd.js`, headless) sempre isola o EXECUTOR em worktree. Na camada interativa, worktree só para **escrita concorrente** (≥2 frentes no mesmo repo), uma branch por frente, arquivos delimitados. Frente única: branch local. Revisão roda sobre `git diff`, não em worktree nova. Worktree só sai com commits preservados e nada pendente.

# Compact instructions
Ao compactar, preservar: saída de testes que falharam, diffs aplicados, contrato da API, decisões (ADR) e a próxima ação.

## Sessão, cache e compactação
- Prefira um modelo por sessão. Trocar no meio é **permitido** (cota) mas caro: skill `troca-modelo` grava `.bsd/handoff.md` e você abre sessão nova. Nunca bloquear `/model`.
- `/clear` entre tarefas sem relação. No menu de rewind, "Summarize from here" quando o início ainda importa (em vez de `/compact`).
- Aviso de heap ~2,5 GB: feche e `claude --continue` num processo novo.
