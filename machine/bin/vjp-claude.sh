#!/usr/bin/env bash
# vjp-claude.sh — Claude Code com MCP só do perfil da tarefa (nada global).
# Uso: vjp-claude.sh <perfil> [args do claude...]
# Perfis: nenhum | front-qa | front-qa-chrome | db | explorar | docs
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PERFIL="${1:-nenhum}"
shift || true

bash "$ROOT/machine/bin/vjp-sessao.sh" acquire

exec node "$ROOT/machine/bin/vjp-claude.mjs" "$PERFIL" "$@"
