# Воспроизведение ошибки WebView2 «Для работы Слайдер-Диаграмм требуется WebView2».
#
# Причина (подтверждена журналом Slider_AI): приложение создаёт WebView2 на общем
# профиле %APPDATA%\SA (папка EBWebView) для PowerPoint и Excel. WebView2 требует
# ОДИНАКОВЫЕ параметры окружения для одного профиля. Если двум экземплярам
# надстройки задать разные --remote-debugging-port, второй получает
# HRESULT 0x8007139F («группа или ресурс не в состоянии выполнить операцию») и
# показывает заглушку «Для работы Слайдер-Диаграмм требуется WebView2».
#
# Скрипт проверяет матрицу:
#   A) разные аргументы  (9335 / 9336) — ожидается ошибка 0x8007139F у второго;
#   B) одинаковые аргументы (9335 / 9335) — ошибки быть не должно.
#
#   pwsh -NoProfile -File scripts/ms-office/Test-WebView2ProfileConflict.ps1

param(
  [string]$RunRoot,
  [int]$PortA = 9335,
  [int]$PortB = 9336,
  [int]$SettleSeconds = 12
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $PSScriptRoot 'lib\os-win.ps1')

if (-not $RunRoot) { $RunRoot = Join-Path $repoRoot ('artifacts\webview2-conflict\{0}' -f (Get-Date).ToString('yyyyMMdd-HHmmss')) }
New-Item -ItemType Directory -Force -Path $RunRoot | Out-Null
$RunRoot = (Resolve-Path $RunRoot).Path

$powerPointExe = 'C:\Program Files\Microsoft Office\Root\Office16\POWERPNT.EXE'
$excelExe = 'C:\Program Files\Microsoft Office\Root\Office16\EXCEL.EXE'

$report = [ordered]@{
  schemaVersion = 1
  startedAt     = (Get-Date).ToString('o')
  machine       = $env:COMPUTERNAME
  runRoot       = $RunRoot
  scenarios     = @()
}

function Wait-CdpReady {
  param([int]$Port, [int]$TimeoutSeconds = 30)
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    try { $null = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/json/version" -TimeoutSec 2; return $true } catch { Start-Sleep -Milliseconds 500 }
  }
  return $false
}

function Wait-WebView2Errors {
  param([datetime]$Since, [int]$TimeoutSeconds = 30)
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    $found = @(Get-SliderEventLog -Since $Since | Where-Object { $_.message -match '0x8007139F' })
    if ($found.Count -gt 0) { return $found }
    Start-Sleep -Seconds 1
  }
  return @()
}

function Start-HostWithArgs {
  param([ValidateSet('powerpoint', 'excel')][string]$App, [int]$Port, [string]$Tag, [string]$ScenarioRoot)
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port"
  $document = Join-Path $ScenarioRoot ("own-$Tag" + $(if ($App -eq 'powerpoint') { '.pptx' } else { '.xlsx' }))
  if ($App -eq 'powerpoint') {
    $application = New-Object -ComObject PowerPoint.Application
    $application.Visible = -1
    $presentation = $application.Presentations.Add(-1)
    $presentation.SaveAs($document)
    if ($presentation.Slides.Count -eq 0) { $presentation.Slides.Add(1, 12) | Out-Null }
  }
  else {
    $application = New-Object -ComObject Excel.Application
    $application.Visible = $true
    $application.DisplayAlerts = $false
    $book = $application.Workbooks.Add()
    $book.SaveAs($document)
  }
  $process = $null
  $procName = if ($App -eq 'powerpoint') { 'POWERPNT' } else { 'EXCEL' }
  $deadline = (Get-Date).AddSeconds(30)
  while ((Get-Date) -lt $deadline) {
    $process = Get-Process $procName -ErrorAction SilentlyContinue | Sort-Object StartTime -Descending | Select-Object -First 1
    if ($process) { break }
    Start-Sleep -Milliseconds 300
  }
  return [ordered]@{ application = $application; process = $process; document = $document }
}

function Stop-Host {
  param($HostState, [string]$ProcName)
  try {
    if ($HostState.application) {
      $top = Get-Process $ProcName -ErrorAction SilentlyContinue
      if ($top) { $null = Close-ModalDialogs -HostPid $top.Id }
      try { foreach ($item in @($HostState.application.Presentations)) { $item.Saved = -1; $item.Close() } } catch { }
      try { foreach ($item in @($HostState.application.Workbooks)) { $item.Close($false) } } catch { }
      try { $HostState.application.Quit() } catch { }
    }
  }
  catch { }
  $null = & pwsh -NoProfile -File (Join-Path $PSScriptRoot 'lib\wait-process-exit.ps1') -Name $ProcName -Seconds 90 | Out-String
}

function Invoke-Scenario {
  param([string]$Name, [int]$FirstPort, [int]$SecondPort)
  $scenarioRoot = Join-Path $RunRoot $Name
  New-Item -ItemType Directory -Force -Path $scenarioRoot | Out-Null
  $startedAt = Get-Date
  $result = [ordered]@{ scenario = $Name; ports = @($FirstPort, $SecondPort); steps = @(); errors = @(); screenshots = @() }

  $powerPoint = Start-HostWithArgs -App 'powerpoint' -Port $FirstPort -Tag 'ppt' -ScenarioRoot $scenarioRoot
  $firstReady = Wait-CdpReady -Port $FirstPort
  $result.steps += [ordered]@{ step = 'powerpoint-started'; cdpPort = $FirstPort; cdpReady = $firstReady; pid = $powerPoint.process.Id }

  $excel = Start-HostWithArgs -App 'excel' -Port $SecondPort -Tag 'xls' -ScenarioRoot $scenarioRoot
  $secondReady = Wait-CdpReady -Port $SecondPort
  $result.steps += [ordered]@{ step = 'excel-started'; cdpPort = $SecondPort; cdpReady = $secondReady; pid = $excel.process.Id }

  Start-Sleep -Seconds $SettleSeconds
  $errors = @(Wait-WebView2Errors -Since $startedAt -TimeoutSeconds 8)
  $result.errors = @($errors | ForEach-Object { [ordered]@{ time = $_.time; level = $_.level; message = $_.message } })
  $result.errorCount = $errors.Count

  # Заглушка «требуется WebView2» — окно надстройки без WebView2-контента.
  foreach ($state in @($powerPoint, $excel)) {
    if (-not $state.process) { continue }
    foreach ($window in (Get-OwnedWindows -HostPid $state.process.Id)) {
      if (-not $window.visible) { continue }
      if ($window.class -notlike 'WindowsForms10*') { continue }
      $shot = Save-WindowCapture -Hwnd $window.hwnd -Path (Join-Path $scenarioRoot ("window-{0}-{1}.png" -f $state.process.Id, $window.width))
      if ($shot) { $result.screenshots += $shot }
    }
  }

  Stop-Host -HostState $excel -ProcName 'EXCEL'
  Stop-Host -HostState $powerPoint -ProcName 'POWERPNT'
  $result.excelCdpReady = $secondReady
  return $result
}

try {
  $report.scenarios += (Invoke-Scenario -Name 'different-arguments' -FirstPort $PortA -SecondPort $PortB)
  $report.scenarios += (Invoke-Scenario -Name 'same-arguments' -FirstPort $PortA -SecondPort $PortA)
}
finally {
  Remove-Item Env:\WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
  $remaining = @(Get-Process POWERPNT, EXCEL -ErrorAction SilentlyContinue | Select-Object -ExpandProperty ProcessName)
  $report.cleanup = [ordered]@{ remaining = $remaining; clean = ($remaining.Count -eq 0) }
  $report.finishedAt = (Get-Date).ToString('o')
  $report.verdict = if ($report.scenarios[0].errorCount -gt 0 -and $report.scenarios[1].errorCount -eq 0) { 'REPRODUCED' } else { 'INCONCLUSIVE' }
  $file = Join-Path $RunRoot 'receipt.json'
  $report | ConvertTo-Json -Depth 12 | Set-Content -Path $file -Encoding UTF8
  Write-Output "RECEIPT: $file"
  Write-Output "VERDICT: $($report.verdict)"
  foreach ($scenario in $report.scenarios) {
    Write-Output ("  {0}: ошибок 0x8007139F={1}; CDP второго хоста={2}" -f $scenario.scenario, $scenario.errorCount, $scenario.excelCdpReady)
  }
  if (-not $report.cleanup.clean) { Write-Output ("CLEANUP: " + ($report.cleanup.remaining -join ', ')) }
}
