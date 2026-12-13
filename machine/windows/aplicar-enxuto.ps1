# aplicar-enxuto.ps1 - Joao roda no PowerShell do Windows (idempotente).
# Define variaveis de usuario do Ollama. NAO configura WSL (.wslconfig saiu).
# Depois: feche o terminal e abra outro (setx so vale em processo novo).
# Uso: powershell -ExecutionPolicy Bypass -File machine\windows\aplicar-enxuto.ps1
$ErrorActionPreference = 'Stop'

function Set-UserEnvIdempotente {
  param([string]$Name, [string]$Value)
  $atual = [Environment]::GetEnvironmentVariable($Name, 'User')
  if ($atual -eq $Value) {
    Write-Host "ok  $Name=$Value (ja definido)"
    return
  }
  [Environment]::SetEnvironmentVariable($Name, $Value, 'User')
  # setx ecoa a mesma chave para sessoes novas; User target ja persiste.
  Write-Host "set $Name=$Value (usuario Windows)"
}

Write-Host '=== V-JP Harness - aplicar modo enxuto (Windows nativo) ==='

Set-UserEnvIdempotente -Name 'OLLAMA_KEEP_ALIVE' -Value '0'
Set-UserEnvIdempotente -Name 'OLLAMA_MAX_LOADED_MODELS' -Value '1'
Set-UserEnvIdempotente -Name 'OLLAMA_NUM_PARALLEL' -Value '1'

Write-Host ''
Write-Host 'Ollama: um modelo, sem keep-alive, sem paralelo. Reinicie o app Ollama se estiver aberto.'
Write-Host 'Abra um PowerShell NOVO para herdar as variaveis.'
Write-Host ''
Write-Host 'Nao ha .wslconfig: o alvo e Windows nativo. Quem ainda usa WSL, veja machine/windows/NOTA-WSL.md'
Write-Host 'Docker Desktop e opcional (precisa WSL2 ou Hyper-V). Sem Docker, pule passos de container.'
Write-Host 'Fonte unica: .\instalar-enxuto.ps1  ->  %UserProfile%\.harness'
