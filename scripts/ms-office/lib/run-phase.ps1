# Одна фаза native-проверки MS Office в отдельном процессе PowerShell.
#
# Особенности, зафиксированные на Windows28.10:
#  - Office завершает процесс только после освобождения всех COM-ссылок, поэтому
#    фаза живёт в собственном процессе, а выход хоста ждёт оркестратор;
#  - надстройки PowerPoint и Excel используют ОДИН профиль WebView2
#    (%APPDATA%\SA), из-за чего в системе живёт один browser process и один
#    CDP-порт. Поэтому работа с редактором сериализуется именованным мьютексом,
#    а порт определяется фактически, а не по имени хоста.
#
#   pwsh -NoProfile -File scripts/ms-office/lib/run-phase.ps1 -Phase create -Config <json>
#   pwsh -NoProfile -File scripts/ms-office/lib/run-phase.ps1 -Phase reopen -Config <json>

param(
  [Parameter(Mandatory = $true)][ValidateSet('create', 'reopen')][string]$Phase,
  [Parameter(Mandatory = $true)][string]$Config
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'os-win.ps1')
$settings = Get-Content -Raw -Path $Config | ConvertFrom-Json

$result = [ordered]@{
  phase = $Phase; host = $settings.host; status = 'NOT_RUN'; steps = @(); screenshots = @()
  charts = @(); error = $null; pid = $null; durationMs = 0; cdpPort = $null
}
$phaseWatch = [Diagnostics.Stopwatch]::StartNew()

function Add-PhaseStep {
  param([string]$Name, [string]$Status, $Data, [string]$Reason)
  $script:result.steps += [ordered]@{ step = $Name; status = $Status; at = (Get-Date).ToString('o'); reason = $Reason; data = $Data }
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

function Invoke-Editor {
  param([string]$Command, [int]$Port, [string]$OutFile, [string]$ShotFile, [string]$ChartType, [string]$Only = '')
  $arguments = @((Join-Path (Split-Path -Parent $PSScriptRoot) 'webview-editor.mjs'), $Command, '--port', $Port)
  if ($OutFile) { $arguments += @('--out', $OutFile) }
  if ($ShotFile) { $arguments += @('--shot', $ShotFile) }
  if ($ChartType) { $arguments += @('--type', $ChartType) }
  if ($Only) { $arguments += @('--only', $Only) }
  $null = (& node @arguments 2>&1)
  # Читаем файл, а не stdout: кодировка консоли Windows искажает кириллицу.
  if ($OutFile -and (Test-Path $OutFile)) {
    try { return (Get-Content -Raw -Encoding UTF8 -Path $OutFile | ConvertFrom-Json) } catch { }
  }
  return [ordered]@{ ok = $false; reason = 'HELPER_OUTPUT_MISSING' }
}

function Resolve-CdpPort {
  param([int]$Preferred)
  foreach ($candidate in (@($Preferred) + @(9335, 9336) | Where-Object { $_ } | Select-Object -Unique)) {
    try {
      $null = Invoke-RestMethod -Uri "http://127.0.0.1:$candidate/json/version" -TimeoutSec 2
      return $candidate
    }
    catch { }
  }
  return $Preferred
}

function Invoke-WithEditorLock {
  param([scriptblock]$Body, [int]$TimeoutSeconds = 240)
  $mutex = New-Object System.Threading.Mutex($false, 'Global\SliderDiagramMsOfficeEditorDrive')
  $acquired = $false
  try {
    $acquired = $mutex.WaitOne([TimeSpan]::FromSeconds($TimeoutSeconds))
    if (-not $acquired) { throw 'EDITOR_LOCK_TIMEOUT: другой хост держит редактор дольше предела' }
    return (& $Body)
  }
  finally {
    if ($acquired) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
  }
}

function Get-AddInWindows {
  param([int]$HostPid)
  Get-OwnedWindows -HostPid $HostPid | Where-Object { $_.class -like 'WindowsForms10*' -and $_.visible }
}

function Close-AddInWindows {
  param([int]$HostPid)
  $closed = 0
  foreach ($window in (Get-AddInWindows -HostPid $HostPid)) { Close-WindowGracefully -Hwnd $window.hwnd; $closed++ }
  if ($closed -gt 0) { Start-Sleep -Milliseconds 1200 }
  return $closed
}

function Wait-EditorClosed {
  param([int]$HostPid, [int]$Port, [int]$Seconds = 20)
  $closed = Wait-Until -TimeoutSeconds $Seconds -Condition {
    $target = (Get-CdpTargets -Port $Port) | Where-Object { $_.url -match 'editor\.html' } | Select-Object -First 1
    return ($null -eq $target)
  }
  if (-not $closed) {
    $null = Close-AddInWindows -HostPid $HostPid
    $closed = Wait-Until -TimeoutSeconds 10 -Condition {
      $target = (Get-CdpTargets -Port $Port) | Where-Object { $_.url -match 'editor\.html' } | Select-Object -First 1
      return ($null -eq $target)
    }
  }
  return $closed
}

function Invoke-RibbonAction {
  param([int]$HostPid, [string]$WindowClass, [string]$TabPattern, [string]$ButtonPattern)
  for ($attempt = 1; $attempt -le 3; $attempt++) {
    try {
      return (Invoke-UiaRibbon -HostPid $HostPid -ClassName $WindowClass -TabPattern $TabPattern -ButtonPattern $ButtonPattern)
    }
    catch {
      if ($attempt -eq 3) { throw }
      $null = Close-ModalDialogs -HostPid $HostPid
      Start-Sleep -Milliseconds 800
    }
  }
}

function Get-ShapeList {
  param($Application, [string]$HostName)
  # Office отклоняет COM-вызовы, пока занят его UI-поток (RPC_E_CALL_REJECTED),
  # поэтому чтение фигур повторяется; при параллельном прогоне двух хостов это
  # периодически происходит.
  for ($attempt = 1; $attempt -le 6; $attempt++) {
    try {
      $rows = @()
      if ($HostName -eq 'powerpoint') {
        foreach ($slide in $Application.ActivePresentation.Slides) {
          foreach ($shape in $slide.Shapes) { $rows += [ordered]@{ slide = $slide.SlideIndex; name = $shape.Name; type = $shape.Type; width = [math]::Round($shape.Width, 1); height = [math]::Round($shape.Height, 1) } }
        }
      }
      else {
        foreach ($sheet in $Application.ActiveWorkbook.Worksheets) {
          foreach ($shape in $sheet.Shapes) { $rows += [ordered]@{ sheet = $sheet.Name; name = $shape.Name; type = $shape.Type; width = [math]::Round($shape.Width, 1); height = [math]::Round($shape.Height, 1) } }
        }
      }
      return @($rows)
    }
    catch {
      Start-Sleep -Milliseconds 600
    }
  }
  return @()
}

function Get-SliderShapeCount {
  param($Application, [string]$HostName)
  return @(Get-ShapeList -Application $Application -HostName $HostName | Where-Object { $_.name -match '^SLIDERAI' }).Count
}

function Add-NewTarget {
  param($Application, [string]$HostName)
  if ($HostName -eq 'powerpoint') {
    $presentation = $Application.ActivePresentation
    $slide = $presentation.Slides.Add($presentation.Slides.Count + 1, 12)
    $window = $presentation.Windows.Item(1)
    $window.Activate()
    $window.View.GotoSlide($slide.SlideIndex) | Out-Null
    return $presentation.Slides.Count
  }
  $workbook = $Application.ActiveWorkbook
  $sheet = $workbook.Worksheets.Add([System.Reflection.Missing]::Value, $workbook.Worksheets.Item($workbook.Worksheets.Count))
  $sheet.Activate()
  return $workbook.Worksheets.Count
}

$application = $null
$document = $null
try {
  if (Get-Process $settings.process -ErrorAction SilentlyContinue) { throw "PREFLIGHT: процесс $($settings.process) уже запущен" }
  if (-not (Test-Path $settings.exe)) { throw "PREFLIGHT: не найден $($settings.exe)" }

  $startedAt = if ($settings.startedAt -is [datetime]) { $settings.startedAt.ToLocalTime() }
    else { ([datetime]::Parse($settings.startedAt, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::RoundtripKind)).ToLocalTime() }
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$($settings.sharedPort)"

  if ($Phase -eq 'create') {
    if ($settings.host -eq 'powerpoint') {
      $application = New-Object -ComObject PowerPoint.Application
      $application.Visible = -1
      $document = $application.Presentations.Add(-1)
      $document.SaveAs($settings.document)
      if ($document.Slides.Count -eq 0) { $document.Slides.Add(1, 12) | Out-Null }
    }
    else {
      $application = New-Object -ComObject Excel.Application
      $application.Visible = $true
      $application.DisplayAlerts = $false
      $document = $application.Workbooks.Add()
      $document.SaveAs($settings.document)
    }
    $null = Wait-Until -TimeoutSeconds 30 -Condition { $null -ne (Get-Process $settings.process -ErrorAction SilentlyContinue) }
    $process = Get-Process $settings.process | Sort-Object StartTime -Descending | Select-Object -First 1
    $result.pid = $process.Id
    Add-PhaseStep 'launch' 'PASS' @{ pid = $process.Id; startedAt = $process.StartTime.ToString('o'); document = $settings.document }

    $connectedOk = Wait-Until -TimeoutSeconds 40 -Condition {
      try { for ($i = 1; $i -le $application.COMAddIns.Count; $i++) { $a = $application.COMAddIns.Item($i); if ($a.ProgID -match 'Slider' -and $a.Connect) { return $true } } } catch { }
      return $false
    }
    $connected = @()
    for ($index = 1; $index -le $application.COMAddIns.Count; $index++) {
      $addIn = $application.COMAddIns.Item($index)
      if ($addIn.ProgID -match 'Slider') { $connected += [ordered]@{ progId = $addIn.ProgID; connect = [bool]$addIn.Connect } }
    }
    Add-PhaseStep 'com-addin' $(if ($connectedOk) { 'PASS' } else { 'FAIL' }) $connected

    $script:versionEntry = $null
    $null = Wait-Until -TimeoutSeconds 20 -Condition {
      $log = Get-SliderEventLog -Since $startedAt.AddSeconds(-10)
      $script:versionEntry = $log | Where-Object { $_.message -match 'Slider Charts v' -and $_.message -match $settings.hostKeyword } | Select-Object -First 1
      return ($null -ne $script:versionEntry)
    }
    $versionEntry = $script:versionEntry
    $nativeLog = Get-SliderEventLog -Since $startedAt.AddSeconds(-10)
    $errorEntries = @($nativeLog | Where-Object { $_.level -in @('Error', 'Ошибка') })
    Add-PhaseStep 'native-version' $(if ($versionEntry) { 'PASS' } else { 'NOT_RUN' }) @{ entry = $versionEntry } $(if ($versionEntry) { $null } else { 'в журнале Slider_AI нет строки версии' })
    # Провайдер Slider_AI общий для PowerPoint и Excel: при параллельном запуске
    # записи могут перемешиваться, поэтому стартовые ошибки — заметка, не вердикт.
    Add-PhaseStep 'native-startup-errors' 'NOTE' $errorEntries

    $mainWindow = Get-OwnedWindows -HostPid $process.Id | Where-Object { $_.class -eq $settings.windowClass } | Select-Object -First 1
    if ($mainWindow) {
      $shot = Save-WindowCapture -Hwnd $mainWindow.hwnd -Path (Join-Path $settings.runRoot 'window-before-create.png')
      if ($shot) { $result.screenshots += $shot }
    }

    if ($settings.exportProbe) {
      # Разведка B7: что открывает кнопка «Выгрузить логи» (plugin-окно/диалог/Save).
      $probe = [ordered]@{ targets = @(); windows = @(); clicked = $null; closed = $null }
      try {
        $probe.clicked = Invoke-RibbonAction -HostPid $process.Id -WindowClass $settings.windowClass -TabPattern $settings.tab -ButtonPattern '^Выгрузить логи$'
        Start-Sleep -Seconds 3
        $probe.export = Invoke-Editor -Command 'export-probe' -Port $settings.sharedPort -OutFile (Join-Path $settings.runRoot 'cdp-export.json') -Only 'Версии программ и ОС'
        Start-Sleep -Seconds 3
        $probe.afterWindows = @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | ForEach-Object { [ordered]@{ pid = $_.Id; name = $_.ProcessName; title = $_.MainWindowTitle } })
        $probe.afterOwnedWindows = @(Get-OwnedWindows -HostPid $process.Id | ForEach-Object { [ordered]@{ hwnd = $_.hwnd; title = $_.title; class = $_.class } })
        $saveDialog = Get-OwnedWindows -HostPid $process.Id | Where-Object { $_.class -eq '#32770' } | Select-Object -First 1
        if ($saveDialog) {
          Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
          $rootElement = [Windows.Automation.AutomationElement]::FromHandle([IntPtr]$saveDialog.hwnd)
          $probe.saveDialog = [ordered]@{
            hwnd = $saveDialog.hwnd; title = $saveDialog.title
            elements = @(foreach ($element in $rootElement.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition)) { [ordered]@{ name = $element.Current.Name; type = $element.Current.ControlType.ProgrammaticName; automationId = $element.Current.AutomationId; class = $element.Current.ClassName } })
          }
          $archive = Join-Path $settings.runRoot ("export-{0}.zip" -f $settings.host)
          $savedHandle = Save-OwnedFileDialog -HostPid $process.Id -Path $archive
          Start-Sleep -Seconds 2
          $entries = @()
          if (Test-Path $archive) {
            Add-Type -AssemblyName System.IO.Compression.FileSystem
            $zip = [System.IO.Compression.ZipFile]::OpenRead($archive)
            try { $entries = @($zip.Entries | ForEach-Object { $_.FullName } | Select-Object -First 50) } finally { $zip.Dispose() }
          }
          $probe.archive = [ordered]@{ path = $archive; savedDialog = $savedHandle; exists = (Test-Path $archive); bytes = $(if (Test-Path $archive) { (Get-Item $archive).Length } else { 0 }); entries = $entries }
        }
        try { $probe.targetsAfter = @((Invoke-RestMethod -Uri "http://127.0.0.1:$($settings.sharedPort)/json/list" -TimeoutSec 5) | ForEach-Object { [ordered]@{ type = $_.type; title = $_.title; url = $_.url } }) } catch { $probe.targetsAfter = @([ordered]@{ error = $_.Exception.Message }) }
        try { $probe.targets = @((Invoke-RestMethod -Uri "http://127.0.0.1:$($settings.sharedPort)/json/list" -TimeoutSec 5) | ForEach-Object { [ordered]@{ type = $_.type; title = $_.title; url = $_.url } }) } catch { $probe.targets = @([ordered]@{ error = $_.Exception.Message }) }
        $probe.windows = @(Get-OwnedWindows -HostPid $process.Id | ForEach-Object { [ordered]@{ hwnd = $_.hwnd; title = $_.title; class = $_.class } })
        Add-PhaseStep 'export-probe' 'PASS' $probe
      }
      catch {
        $probe.error = $_.Exception.Message
        Add-PhaseStep 'export-probe' 'FAIL' $probe $probe.error
      }
      finally {
        try { $probe.closed = @(Close-ModalDialogs -HostPid $process.Id) } catch { $probe.closeError = $_.Exception.Message }
      }
    }

    $script:types = @($settings.chartTypes | Where-Object { $_ })
    $script:typesListed = ($script:types.Count -gt 0)
    $script:listedOk = $false
    $shapesBefore = Get-SliderShapeCount -Application $application -HostName $settings.host
    $index = 0
    while ($true) {
      $index++
      if ($index -gt 1) { Add-NewTarget -Application $application -HostName $settings.host | Out-Null }

      $typeName = $null
      $outcome = Invoke-WithEditorLock -Body {
        $port = Resolve-CdpPort -Preferred $settings.sharedPort
        $script:result.cdpPort = $port
        $null = Wait-EditorClosed -HostPid $process.Id -Port $port -Seconds 5
        $null = Invoke-RibbonAction -HostPid $process.Id -WindowClass $settings.windowClass -TabPattern $settings.tab -ButtonPattern $settings.createButton
        $target = Wait-CdpTarget -Port $port -UrlPattern 'editor\.html' -TimeoutSeconds 30
        if (-not $target) {
          $modals = Close-ModalDialogs -HostPid $process.Id
          return [ordered]@{ ok = $false; stage = 'editor-open'; modals = $modals }
        }
        if (-not $script:typesListed) {
          $listed = Invoke-Editor -Command 'list-types' -Port $port -OutFile (Join-Path $settings.runRoot 'cdp-types.json')
          $script:types = @($listed.types)
          if ($settings.maxChartTypes -and $settings.maxChartTypes -gt 0) { $script:types = @($script:types | Select-Object -First $settings.maxChartTypes) }
          $script:listedOk = [bool]$listed.ok
          $script:typesListed = $true
        }
        $wanted = if ($script:types.Count -ge $index) { $script:types[$index - 1] } else { $null }
        if (-not $wanted) { return [ordered]@{ ok = $false; stage = 'type-list-exhausted' } }
        $created = Invoke-Editor -Command 'create' -Port $port -ChartType $wanted -OutFile (Join-Path $settings.runRoot ("cdp-create-{0}.json" -f $index)) -ShotFile (Join-Path $settings.runRoot ("editor-{0}.png" -f $index))
        if (-not $created.ok) {
          $null = Invoke-Editor -Command 'save' -Port $port -OutFile (Join-Path $settings.runRoot ("cdp-save-{0}.json" -f $index))
          $null = Wait-EditorClosed -HostPid $process.Id -Port $port -Seconds 15
          return [ordered]@{ ok = $false; stage = 'create'; type = $wanted; reason = $created.reason }
        }
        if ($settings.pickerProbe -and $index -eq 1) {
          # Одно пользовательское действие выбора файла: считаем запросы native.file.select*.
          $probe = Invoke-Editor -Command 'picker-probe' -Port $port -OutFile (Join-Path $settings.runRoot 'cdp-picker.json')
          $script:result.pickerProbe = $probe
          Add-PhaseStep 'picker-probe' $(if ($probe.ok) { 'PASS' } else { 'FAIL' }) $probe $(if ($probe.ok) { $null } else { $probe.reason })
        }
        $saved = Invoke-Editor -Command 'save' -Port $port -OutFile (Join-Path $settings.runRoot ("cdp-save-{0}.json" -f $index))
        $closedEditor = Wait-EditorClosed -HostPid $process.Id -Port $port -Seconds 20
        return [ordered]@{ ok = [bool]$saved.ok; stage = 'save'; type = $wanted; header = $created.selectedHeader; editorClosed = $closedEditor; screenshot = (Join-Path $settings.runRoot ("editor-{0}.png" -f $index)) }
      }

      if ($script:typesListed -and -not $script:galleryReported) {
        $script:galleryReported = $true
        $listed = @($script:types)
        Add-PhaseStep 'gallery-types' $(if ($script:listedOk -and $listed.Count -gt 0) { 'PASS' } else { 'FAIL' }) @{ count = $listed.Count; types = $listed }
      }
      if (-not $outcome.ok) {
        $reason = if ($outcome.modals) { 'модальное сообщение: ' + ($outcome.modals -join ' | ') } elseif ($outcome.reason) { $outcome.reason } else { $outcome.stage }
        Add-PhaseStep "type-$index" 'FAIL' $outcome $reason
        if ($outcome.stage -eq 'type-list-exhausted') { break }
        continue
      }
      $typeName = $outcome.type
      if (Test-Path $outcome.screenshot) { $result.screenshots += $outcome.screenshot }
      $expected = $shapesBefore + $index
      $shapeOk = Wait-Until -TimeoutSeconds 20 -Condition { (Get-SliderShapeCount -Application $application -HostName $settings.host) -ge $expected }
      $current = Get-SliderShapeCount -Application $application -HostName $settings.host
      $result.charts += [ordered]@{ index = $index; type = $typeName; header = $outcome.header; inserted = $shapeOk; sliderShapes = $current; editorClosed = [bool]$outcome.editorClosed }
      if ($shapeOk) { $document.Save() }
      Add-PhaseStep "type-$index" $(if ($shapeOk -and $outcome.editorClosed) { 'PASS' } else { 'FAIL' }) @{ type = $typeName; header = $outcome.header; sliderShapes = $current; expected = $expected; editorClosed = $outcome.editorClosed } $(if ($shapeOk -and $outcome.editorClosed) { $null } else { 'вставка или закрытие редактора не подтверждены' })
      if (@($script:types).Count -le $index) { break }
    }

    $null = Close-ModalDialogs -HostPid $process.Id
    $document.Save()
    Add-PhaseStep 'document-saved' $(if (Test-Path $settings.document) { 'PASS' } else { 'FAIL' }) @{ file = $settings.document; bytes = $(if (Test-Path $settings.document) { (Get-Item $settings.document).Length } else { 0 }) }
    Add-PhaseStep 'charts-total' $(if (@($result.charts | Where-Object { $_.inserted }).Count -gt 0) { 'PASS' } else { 'FAIL' }) @{ requested = @($script:types).Count; inserted = @($result.charts | Where-Object { $_.inserted }).Count }
  }
  else {
    if ($settings.host -eq 'powerpoint') {
      $application = New-Object -ComObject PowerPoint.Application
      $application.Visible = -1
      $document = $application.Presentations.Open($settings.document, 0, 0, -1)
    }
    else {
      $application = New-Object -ComObject Excel.Application
      $application.Visible = $true
      $application.DisplayAlerts = $false
      $document = $application.Workbooks.Open($settings.document)
    }
    $null = Wait-Until -TimeoutSeconds 30 -Condition { $null -ne (Get-Process $settings.process -ErrorAction SilentlyContinue) }
    $process = Get-Process $settings.process | Sort-Object StartTime -Descending | Select-Object -First 1
    $result.pid = $process.Id
    Add-PhaseStep 'reopen' 'PASS' @{ pid = $process.Id; startedAt = $process.StartTime.ToString('o') }

    $shapes = @(Get-ShapeList -Application $application -HostName $settings.host | Where-Object { $_.name -match '^SLIDERAI' })
    Add-PhaseStep 'persistence' $(if ($shapes.Count -gt 0) { 'PASS' } else { 'FAIL' }) @{ sliderShapes = $shapes.Count; shapes = $shapes }
    if ($shapes.Count -eq 0) { throw 'NO_SLIDER_CHARTS_IN_DOCUMENT: редактор не открывается без сохранённой диаграммы' }

    $outcome = Invoke-WithEditorLock -Body {
      $port = Resolve-CdpPort -Preferred $settings.sharedPort
      $script:result.cdpPort = $port
      if ($settings.host -eq 'powerpoint') {
        $window = $document.Windows.Item(1)
        $window.Activate()
        $window.View.GotoSlide(1) | Out-Null
        $document.Slides.Item(1).Shapes.Item(1).Select() | Out-Null
      }
      else {
        $document.Worksheets.Item(1).Activate()
        $document.Worksheets.Item(1).Shapes.Item(1).Select() | Out-Null
      }
      Start-Sleep -Milliseconds 500
      $null = Invoke-RibbonAction -HostPid $process.Id -WindowClass $settings.windowClass -TabPattern $settings.tab -ButtonPattern $settings.editButton
      $modals = Close-ModalDialogs -HostPid $process.Id
      $target = Wait-CdpTarget -Port $port -UrlPattern 'editor\.html' -TimeoutSeconds 30
      if (-not $target) { return [ordered]@{ ok = $false; modals = $modals } }
      $inspect = Invoke-Editor -Command 'inspect' -Port $port -OutFile (Join-Path $settings.runRoot 'cdp-inspect.json') -ShotFile (Join-Path $settings.runRoot 'editor-reopened.png')
      return [ordered]@{ ok = [bool]$inspect.ok; modals = $modals; canvasCount = $inspect.canvasCount; screenshot = (Join-Path $settings.runRoot 'editor-reopened.png') }
    }
    if (Test-Path $outcome.screenshot) { $result.screenshots += $outcome.screenshot }
    Add-PhaseStep 'editor-reopen' $(if ($outcome.ok) { 'PASS' } else { 'FAIL' }) @{ modals = $outcome.modals; canvasCount = $outcome.canvasCount } $(if ($outcome.ok) { $null } elseif ($outcome.modals.Count -gt 0) { 'модальное сообщение: ' + ($outcome.modals -join ' | ') } else { 'редактор не открылся на сохранённой диаграмме' })

    $mainWindow = Get-OwnedWindows -HostPid $process.Id | Where-Object { $_.class -eq $settings.windowClass } | Select-Object -First 1
    if ($mainWindow) {
      $shot = Save-WindowCapture -Hwnd $mainWindow.hwnd -Path (Join-Path $settings.runRoot 'window-final.png')
      if ($shot) { $result.screenshots += $shot }
    }
  }

  $null = Close-ModalDialogs -HostPid $process.Id
  if ($settings.host -eq 'powerpoint') { $document.Saved = -1; $document.Close() }
  else { $document.Close($false) }
  $application.Quit()
  Add-PhaseStep 'quit-requested' 'PASS' $null

  $result.status = if (($result.steps | Where-Object { $_.status -eq 'FAIL' }).Count -gt 0) { 'FAIL' } elseif (($result.steps | Where-Object { $_.status -in @('NOT_RUN', 'WARN') }).Count -gt 0) { 'PASS_WITH_NOTES' } else { 'PASS' }
}
catch {
  $result.error = $_.Exception.Message
  Add-PhaseStep 'error' 'FAIL' $null $_.Exception.Message
  $result.status = 'FAIL'
  try {
    $hostProcess = Get-Process $settings.process -ErrorAction SilentlyContinue
    if ($hostProcess) { $null = Close-ModalDialogs -HostPid $hostProcess.Id }
  } catch { }
  try { if ($application) { $document = $null; $application.Quit() } } catch { }
}
finally {
  $result.durationMs = [math]::Round($phaseWatch.Elapsed.TotalMilliseconds)
  $result | ConvertTo-Json -Depth 14 | Set-Content -Path (Join-Path $settings.runRoot "phase-$Phase.json") -Encoding UTF8
  Write-Output ("PHASE {0}: {1} ({2} ms)" -f $Phase, $result.status, $result.durationMs)
}
