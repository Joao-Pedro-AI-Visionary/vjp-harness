# vjp-codex.ps1 — Codex no Windows com overlay MCP do perfil (nao ha --strict-mcp-config).
param(
  [Parameter(Position = 0)]
  [string]$Perfil = 'nenhum',
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$CodexArgs
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
& "$here\vjp-sessao.ps1" acquire
if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$root = Split-Path -Parent $here
$tomlName = switch ($Perfil) {
  { $_ -in @('nenhum', 'none') } { 'nenhum.codex.toml'; break }
  'front-qa' { 'front-qa.codex.toml'; break }
  'front-qa-chrome' { 'front-qa-chrome.codex.toml'; break }
  'db' { 'db.codex.toml'; break }
  'explorar' { 'explorar.codex.toml'; break }
  'docs' { 'docs.codex.toml'; break }
  default { $null }
}
if (-not $tomlName) {
  Write-Error "perfil desconhecido: $Perfil"
  exit 2
}
$toml = Join-Path $root "mcp\$tomlName"
if (-not (Test-Path $toml)) {
  Write-Error "sem overlay Codex: $toml"
  exit 2
}

$overlay = Join-Path $env:TEMP "vjp-codex-$Perfil"
New-Item -ItemType Directory -Force -Path $overlay | Out-Null
$src = Join-Path $env:USERPROFILE '.codex'
if (Test-Path $src) {
  Copy-Item -Path (Join-Path $src '*') -Destination $overlay -Recurse -Force -ErrorAction SilentlyContinue
}
Copy-Item $toml (Join-Path $overlay 'config.toml') -Force
$env:CODEX_HOME = $overlay
& codex @CodexArgs
exit $LASTEXITCODE
