#!/usr/bin/env bash
# vjp-orfaos.sh — lista (e, com --kill, encerra) processos órfãos de agente/MCP.
# Não mata sessão ativa do João (claude/codex em foreground com TTY).
# Uso:
#   vjp-orfaos.sh list
#   vjp-orfaos.sh kill            # pede confirmação
#   vjp-orfaos.sh kill --yes      # sem pergunta
set -euo pipefail

# Padrões: node/bun MCP, chrome headless de agente, playwright, leftovers.
PADRAO='mcp|chrome-devtools|playwright.*cli|codebase-memory|context7-mcp|postgres-mcp|@playwright/mcp'

listar() {
  ps -eo pid,user,rss,args --no-headers 2>/dev/null | awk -v p="$PADRAO" '
    BEGIN { IGNORECASE=1 }
    $0 ~ p {
      if ($0 ~ /vjp-orfaos/) next
      print
    }
  '
}

cmd="${1:-list}"
yes=0
[ "${2:-}" = "--yes" ] && yes=1
[ "${1:-}" = "kill" ] && [ "${2:-}" = "--yes" ] && yes=1

case "$cmd" in
  list)
    echo "candidatos a órfão (node/bun/chrome/MCP):"
    out="$(listar || true)"
    if [ -z "$out" ]; then
      echo "(nenhum)"
      exit 0
    fi
    echo "$out"
    echo
    echo "RSS em KB na 3ª coluna. Para matar: $0 kill"
    ;;
  kill)
    out="$(listar || true)"
    if [ -z "$out" ]; then
      echo "nada para matar"
      exit 0
    fi
    echo "$out"
    if [ "$yes" != 1 ]; then
      printf "Encerrar estes PIDs? [s/N] "
      read -r ans
      [[ "${ans:-n}" =~ ^[sS]$ ]] || { echo "abortado"; exit 1; }
    fi
    echo "$out" | awk '{print $1}' | while read -r pid; do
      [ -n "$pid" ] || continue
      kill "$pid" 2>/dev/null && echo "SIGTERM $pid" || echo "falhou $pid"
    done
    ;;
  *)
    echo "uso: $0 list|kill [--yes]" >&2
    exit 2
    ;;
esac
