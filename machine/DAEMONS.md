# Daemons — todos opt-in (off por padrão)

Nada disto sobe no bootstrap nem no `instalar-enxuto.ps1`. Só ligue o que a tarefa pedir, **um** de cada vez.

| Serviço | Porta / path | Padrão | Como ligar |
|---|---|---|---|
| **Headroom** (compressor) | `:8790` | off | `machine\windows\vjp-headroom.ps1 start` — **um** proxy compartilhado, não um por sessão |
| **CLIProxyAPI** | `:8317` | off | binário do CLIProxyAPI, se o João precisar de assinatura pessoal como proxy |
| **Proxy OpenAI local** | `:3099` | off | antigo `CLAUDE_CODE_USE_OPENAI`; **saiu** do `settings.template.json` |
| **Hermes Agent** | `~\.hermes\` | off | CLI à parte; o João dispara na mão. Não é sessão do harness |
| **gstack browse daemon** | skill gstack ~1.5 GB | off | só `/gstack-upgrade` se for usar browse do gstack |
| **Regente** | — | off | orquestrador externo; não iniciar com o harness |

**cch / vjp-cch.ps1:** se `:8790` já escuta, reutiliza. Se não, segue sem compressão (não spawna proxy por sessão). Wrap por sessão só com `VJP_HEADROOM_WRAP=1` (não use na máquina de 32 GB).
