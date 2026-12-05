#!/usr/bin/env bash
# Instala/atualiza a skill /prepush como skill GLOBAL do Claude Code, o hook
# pre-push global do git e a guarda do agente (PreToolUse). Idempotente.
# Roda em Git Bash (Windows) e WSL.
#
#   bash skills/prepush/reinstall.sh            # a partir do clone do vjp-harness
#   PREPUSH_SEM_HOOK=1 bash reinstall.sh        # sem mexer no git config
#   PREPUSH_SEM_GUARDA=1 bash reinstall.sh      # sem registrar a guarda no settings.json
#
# Numa sessão do Claude Code com a guarda ativa, este script só roda se a sessão
# foi aberta com VJP_GATE_MANUTENCAO=1 (spec prepush-rigido §4.6).
set -euo pipefail
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="${PREPUSH_DEST:-$HOME/.claude/skills/prepush}"
nativo() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }

echo "→ skill: $SRC → $DEST"
if [ "$(cd "$SRC" && pwd -P)" != "$(mkdir -p "$DEST" && cd "$DEST" && pwd -P)" ]; then
  rm -rf "$DEST"; mkdir -p "$(dirname "$DEST")"; cp -r "$SRC" "$DEST"
fi
find "$DEST" -type f \( -name '*.sh' -o -name '*.md' -o -name '*.js' \) -exec sed -i 's/\r$//' {} + 2>/dev/null || true
chmod +x "$DEST"/scripts/*.sh "$DEST"/scripts/*.js "$DEST"/reinstall.sh
bash -n "$DEST/scripts/gate.sh"
node --check "$DEST/scripts/guarda-gate.js"

if [ "${PREPUSH_SEM_HOOK:-0}" != "1" ]; then
  echo "→ hook global: ~/.githooks/pre-push"
  mkdir -p "$HOME/.githooks"; cp "$DEST/scripts/pre-push-hook.sh" "$HOME/.githooks/pre-push"; chmod +x "$HOME/.githooks/pre-push"
  git config --global core.hooksPath "$HOME/.githooks"
fi

# Organizações com branch compartilhada e merge humano (regra da guarda). É dado da
# máquina, não do código: PREPUSH_ORGS_PROTEGIDAS="MinhaOrg,OutraOrg" bash reinstall.sh
if [ -n "${PREPUSH_ORGS_PROTEGIDAS:-}" ]; then
  for org in $(printf '%s' "$PREPUSH_ORGS_PROTEGIDAS" | tr ',;' '  '); do
    if ! git config --global --get-all prepush.org-protegida 2>/dev/null | grep -qixF "$org"; then
      git config --global --add prepush.org-protegida "$org"
    fi
    echo "→ organização protegida: $org"
  done
fi

if [ "${PREPUSH_SEM_GUARDA:-0}" != "1" ]; then
  echo "→ guarda do agente: ~/.claude/hooks/guarda-gate.js (PreToolUse)"
  mkdir -p "$HOME/.claude/hooks"; cp "$DEST/scripts/guarda-gate.js" "$HOME/.claude/hooks/guarda-gate.js"
  GUARDA="$(nativo "$HOME/.claude/hooks/guarda-gate.js")"
  # No WSL o hook roda sem nvm carregado: caminho absoluto do node.
  if command -v cygpath >/dev/null 2>&1; then NODE_CMD="node"; else NODE_CMD="$(command -v node)"; fi
  node - "$(nativo "$HOME/.claude/settings.json")" "$NODE_CMD \"$GUARDA\"" <<'JS'
const fs = require('fs');
const [arquivo, comando] = process.argv.slice(2);
let texto = '';
let cfg = {};
if (fs.existsSync(arquivo)) {
  texto = fs.readFileSync(arquivo, 'utf8');
  try { cfg = JSON.parse(texto); } catch (e) { console.error(`settings.json ilegível, não mexi: ${e.message}`); process.exit(1); }
}
cfg.hooks = cfg.hooks || {};
const pre = (cfg.hooks.PreToolUse || [])
  .map((e) => ({ ...e, hooks: (e.hooks || []).filter((h) => !/guarda-gate/.test(h.command || '')) }))
  .filter((e) => e.hooks.length > 0);
for (const matcher of ['Bash|PowerShell', 'Write|Edit|MultiEdit|NotebookEdit']) {
  pre.push({ matcher, hooks: [{ type: 'command', command: comando, timeout: 15, statusMessage: 'Guarda do gate: conferindo…' }] });
}
cfg.hooks.PreToolUse = pre;
const novo = `${JSON.stringify(cfg, null, 2)}\n`;
if (novo !== texto) {
  if (texto) fs.writeFileSync(`${arquivo}.pre-guarda-${new Date().toISOString().replace(/[:.]/g, '-')}`, texto);
  fs.writeFileSync(arquivo, novo);
  console.log(`  registrada em ${arquivo}`);
} else {
  console.log('  já registrada');
}
JS
fi

if command -v gitleaks >/dev/null 2>&1; then echo "→ gitleaks: $(gitleaks version 2>/dev/null | head -1)"
else echo "⚠ gitleaks ausente — o gate usa a varredura interna. Instale: winget install Gitleaks.Gitleaks | brew install gitleaks | apt/binário da release"; fi
echo "✓ /prepush instalada em $DEST"
