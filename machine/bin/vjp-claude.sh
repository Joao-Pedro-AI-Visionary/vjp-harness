#!/usr/bin/env bash
# vjp-claude.sh — Claude Code com MCP só do perfil da tarefa (nada global).
# Uso: vjp-claude.sh <perfil> [args do claude...]
# Perfis: nenhum | front-qa | front-qa-chrome | db | explorar | docs
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PERFIL="${1:-nenhum}"
shift || true

bash "$ROOT/machine/bin/vjp-sessao.sh" acquire

MCP_DIR="$ROOT/machine/mcp"
case "$PERFIL" in
  nenhum|none|"")
    exec claude --strict-mcp-config --mcp-config "$MCP_DIR/nenhum.json" "$@"
    ;;
  front-qa|front-qa-playwright)
    exec claude --strict-mcp-config --mcp-config "$MCP_DIR/front-qa.json" "$@"
    ;;
  front-qa-chrome)
    exec claude --strict-mcp-config --mcp-config "$MCP_DIR/front-qa-chrome.json" "$@"
    ;;
  db)
    exec claude --strict-mcp-config --mcp-config "$MCP_DIR/db.json" "$@"
    ;;
  explorar)
    exec claude --strict-mcp-config --mcp-config "$MCP_DIR/explorar.json" "$@"
    ;;
  docs)
    exec claude --strict-mcp-config --mcp-config "$MCP_DIR/docs.json" "$@"
    ;;
  *)
    echo "perfil desconhecido: $PERFIL" >&2
    echo "use: nenhum | front-qa | front-qa-chrome | db | explorar | docs" >&2
    exit 2
    ;;
esac
