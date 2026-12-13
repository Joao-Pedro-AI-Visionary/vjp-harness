# vjp-sessao.ps1 - teto de sessoes pesadas no Windows nativo (Claude Code + Codex).
# Uso:
#   .\vjp-sessao.ps1 status
#   .\vjp-sessao.ps1 check     # exit 1 se ja no teto
#   .\vjp-sessao.ps1 acquire
# Override: $env:VJP_MAX_SESSOES (padrao 2)
param(
  [Parameter(Position = 0)]
  [ValidateSet('status', 'check', 'acquire')]
  [string]$Cmd = 'status'
)

$ErrorActionPreference = 'Stop'
$Max = 2
if ($env:VJP_MAX_SESSOES) { $Max = [int]$env:VJP_MAX_SESSOES }

function Get-SessoesPesadas {
  $procs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object {
      $n = $_.Name
      $c = $_.CommandLine
      if (-not $n) { return $false }
      if ($c -match 'mcp|npx-mcp|chrome-devtools|playwright|context7') { return $false }
      if ($n -match '^(claude|claude\.exe)$') { return $true }
      if ($n -match '^(codex|codex\.exe)$') { return $true }
      if ($c -match '(^|[\\/ ])claude(\.exe)?( |$)' -and $n -match 'node|cmd') { return $true }
      if ($c -match '(^|[\\/ ])codex(\.exe)?( |$)' -and $n -match 'node|cmd') { return $true }
      return $false
    }
  if (-not $procs) { return @() }
  return @($procs)
}

$lista = Get-SessoesPesadas
$n = $lista.Count

switch ($Cmd) {
  'status' {
    Write-Host "sessoes pesadas (claude+codex): $n / $Max"
    foreach ($p in $lista) {
      Write-Host ("  pid={0} {1}" -f $p.ProcessId, $p.Name)
    }
  }
  'check' {
    if ($n -ge $Max) {
      Write-Error "teto de $Max sessoes pesadas atingido ($n). Feche uma (claude/codex). Limpeza: .\vjp-orfaos.ps1 list"
      exit 1
    }
    Write-Host "ok: $n / $Max - cabe mais uma sessao"
  }
  'acquire' {
    if ($n -ge $Max) {
      Write-Error "recusa: ja ha $n sessoes pesadas (teto $Max). Nao inicie a terceira."
      exit 1
    }
    Write-Host "ok: $($n + 1) / $Max (esta sessao conta depois do spawn)"
  }
}
