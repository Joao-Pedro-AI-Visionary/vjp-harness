# Nota (legado): WSL

O modo enxuto do harness **não usa WSL**. João desinstalou o Ubuntu/WSL; Claude Code e Codex rodam no **Windows nativo** (`%UserProfile%\.harness`, PowerShell).

Se alguém ainda tiver WSL:

- Não há `.wslconfig` neste repo. Limite RAM/CPU no próprio Windows (Gerenciador de Tarefas) e no Docker Desktop.
- Não rode uma sessão no WSL e outra no Windows ao mesmo tempo — duplica Node/MCP.
- `wsl --shutdown` só faz sentido se o WSL ainda existir.

Docker Desktop no Windows precisa de **WSL2 ou Hyper-V**. Sem isso, pule containers (Postgres MCP via `uvx` no Windows, não via `docker run`).
