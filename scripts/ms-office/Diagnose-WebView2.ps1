# Диагностика ошибки «Для работы Слайдер-Диаграмм требуется WebView2».
#
# Заглушка показывается при ЛЮБОМ исключении создания WebView2, поэтому по
# картинке причину определить нельзя. Скрипт собирает факты с машины и
# классифицирует причину по журналу Slider_AI и состоянию окружения.
#
#   pwsh -NoProfile -File scripts/ms-office/Diagnose-WebView2.ps1
#   pwsh -NoProfile -File scripts/ms-office/Diagnose-WebView2.ps1 -Days 30 -OutFile C:\temp\wv2.json

param(
  [int]$Days = 14,
  [string]$OutFile
)

$ErrorActionPreference = 'Continue'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $PSScriptRoot 'lib\os-win.ps1')

$report = [ordered]@{
  schemaVersion = 1
  collectedAt   = (Get-Date).ToString('o')
  machine       = $env:COMPUTERNAME
  user          = "$env:USERDOMAIN\$env:USERNAME"
  days          = $Days
  verdict       = 'NO_EVIDENCE'
  reason        = $null
  facts         = [ordered]@{}
  events        = @()
  recommendations = @()
}

# ---------- окружение ----------
$report.facts.os = (Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, OSArchitecture | ForEach-Object { "$($_.Caption) $($_.Version) $($_.OSArchitecture)" })

$office = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Office\ClickToRun\Configuration' -ErrorAction SilentlyContinue
$report.facts.office = if ($office) { [ordered]@{ version = $office.VersionToReport; platform = $office.Platform; culture = $office.ClientCulture } } else { 'not click-to-run' }

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
$report.facts.elevated = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

# ---------- runtime WebView2 ----------
$runtimeFolders = @()
$runtimeRoot = 'C:\Program Files (x86)\Microsoft\EdgeWebView\Application'
if (Test-Path $runtimeRoot) {
  $runtimeFolders = @(Get-ChildItem $runtimeRoot -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path (Join-Path $_.FullName 'msedgewebview2.exe') } |
    ForEach-Object { [ordered]@{ version = $_.Name; path = $_.FullName; arch = 'x86/x64 (Evergreen)' } })
}
$runtimeClients = @()
foreach ($root in @('HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients')) {
  if (-not (Test-Path $root)) { continue }
  foreach ($key in (Get-ChildItem $root -ErrorAction SilentlyContinue)) {
    $props = Get-ItemProperty $key.PSPath -ErrorAction SilentlyContinue
    if ($props.name -match 'WebView2') { $runtimeClients += [ordered]@{ name = $props.name; version = $props.pv; key = $key.PSChildName } }
  }
}
$report.facts.webView2Runtime = [ordered]@{ folders = $runtimeFolders; clients = $runtimeClients }
$report.facts.webView2Policies = [ordered]@{
  edgeUpdate = (Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\EdgeUpdate' -ErrorAction SilentlyContinue | Select-Object -Property * -ExcludeProperty PS*)
}

# ---------- профиль ----------
$profileRoot = Join-Path $env:APPDATA 'SA'
$profileFolder = Join-Path $profileRoot 'EBWebView'
$profileFacts = [ordered]@{ root = $profileRoot; folder = $profileFolder; exists = (Test-Path $profileFolder) }
if (Test-Path $profileFolder) {
  $profileFacts.sizeMb = [math]::Round(((Get-ChildItem $profileFolder -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum / 1MB), 1)
  $profileFacts.lockfile = Test-Path (Join-Path $profileFolder 'lockfile')
  $acl = & icacls $profileFolder 2>&1 | Out-String
  $profileFacts.acl = ($acl -split "`r?`n" | Select-Object -First 8) -join ' | '
  try {
    $probe = Join-Path $profileFolder '.write-probe'
    Set-Content -Path $probe -Value 'probe' -ErrorAction Stop
    Remove-Item $probe -Force
    $profileFacts.writable = $true
  }
  catch { $profileFacts.writable = $false; $profileFacts.writeError = $_.Exception.Message }
}
$report.facts.profile = $profileFacts

$free = Get-PSDrive -Name ([IO.Path]::GetPathRoot($profileRoot).TrimEnd(':')) -ErrorAction SilentlyContinue
$report.facts.freeSpaceGb = if ($free) { [math]::Round($free.Free / 1GB, 1) } else { $null }

# ---------- процессы браузера WebView2 ----------
$browserProcesses = @()
foreach ($process in (Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" -ErrorAction SilentlyContinue)) {
  $browserProcesses += [ordered]@{
    pid         = $process.ProcessId
    parentPid   = $process.ParentProcessId
    executable  = $process.ExecutablePath
    arguments   = $process.CommandLine
    version     = (Get-Item $process.ExecutablePath -ErrorAction SilentlyContinue).VersionInfo.ProductVersion
  }
}
$report.facts.webView2Processes = $browserProcesses
$report.facts.officeProcesses = @(Get-Process POWERPNT, EXCEL -ErrorAction SilentlyContinue | ForEach-Object {
    [ordered]@{ name = $_.ProcessName; pid = $_.Id; startedAt = $_.StartTime.ToString('o') }
  })

# ---------- журнал Slider_AI ----------
$events = Get-SliderEventLog -Since (Get-Date).AddDays(-$Days) | Where-Object {
  $_.message -match 'создании webview2|WebView2|0x8007'
}
foreach ($event in $events) {
  $report.events += $event
}

# ---------- классификация ----------
$conflict = @($events | Where-Object { $_.message -match '0x8007139F' })
$access = @($events | Where-Object { $_.message -match '0x80070005|отказано в доступе|access is denied' })
$missing = @($events | Where-Object { $_.message -match 'не удалось найти|not found|cannot find|0x80070002|0x8007007E' })
$debugPorts = @($browserProcesses | Where-Object { $_.arguments -match '--remote-debugging-port' })

if ($conflict.Count -gt 0) {
  $report.verdict = 'ENVIRONMENT_CONFLICT'
  $report.reason = 'WebView2: профиль уже используется процессом с другими параметрами окружения (0x8007139F)'
  $report.recommendations += 'Закрыть все Office-приложения и процессы msedgewebview2, затем открыть заново.'
  if ($debugPorts.Count -gt 0) {
    $report.recommendations += 'Найдены процессы WebView2 с --remote-debugging-port: это отладка/автоматизация, а не обычная работа пользователя. Завершите такие процессы.'
  }
  $report.recommendations += 'Если ошибка повторяется без отладочных процессов — проверить, не запущены ли две версии надстройки/Office (32/64 бит) одновременно.'
}
elseif ($access.Count -gt 0) {
  $report.verdict = 'PROFILE_ACCESS'
  $report.reason = 'Нет доступа к папке профиля WebView2 (ACL, антивирус, перенаправление папки)'
  $report.recommendations += 'Проверить права на %APPDATA%\SA\EBWebView, исключения антивируса, отсутствие перенаправления %APPDATA% в сеть.'
}
elseif ($missing.Count -gt 0) {
  $report.verdict = 'RUNTIME_MISSING'
  $report.reason = 'WebView2 Runtime не найден или недоступен для приложения (в т.ч. несовпадение разрядности)'
  $report.recommendations += 'Установить Microsoft Edge WebView2 Runtime нужной разрядности (Evergreen).'
}
elseif (-not (Test-Path $profileFolder)) {
  $report.verdict = 'PROFILE_ABSENT'
  $report.reason = 'Профиль WebView2 отсутствует; при первом создании произошла ошибка (см. журнал)'
}
elseif ($report.events.Count -eq 0) {
  $report.verdict = 'NO_EVIDENCE'
  $report.reason = "В журнале Slider_AI за $Days дн. нет записей об ошибках WebView2; снимок заглушки мог быть получен на другой машине/сеансе"
}
else {
  $report.verdict = 'UNCLASSIFIED'
  $report.reason = 'Есть записи об ошибках WebView2, но HRESULT не соответствует известным категориям'
}

if ($runtimeFolders.Count -gt 1) {
  $report.recommendations += 'Установлено несколько версий WebView2 Runtime: если ошибка при живом Office — закрыть все WebView2-приложения после обновления runtime.'
}
if ($profileFacts.writable -eq $false) {
  $report.verdict = 'PROFILE_ACCESS'
  $report.reason = 'Профиль WebView2 недоступен для записи: ' + $profileFacts.writeError
}

$text = $report | ConvertTo-Json -Depth 10
if ($OutFile) { Set-Content -Path $OutFile -Value $text -Encoding UTF8 }
Write-Output "VERDICT: $($report.verdict)"
Write-Output "REASON: $($report.reason)"
Write-Output ("EVENTS: " + $report.events.Count)
Write-Output ("RUNTIME: " + (($runtimeFolders | ForEach-Object { $_.version }) -join ', '))
Write-Output ("PROFILE: " + $profileFolder + " writable=" + $profileFacts.writable)
Write-Output ("WEBVIEW2 PROCESSES: " + $browserProcesses.Count + "; с отладочным портом: " + $debugPorts.Count)
if ($report.recommendations.Count -gt 0) { Write-Output 'РЕКОМЕНДАЦИИ:'; $report.recommendations | ForEach-Object { Write-Output ("  - " + $_) } }
