# instalar-enxuto.ps1 — instala o vjp-harness em %UserProfile%\.harness (Windows nativo, idempotente).
# Faz backup de copias antigas (~/.local/share/vjp-harness, %UserProfile%\.harness anterior).
# Desliga daemons opt-in no settings do Claude (MCP global, proxy :3099).
# Uso (a partir do clone):
#   powershell -ExecutionPolicy Bypass -File machine\windows\instalar-enxuto.ps1
param(
  [string]$RepoRoot = ''
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $RepoRoot) {
  $RepoRoot = Split-Path -Parent (Split-Path -Parent $here)
}
$RepoRoot = (Resolve-Path $RepoRoot).Path
$dest = Join-Path $env:USERPROFILE '.harness'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $env:USERPROFILE ".harness-backup-$stamp"

function Backup-IfExists {
  param([string]$Path, [string]$Name)
  if (Test-Path $Path) {
    New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null
    $target = Join-Path $backupRoot $Name
    Write-Host "backup $Path → $target"
    Copy-Item -Path $Path -Destination $target -Recurse -Force
  }
}

Write-Host "=== V-JP Harness — instalar fonte unica em $dest ==="
Write-Host "fonte: $RepoRoot"

if (-not (Test-Path (Join-Path $RepoRoot 'VERSION'))) {
  Write-Error "nao parece o repo vjp-harness: $RepoRoot"
  exit 2
}

# Copias antigas (WSL legado + install anterior).
Backup-IfExists -Path (Join-Path $env:USERPROFILE '.local\share\vjp-harness') -Name 'local-share-vjp-harness'
if (Test-Path $dest) {
  Backup-IfExists -Path $dest -Name 'dot-harness'
}

New-Item -ItemType Directory -Force -Path $dest | Out-Null
# Copia o repo sem .git/node_modules pesados.
$exclude = @('.git', 'node_modules', '.mirror', '.worktrees')
Get-ChildItem -Force $RepoRoot | Where-Object { $exclude -notcontains $_.Name } | ForEach-Object {
  Copy-Item -Path $_.FullName -Destination (Join-Path $dest $_.Name) -Recurse -Force
}
Write-Host "instalado em $dest"

# Settings Claude: sem MCP global, sem proxy :3099.
$claudeDir = Join-Path $env:USERPROFILE '.claude'
New-Item -ItemType Directory -Force -Path $claudeDir | Out-Null
$settings = Join-Path $claudeDir 'settings.json'
$template = Join-Path $dest 'machine\export\settings.template.json'
if (Test-Path $settings) {
  Copy-Item $settings "$settings.bak-$stamp"
}
if (Test-Path $template) {
  $node = (Get-Command node -ErrorAction SilentlyContinue)
  $nodePath = if ($node) { $node.Source } else { 'node' }
  $raw = Get-Content $template -Raw -Encoding UTF8
  $raw = $raw -replace '/home/usuario', ($env:USERPROFILE -replace '\\', '/')
  $json = $raw | ConvertFrom-Json
  if ($json.PSObject.Properties.Name -contains 'mcpServers') {
    $json.PSObject.Properties.Remove('mcpServers')
  }
  if ($json.PSObject.Properties.Name -contains 'env') {
    $json.PSObject.Properties.Remove('env')
  }
  if ($json.statusLine -and $json.statusLine.command) {
    $sl = Join-Path $claudeDir 'statusline-context.js'
    $json.statusLine.command = "$nodePath $sl"
  }
  ($json | ConvertTo-Json -Depth 20) | Set-Content $settings -Encoding UTF8
  Write-Host "settings.json sem MCP global e sem proxy :3099"
}

# Copia HEADROOM / CLAUDE pointers
foreach ($f in @('HEADROOM.md', 'CLAUDE.md')) {
  $src = Join-Path $dest "machine\export\$f"
  if (Test-Path $src) { Copy-Item $src (Join-Path $claudeDir $f) -Force }
}

Write-Host ''
Write-Host 'Daemons opt-in (off): CLIProxyAPI :8317, proxy :3099, Hermes, gstack browse, Regente, Headroom serve.'
Write-Host 'MCP: use machine\windows\vjp-claude.ps1 -Perfil <docs|db|front-qa|...>'
Write-Host 'Teto: .\vjp-sessao.ps1 check   orfaos: .\vjp-orfaos.ps1'
Write-Host 'Ollama: .\aplicar-enxuto.ps1'
Write-Host "fonte unica: $dest  (nao use copia por projeto como fonte do metodo)"
