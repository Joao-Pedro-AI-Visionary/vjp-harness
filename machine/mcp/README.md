# MCP sob demanda (modo enxuto)

Cada sessão do Claude Code **spawna os MCPs do config**. Lista global × N sessões = RAM demais.

**Nenhum MCP global.** O plugin e o `mcp-global.json` vão vazios. Carregue um perfil por tarefa (`machine/mcp/profiles/`).

Isso economiza **RAM e processos**, não tokens: o Claude Code adia as definições de MCP (tool search).

| Perfil | Quando | Claude | Codex |
|---|---|---|---|
| `nenhum` | código sem browser/DB/docs | `node vjp-claude.mjs nenhum` | `vjp-codex.sh nenhum` |
| `front-qa` | E2E Playwright | `node vjp-claude.mjs front-qa` | `vjp-codex.sh front-qa` |
| `front-qa-chrome` | inspeção CDP | `node vjp-claude.mjs front-qa-chrome` | `vjp-codex.sh front-qa-chrome` |
| `db` | EXPLAIN / schema | `node vjp-claude.mjs db` | `vjp-codex.sh db` |
| `explorar` | grafo de código | `node vjp-claude.mjs explorar` | `vjp-codex.sh explorar` |
| `docs` | Context7 | `node vjp-claude.mjs docs` | `vjp-codex.sh docs` |
| `planner` / `reviewer` | memória `.gbrain` + grafo | `node vjp-claude.mjs planner` | overlay |

Claude (oficial):

```bash
claude --strict-mcp-config --mcp-config ~/.harness/machine/mcp/profiles/docs.json
```

`--strict-mcp-config` ignora servidores do settings/plugin e usa **só** o arquivo.

Codex: não há `--strict-mcp-config`. O wrapper `vjp-codex.sh` cria um `CODEX_HOME` temporário com o TOML do perfil (auth copiada de `~/.codex`). Alternativa: mesclar o bloco `[mcp_servers]` à mão e tirar depois.

**Nunca** Playwright e chrome-devtools na mesma sessão (R1: 1 browser).
