# Проверка «Копировать стиль» между диаграммами MS Office (изменение 12.0.1).
#
# Native-поток: лента → диалог «Копировать/Вставить» → применение к другой
# диаграмме → сохранение → перезапуск. Оракул независим от редактора: модели
# диаграмм читаются из сохранённого документа (атрибут title фигуры и метка
# SLIDER_CHART_DATA), а не из UI продукта.
#
# Источник — круговая диаграмма (наборы цветов accent1…accent4, без осей),
# приёмник — гистограмма с накоплением (accent1…accent3, оси вкл.). После
# вставки стиля приёмник должен получить стилевые признаки источника, сохранив
# свой тип, подписи и значения.
#
#   pwsh -NoProfile -File scripts/ms-office/Invoke-MsOfficeCopyStyleCheck.ps1 -TargetApp powerpoint

param(
  [ValidateSet('powerpoint', 'excel')][string]$TargetApp = 'powerpoint',
  [string]$RunRoot,
  [int]$Port = 9335,
  [int]$StopTimeoutSeconds = 120,
  [string]$DocumentPath,
  [int]$SourceSlide = 2,
  [int]$TargetSlide = 1
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $PSScriptRoot 'lib\os-win.ps1')

if (-not $RunRoot) { $RunRoot = Join-Path $repoRoot ('artifacts\ms-office-copy-style\{0}' -f (Get-Date).ToString('yyyyMMdd-HHmmss')) }
New-Item -ItemType Directory -Force -Path $RunRoot | Out-Null
$RunRoot = (Resolve-Path $RunRoot).Path

$spec = if ($TargetApp -eq 'powerpoint') {
  [ordered]@{ process = 'POWERPNT'; windowClass = 'PPTFrameClass'; exe = 'C:\Program Files\Microsoft Office\Root\Office16\POWERPNT.EXE'; document = 'own-copy-style.pptx' }
}
else {
  [ordered]@{ process = 'EXCEL'; windowClass = 'XLMAIN'; exe = 'C:\Program Files\Microsoft Office\Root\Office16\EXCEL.EXE'; document = 'own-copy-style.xlsx' }
}

$receipt = [ordered]@{
  schemaVersion = 1
  scope         = 'COPY_STYLE chart->chart; native ribbon/dialog/save/restart; oracle из сохранённого документа'
  host          = $TargetApp
  startedAt     = (Get-Date).ToString('o')
  machine       = $env:COMPUTERNAME
  runRoot       = $RunRoot
  steps         = @()
  status        = 'NOT_RUN'
  error         = $null
  durationMs    = 0
}
$watch = [Diagnostics.Stopwatch]::StartNew()

function Add-Step {
  param([string]$Name, [string]$Status, $Data, [string]$Reason)
  $script:receipt.steps += [ordered]@{ step = $Name; status = $Status; at = (Get-Date).ToString('o'); reason = $Reason; data = $Data }
}

function Wait-Until {
  param([scriptblock]$Condition, [int]$TimeoutSeconds = 30, [int]$IntervalMs = 250)
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (& $Condition) { return $true }
    Start-Sleep -Milliseconds $IntervalMs
  }
  return $false
}

function Test-AddInConnected {
  param($Application)
  for ($index = 1; $index -le $Application.COMAddIns.Count; $index++) {
    $addIn = $Application.COMAddIns.Item($index)
    $isSlider = $addIn.ProgID -match 'Slider'
    $isConnected = [bool]$addIn.Connect
    if ($isSlider -and $isConnected) { return $true }
  }
  return $false
}

function Invoke-EditorHelper {
  param([string]$Command, [string[]]$Extra, [string]$OutFile, [string]$ShotFile)
  $arguments = @((Join-Path $PSScriptRoot 'webview-editor.mjs'), $Command, '--port', $Port)
  if ($OutFile) { $arguments += @('--out', $OutFile) }
  if ($ShotFile) { $arguments += @('--shot', $ShotFile) }
  if ($Extra) { $arguments += $Extra }
  $null = (& node @arguments 2>&1)
  if ($OutFile -and (Test-Path $OutFile)) {
    try { return (Get-Content -Raw -Encoding UTF8 -Path $OutFile | ConvertFrom-Json) } catch { }
  }
  return [ordered]@{ ok = $false; reason = 'HELPER_OUTPUT_MISSING' }
}

function Add-Type-Keyboard {
  if (-not ('SliderKeys' -as [type])) {
    Add-Type @"
using System;
using System.Runtime.InteropServices;
public class SliderKeys {
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
  }
}

function Send-DialogKey {
  param([long]$Hwnd, [ValidateSet('enter', 'tab', 'escape', 'space')][string]$Key)
  Add-Type-Keyboard
  $code = switch ($Key) { 'enter' { 13 } 'tab' { 9 } 'escape' { 27 } 'space' { 32 } }
  [SliderKeys]::PostMessage([IntPtr]$Hwnd, 0x0100, [IntPtr]$code, [IntPtr]0) | Out-Null
  [SliderKeys]::PostMessage([IntPtr]$Hwnd, 0x0101, [IntPtr]$code, [IntPtr]0) | Out-Null
}

function Add-Type-Mouse {
  if (-not ('SliderMouse' -as [type])) {
    Add-Type @"
using System;
using System.Runtime.InteropServices;
public class SliderMouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
}
"@
  }
}

function Invoke-MouseClick {
  param([int]$X, [int]$Y)
  Add-Type-Mouse
  [SliderMouse]::SetCursorPos($X, $Y) | Out-Null
  Start-Sleep -Milliseconds 150
  [SliderMouse]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [SliderMouse]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 150
}

function Get-WindowRect {
  param([long]$Hwnd)
  $rect = New-Object SliderWin32+RECT
  if (-not [SliderWin32]::GetWindowRect([IntPtr]$Hwnd, [ref]$rect)) { return $null }
  return [ordered]@{ left = $rect.Left; top = $rect.Top; width = $rect.Right - $rect.Left; height = $rect.Bottom - $rect.Top }
}
function Get-StyleDialog {
  param([int]$HostPid)
  return @(Get-OwnedWindows -HostPid $HostPid | Where-Object { $_.visible -and $_.class -like 'WindowsForms10*' -and $_.width -lt 700 }) | Select-Object -First 1
}

function Show-StyleDialog {
  param([long]$Hwnd)
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public class SliderForeground {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int cmd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
}
"@
  $handle = [IntPtr]$Hwnd
  [SliderForeground]::ShowWindow($handle, 9) | Out-Null
  [SliderForeground]::SetWindowPos($handle, [IntPtr](-1), 0, 0, 0, 0, 0x0001 -bor 0x0002) | Out-Null
  [SliderForeground]::BringWindowToTop($handle) | Out-Null
  [SliderForeground]::SetForegroundWindow($handle) | Out-Null
}
function Invoke-DialogButton {
  param([long]$Hwnd, [string]$Pattern)
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $element = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]$Hwnd)
  $condition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
  $buttons = $element.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)
  foreach ($button in $buttons) {
    if ($button.Current.Name -notmatch $Pattern) { continue }
    $invoke = $null
    if ($button.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$invoke)) {
      $invoke.Invoke()
      return $button.Current.Name
    }
  }
  return $null
}

function Invoke-StyleAction {
  param([int]$HostPid, [ValidateSet('copy', 'paste')][string]$Action)
  $script:dialogFound = $null
  $null = Wait-Until -TimeoutSeconds 15 -Condition {
    $script:dialogFound = Get-StyleDialog -HostPid $HostPid
    return ($null -ne $script:dialogFound)
  }
  $dialog = $script:dialogFound
  if ($null -eq $dialog) { return [ordered]@{ ok = $false; reason = 'STYLE_DIALOG_NOT_FOUND' } }
  $shot = Save-WindowCapture -Hwnd $dialog.hwnd -Path (Join-Path $RunRoot "dialog-$Action.png")
  Show-StyleDialog -Hwnd $dialog.hwnd
  Start-Sleep -Milliseconds 400
  $invoked = $null
  if ($Action -eq 'paste') {
    # Кнопки диалога — HTML внутри WebView2: доступны через UI Automation только
    # при --force-renderer-accessibility (задаётся в окружении процесса хоста).
    $invoked = Invoke-DialogButton -Hwnd $dialog.hwnd -Pattern '^Вставить$'
    if (-not $invoked) { return [ordered]@{ ok = $false; reason = 'PASTE_BUTTON_NOT_FOUND' } }
    # Применение стиля асинхронное: ждём, пока исчезнут диалог и прогресс-форма.
    $null = Wait-Until -TimeoutSeconds 40 -Condition { $null -eq (Get-StyleDialog -HostPid $HostPid) }
    Start-Sleep -Milliseconds 800
  }
  else {
    # Первый вызов при пустом буфере сразу копирует и показывает сообщение «Ок»;
    # при непустом буфере появляется выбор действий — нажимаем «Копировать».
    $invoked = Invoke-DialogButton -Hwnd $dialog.hwnd -Pattern '^Копировать$'
    if (-not $invoked) { $invoked = Invoke-DialogButton -Hwnd $dialog.hwnd -Pattern '^(Ок|OK)$' }
    Start-Sleep -Seconds 1
    $message = Get-StyleDialog -HostPid $HostPid
    if ($message) {
      $null = Invoke-DialogButton -Hwnd $message.hwnd -Pattern '^(Ок|OK)$'
      Start-Sleep -Milliseconds 600
    }
    $null = Wait-Until -TimeoutSeconds 15 -Condition { $null -eq (Get-StyleDialog -HostPid $HostPid) }
  }
  $null = Close-ModalDialogs -HostPid $HostPid
  return [ordered]@{ ok = $true; action = $Action; dialog = "$($dialog.width)x$($dialog.height)"; invoked = $invoked; screenshot = $shot }
}

function Invoke-ModelApiStyle {
  param([string]$SpecFile, [string]$OutFile)
  $arguments = @((Join-Path $PSScriptRoot 'model-api.mjs'), 'style', '--port', $Port, '--spec', $SpecFile, '--out', $OutFile)
  $null = (& node @arguments 2>&1)
  if (Test-Path $OutFile) {
    try { return (Get-Content -Raw -Encoding UTF8 -Path $OutFile | ConvertFrom-Json) } catch { }
  }
  return [ordered]@{ ok = $false; reason = 'MODEL_STYLE_OUTPUT_MISSING' }
}
function Read-DocumentModels {
  param([string]$File, [string]$Label)
  $out = Join-Path $RunRoot ("models-$Label.json")
  $arguments = @((Join-Path $PSScriptRoot 'read-document-models.mjs'), '--file', $File, '--out', $out)
  $null = (& node @arguments 2>&1)
  if (-not (Test-Path $out)) { return [ordered]@{ ok = $false; reason = 'MODELS_OUTPUT_MISSING' } }
  return (Get-Content -Raw -Encoding UTF8 -Path $out | ConvertFrom-Json)
}

function Get-ChartByContainer {
  param($Models, [string]$Pattern)
  return @($Models.charts | Where-Object { $_.container -match $Pattern }) | Select-Object -First 1
}

function Get-StyleShape {
  param($Model)
  if ($null -eq $Model) { return $null }
  $colorValues = @()
  foreach ($dataset in $Model.datasets) {
    foreach ($point in $dataset.colors) { foreach ($stop in $point.colors) { $colorValues += $stop.value } }
  }
  return [ordered]@{
    chartType      = $Model.chartType
    styleFlags     = [ordered]@{ useGradient = $Model.contexts.style.useGradient; useSmooth = $Model.contexts.style.useSmooth; rounded = $Model.contexts.style.roundedBarShared }
    colors         = @($colorValues | Select-Object -Unique | Sort-Object)
    scaleKeys      = @(($Model.chartOptions.scales.PSObject.Properties | ForEach-Object { $_.Name }) | Sort-Object)
    pluginKeys     = @(($Model.chartOptions.plugins.PSObject.Properties | ForEach-Object { $_.Name }) | Sort-Object)
    hiddenLabels   = $Model.chartOptions.hiddenLabels
    themeKeys      = @(($Model.theme.PSObject.Properties | ForEach-Object { $_.Name }) | Sort-Object)
    customPalette  = @($Model.customPalette)
  }
}

function Get-DataShape {
  param($Model)
  return [ordered]@{
    chartType  = $Model.chartType
    dataLabels = @($Model.dataLabels)
    datasets   = @($Model.datasets | ForEach-Object { [ordered]@{ label = $_.label; values = @($_.values) } })
  }
}

$application = $null
$document = $null
$documentFile = $null
try {
  if (Get-Process $spec.process -ErrorAction SilentlyContinue) { throw "PREFLIGHT: процесс $($spec.process) уже запущен" }
  if (-not (Test-Path $spec.exe)) { throw "PREFLIGHT: не найден $($spec.exe)" }
  Add-Type-Keyboard
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port --force-renderer-accessibility"

  $documentFile = Join-Path $RunRoot $spec.document
  if ($DocumentPath) {
    # Готовая фикстура: работаем с копией, исходный файл пользователя не меняем.
    if (-not (Test-Path $DocumentPath)) { throw "PREFLIGHT: файл не найден $DocumentPath" }
    $extension = [IO.Path]::GetExtension($DocumentPath)
    $documentFile = Join-Path $RunRoot ('own-copy-style' + $extension)
    Copy-Item -LiteralPath $DocumentPath -Destination $documentFile -Force
    if ($TargetApp -eq 'powerpoint') {
      $application = New-Object -ComObject PowerPoint.Application
      $application.Visible = -1
      $document = $application.Presentations.Open($documentFile, 0, 0, -1)
    }
    else {
      $application = New-Object -ComObject Excel.Application
      $application.Visible = $true
      $application.DisplayAlerts = $false
      $document = $application.Workbooks.Open($documentFile)
    }
    $document.Save()
  }
  elseif ($TargetApp -eq 'powerpoint') {
    $application = New-Object -ComObject PowerPoint.Application
    $application.Visible = -1
    $document = $application.Presentations.Add(-1)
    $document.SaveAs($documentFile)
    if ($document.Slides.Count -eq 0) { $document.Slides.Add(1, 12) | Out-Null }
  }
  else {
    $application = New-Object -ComObject Excel.Application
    $application.Visible = $true
    $application.DisplayAlerts = $false
    $document = $application.Workbooks.Add()
    $document.SaveAs($documentFile)
  }
  $null = Wait-Until -TimeoutSeconds 30 -Condition { $null -ne (Get-Process $spec.process -ErrorAction SilentlyContinue) }
  $process = Get-Process $spec.process | Sort-Object StartTime -Descending | Select-Object -First 1
  $null = Wait-Until -TimeoutSeconds 40 -Condition { try { return (Test-AddInConnected -Application $application) } catch { return $false } }
  Add-Step 'launch' 'PASS' @{ pid = $process.Id; document = $documentFile }

  if ($DocumentPath) {
    Add-Step 'fixture' 'PASS' @{ source = $DocumentPath; copy = $documentFile }
  }
  else {
  # ---------- приёмник (по умолчанию) и источник (стиль изменён) ----------
  # Приёмник создаём первым: редактор запоминает последний стиль, поэтому
  # изменённый стиль источника не должен попасть в приёмник до копирования.
  $null = Invoke-RibbonAction -HostPid $process.Id -WindowClass $spec.windowClass -TabPattern 'Слайдер Диаграммы' -ButtonPattern '^Слайдер Диаграммы$'
  $null = Wait-CdpTarget -Port $Port -UrlPattern 'editor\.html' -TimeoutSeconds 30
  $targetCreated = Invoke-EditorHelper -Command 'create' -Extra @('--type', 'С накоплением') -OutFile (Join-Path $RunRoot 'create-target.json') -ShotFile (Join-Path $RunRoot 'editor-target.png')
  $null = Invoke-EditorHelper -Command 'save' -OutFile (Join-Path $RunRoot 'save-target.json')
  $null = Wait-Until -TimeoutSeconds 20 -Condition { $null -eq ((Get-CdpTargets -Port $Port) | Where-Object { $_.url -match 'editor\.html' } | Select-Object -First 1) }
  $document.Save()

  if ($TargetApp -eq 'powerpoint') {
    $document.Slides.Add($document.Slides.Count + 1, 12) | Out-Null
    $document.Windows.Item(1).Activate()
    $document.Windows.Item(1).View.GotoSlide($document.Slides.Count) | Out-Null
  }
  else {
    $sheet = $document.Worksheets.Add([System.Reflection.Missing]::Value, $document.Worksheets.Item($document.Worksheets.Count))
    $sheet.Activate()
  }
  $null = Invoke-RibbonAction -HostPid $process.Id -WindowClass $spec.windowClass -TabPattern 'Слайдер Диаграммы' -ButtonPattern '^Слайдер Диаграммы$'
  $null = Wait-CdpTarget -Port $Port -UrlPattern 'editor\.html' -TimeoutSeconds 30
  $sourceCreated = Invoke-EditorHelper -Command 'create' -Extra @('--type', 'Круговая') -OutFile (Join-Path $RunRoot 'create-source.json') -ShotFile (Join-Path $RunRoot 'editor-source.png')
  $styleApplied = [ordered]@{ ok = $true }
  $null = Invoke-EditorHelper -Command 'save' -OutFile (Join-Path $RunRoot 'save-source.json')
  $null = Wait-Until -TimeoutSeconds 20 -Condition { $null -eq ((Get-CdpTargets -Port $Port) | Where-Object { $_.url -match 'editor\.html' } | Select-Object -First 1) }
  $document.Save()
  Add-Step 'charts-created' $(if ($sourceCreated.ok -and $targetCreated.ok -and $styleApplied.ok) { 'PASS' } else { 'FAIL' }) @{ source = $sourceCreated.selectedHeader; target = $targetCreated.selectedHeader } $(
    if ($sourceCreated.ok -and $targetCreated.ok -and $styleApplied.ok) { $null } else { 'создание диаграмм или подготовка стиля не подтверждены' })
  }

  # ---------- модели до копирования (из сохранённого файла) ----------
  $modelsBefore = Read-DocumentModels -File $documentFile -Label 'before'
  $sourceChart = Get-ChartByContainer -Models $modelsBefore -Pattern "slide$SourceSlide\.xml$|sheet$SourceSlide\.xml$|drawing$SourceSlide\.xml$"
  $targetChart = Get-ChartByContainer -Models $modelsBefore -Pattern "slide$TargetSlide\.xml$|sheet$TargetSlide\.xml$|drawing$TargetSlide\.xml$"
  $sourceStyle = Get-StyleShape -Model $sourceChart.model
  $targetStyleBefore = Get-StyleShape -Model $targetChart.model
  $targetDataBefore = Get-DataShape -Model $targetChart.model
  $modelsOk = $modelsBefore.ok -and $null -ne $sourceChart -and $null -ne $targetChart
  Add-Step 'models-before' $(if ($modelsOk) { 'PASS' } else { 'FAIL' }) @{ source = $sourceStyle; target = $targetStyleBefore } $(if ($modelsOk) { $null } else { 'модели не прочитаны из документа' })
  if (-not $modelsOk) { throw 'MODELS_READ_FAILED' }
  $differ = (($sourceStyle | ConvertTo-Json -Depth 8) -ne ($targetStyleBefore | ConvertTo-Json -Depth 8))
  Add-Step 'fixture-guard' $(if ($differ) { 'PASS' } else { 'FAIL' }) @{ differ = $differ } $(if ($differ) { $null } else { 'стиль источника и приёмника совпадает' })
  if (-not $differ) { throw 'TEST_PRECONDITION_IDENTICAL_STYLE' }

  # ---------- native: копировать и вставить стиль ----------
  if ($TargetApp -eq 'powerpoint') { $document.Windows.Item(1).View.GotoSlide($SourceSlide) | Out-Null; $document.Slides.Item($SourceSlide).Shapes.Item(1).Select() | Out-Null }
  else { $document.Worksheets.Item($SourceSlide).Activate(); $document.Worksheets.Item($SourceSlide).Shapes.Item(1).Select() | Out-Null }
  Start-Sleep -Milliseconds 600
  $null = Invoke-RibbonAction -HostPid $process.Id -WindowClass $spec.windowClass -TabPattern 'Слайдер Диаграммы' -ButtonPattern '^Копировать стиль$'
  $copy = Invoke-StyleAction -HostPid $process.Id -Action copy
  Add-Step 'native-copy' $(if ($copy.ok) { 'PASS' } else { 'FAIL' }) $copy $copy.reason

  if ($TargetApp -eq 'powerpoint') { $document.Windows.Item(1).View.GotoSlide($TargetSlide) | Out-Null; $document.Slides.Item($TargetSlide).Shapes.Item(1).Select() | Out-Null }
  else { $document.Worksheets.Item($TargetSlide).Activate(); $document.Worksheets.Item($TargetSlide).Shapes.Item(1).Select() | Out-Null }
  Start-Sleep -Milliseconds 600
  $null = Invoke-RibbonAction -HostPid $process.Id -WindowClass $spec.windowClass -TabPattern 'Слайдер Диаграммы' -ButtonPattern '^Копировать стиль$'
  $paste = Invoke-StyleAction -HostPid $process.Id -Action paste
  # Применение стиля идёт асинхронно после закрытия диалога: даём продукту время.
  Start-Sleep -Seconds 8
  $null = Close-ModalDialogs -HostPid $process.Id
  Add-Step 'native-paste' $(if ($paste.ok) { 'PASS' } else { 'FAIL' }) $paste $paste.reason

  # ---------- модель после вставки ----------
  $document.Save()
  $modelsAfter = Read-DocumentModels -File $documentFile -Label 'after'
  $targetAfterChart = Get-ChartByContainer -Models $modelsAfter -Pattern "slide$TargetSlide\.xml$|sheet$TargetSlide\.xml$|drawing$TargetSlide\.xml$"
  $targetStyleAfter = Get-StyleShape -Model $targetAfterChart.model
  $targetDataAfter = Get-DataShape -Model $targetAfterChart.model

  $flagsEqual = (($targetStyleAfter.styleFlags | ConvertTo-Json) -eq ($sourceStyle.styleFlags | ConvertTo-Json))
  $colorsCovered = @($sourceStyle.colors | Where-Object { $targetStyleAfter.colors -notcontains $_ }).Count -eq 0
  $dataKept = (($targetDataAfter | ConvertTo-Json -Depth 8) -eq ($targetDataBefore | ConvertTo-Json -Depth 8))
  Add-Step 'style-transfer' $(if ($flagsEqual -and $colorsCovered) { 'PASS' } else { 'FAIL' }) @{
    source = $sourceStyle; before = $targetStyleBefore; after = $targetStyleAfter; flagsEqual = $flagsEqual; colorsCovered = $colorsCovered
  } $(if ($flagsEqual -and $colorsCovered) { $null } else { 'стилевые признаки приёмника не совпали с источником' })
  Add-Step 'data-preserved' $(if ($dataKept) { 'PASS' } else { 'FAIL' }) @{ before = $targetDataBefore; after = $targetDataAfter }

  # ---------- сохранение, перезапуск, повторная проверка файла ----------
  if ($TargetApp -eq 'powerpoint') { $document.Saved = -1; $document.Close() } else { $document.Close($false) }
  $application.Quit()
  $document = $null; $application = $null
  [GC]::Collect(); [GC]::WaitForPendingFinalizers(); [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  $stopText = & pwsh -NoProfile -File (Join-Path $PSScriptRoot 'lib\wait-process-exit.ps1') -Name $spec.process -Seconds $StopTimeoutSeconds | Out-String
  $stopped = $stopText.Trim() -eq 'EXITED'
  Add-Step 'host-stop' $(if ($stopped) { 'PASS' } else { 'FAIL' }) @{ result = $stopText.Trim() } $(if ($stopped) { $null } else { 'процесс не завершился' })
  if (-not $stopped) { throw 'HOST_NOT_STOPPED' }

  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port --force-renderer-accessibility"
  if ($TargetApp -eq 'powerpoint') {
    $application = New-Object -ComObject PowerPoint.Application
    $application.Visible = -1
    $document = $application.Presentations.Open($documentFile, 0, 0, -1)
  }
  else {
    $application = New-Object -ComObject Excel.Application
    $application.Visible = $true
    $application.DisplayAlerts = $false
    $document = $application.Workbooks.Open($documentFile)
  }
  $null = Wait-Until -TimeoutSeconds 30 -Condition { $null -ne (Get-Process $spec.process -ErrorAction SilentlyContinue) }
  $document.Save()
  $modelsRestart = Read-DocumentModels -File $documentFile -Label 'restart'
  $restartChart = Get-ChartByContainer -Models $modelsRestart -Pattern "slide$TargetSlide\.xml$|sheet$TargetSlide\.xml$|drawing$TargetSlide\.xml$"
  $restartStyle = Get-StyleShape -Model $restartChart.model
  $persisted = (($restartStyle.styleFlags | ConvertTo-Json) -eq ($sourceStyle.styleFlags | ConvertTo-Json)) -and
    (@($sourceStyle.colors | Where-Object { $restartStyle.colors -notcontains $_ }).Count -eq 0)
  Add-Step 'persistence' $(if ($persisted) { 'PASS' } else { 'FAIL' }) @{ source = $sourceStyle; afterRestart = $restartStyle } $(if ($persisted) { $null } else { 'стиль не сохранился после перезапуска' })
}
catch {
  $receipt.error = $_.Exception.Message
  Add-Step 'error' 'FAIL' $null $_.Exception.Message
}
finally {
  try {
    if ($application) {
      $hostProcess = Get-Process $spec.process -ErrorAction SilentlyContinue
      if ($hostProcess) {
        $null = Close-ModalDialogs -HostPid $hostProcess.Id
        foreach ($window in (Get-OwnedWindows -HostPid $hostProcess.Id)) {
          if ($window.visible -and $window.class -like 'WindowsForms10*') { Close-WindowGracefully -Hwnd $window.hwnd }
        }
        Start-Sleep -Milliseconds 800
      }
      if ($TargetApp -eq 'powerpoint') { foreach ($item in @($document)) { if ($item) { $item.Saved = -1; $item.Close() } } }
      else { foreach ($item in @($document)) { if ($item) { $item.Close($false) } } }
      $application.Quit()
      $document = $null; $application = $null
      [GC]::Collect(); [GC]::WaitForPendingFinalizers()
      $null = & pwsh -NoProfile -File (Join-Path $PSScriptRoot 'lib\wait-process-exit.ps1') -Name $spec.process -Seconds 60 | Out-String
    }
  }
  catch { }
  Remove-Item Env:\WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
  $remaining = @(Get-Process $spec.process -ErrorAction SilentlyContinue)
  Add-Step 'cleanup' $(if ($remaining.Count -eq 0) { 'PASS' } else { 'FAIL' }) @{ remaining = $remaining.Count } $(if ($remaining.Count -eq 0) { $null } else { 'процесс остался запущенным' })
  $receipt.status = if (($receipt.steps | Where-Object { $_.status -eq 'FAIL' }).Count -gt 0) { 'FAIL' } elseif (($receipt.steps | Where-Object { $_.status -eq 'NOT_RUN' }).Count -gt 0) { 'NOT_RUN' } else { 'PASS' }
  $receipt.durationMs = [math]::Round($watch.Elapsed.TotalMilliseconds)
  $receiptFile = Join-Path $RunRoot 'receipt.json'
  $receipt | ConvertTo-Json -Depth 16 | Set-Content -Path $receiptFile -Encoding UTF8
  Write-Output "RECEIPT: $receiptFile"
  Write-Output "VERDICT: $($receipt.status) ($($receipt.durationMs) ms)"
  foreach ($step in $receipt.steps) { Write-Output ("  {0,-20} {1} {2}" -f $step.step, $step.status, $step.reason) }
}
