# vjp-orfaos.ps1 - lista (e com -Kill encerra) node/bun/chrome/MCP orfaos no Windows.
# Nao mata claude.exe/codex.exe de sessao ativa.
# Uso:
#   .\vjp-orfaos.ps1
#   .\vjp-orfaos.ps1 -Kill
#   .\vjp-orfaos.ps1 -Kill -Yes
param(
  [switch]$Kill,
  [switch]$Yes
)

$ErrorActionPreference = 'Stop'
$padrao = 'mcp|chrome-devtools|playwright|codebase-memory|context7-mcp|postgres-mcp|@playwright/mcp'

$candidatos = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
  Where-Object {
    $n = $_.Name
    $c = if ($_.CommandLine) { $_.CommandLine } else { '' }
    if ($n -match '^(claude|codex)(\.exe)?$') { return $false }
    if ($n -match '^(node|node\.exe|bun|bun\.exe|chrome|chrome\.exe|msedge|msedge\.exe)$') {
      return ($c -match $padrao) -or ($n -match 'chrome')
    }
    return ($c -match $padrao)
  }

if (-not $candidatos -or $candidatos.Count -eq 0) {
  Write-Host 'nenhum candidato a orfao (node/bun/chrome/MCP)'
  exit 0
}

Write-Host 'candidatos a orfao:'
foreach ($p in $candidatos) {
  $mb = [math]::Round($p.WorkingSetSize / 1MB, 1)
  Write-Host ("  pid={0} rss={1}MB {2}" -f $p.ProcessId, $mb, $p.Name)
}

if (-not $Kill) {
  Write-Host 'Para encerrar: .\vjp-orfaos.ps1 -Kill'
  exit 0
}

if (-not $Yes) {
  $ans = Read-Host 'Encerrar estes PIDs? [s/N]'
  if ($ans -notmatch '^[sS]$') {
    Write-Host 'abortado'
    exit 1
  }
}

foreach ($p in $candidatos) {
  try {
    Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop
    Write-Host "SIGTERM pid=$($p.ProcessId)"
  } catch {
    Write-Host "falhou pid=$($p.ProcessId): $_"
  }
}
