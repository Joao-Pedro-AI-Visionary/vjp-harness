# vjp-claude.ps1 — Claude Code no Windows com MCP só do perfil (nada global).
# Uso: .\vjp-claude.ps1 -Perfil nenhum
# Perfis: nenhum | front-qa | front-qa-chrome | db | explorar | docs
param(
  [Parameter(Position = 0)]
  [string]$Perfil = 'nenhum',
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$ClaudeArgs
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
& "$here\vjp-sessao.ps1" acquire
if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$root = Split-Path -Parent $here
$mcp = Join-Path $root 'mcp\profiles'
$map = @{
  'nenhum'            = 'nenhum.json'
  'none'              = 'nenhum.json'
  'front-qa'          = 'front-qa.json'
  'front-qa-playwright' = 'front-qa.json'
  'front-qa-chrome'   = 'front-qa-chrome.json'
  'db'                = 'db.json'
  'explorar'          = 'explorar.json'
  'docs'              = 'docs.json'
  'planner'           = 'planner.json'
  'reviewer'          = 'reviewer.json'
}
if (-not $map.ContainsKey($Perfil)) {
  Write-Error "perfil desconhecido: $Perfil (nenhum | front-qa | front-qa-chrome | db | explorar | docs | planner | reviewer)"
  exit 2
}
$cfg = Join-Path $mcp $map[$Perfil]
$claude = Get-Command claude -ErrorAction SilentlyContinue
if (-not $claude) {
  Write-Error 'claude nao esta no PATH (instale Claude Code no Windows).'
  exit 1
}
& claude --strict-mcp-config --mcp-config $cfg @ClaudeArgs
exit $LASTEXITCODE
