# MCP sob demanda (modo enxuto)

Cada sessão do Claude Code **spawna os MCPs do config**. Lista global × N sessões = RAM demais.

**Nenhum MCP global.** O plugin e o `mcp-global.json` vão vazios. Carregue um perfil por tarefa:

| Perfil | Quando | Claude | Codex |
|---|---|---|---|
| `nenhum` | código sem browser/DB/docs | `vjp-claude.sh nenhum` | `vjp-codex.sh nenhum` |
| `front-qa` | E2E Playwright | `vjp-claude.sh front-qa` | `vjp-codex.sh front-qa` |
| `front-qa-chrome` | inspeção CDP | `vjp-claude.sh front-qa-chrome` | `vjp-codex.sh front-qa-chrome` |
| `db` | EXPLAIN / schema | `vjp-claude.sh db` | `vjp-codex.sh db` |
| `explorar` | grafo de código | `vjp-claude.sh explorar` | `vjp-codex.sh explorar` |
| `docs` | Context7 | `vjp-claude.sh docs` | `vjp-codex.sh docs` |

Claude (oficial):

```bash
claude --strict-mcp-config --mcp-config ~/.harness/machine/mcp/docs.json
```

`--strict-mcp-config` ignora servidores do settings/plugin e usa **só** o arquivo.

Codex: não há `--strict-mcp-config`. O wrapper `vjp-codex.sh` cria um `CODEX_HOME` temporário com o TOML do perfil (auth copiada de `~/.codex`). Alternativa: mesclar o bloco `[mcp_servers]` à mão e tirar depois.

**Nunca** Playwright e chrome-devtools na mesma sessão (R1: 1 browser).
