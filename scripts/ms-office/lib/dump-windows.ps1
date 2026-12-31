param(
  [Parameter(Mandatory = $true)][int]$ProcessId,
  [Parameter(Mandatory = $true)][string]$RunRoot
)
$ErrorActionPreference = 'Stop'
. 'C:\work\slider\charts-autotests\scripts\ms-office\lib\os-win.ps1'
New-Item -ItemType Directory -Force -Path $RunRoot | Out-Null
$windows = Get-OwnedWindows -HostPid $ProcessId
$report = @()
$index = 0
foreach ($window in $windows) {
  if (-not $window.visible) { continue }
  $index++
  $shot = Save-WindowCapture -Hwnd $window.hwnd -Path (Join-Path $RunRoot ("dlg-{0}.png" -f $index))
  $texts = @()
  try {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $root = [System.Windows.Automation.AutomationElement]::RootElement
    $condition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NativeWindowHandleProperty, [int]$window.hwnd)
    $element = $root.FindFirst([System.Windows.Automation.TreeScope]::Children, $condition)
    if ($element) {
      $all = $element.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
      foreach ($item in $all) { if ($item.Current.Name) { $texts += ($item.Current.ControlType.ProgrammaticName -replace 'ControlType\.', '') + '=' + $item.Current.Name } }
    }
  }
  catch { $texts += 'UIA_ERROR=' + $_.Exception.Message }
  $report += [ordered]@{ class = $window.class; title = $window.title; size = "$($window.width)x$($window.height)"; screenshot = $shot; elements = $texts }
}
$report | ConvertTo-Json -Depth 6 | Set-Content -Path (Join-Path $RunRoot 'windows-text.json') -Encoding UTF8
Write-Output (Join-Path $RunRoot 'windows-text.json')
