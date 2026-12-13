#!/usr/bin/env bash
# vjp-codex.sh — Codex com MCP só do perfil (não há --strict-mcp-config no Codex).
# Equivalente: CODEX_HOME temporário com config.toml mínimo + [mcp_servers] do perfil.
# Uso: vjp-codex.sh <perfil> [args do codex...]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PERFIL="${1:-nenhum}"
shift || true

bash "$ROOT/machine/bin/vjp-sessao.sh" acquire

TOML="$ROOT/machine/mcp/${PERFIL}.codex.toml"
if [ "$PERFIL" = "front-qa" ]; then
  TOML="$ROOT/machine/mcp/front-qa.codex.toml"
fi
if [ "$PERFIL" = "nenhum" ] || [ "$PERFIL" = "none" ]; then
  TOML="$ROOT/machine/mcp/nenhum.codex.toml"
fi
[ -f "$TOML" ] || { echo "sem overlay Codex para perfil $PERFIL ($TOML)" >&2; exit 2; }

HOME_OVER="${XDG_RUNTIME_DIR:-${TMPDIR:-/tmp}}/vjp-codex-$PERFIL"
mkdir -p "$HOME_OVER"
# Preserva login: aponta o overlay para o config de auth se existir.
if [ -d "$HOME/.codex" ]; then
  # Copia auth se houver; mescla mcp do perfil.
  cp -a "$HOME/.codex/." "$HOME_OVER/" 2>/dev/null || true
fi
{
  echo "# vjp-harness: overlay MCP da sessão (perfil $PERFIL)"
  cat "$TOML"
} >"$HOME_OVER/config.toml.mcp-snippet"
# Se já existe config.toml no overlay, anexa o bloco mcp (simples: substitui mcp_servers).
if [ -f "$HOME_OVER/config.toml" ]; then
  awk 'BEGIN{skip=0} /^\[mcp_servers/{skip=1; next} /^\[/ && skip{skip=0} !skip{print}' "$HOME_OVER/config.toml" >"$HOME_OVER/config.toml.tmp"
  cat "$HOME_OVER/config.toml.tmp" "$TOML" >"$HOME_OVER/config.toml"
  rm -f "$HOME_OVER/config.toml.tmp"
else
  cp "$TOML" "$HOME_OVER/config.toml"
fi

export CODEX_HOME="$HOME_OVER"
exec codex "$@"
