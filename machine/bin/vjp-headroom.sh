#!/usr/bin/env bash
# vjp-headroom.sh — proxy Headroom ÚNICO (opt-in). Off por padrão.
# Uso: start | stop | status
set -euo pipefail

PORT="${HEADROOM_PORT:-8790}"
PIDFILE="${XDG_RUNTIME_DIR:-${TMPDIR:-/tmp}}/vjp-harness/headroom.pid"
LOG="${XDG_RUNTIME_DIR:-${TMPDIR:-/tmp}}/vjp-harness/headroom.log"
mkdir -p "$(dirname "$PIDFILE")"
export HEADROOM_BEACON=off

cmd="${1:-status}"

status() {
  if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
    echo "headroom pid=$(cat "$PIDFILE") porta=$PORT"
    return 0
  fi
  echo "headroom parado (opt-in: $0 start)"
  return 1
}

case "$cmd" in
  status) status; exit $? ;;
  stop)
    if [ -f "$PIDFILE" ]; then
      kill "$(cat "$PIDFILE")" 2>/dev/null || true
      rm -f "$PIDFILE"
    fi
    echo "headroom parado"
    ;;
  start)
    if status >/dev/null 2>&1; then
      echo "já no ar"
      exit 0
    fi
    command -v headroom >/dev/null 2>&1 || { echo "headroom não está no PATH"; exit 1; }
    # wrap precisa de um cliente; o proxy compartilhado é `headroom proxy` se existir.
    if headroom proxy --help >/dev/null 2>&1; then
      nohup headroom proxy --port "$PORT" --code-memory none >>"$LOG" 2>&1 &
    elif headroom serve --help >/dev/null 2>&1; then
      nohup headroom serve --port "$PORT" --code-memory none >>"$LOG" 2>&1 &
    else
      echo "Este Headroom não tem 'proxy'/'serve'. Suba uma vez com:" >&2
      echo "  headroom wrap claude --port $PORT --code-memory none" >&2
      echo "As próximas sessões usam ANTHROPIC_BASE_URL=http://127.0.0.1:$PORT (vjp-cch.sh)." >&2
      exit 2
    fi
    echo $! >"$PIDFILE"
    echo "headroom iniciado pid=$(cat "$PIDFILE") log=$LOG"
    ;;
  *)
    echo "uso: $0 start|stop|status" >&2
    exit 2
    ;;
esac
