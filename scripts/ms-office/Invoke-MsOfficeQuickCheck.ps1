# Быстрая проверка функциональности надстройки Slider Diagram для MS Office.
#
# Что проверяется на каждом хосте (PowerPoint / Excel):
#   1) identity: установленный пакет, версии файлов, LoadBehavior, сверка с MSI;
#   2) запуск собственного экземпляра хоста с включённым WebView2 CDP;
#   3) подключение COM-надстройки и версия в нативном журнале Slider_AI;
#   4) создание всех типов диаграмм из галереи редактора (по одной на слайд/лист);
#   5) сохранение документа, полный перезапуск хоста, сохранность всех диаграмм;
#   6) повторное открытие редактора на сохранённой диаграмме (чтение модели).
#
# PowerPoint и Excel проверяются параллельно в отдельных процессах, поэтому
# время проверки определяется более медленным хостом, а не суммой.
# Инструмент не зависит от агентского клиента: используются стандартные API
# Windows (Win32, UI Automation, COM, EventLog) и Chromium DevTools Protocol.
#
# Примеры:
#   pwsh -NoProfile -File scripts/ms-office/Invoke-MsOfficeQuickCheck.ps1
#   pwsh -NoProfile -File scripts/ms-office/Invoke-MsOfficeQuickCheck.ps1 -TargetApp excel
#   pwsh -NoProfile -File scripts/ms-office/Invoke-MsOfficeQuickCheck.ps1 -Msi "C:\pkg\SliderDiagram_corp_x64.msi"
#   pwsh -NoProfile -File scripts/ms-office/Invoke-MsOfficeQuickCheck.ps1 -ChartTypes "Гистограмма с накоплением","Круговая"
#   npm run qa:ms:quick-check

param(
  [ValidateSet('powerpoint', 'excel', 'both')][string]$TargetApp = 'both',
  [string]$RunRoot,
  [string]$Msi,
  [string]$AddInSourcePath = 'C:\Program Files\Slider\Slider Diagram\Source',
  [string[]]$ChartTypes = @(),
  [int]$MaxChartTypes = 0,
  [switch]$Parallel,
  [int]$PowerPointPort = 9335,
  [int]$ExcelPort = 9336,
  [int]$StopTimeoutSeconds = 180,
  [int]$HostTimeoutSeconds = 900,
  [switch]$SkipIdentity,
  [switch]$PickerProbe,
  [switch]$ExportProbe
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $PSScriptRoot 'lib\os-win.ps1')

if (-not $RunRoot) {
  $RunRoot = Join-Path $repoRoot ('artifacts\ms-office-quick-check\{0}' -f (Get-Date).ToString('yyyyMMdd-HHmmss'))
}
New-Item -ItemType Directory -Force -Path $RunRoot | Out-Null
$RunRoot = (Resolve-Path $RunRoot).Path
$runWatch = [Diagnostics.Stopwatch]::StartNew()

$receipt = [ordered]@{
  schemaVersion = 2
  scope         = 'QUICK_FUNCTIONAL_CHECK; не заменяет полный регресс и не доказывает отсутствие дефектов'
  startedAt     = (Get-Date).ToString('o')
  machine       = $env:COMPUTERNAME
  windows       = [System.Environment]::OSVersion.VersionString
  node          = (& node --version)
  runRoot       = $RunRoot
  identity      = $null
  hosts         = @()
  cleanup       = $null
  errors        = @()
  durationMs    = 0
}

$hosts = [ordered]@{}
if ($TargetApp -in @('powerpoint', 'both')) {
  $hosts['powerpoint'] = [ordered]@{
    host = 'powerpoint'; process = 'POWERPNT'; windowClass = 'PPTFrameClass'; port = $PowerPointPort
    exe = 'C:\Program Files\Microsoft Office\Root\Office16\POWERPNT.EXE'
    documentName = 'own-quick-check.pptx'; hostKeyword = 'PowerPoint'
    tab = 'Слайдер Диаграммы'; createButton = '^Слайдер Диаграммы$'; editButton = '^Изменить диаграмму$'
  }
}
if ($TargetApp -in @('excel', 'both')) {
  $hosts['excel'] = [ordered]@{
    host = 'excel'; process = 'EXCEL'; windowClass = 'XLMAIN'; port = $ExcelPort
    exe = 'C:\Program Files\Microsoft Office\Root\Office16\EXCEL.EXE'
    documentName = 'own-quick-check.xlsx'; hostKeyword = 'Excel'
    tab = 'Слайдер Диаграммы'; createButton = '^Слайдер Диаграммы$'; editButton = '^Изменить диаграмму$'
  }
}

try {
  # ---------- identity ----------
  $identity = [ordered]@{ status = 'NOT_RUN'; steps = @() }
  if ($SkipIdentity) {
    $identity.status = 'SKIP'
    $identity.steps += [ordered]@{ step = 'identity'; status = 'SKIP'; reason = 'SkipIdentity' }
  }
  else {
    $products = Get-InstalledSliderProducts
    $identity.steps += [ordered]@{ step = 'installed-products'; status = $(if ($products.Count -gt 0) { 'PASS' } else { 'FAIL' }); data = $products }
    $files = Get-AddInFileVersions -SourcePath $AddInSourcePath
    $identity.steps += [ordered]@{ step = 'add-in-file-versions'; status = $(if ($files.Count -gt 0) { 'PASS' } else { 'FAIL' }); data = $files }
    foreach ($hostName in $hosts.Keys) {
      $registry = Get-AddInRegistryState -TargetApp $hostName
      $ok = ($registry.Count -gt 0) -and (($registry | Where-Object { $_.loadBehavior -eq 3 -and $_.manifestExists }).Count -eq $registry.Count)
      $identity.steps += [ordered]@{ step = "registry-$hostName"; status = $(if ($ok) { 'PASS' } else { 'FAIL' }); data = $registry }
    }
    if ($Msi) {
      $extract = Join-Path $RunRoot 'msi-payload'
      New-Item -ItemType Directory -Force -Path $extract | Out-Null
      $msiProcess = Start-Process msiexec.exe -ArgumentList @('/a', "`"$Msi`"", '/qn', "TARGETDIR=`"$extract`"") -Wait -PassThru
      $payloadRoot = Get-ChildItem $extract -Recurse -Directory -Filter 'Source' | Select-Object -First 1
      if ($msiProcess.ExitCode -ne 0 -or $null -eq $payloadRoot) {
        $identity.steps += [ordered]@{ step = 'msi-payload'; status = 'FAIL'; reason = "msiexec exit $($msiProcess.ExitCode) или Source не найден" }
      }
      else {
        $comparison = Compare-PayloadTree -ExpectedRoot $payloadRoot.FullName -ActualRoot $AddInSourcePath
        $identity.steps += [ordered]@{ step = 'msi-payload'; status = $(if ($comparison.identical) { 'PASS' } else { 'FAIL' }); data = $comparison; msi = $Msi }
      }
    }
    else {
      $identity.steps += [ordered]@{ step = 'msi-payload'; status = 'NOT_RUN'; reason = 'не передан -Msi; сверка установленных файлов с пакетом не выполнялась' }
    }
    $identity.status = if (($identity.steps | Where-Object { $_.status -eq 'FAIL' }).Count -gt 0) { 'FAIL' }
      elseif (($identity.steps | Where-Object { $_.status -eq 'NOT_RUN' }).Count -gt 0) { 'PARTIAL' }
      else { 'PASS' }
  }
  $receipt.identity = $identity

  # ---------- подготовка и параллельный запуск хостов ----------
  $startedHosts = @()
  foreach ($hostName in $hosts.Keys) {
    $spec = $hosts[$hostName]
    $hostRoot = Join-Path $RunRoot $hostName
    New-Item -ItemType Directory -Force -Path $hostRoot | Out-Null
    $document = Join-Path $hostRoot $spec.documentName

    if (-not (Test-Path $spec.exe)) {
      $receipt.errors += "${hostName}: не найден $($spec.exe)"
      continue
    }
    if (Get-Process $spec.process -ErrorAction SilentlyContinue) {
      $receipt.errors += "${hostName}: процесс $($spec.process) уже запущен, чужой экземпляр не используется"
      continue
    }

    $configPath = Join-Path $hostRoot 'host-config.json'
    [ordered]@{
      host = $spec.host; process = $spec.process; windowClass = $spec.windowClass; port = $spec.port
      exe = $spec.exe; tab = $spec.tab; createButton = $spec.createButton; editButton = $spec.editButton
      document = $document; runRoot = $hostRoot; hostKeyword = $spec.hostKeyword
      startedAt = (Get-Date).ToUniversalTime().ToString('o')
      stopTimeoutSeconds = $StopTimeoutSeconds
      chartTypes = @($ChartTypes)
      maxChartTypes = $MaxChartTypes
      pickerProbe = [bool]$PickerProbe
      exportProbe = [bool]$ExportProbe
      sharedPort = $PowerPointPort
    } | ConvertTo-Json -Depth 5 | Set-Content -Path $configPath -Encoding UTF8

    $runner = Join-Path $PSScriptRoot 'lib\run-host.ps1'
    if ($Parallel) {
      # Параллельный режим помечен как экспериментальный: надстройки PowerPoint и
      # Excel используют один профиль WebView2 (один browser process, один CDP-порт)
      # и требуют активного окна хоста для открытия редактора.
      $startedHosts += [ordered]@{
        name = $hostName; root = $hostRoot
        process = Start-Process -FilePath pwsh -ArgumentList @('-NoProfile', '-File', $runner, '-Config', $configPath) -PassThru -WindowStyle Hidden
      }
    }
    else {
      & pwsh -NoProfile -File $runner -Config $configPath | Out-Null
      $startedHosts += [ordered]@{ name = $hostName; root = $hostRoot; process = $null }
    }
  }

  foreach ($entry in $startedHosts) {
    if ($entry.process) {
      $runner = $entry.process
      $deadline = (Get-Date).AddSeconds($HostTimeoutSeconds)
      while (-not $runner.HasExited -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 400 }
      if (-not $runner.HasExited) {
        $receipt.errors += "$($entry.name): процесс проверки не завершился за $HostTimeoutSeconds с"
        try { Stop-Process -Id $runner.Id -Force } catch { }
      }
    }
    $resultFile = Join-Path $entry.root 'host-result.json'
    if (Test-Path $resultFile) {
      $receipt.hosts += (Get-Content -Raw -Path $resultFile | ConvertFrom-Json)
    }
    else {
      $receipt.hosts += [ordered]@{ name = $entry.name; root = $entry.root; status = 'FAIL'; steps = @(); screenshots = @(); charts = @(); errors = @('HOST_RESULT_MISSING') }
      $receipt.errors += "$($entry.name): HOST_RESULT_MISSING"
    }
  }
}
finally {
  Remove-Item Env:\WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
  $remaining = @(foreach ($hostName in $hosts.Keys) { if (Get-Process $hosts[$hostName].process -ErrorAction SilentlyContinue) { $hosts[$hostName].process } })
  $receipt.cleanup = [ordered]@{ remainingProcesses = $remaining; clean = ($remaining.Count -eq 0) }
  $receipt.finishedAt = (Get-Date).ToString('o')
  $receipt.durationMs = [math]::Round($runWatch.Elapsed.TotalMilliseconds)
  $hostStatuses = @($receipt.hosts | ForEach-Object { $_.status })
  $receipt.verdict = if ($hostStatuses -contains 'FAIL' -or $receipt.identity.status -eq 'FAIL' -or -not $receipt.cleanup.clean) { 'FAIL' }
    elseif ($hostStatuses.Count -eq 0) { 'NOT_RUN' }
    elseif ($hostStatuses -contains 'PASS_WITH_NOTES' -or $receipt.identity.status -ne 'PASS') { 'PASS_WITH_NOTES' }
    else { 'PASS' }
  $receiptFile = Join-Path $RunRoot 'receipt.json'
  $receipt | ConvertTo-Json -Depth 16 | Set-Content -Path $receiptFile -Encoding UTF8
  Write-Output "RECEIPT: $receiptFile"
  Write-Output "VERDICT: $($receipt.verdict) (total $($receipt.durationMs) ms)"
  foreach ($record in $receipt.hosts) {
    $charts = @($record.charts | Where-Object { $_.inserted }).Count
    Write-Output ("HOST {0}: {1}; диаграмм вставлено {2}, время {3} ms" -f $record.name, $record.status, $charts, $record.durationMs)
  }
  if (-not $receipt.cleanup.clean) { Write-Output ("CLEANUP: остались процессы " + ($receipt.cleanup.remainingProcesses -join ', ')) }
}
