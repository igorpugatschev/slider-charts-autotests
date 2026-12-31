# Ожидание завершения процесса без COM-ссылок.
#
# Нужен потому, что Office завершает процесс только после освобождения всех
# COM-ссылок, а они живут до конца PowerShell-процесса, который эти ссылки создал.
# Дочерний процесс не держит ссылок и может достоверно подтвердить выход хоста.
#
#   pwsh -NoProfile -File scripts/ms-office/lib/wait-process-exit.ps1 -Name POWERPNT -Seconds 60

param(
  [Parameter(Mandatory = $true)][string]$Name,
  [int]$Seconds = 60
)

$deadline = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $deadline) {
  if (-not (Get-Process $Name -ErrorAction SilentlyContinue)) { Write-Output 'EXITED'; exit 0 }
  Start-Sleep -Milliseconds 300
}
Write-Output 'RUNNING'
exit 1
