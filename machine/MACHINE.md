# Harness JP — Replicação de Máquina (v2.5.2)

> Alvo **2026-12-13**: Windows nativo (PowerShell, `%UserProfile%\.harness`). Claude Code e Codex no Windows.
> WSL foi desinstalado na máquina do João — nota curta em [`windows/NOTA-WSL.md`](./windows/NOTA-WSL.md).
> Fonte única do método: **`%UserProfile%\.harness`**. Skills do plugin em `plugins/vjp-harness/skills` são **geradas** de `machine/export/skills/` por `template/tools/build-plugin.js` (não edite a cópia).

Instalar:

```powershell
cd <clone-vjp-harness>
powershell -ExecutionPolicy Bypass -File machine\windows\instalar-enxuto.ps1
powershell -ExecutionPolicy Bypass -File machine\windows\aplicar-enxuto.ps1
```

Linux/macOS: `bash machine/bootstrap.sh` (sem WSL). Headroom e MCP globais **não** sobem sozinhos.

## Teto de recursos

| Recurso | Máximo simultâneo |
|---|---|
| Sessões pesadas (Claude + Codex) | **2** (`windows/vjp-sessao.ps1`) |
| Servidor de dev | 1 |
| Browser (Playwright **ou** chrome-devtools) | 1 |
| MCP de banco | 1 |
| Job de GPU (Ollama / CUDA / vídeo) | 1, **janela separada** da de código |

Órfãos: `windows/vjp-orfaos.ps1`. Ordem: [`windows/ORDEM-EXECUCAO.md`](./windows/ORDEM-EXECUCAO.md).

## MCP

Nenhum servidor no settings global nem no plugin. Perfis: [`mcp/README.md`](./mcp/README.md).

## Daemons (opt-in, off)

[`DAEMONS.md`](./DAEMONS.md): CLIProxyAPI `:8317`, proxy `:3099` (removido do template), Hermes, gstack browse, Regente, Headroom serve.

Headroom: **um** proxy compartilhado (`windows/vjp-headroom.ps1`), não wrap por sessão.

## Ollama (variáveis de usuário Windows)

`OLLAMA_KEEP_ALIVE=0`, `OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_NUM_PARALLEL=1` — `aplicar-enxuto.ps1`.

## Docker

Opcional. Docker Desktop exige WSL2 ou Hyper-V. Sem Docker, use `uvx` para Postgres MCP. Se houver Docker: `--memory` e `--cpus` (ver `postgres-mcp.md`).

## Inventário (ferramentas)

Node 24, Bun, uv, Claude Code, Headroom 0.39.1 (opt-in), gbrain sob demanda. Skills leves em `export/skills/` (fonte); gstack **não** vendorizado.

Hooks: PreToolUse Write|Edit → `node <abs>/harness-guard.mjs`; SessionStart → `node <abs>/cli-session-start.mjs claude|codex`. Sem bash e sem `%USERPROFILE%`.

## Changelog deste pacote (recente)

- **2026-12-13 (v2.5.2)** — Instalador enxuto: `.ps1` UTF-8 BOM / ASCII; merge de settings/CLAUDE.md/hooks.json (hooks `node` com caminho absoluto; backup com timestamp).
- **2026-12-13 (v2.5.1)** — Rodada X (Adotar já): mínimos Claude 2.1.346 / Codex 0.177.4, MCP em `profiles/`, hooks Node, limites Codex, permissions.deny, HARNESS curto + `.claude/rules/`, compact, skill `troca-modelo` (handoff, sem bloquear `/model`).
- **2026-12-13 (v2.5.0)** — Modo enxuto Windows nativo: teto 2, MCP por perfil, daemons opt-in, Headroom compartilhado, Ollama via `setx`/User env, instalador `%UserProfile%\.harness`. Sem `.wslconfig`.
- Histórico anterior (v1.22–v2.4, RTK→Headroom, fonte única `core/`): ver `CHANGELOG.md` e o git log. Snapshot antigo de 2026-06-12 (WSL2) está superado.
