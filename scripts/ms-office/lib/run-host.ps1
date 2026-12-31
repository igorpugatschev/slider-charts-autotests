# Выполнение проверки одного хоста MS Office: две фазы + ожидание завершения.
# Запускается отдельным процессом, чтобы PowerPoint и Excel проверялись параллельно
# и чтобы COM-ссылки каждого хоста жили в собственном процессе.
#
#   pwsh -NoProfile -File scripts/ms-office/lib/run-host.ps1 -Config <host.json>

param([Parameter(Mandatory = $true)][string]$Config)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'os-win.ps1')
$settings = Get-Content -Raw -Path $Config | ConvertFrom-Json

$hostResult = [ordered]@{
  name = $settings.host; root = $settings.runRoot; port = $settings.port; executable = $settings.exe
  document = $settings.document; steps = @(); screenshots = @(); charts = @(); status = 'NOT_RUN'
  durationMs = 0; errors = @()
}
$watch = [Diagnostics.Stopwatch]::StartNew()

function Wait-HostExit {
  param([string]$Name, [int]$Seconds)
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    if (-not (Get-Process $Name -ErrorAction SilentlyContinue)) { return $true }
    Start-Sleep -Milliseconds 300
  }
  return $false
}

function Invoke-PhaseProcess {
  param([string]$Phase)
  $phaseScript = Join-Path $PSScriptRoot 'run-phase.ps1'
  $output = & pwsh -NoProfile -File $phaseScript -Phase $Phase -Config $Config 2>&1
  $phaseFile = Join-Path $settings.runRoot "phase-$Phase.json"
  if (-not (Test-Path $phaseFile)) {
    throw "PHASE_OUTPUT_MISSING: $Phase; вывод: " + (($output | Out-String).Trim())
  }
  return (Get-Content -Raw -Path $phaseFile | ConvertFrom-Json)
}

try {
  $create = Invoke-PhaseProcess -Phase 'create'
  $hostResult.steps += $create.steps
  $hostResult.screenshots += $create.screenshots
  $hostResult.charts += $create.charts
  if ($create.error) { $hostResult.errors += "create: $($create.error)" }

  $stopped = Wait-HostExit -Name $settings.process -Seconds $settings.stopTimeoutSeconds
  $hostResult.steps += [ordered]@{ step = 'host-stop-before-restart'; status = $(if ($stopped) { 'PASS' } else { 'FAIL' }); at = (Get-Date).ToString('o'); reason = $(if ($stopped) { $null } else { "процесс не завершился за $($settings.stopTimeoutSeconds) с" }) }
  if (-not $stopped) { throw 'HOST_NOT_STOPPED: полный перезапуск невозможен, проверка сохранения не выдаётся' }

  $reopen = Invoke-PhaseProcess -Phase 'reopen'
  $hostResult.steps += $reopen.steps
  $hostResult.screenshots += $reopen.screenshots
  if ($reopen.error) { $hostResult.errors += "reopen: $($reopen.error)" }

  $finalStop = Wait-HostExit -Name $settings.process -Seconds $settings.stopTimeoutSeconds
  $hostResult.steps += [ordered]@{ step = 'host-stop-final'; status = $(if ($finalStop) { 'PASS' } else { 'FAIL' }); at = (Get-Date).ToString('o'); reason = $(if ($finalStop) { $null } else { "процесс не завершился за $($settings.stopTimeoutSeconds) с" }) }

  $hostResult.status = if (($hostResult.steps | Where-Object { $_.status -eq 'FAIL' }).Count -gt 0) { 'FAIL' }
    elseif (($hostResult.steps | Where-Object { $_.status -in @('NOT_RUN', 'WARN') }).Count -gt 0) { 'PASS_WITH_NOTES' }
    else { 'PASS' }
}
catch {
  $hostResult.steps += [ordered]@{ step = 'error'; status = 'FAIL'; at = (Get-Date).ToString('o'); reason = $_.Exception.Message }
  $hostResult.errors += $_.Exception.Message
  $hostResult.status = 'FAIL'
}
finally {
  $stillRunning = Get-Process $settings.process -ErrorAction SilentlyContinue
  $hostResult.steps += [ordered]@{ step = 'cleanup'; status = $(if (-not $stillRunning) { 'PASS' } else { 'FAIL' }); at = (Get-Date).ToString('o'); reason = $(if ($stillRunning) { 'процесс остался запущенным' } else { $null }) }
  if ($stillRunning) { $hostResult.status = 'FAIL' }
  $hostResult.durationMs = [math]::Round($watch.Elapsed.TotalMilliseconds)
  $hostResult | ConvertTo-Json -Depth 14 | Set-Content -Path (Join-Path $settings.runRoot 'host-result.json') -Encoding UTF8
  Write-Output ("HOST {0}: {1} ({2} ms)" -f $settings.host, $hostResult.status, $hostResult.durationMs)
}
