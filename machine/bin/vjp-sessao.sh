#!/usr/bin/env bash
# vjp-sessao.sh — teto de sessões pesadas (Claude Code + Codex somados).
# Uso:
#   vjp-sessao.sh status          # lista e conta
#   vjp-sessao.sh check           # exit 0 se couber mais uma; 1 se já no teto
#   vjp-sessao.sh acquire         # recusa a 3ª (exit 1); avisa no teto
#   vjp-sessao.sh wrap <cmd...>   # acquire + exec
# Override: VJP_MAX_SESSOES=2 (padrão).
set -euo pipefail

MAX="${VJP_MAX_SESSOES:-2}"
LOCK_DIR="${XDG_RUNTIME_DIR:-${TMPDIR:-/tmp}}/vjp-harness"
LOCK_FILE="$LOCK_DIR/sessoes.lock"
mkdir -p "$LOCK_DIR"

# Processos "pesados": binários claude/codex, não MCP/npx/chrome filhos.
listar_pids() {
  ps -eo pid,args --no-headers 2>/dev/null | awk '
    /vjp-sessao\.sh/ { next }
    /grep/ { next }
    /(^|\/)claude( |$)/ && $0 !~ /mcp|npx-mcp|chrome-devtools|playwright/ { print; next }
    /(^|\/)codex( |$)/ && $0 !~ /mcp/ { print }
  '
}

contar() {
  local n
  n="$(listar_pids | wc -l | tr -d ' ')"
  echo "${n:-0}"
}

cmd="${1:-status}"
shift || true

case "$cmd" in
  status)
    n="$(contar)"
    echo "sessões pesadas (claude+codex): $n / $MAX"
    listar_pids || true
    ;;
  check)
    n="$(contar)"
    if [ "$n" -ge "$MAX" ]; then
      echo "⚠ teto de $MAX sessões pesadas atingido ($n). Feche uma antes (claude/codex)." >&2
      echo "    limpeza: bash machine/bin/vjp-orfaos.sh list" >&2
      exit 1
    fi
    echo "ok: $n / $MAX — cabe mais uma sessão"
    ;;
  acquire)
    exec 9>"$LOCK_FILE"
    flock -w 5 9 || { echo "não consegui o lock em $LOCK_FILE" >&2; exit 2; }
    n="$(contar)"
    if [ "$n" -ge "$MAX" ]; then
      echo "recusa: já há $n sessões pesadas (teto $MAX). Não inicie a terceira." >&2
      exit 1
    fi
    echo "ok: $((n + 1)) / $MAX (esta sessão conta depois do spawn)"
    ;;
  wrap)
    "$0" acquire
    exec "$@"
    ;;
  *)
    echo "uso: $0 status|check|acquire|wrap <cmd...>" >&2
    exit 2
    ;;
esac
