#!/usr/bin/env bash
# Wrapper: a lógica mora em harness-guard.mjs (Windows nativo sem bash/jq).
DIR="$(cd "$(dirname "$0")" && pwd)"
exec node "$DIR/harness-guard.mjs"
