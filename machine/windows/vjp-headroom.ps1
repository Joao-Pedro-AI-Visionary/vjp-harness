# vjp-headroom.ps1 - proxy Headroom UNICO (opt-in). Off por padrao.
# Uso: .\vjp-headroom.ps1 start|stop|status
param(
  [Parameter(Position = 0)]
  [ValidateSet('start', 'stop', 'status')]
  [string]$Cmd = 'status'
)

$ErrorActionPreference = 'Stop'
$Port = 8790
if ($env:HEADROOM_PORT) { $Port = [int]$env:HEADROOM_PORT }
$dir = Join-Path $env:LOCALAPPDATA 'vjp-harness'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$pidFile = Join-Path $dir 'headroom.pid'
$log = Join-Path $dir 'headroom.log'
$env:HEADROOM_BEACON = 'off'

function Test-Headroom {
  if (Test-Path $pidFile) {
    $p = Get-Content $pidFile -ErrorAction SilentlyContinue
    if ($p -and (Get-Process -Id $p -ErrorAction SilentlyContinue)) { return $true }
  }
  return $false
}

switch ($Cmd) {
  'status' {
    if (Test-Headroom) {
      Write-Host "headroom pid=$(Get-Content $pidFile) porta=$Port"
      exit 0
    }
    Write-Host 'headroom parado (opt-in: .\vjp-headroom.ps1 start)'
    exit 1
  }
  'stop' {
    if (Test-Path $pidFile) {
      $p = Get-Content $pidFile
      Stop-Process -Id $p -Force -ErrorAction SilentlyContinue
      Remove-Item $pidFile -Force
    }
    Write-Host 'headroom parado'
  }
  'start' {
    if (Test-Headroom) { Write-Host 'ja no ar'; exit 0 }
    $hr = Get-Command headroom -ErrorAction SilentlyContinue
    if (-not $hr) { Write-Error 'headroom nao esta no PATH'; exit 1 }
    $proc = Start-Process -FilePath $hr.Source -ArgumentList @('proxy', '--port', "$Port", '--code-memory', 'none') -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError $log -PassThru
    $proc.Id | Set-Content $pidFile
    Write-Host "headroom iniciado pid=$($proc.Id) log=$log"
  }
}
