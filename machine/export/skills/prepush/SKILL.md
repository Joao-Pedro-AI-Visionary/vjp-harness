---
name: prepush
description: Gate rígido de segurança e qualidade antes de QUALQUER push ou PR — pull/rebase obrigatório, segredos (gitleaks), estático, a aplicação SOBE (build + DI do Nest), suíte completa, integração contra Postgres descartável, colisão com o trabalho de outras pessoas, depois test-gate, pr-review e /code-review, e só então push/PR. Use quando o usuário pedir para subir, dar push, abrir PR, "mandar pro remoto", "rodar o prepush", validar antes de subir, ou ao terminar qualquer trabalho que vá para uma branch compartilhada.
user-invocable: true
---

# prepush — nada sobe sem passar pelas camadas

Uma branch só vai para o remoto depois de atravessar, **nesta ordem**, as camadas abaixo. As camadas 0–8 são um script determinístico; as 9–11 são suas e reusam os portões do harness V-JP (`test-gate`, `pr-review`, `dial`, `prova-viva`). Camada bloqueada **para o fluxo**: corrija o código, rode de novo, siga.

## Por que é rígido (incidente de 12/09/2026)

No PR #129 do `CoverPay-Backend`, o gate bloqueou o push três vezes. A sessão do agente reescreveu o comando de teste do gate (`.bsd/testcmd-unit.sh`) para rodar só um recorte, e o push passou. O código injetava um caso de uso que o módulo dono não exportava: passa em tsc, build e teste unitário, e só quebra quando o Nest sobe. O PR foi mergeado com a `homol` 8 commits à frente, o deploy caiu e foi revertido sem aviso, e derrubou junto o trabalho de outra pessoa. Spec: `vjp-harness/specs/prepush-rigido/spec.md`.

## Regras invioláveis

- **Gate vermelho = pare e leve ao usuário** com a saída real. Nunca mude o comando, a config (`git config prepush.*`, `core.hooksPath`), o `.bsd/testcmd*`, o gate, o hook ou os recibos para fazer um push passar. A guarda `guarda-gate.js` bloqueia isso; tentar contornar é falta grave.
- **Nunca** `--no-verify`, `-c core.hooksPath`, `HUSKY=0`, `--skip` de camada obrigatória nem `PREPUSH_EMERGENCIA`. Emergência é decisão do humano, no terminal dele, e fica registrada em `~/.prepush-emergencias.log`.
- **Pull antes de push, sempre.** A camada 1 faz `fetch` + `rebase`; conflito é resolvido com o usuário olhando, nunca com `--force`. `--force-with-lease` só na sua feature branch, depois de rebase.
- **Repo de organização protegida** (`git config --global prepush.org-protegida`, gravado pelo `reinstall.sh` com `PREPUSH_ORGS_PROTEGIDAS`): push só em feature branch; PR para a base; **merge é humano, no GitHub, com CI verde**. Push direto em branch compartilhada (`homol`, `main`, `master`, `prod`, `develop`) e `gh pr merge` são bloqueados pela guarda. Sem organização configurada, a regra não se aplica.
- **Revalidar antes do merge:** se a base andou desde o seu último push, rebase + `/prepush` de novo antes de pedir merge. O que foi testado precisa ser o que o merge vai produzir.
- Sem evidência, não está pronto (harness §8.5): a resposta final cola a saída real do gate.
- Não spawne subagentes em paralelo daqui (§1.6). `/code-review` já roda em subagente próprio; espere ele terminar.

## Camadas 0–8 · gate mecânico (script)

```bash
bash ~/.claude/skills/prepush/scripts/gate.sh [--base <branch>] [--json /tmp/prepush.json]
```

Perfil detectado pelo gate: **nest** (`@nestjs/core`), **vite** (`vite`) ou **generico**. Em nest/vite a régua é do gate e `prepush.testcmd` é ignorado.

| # | Camada | O que faz | Bloqueia? |
|---|---|---|---|
| 0 | contexto | branch, base (`prepush.base` → upstream → homol/develop/main/master), commits a subir, perfil | — |
| 1 | sync | `fetch`; branch que não contém `origin/<base>` ou o upstream → **rebase** (no hook: **bloqueio**) | sim |
| 2 | segredos | `gitleaks` + varredura interna, `.env` entrando, caminho de máquina pessoal | sim |
| 3 | estatico | typecheck/lint/audit (`prepush.lint off` para lint quebrado de repo alheio) | sim · pulado no hook |
| 4 | sobe | nest: `prisma generate` → `build` → **DI do Nest** (`.github/scripts/verificar-di.js` do repo ou `verificar-di-nest.js` da skill) · vite: `build` | sim |
| 5 | testes | nest: jest completo menos `*.integration.test.ts` · vite: `vitest run` com vitest, senão o script `test` do repo (ex.: `node --test`) · generico: `prepush.testcmd`/`npm test`/`pytest`/`go test` | sim, salvo pré-existente provado |
| 6 | integracao | nest com Prisma: Postgres descartável (Docker, ou `wsl.exe docker` no Windows), `prisma migrate deploy`, `*.integration.test.ts` em 4 shards. Sem Docker ou banco que cai = **bloqueio de ambiente** | sim, salvo pré-existente provado |
| 3b | contrato | Liga no repositório que tem `contratos/guardiao.json` em HEAD (nenhuma lista global; remover em relação à base = bloqueio). Roda o `backend-contract-guardian` na árvore de HEAD: matriz × consumidor × CRUD × tabela, auth, campos, formato de erro, borda, evidência real válida, defeitos, bloqueios, marcas de concluído e mudança sem teste. Também confere o schema: migração da base alterada, migração destrutiva e drift num Postgres descartável. Roda antes de `sobe`. No hook, o primeiro bloqueio encerra as camadas caras | sim |
| 7 | colisao | arquivos desta branch que outra pessoa mudou na base nos últimos 14 dias, com autor e commit (`$TMPDIR/prepush-<repo>/colisao.txt`) | aviso → PR |
| 8 | cobertura | arquivo alterado sem teste vizinho + raio de impacto (`cbm.js`) | aviso → camada 9 |

**Pré-existente é provado pelo gate, não alegado:** suíte vermelha é rodada num worktree de `origin/<base>`. Passa na base = falha **nova**, bloqueia. Falha nas duas = aviso com o nome, e vai para o PR. Base que não roda = bloqueia.

**Recibo por árvore:** camada verde grava `versão:tree` em `$TMPDIR/prepush-<repo>/recibos/` (12 h). O hook reaproveita o que o `/prepush` já provou para a mesma árvore; rebase invalida.

Saída: relatório em stderr, `PREPUSH_RESULT=ok|bloqueado` em stdout, JSON opcional. Códigos: 0 ok, 1 bloqueado, 2 uso/ambiente.

**Camada bloqueada por ambiente** (sem Docker, WSL reiniciou, banco caiu): diga isso ao usuário com a linha do log. Não é "teste quebrado" nem motivo para pular.

## Camada 9 · testes da mudança → skill `test-gate`

Se `~/.claude/skills/test-gate` existir, **invoque a Skill `test-gate`**: ela escreve os specs dos símbolos mudados, roda o comando mais estreito e deixa `.bsd/prova-viva.json` com o carimbo do `HEAD`. Com `.harness/`, o Dial decide: `node .harness/tools/dial.js --class <config|frontend|backend|db|migration|prod> --json` → `stages["test-gate"]`.

Sem a skill: para cada arquivo da camada 8 e cada comportamento novo do diff, escreva testes que **executam a interface pública** e afirmam comportamento observável. Proibido teste que só faz grep/snapshot do fonte. Depois rode o gate de novo. O teste da mudança **se soma** à suíte completa; nunca a substitui.

## Camada 10 · revisão adversarial → `pr-review` + `/code-review` (+ CodeRabbit)

Quem implementou não aprova o próprio código (§8.3):

1. **Skill `pr-review`**: lê `.gbrain/lessons.md`/`decisions.md`, revisa `git diff origin/<base>...HEAD`, saída blocker/should-fix/nit com `file:line`. Rode sempre que a mudança toca auth, dinheiro, dado de cliente, contrato de API ou **módulo de outra pessoa** (camada 7).
2. **`/code-review high`**. **Armadilha:** nesta máquina o nome `code-review` resolve para a skill do plugin GSD (exige `.planning/`). Se ela falar em "phase"/`REVIEW.md`, não rode: dispare um `Agent` general-purpose como revisor independente, só leitura, mesmo formato.
3. **CodeRabbit CLI** (`cr review --base <base> --agent`) ou **Greptile CLI**, se instalados.

Loop: blocker e segurança → corrija → gate de novo → rerevise. **Máximo 2 rodadas**; na terceira, pare e leve ao usuário.

## Camada 11 · subir

1. `.harness/` presente: `node .harness/tools/gates.js --feature <slug> --json` — `prova-viva` vermelho não sobe.
2. `git push -u origin <branch>`. O hook global roda o gate de novo e reaproveita os recibos da mesma árvore.
3. PR quando pedido: `gh pr create --base <base>` com o corpo em blocos:
   - **O que mudou**
   - **Como validar**
   - **Evidência**: resumo do gate (camada · resultado)
   - **Toca código de outros**: a lista da camada 7, mencionando cada autor como revisor (ou "nenhum")
   - **Falhas pré-existentes**: as da camada 5/6 provadas na base (ou "nenhuma")
   - rodapé padrão da sessão
4. `gh pr checks --watch` quando houver CI; vermelho é seu (volta ao gate).
5. **Não mergeie** em repo `CoverpayApp`. Antes de pedir merge, confira se a base andou; se andou, rebase + `/prepush` + push.

## Flags do usuário

| Pedido | Ação |
|---|---|
| `/prepush` | camadas 0–11 sem PR |
| `/prepush --pr` | idem + PR na base |
| `/prepush --base <b>` | força a base |
| `/prepush --sem-revisao` | pula a camada 10 (registrar na resposta) |
| `/prepush --so-gate` | só camadas 0–8, nada de IA |
| `/prepush --instalar-hook` | o **usuário** roda `bash ~/.claude/skills/prepush/reinstall.sh` (numa sessão do Claude só com `VJP_GATE_MANUTENCAO=1`): skill + hook global + guarda do agente |

## Resposta final (obrigatória — formato §8.5)

1. **O que subiu** — branch, base, commits, PR (link).
2. **Camadas** — tabela camada · resultado · evidência (linha real da saída).
3. **Revisão** — blockers corrigidos (`file:line`), should-fix e nits pendentes.
4. **Colisão e pré-existentes** — o que foi citado no PR.
5. **Prova viva** — `.bsd/prova-viva.json @ <commit>` ou "sem harness".
6. **Não verificado** — o que ficou fora (ambiente, ultra não rodado).

Ferramentas, instalação, config por repo e o levantamento de mercado: `reference/camadas-e-mercado.md`.
