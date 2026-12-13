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

function Get-CliVersion([string]$Bin) {
  try { (& $Bin --version 2>$null | Out-String).Trim() } catch { '' }
}
function Test-VersionAtLeast([string]$Found, [string]$Min) {
  $fa = @($Found -replace '[^\d.].*', '' -split '\.' | ForEach-Object { [int]($_ -replace '\D','') })
  $ma = @($Min -split '\.' | ForEach-Object { [int]$_ })
  while ($fa.Count -lt 3) { $fa += 0 }
  while ($ma.Count -lt 3) { $ma += 0 }
  for ($i = 0; $i -lt 3; $i++) {
    if ($fa[$i] -gt $ma[$i]) { return $true }
    if ($fa[$i] -lt $ma[$i]) { return $false }
  }
  return $true
}
$claudeMin = '2.1.346'
$codexMin = '0.177.4'
$cv = Get-CliVersion 'claude'
Write-Host "claude: $cv"
if (-not $cv -or -not (Test-VersionAtLeast $cv $claudeMin)) {
  Write-Warning "Claude Code minimo $claudeMin (changelog: RAM no Windows). Atual: $cv"
}
$xv = Get-CliVersion 'codex'
Write-Host "codex: $xv"
if (-not $xv -or -not (Test-VersionAtLeast $xv $codexMin)) {
  Write-Warning "Codex CLI minimo $codexMin. Atual: $xv"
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
$codexHome = Join-Path $env:USERPROFILE '.codex'
New-Item -ItemType Directory -Force -Path $codexHome | Out-Null
foreach ($perfil in @('leve.config.toml', 'pesado.config.toml')) {
  $src = Join-Path $dest "machine\codex\$perfil"
  if (Test-Path $src) { Copy-Item $src (Join-Path $codexHome $perfil) -Force }
}
Write-Host 'MCP: use node machine\bin\vjp-claude.mjs <docs|db|front-qa|planner|reviewer>'
Write-Host 'Codex perfis: %USERPROFILE%\.codex\leve.config.toml e pesado.config.toml'
Write-Host 'Teto: .\vjp-sessao.ps1 check   orfaos: .\vjp-orfaos.ps1'
Write-Host 'Ollama: .\aplicar-enxuto.ps1'
Write-Host "fonte unica: $dest  (nao use copia por projeto como fonte do metodo)"
