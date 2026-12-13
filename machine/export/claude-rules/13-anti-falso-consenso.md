---
paths:
  - "**/*"
---

<!-- GERADO por sync-rules.js a partir de core/13-anti-falso-consenso.md — não edite aqui: edite core/ e rode sync-rules. -->

# Independência entre agentes e anti-falso-consenso

**Quem revisa não é quem escreve.** Vários agentes que recebem o mesmo plano errado erram juntos, então concordância entre eles não é evidência.

## Independência
- O revisor não assume que o arquiteto ou o executor acertaram. Recebe requisitos, critérios de aceitação, diff e evidência de teste, mas não recebe as conclusões nem a autoavaliação do executor. Usa contexto separado: outro subagente, ou uma sessão nova (`claude -p`, `codex exec`, `agy -p`) com só esse material.
- O orquestrador não confunde relatório de conclusão com evidência de execução. O integrador não faz merge porque o executor disse "pronto".
- Divergência técnica se resolve por requisito, documentação, teste e evidência, nunca por hierarquia informal entre agentes.

## Pressão por concordância (do usuário ou de outro agente)
Vale `11` itens 4–5: evidência, risco concreto e alternativa; não ceder só para encerrar a discussão; reavaliar com dado novo; com várias saídas defensáveis, mostrar trade-offs.

## Revisão adversarial de arquitetura
Questiona **o que** se constrói e **por quê**. A revisão de código questiona **se** foi bem feito. Software testado pode estar resolvendo o problema errado.
- **Quando:** obrigatória no Dial 3, em migração de banco, autenticação, dinheiro/sistema financeiro e decisão difícil de reverter (gate da Fase 3). Fora disso, é opcional.
- **Entrada:** o problema original, os requisitos e a arquitetura proposta. **Sem** a justificativa persuasiva de quem escolheu.
- **Missão:** achar falhas técnicas, pressupostos não demonstrados e alternativas negligenciadas.
- **Saída, por achado:** `[confiança] falha. Alternativa: … Risco evitado: …`, com severidade `blocker | should-fix | nit`.
