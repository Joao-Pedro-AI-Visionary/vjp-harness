# Ordem de execução — janela de código vs janela de GPU

A máquina (Ryzen 7 5700G + RTX 3060) **desliga sozinha** se código e GPU pesam juntos. Separe no tempo.

## Janela de código (padrão)

- No máximo **2** sessões pesadas: Claude Code + Codex **somados**.
- **1** servidor de dev, **1** browser, **1** DB.
- **Ollama descarregado** (`OLLAMA_KEEP_ALIVE=0`; `ollama ps` vazio).
- MCP só do perfil da tarefa (`vjp-claude.ps1`).
- Headroom: um proxy compartilhado, opt-in (`vjp-headroom.ps1 start`).

Antes de abrir a terceira sessão: `.\vjp-sessao.ps1 check` — recusa.

## Janela de GPU (um job por vez)

Só **um** destes: pipeline de vídeo, AutoClip, Ollama, container CUDA.

Não misture com 2 agentes + Chrome + Docker.

## Checagens entre janelas (PowerShell)

```powershell
ollama ps          # deve estar vazio na janela de codigo
nvidia-smi         # se o driver NVIDIA estiver instalado
Get-CimInstance Win32_OperatingSystem | Select-Object FreePhysicalMemory
.\vjp-orfaos.ps1
```

## Docker (opcional)

Docker Desktop exige WSL2 ou Hyper-V. Sem um deles, **não instale Docker só para o harness**. Templates com limite, se o Docker existir:

```powershell
docker run --memory=2g --cpus=2 -i --rm -e DATABASE_URI crystaldba/postgres-mcp:0.3.0 --access-mode=restricted
```

## Todo dia

Feche Claude/Codex, rode `.\vjp-orfaos.ps1 -Kill`, encerre Ollama se não for a janela de GPU.
