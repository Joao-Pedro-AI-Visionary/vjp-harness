#!/usr/bin/env bash
# vjp-cch.sh — abre Claude Code atrás de UM Headroom compartilhado (porta 8790).
# Não sobe um proxy por sessão. Se 8790 estiver vazia, avisa (opt-in) e segue sem compressão,
# a menos que VJP_HEADROOM_WRAP=1 (legado: wrap por sessão — evita na máquina de 32 GB).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PORT="${HEADROOM_PORT:-8790}"

porta_ocupada() {
  if command -v ss >/dev/null 2>&1; then
    ss -ltn 2>/dev/null | grep -qE ":${PORT}[[:space:]]"
  else
    command -v lsof >/dev/null 2>&1 && lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1
  fi
}

bash "$ROOT/machine/bin/vjp-sessao.sh" acquire

if porta_ocupada; then
  export ANTHROPIC_BASE_URL="http://127.0.0.1:${PORT}"
  exec claude "$@"
fi

if [ "${VJP_HEADROOM_WRAP:-0}" = "1" ]; then
  echo "⚠ VJP_HEADROOM_WRAP=1: wrap por sessão (gasta RAM). Prefira: bash machine/bin/vjp-headroom.sh start" >&2
  exec headroom wrap claude --port "$PORT" --code-memory none -- "$@"
fi

echo "Headroom compartilhado não está na porta $PORT (opt-in)." >&2
echo "  subir: bash $ROOT/machine/bin/vjp-headroom.sh start" >&2
echo "  seguindo sem compressão." >&2
exec claude "$@"
