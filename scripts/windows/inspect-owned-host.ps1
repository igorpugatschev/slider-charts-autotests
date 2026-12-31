param(
  [Parameter(Mandatory=$true)][string]$IdentityJson,
  [ValidateRange(1,1500)][int]$MaximumElements=300
)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
try {
  if (-not $IsWindows) { throw 'OWNED_INSPECTOR: Windows required' }
  $identity=$IdentityJson | ConvertFrom-Json -AsHashtable
  if ($identity -isnot [Collections.IDictionary] -or [int]$identity.pid -le 0) { throw 'OWNED_INSPECTOR: invalid identity' }
  . (Join-Path $PSScriptRoot 'owned-identity.ps1')
  $ownPid=[int]$identity.pid
  $expectedStart=Convert-OwnedTimestamp $identity.startedAt
  function Assert-InspectorIdentity {
    $current=Get-Process -Id $ownPid -ErrorAction Stop
    if (-not [string]::Equals($current.Path,[string]$identity.executable,[StringComparison]::OrdinalIgnoreCase)) { throw 'OWNED_INSPECTOR: executable mismatch' }
    if ([decimal]::Truncate([decimal]$current.StartTime.ToUniversalTime().Ticks/10) -ne [decimal]::Truncate([decimal]$expectedStart.Ticks/10)) { throw 'OWNED_INSPECTOR: PID/start mismatch' }
    return $current
  }
  $current=Assert-InspectorIdentity
  $runRoot=[IO.Path]::GetFullPath([string]$identity.runRoot)
  $document=[IO.Path]::GetFullPath([string]$identity.document)
  $relative=[IO.Path]::GetRelativePath($runRoot,$document)
  if (-not [IO.Path]::IsPathFullyQualified([string]$identity.runRoot) -or -not $relative -or $relative.StartsWith('..') -or [IO.Path]::IsPathFullyQualified($relative)) { throw 'OWNED_INSPECTOR: invalid run/document root' }
  $output=Join-Path $runRoot ('inspection-'+[datetime]::UtcNow.ToString('yyyyMMddTHHmmssfff'))
  $null=New-Item -ItemType Directory -Path $output
  Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Drawing
  Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class SliderOwnedInspector {
 public delegate bool EnumProc(IntPtr window,IntPtr unused);
 [StructLayout(LayoutKind.Sequential)] public struct Rect {public int Left,Top,Right,Bottom;}
 [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback,IntPtr unused);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window,out uint pid);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowTextW(IntPtr window,StringBuilder value,int length);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassNameW(IntPtr window,StringBuilder value,int length);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
 [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr window);
 [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr window,uint command);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window,out Rect value);
 [DllImport("user32.dll",EntryPoint="GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr window,int index);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr window,IntPtr dc,uint flags);
 public static List<long> Windows(uint ownPid) {var values=new List<long>();EnumWindows((window,unused)=>{uint pid;GetWindowThreadProcessId(window,out pid);if(pid==ownPid)values.Add(window.ToInt64());return true;},IntPtr.Zero);return values;}
 public static string Title(IntPtr window) {var value=new StringBuilder(4096);GetWindowTextW(window,value,value.Capacity);return value.ToString();}
 public static string ClassName(IntPtr window) {var value=new StringBuilder(1024);GetClassNameW(window,value,value.Capacity);return value.ToString();}
}
'@
  function Get-InspectorElements([IntPtr]$handle) {
    $root=[Windows.Automation.AutomationElement]::FromHandle($handle)
    $queue=[Collections.Generic.Queue[object]]::new()
    $queue.Enqueue(@{element=$root;depth=0})
    $items=[Collections.Generic.List[object]]::new()
    while ($queue.Count -gt 0 -and $items.Count -lt $MaximumElements) {
      $entry=$queue.Dequeue()
      try {
        $element=$entry.element
        $data=$element.Current
        if ($data.ProcessId -ne $ownPid) { continue }
        $rect=$data.BoundingRectangle
        $items.Add(@{depth=$entry.depth;nativeHandle=$data.NativeWindowHandle;name=$data.Name;automationId=$data.AutomationId;className=$data.ClassName;controlType=$data.ControlType.ProgrammaticName;enabled=$data.IsEnabled;offscreen=$data.IsOffscreen;bounds=@($rect.X,$rect.Y,$rect.Width,$rect.Height);patterns=@($element.GetSupportedPatterns() | ForEach-Object {$_.ProgrammaticName})})
        if ($entry.depth -ge 7) { continue }
        $child=[Windows.Automation.TreeWalker]::ControlViewWalker.GetFirstChild($element)
        while ($null -ne $child -and $queue.Count+$items.Count -lt $MaximumElements) {
          $queue.Enqueue(@{element=$child;depth=$entry.depth+1})
          $child=[Windows.Automation.TreeWalker]::ControlViewWalker.GetNextSibling($child)
        }
      } catch { $items.Add(@{depth=$entry.depth;error=$_.Exception.Message}) }
    }
    return @{elements=$items.ToArray();truncated=$queue.Count -gt 0}
  }
  function Save-InspectorFrame([IntPtr]$handle,[string]$file,[int]$width,[int]$height) {
    if ($width -le 0 -or $height -le 0 -or $width -gt 16000 -or $height -gt 16000) { return $false }
    $bitmap=[Drawing.Bitmap]::new($width,$height)
    $graphics=[Drawing.Graphics]::FromImage($bitmap)
    $dc=$graphics.GetHdc()
    try { $ok=[SliderOwnedInspector]::PrintWindow($handle,$dc,2) }
    finally { $graphics.ReleaseHdc($dc);$graphics.Dispose() }
    try { $bitmap.Save($file,[Drawing.Imaging.ImageFormat]::Png) } finally { $bitmap.Dispose() }
    return $ok
  }
  $windows=[Collections.Generic.List[object]]::new()
  foreach ($rawHandle in [SliderOwnedInspector]::Windows([uint32]$ownPid)) {
    $handle=[IntPtr]$rawHandle
    $windowPid=[uint32]0
    $null=[SliderOwnedInspector]::GetWindowThreadProcessId($handle,[ref]$windowPid)
    if ($windowPid -ne $ownPid) { throw 'OWNED_INSPECTOR: HWND ownership changed' }
    $visible=[SliderOwnedInspector]::IsWindowVisible($handle)
    $rect=[SliderOwnedInspector+Rect]::new()
    $null=[SliderOwnedInspector]::GetWindowRect($handle,[ref]$rect)
    $frame=$null;$captured=$false;$uia=$null
    if ($visible) {
      $frame=Join-Path $output ($rawHandle.ToString()+'.png')
      $captured=Save-InspectorFrame $handle $frame ($rect.Right-$rect.Left) ($rect.Bottom-$rect.Top)
      $uia=Get-InspectorElements $handle
    }
    $windows.Add(@{handle=$rawHandle.ToString();title=[SliderOwnedInspector]::Title($handle);className=[SliderOwnedInspector]::ClassName($handle);owner=[SliderOwnedInspector]::GetWindow($handle,4).ToInt64().ToString();style=[SliderOwnedInspector]::GetWindowLongPtr($handle,-16).ToInt64().ToString();extendedStyle=[SliderOwnedInspector]::GetWindowLongPtr($handle,-20).ToInt64().ToString();visible=$visible;enabled=[SliderOwnedInspector]::IsWindowEnabled($handle);bounds=@($rect.Left,$rect.Top,$rect.Right,$rect.Bottom);frame=$frame;printWindowSucceeded=$captured;uia=$uia})
  }
  $current=Assert-InspectorIdentity
  $receipt=@{scope='OWNED_READ_ONLY_INSPECTION';pid=$ownPid;executable=$current.Path;startedAt=$current.StartTime.ToUniversalTime().ToString('o');mainHandle=$current.MainWindowHandle.ToInt64().ToString();document=$document;output=$output;windows=$windows.ToArray()}
  $json=$receipt | ConvertTo-Json -Depth 15
  $json | Set-Content -LiteralPath (Join-Path $output 'snapshot.json') -Encoding utf8
  [Console]::Out.WriteLine($json)
} catch { [Console]::Error.WriteLine($_.Exception.Message);exit 1 }
