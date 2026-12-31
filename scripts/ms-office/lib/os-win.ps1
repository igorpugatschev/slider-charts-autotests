# Переиспользуемые Windows-примитивы для проверок Slider Diagram в MS Office.
# Только стандартные API: Win32, UI Automation, COM, EventLog, HTTP (CDP).
# Не зависит от агентского клиента (Codex/OpenCode), Sky/CUA не используются.

$script:Win32TypesLoaded = $false

function Initialize-Win32Types {
  if ($script:Win32TypesLoaded) { return }
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing | Out-Null
  Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class SliderWin32 {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr hWnd, StringBuilder text, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassNameW(IntPtr hWnd, StringBuilder text, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public class WindowRow {
    public long Hwnd; public string Class; public string Title; public bool Visible; public int Width; public int Height;
  }
  public static List<WindowRow> List(uint targetPid) {
    var rows = new List<WindowRow>();
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid != targetPid) return true;
      var title = new StringBuilder(512); GetWindowTextW(h, title, 512);
      var cls = new StringBuilder(256); GetClassNameW(h, cls, 256);
      RECT r; GetWindowRect(h, out r);
      rows.Add(new WindowRow { Hwnd = h.ToInt64(), Class = cls.ToString(), Title = title.ToString(), Visible = IsWindowVisible(h), Width = r.Right - r.Left, Height = r.Bottom - r.Top });
      return true;
    }, IntPtr.Zero);
    return rows;
  }
}
"@
  $script:Win32TypesLoaded = $true
}

function Get-OwnedWindows {
  param([Parameter(Mandatory = $true)][int]$HostPid)
  Initialize-Win32Types
  [SliderWin32]::List([uint32]$HostPid) | ForEach-Object {
    [ordered]@{ hwnd = $_.Hwnd; class = $_.Class; title = $_.Title; visible = $_.Visible; width = $_.Width; height = $_.Height }
  }
}

function Save-WindowCapture {
  param(
    [Parameter(Mandatory = $true)][long]$Hwnd,
    [Parameter(Mandatory = $true)][string]$Path
  )
  Initialize-Win32Types
  $rect = New-Object SliderWin32+RECT
  if (-not [SliderWin32]::GetWindowRect([IntPtr]$Hwnd, [ref]$rect)) { return $null }
  $width = $rect.Right - $rect.Left; $height = $rect.Bottom - $rect.Top
  if ($width -le 0 -or $height -le 0) { return $null }
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Path) | Out-Null
  $bitmap = New-Object System.Drawing.Bitmap $width, $height
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $hdc = $graphics.GetHdc()
  $ok = [SliderWin32]::PrintWindow([IntPtr]$Hwnd, $hdc, 2)
  $graphics.ReleaseHdc($hdc); $graphics.Dispose()
  if ($ok) { $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png) }
  $bitmap.Dispose()
  return $(if ($ok) { $Path } else { $null })
}

function Close-WindowGracefully {
  param([Parameter(Mandatory = $true)][long]$Hwnd)
  Initialize-Win32Types
  [SliderWin32]::PostMessage([IntPtr]$Hwnd, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
}

function Get-HostMainWindow {
  param(
    [Parameter(Mandatory = $true)][int]$HostPid,
    [Parameter(Mandatory = $true)][string]$ClassName
  )
  Initialize-Win32Types
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $condition = New-Object System.Windows.Automation.AndCondition(
    (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $HostPid)),
    (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, $ClassName))
  )
  return $root.FindFirst([System.Windows.Automation.TreeScope]::Children, $condition)
}

function Get-UiaElements {
  param(
    [Parameter(Mandatory = $true)][int]$HostPid,
    [Parameter(Mandatory = $true)][string]$ClassName
  )
  Initialize-Win32Types
  $window = Get-HostMainWindow -HostPid $HostPid -ClassName $ClassName
  if ($null -eq $window) { throw "UIA_MAIN_WINDOW_NOT_FOUND: $ClassName / pid $HostPid" }
  $all = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  $rows = foreach ($element in $all) {
    $current = $element.Current
    if (-not $current.Name) { continue }
    $patterns = @()
    foreach ($candidate in @(
        @{ name = 'Invoke'; pattern = [System.Windows.Automation.InvokePattern]::Pattern },
        @{ name = 'SelectionItem'; pattern = [System.Windows.Automation.SelectionItemPattern]::Pattern }
      )) {
      $instance = $null
      if ($element.TryGetCurrentPattern($candidate.pattern, [ref]$instance)) { $patterns += $candidate.name }
    }
    [ordered]@{
      type     = ($current.ControlType.ProgrammaticName -replace 'ControlType\.', '')
      name     = $current.Name
      enabled  = $current.IsEnabled
      patterns = ($patterns -join ',')
    }
  }
  return @($rows)
}

function Invoke-UiaRibbon {
  param(
    [Parameter(Mandatory = $true)][int]$HostPid,
    [Parameter(Mandatory = $true)][string]$ClassName,
    [Parameter(Mandatory = $true)][string]$TabPattern,
    [string]$ButtonPattern
  )
  Initialize-Win32Types
  $window = Get-HostMainWindow -HostPid $HostPid -ClassName $ClassName
  if ($null -eq $window) { throw "UIA_MAIN_WINDOW_NOT_FOUND: $ClassName / pid $HostPid" }

  $tabCondition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem)
  $tabs = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $tabCondition)
  $tab = $null
  foreach ($candidate in $tabs) { if ($candidate.Current.Name -match $TabPattern) { $tab = $candidate; break } }
  if ($null -eq $tab) { throw ('UIA_TAB_NOT_FOUND: ' + $TabPattern) }
  $selectPattern = $null
  if (-not $tab.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$selectPattern)) { throw 'UIA_TAB_WITHOUT_SELECTION_PATTERN' }
  $selectPattern.Select()
  Start-Sleep -Milliseconds 1500
  if (-not $ButtonPattern) { return @{ tab = $tab.Current.Name; button = $null } }

  $buttonCondition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
  $buttons = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $buttonCondition)
  $target = $null
  foreach ($candidate in $buttons) { if ($candidate.Current.Name -match $ButtonPattern) { $target = $candidate; break } }
  if ($null -eq $target) { throw ('UIA_BUTTON_NOT_FOUND: ' + $ButtonPattern) }
  $invokePattern = $null
  if (-not $target.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$invokePattern)) { throw 'UIA_BUTTON_WITHOUT_INVOKE_PATTERN' }
  $invokePattern.Invoke()
  return @{ tab = $tab.Current.Name; button = $target.Current.Name }
}

function Get-SliderEventLog {
  param([Parameter(Mandatory = $true)][datetime]$Since)
  # Ограничение MaxEvents отсекает историю при интенсивных прогонах, поэтому
  # сначала пробуем выборку по провайдеру и времени, затем деградируем до скана.
  $events = @()
  try {
    $events = Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Slider_AI'; StartTime = $Since } -ErrorAction Stop
  }
  catch {
    $events = Get-WinEvent -LogName Application -MaxEvents 20000 -ErrorAction SilentlyContinue |
      Where-Object { $_.ProviderName -eq 'Slider_AI' -and $_.TimeCreated -gt $Since }
  }
  $rows = foreach ($event in ($events | Sort-Object TimeCreated)) {
    $xml = [xml]$event.ToXml()
    $data = ($xml.Event.EventData.Data | ForEach-Object {
        if ($_.PSObject.Properties.Name -contains '#text') { $_.'#text' } else { $_ }
      }) -join ' | '
    [ordered]@{
      time    = $event.TimeCreated.ToString('o')
      level   = $event.LevelDisplayName
      message = ($data -replace '\s+', ' ').Trim()
    }
  }
  return @($rows)
}

function Get-AddInRegistryState {
  param([Parameter(Mandatory = $true)][ValidateSet('powerpoint', 'excel')][string]$TargetApp)
  $leaf = if ($TargetApp -eq 'powerpoint') { 'PowerPoint' } else { 'Excel' }
  $base = "HKCU:\Software\Microsoft\Office\$leaf\Addins"
  if (-not (Test-Path $base)) { return @() }
  $rows = foreach ($key in (Get-ChildItem $base)) {
    $properties = Get-ItemProperty $key.PSPath
    if ($key.PSChildName -notmatch 'Slider') { continue }
    [ordered]@{
      name         = $key.PSChildName
      loadBehavior = $properties.LoadBehavior
      manifest     = $properties.Manifest
      manifestPath = ($properties.Manifest -replace '\|.*$', '')
      manifestExists = $(
        $manifestFile = ($properties.Manifest -replace '\|.*$', '')
        if ($manifestFile) { Test-Path $manifestFile } else { $false }
      )
    }
  }
  return @($rows)
}

function Get-InstalledSliderProducts {
  $roots = @(
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
  )
  $rows = foreach ($entry in (Get-ItemProperty $roots -ErrorAction SilentlyContinue)) {
    if ($entry.DisplayName -notmatch 'Slider') { continue }
    [ordered]@{
      name          = $entry.DisplayName
      version       = $entry.DisplayVersion
      installDate   = $entry.InstallDate
      installSource = $entry.InstallSource
      productCode   = $entry.PSChildName
    }
  }
  return @($rows)
}

function Get-AddInFileVersions {
  param([Parameter(Mandatory = $true)][string]$SourcePath)
  if (-not (Test-Path $SourcePath)) { return @() }
  $rows = foreach ($file in (Get-ChildItem $SourcePath -File -Filter '*.dll' | Where-Object { $_.Name -match 'Slider|PowerPointAddIn4' })) {
    [ordered]@{
      name           = $file.Name
      productVersion = $file.VersionInfo.ProductVersion
      fileVersion    = $file.VersionInfo.FileVersion
      length         = $file.Length
      lastWriteTime  = $file.LastWriteTime.ToString('o')
      sha256         = (Get-FileHash $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    }
  }
  return @($rows)
}

function Compare-PayloadTree {
  param(
    [Parameter(Mandatory = $true)][string]$ExpectedRoot,
    [Parameter(Mandatory = $true)][string]$ActualRoot
  )
  $hashTree = {
    param($root)
    $map = @{}
    Get-ChildItem $root -Recurse -File -Force | ForEach-Object {
      $relative = $_.FullName.Substring($root.Length).TrimStart('\').Replace('\', '/')
      $map[$relative] = (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    return $map
  }
  $expected = & $hashTree $ExpectedRoot
  $actual = & $hashTree $ActualRoot
  $missing = @(); $different = @(); $matched = 0
  foreach ($key in $expected.Keys) {
    if (-not $actual.ContainsKey($key)) { $missing += $key; continue }
    if ($actual[$key] -eq $expected[$key]) { $matched++ } else { $different += $key }
  }
  $extra = @($actual.Keys | Where-Object { -not $expected.ContainsKey($_) })
  return [ordered]@{
    expectedFiles = $expected.Count
    actualFiles   = $actual.Count
    matched       = $matched
    missing       = $missing
    different     = $different
    extra         = $extra
    identical     = ($missing.Count -eq 0 -and $different.Count -eq 0 -and $extra.Count -eq 0)
  }
}

function Get-CdpTargets {
  param([Parameter(Mandatory = $true)][int]$Port)
  try {
    return @(Invoke-RestMethod -Uri "http://127.0.0.1:$Port/json/list" -TimeoutSec 5)
  }
  catch { return @() }
}

function Wait-CdpTarget {
  param(
    [Parameter(Mandatory = $true)][int]$Port,
    [Parameter(Mandatory = $true)][string]$UrlPattern,
    [int]$TimeoutSeconds = 60
  )
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    $target = (Get-CdpTargets -Port $Port) | Where-Object { $_.url -match $UrlPattern } | Select-Object -First 1
    if ($target) { return $target }
    Start-Sleep -Milliseconds 500
  }
  return $null
}

function Get-ModalDialogs {
  param([Parameter(Mandatory = $true)][int]$HostPid)
  # Стандартные модальные окна Win32 (#32770): сообщения надстройки блокируют
  # COM и завершение хоста, поэтому их нужно распознавать и закрывать.
  return @(Get-OwnedWindows -HostPid $HostPid | Where-Object { $_.class -eq '#32770' -and $_.visible })
}

function Get-ModalDialogText {
  param([Parameter(Mandatory = $true)][long]$Hwnd)
  Initialize-Win32Types
  $texts = @()
  try {
    $element = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]$Hwnd)
    $all = $element.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($item in $all) {
      if ($item.Current.Name -and $item.Current.ControlType -eq [System.Windows.Automation.ControlType]::Text) { $texts += $item.Current.Name }
    }
  }
  catch { }
  return ($texts -join ' | ')
}

function Close-ModalDialogs {
  param([Parameter(Mandatory = $true)][int]$HostPid)
  Initialize-Win32Types
  $messages = @()
  foreach ($dialog in (Get-ModalDialogs -HostPid $HostPid)) {
    $messages += (Get-ModalDialogText -Hwnd $dialog.hwnd)
    $closed = $false
    try {
      $element = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]$dialog.hwnd)
      $buttons = $element.FindAll([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)))
      foreach ($button in $buttons) {
        $invoke = $null
        if ($button.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$invoke)) { $invoke.Invoke(); $closed = $true; break }
      }
    }
    catch { }
    if (-not $closed) { Close-WindowGracefully -Hwnd $dialog.hwnd }
  }
  if ($messages.Count -gt 0) { Start-Sleep -Milliseconds 800 }
  return @($messages | Where-Object { $_ })
}
# Заполняет нативный Save-диалог хоста и подтверждает сохранение.
function Save-OwnedFileDialog {
  param(
    [Parameter(Mandatory = $true)][int]$HostPid,
    [Parameter(Mandatory = $true)][string]$Path,
    [int]$TimeoutSeconds = 30
  )
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes | Out-Null
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  $dialog = $null
  while ((Get-Date) -lt $deadline) {
    $dialog = Get-OwnedWindows -HostPid $HostPid | Where-Object { $_.class -eq '#32770' } | Select-Object -First 1
    if ($dialog) { break }
    Start-Sleep -Milliseconds 250
  }
  if (-not $dialog) { throw 'SAVE_DIALOG_NOT_FOUND' }
  $root = [Windows.Automation.AutomationElement]::FromHandle([IntPtr]$dialog.hwnd)
  $editCondition = New-Object Windows.Automation.AndCondition(
    (New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Edit)),
    (New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::AutomationIdProperty, '1001'))
  )
  $edit = $root.FindFirst([Windows.Automation.TreeScope]::Descendants, $editCondition)
  if (-not $edit) { throw 'SAVE_DIALOG_EDIT_NOT_FOUND' }
  $valuePattern = $edit.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
  $valuePattern.SetValue($Path)
  $saveCondition = New-Object Windows.Automation.AndCondition(
    (New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Button)),
    (New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::AutomationIdProperty, '1'))
  )
  $save = $root.FindFirst([Windows.Automation.TreeScope]::Descendants, $saveCondition)
  if (-not $save) { throw 'SAVE_DIALOG_BUTTON_NOT_FOUND' }
  $invokePattern = $save.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern)
  $invokePattern.Invoke()
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (-not (Get-OwnedWindows -HostPid $HostPid | Where-Object { $_.hwnd -eq $dialog.hwnd })) { return $dialog.hwnd }
    Start-Sleep -Milliseconds 200
  }
  throw 'SAVE_DIALOG_DID_NOT_CLOSE'
}

function Invoke-RibbonAction {
  param(
    [Parameter(Mandatory = $true)][int]$HostPid,
    [Parameter(Mandatory = $true)][string]$WindowClass,
    [Parameter(Mandatory = $true)][string]$TabPattern,
    [string]$ButtonPattern = ''
  )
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