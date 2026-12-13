# vjp-cch.ps1 — Claude atras de UM Headroom compartilhado (porta 8790).
# Nao sobe um proxy por sessao.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
& "$here\vjp-sessao.ps1" acquire
if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$Port = 8790
if ($env:HEADROOM_PORT) { $Port = [int]$env:HEADROOM_PORT }
$ocupada = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($ocupada) {
  $env:ANTHROPIC_BASE_URL = "http://127.0.0.1:$Port"
  & claude @args
  exit $LASTEXITCODE
}
Write-Host "Headroom compartilhado nao esta na porta $Port (opt-in)."
Write-Host "  subir: $here\vjp-headroom.ps1 start"
Write-Host '  seguindo sem compressao.'
& claude @args
exit $LASTEXITCODE
