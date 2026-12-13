---
name: troca-modelo
description: Handoff barato quando a cota/tokens acabam. Grava um resumo em .bsd/handoff.md e manda abrir sessão NOVA no outro modelo/CLI (Claude↔Codex ou modelo mais barato). Use quando pedirem troca-modelo, acabar a cota, 429, usage limit, mudar para Haiku/Codex/Sonnet no meio da tarefa, ou "continua noutro modelo". Nunca bloqueia /model na sessão atual.
user-invocable: true
---

# troca-modelo — cota acabou, continue barato

Trocar o modelo **na mesma sessão** (`/model`) funciona, mas a doc de prompt cache diz que o próximo turno relê o prefixo inteiro (caro). **Recomendação, nunca bloqueio:** se a cota acabou e a tarefa precisa terminar, use este handoff.

## Quando usar

- Limite de uso, 429, “usage limit”, tokens da sessão esgotados.
- Passar de Claude para Codex (ou o contrário), ou para um modelo mais barato (Haiku, Luna).
- O João pediu `troca-modelo` / `/troca-modelo`.

Não use para o plano normal “Opus planeja, Sonnet executa” na mesma conversa — isso é subagent ou sessão nova **por desenho**. Se ele **precisa** `/model` agora, obedeça; só avise o custo.

## Procedimento (você executa)

1. Preencha o resumo (curto: o destino não deve reler o histórico).
2. Grave o arquivo:

```bash
node %USERPROFILE%/.harness/machine/bin/vjp-troca-modelo.mjs --destino <claude-haiku-5-5|codex|claude-sonnet-5-5> --objetivo "..." --passo "..."
```

Linux/macOS: `node ~/.harness/machine/bin/vjp-troca-modelo.mjs ...`  
JSON no stdin ou `--from-json` com: `objetivo`, `decisoes`, `arquivos`, `passoAtual`, `proximos`, `testesFalhando`, `destino`.

O script escreve `.bsd/handoff-<stamp>.md` e copia para `.bsd/handoff.md`. Se `arquivos` vier vazio, usa `git status --porcelain`.

3. **Não** continue nesta sessão. Mostre o comando da sessão nova (o script imprime o hint).
4. Sessão nova: primeira mensagem só `leia .bsd/handoff.md e continue o passo atual`. Sem `/continue` da sessão antiga.

## O que o resumo deve ter (obrigatório)

| Campo | Conteúdo |
|---|---|
| Objetivo | o que ainda precisa ficar pronto |
| Decisões | ADRs / escolhas já tomadas (1 linha cada) |
| Arquivos tocados | paths |
| Passo atual | exatamente onde parou |
| Próximos passos | 3–7 itens |
| Testes falhando | comando + trecho da falha, ou “nenhum” |

Proibido colar log enorme, diff completo ou as regras do harness no handoff.

## Destinos típicos

| Situação | Destino |
|---|---|
| Cota Claude, tarefa de código | Codex (`vjp-codex.ps1` / `codex`) |
| Cota Claude, falta pouco | `claude --model claude-haiku-5-5` sessão nova |
| Cota Codex | Claude sessão nova + `.bsd/handoff.md` |

## O que você NÃO faz

- Não recusar `/model` nem dizer que é proibido.
- Não reabrir o histórico na sessão nova.
- Não spawnar dois modelos pesados ao mesmo tempo (R1).
