param(
  [Parameter(Mandatory = $true)][ValidateSet('assert', 'close', 'notice')][string]$Operation,
  [Parameter(Mandatory = $true)][string]$IdentityJson
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
try {
  if (-not $IsWindows) { throw 'NATIVE_UI: требуется Windows' }
  $identity = $IdentityJson | ConvertFrom-Json -AsHashtable
  if ($null -eq $identity -or $identity -isnot [System.Collections.IDictionary]) { throw 'NATIVE_UI: invalid identity' }
  $ownPid = [int]$identity.pid
  if ($ownPid -le 0) { throw 'NATIVE_UI: invalid PID' }
  . (Join-Path $PSScriptRoot 'owned-identity.ps1')
  $expectedStart = Convert-OwnedTimestamp $identity.startedAt
  . (Join-Path $PSScriptRoot 'owned-r7-notice.ps1')
  Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class SliderOwnedWindow {
  public delegate bool EnumProc(IntPtr window, IntPtr ignored);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr ignored);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowTextW(IntPtr window, StringBuilder text, int maximum);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr window);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr window,uint command);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr window,uint flags);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassNameW(IntPtr window,StringBuilder text,int maximum);
  [DllImport("user32.dll",SetLastError=true)] public static extern IntPtr SendMessageTimeout(IntPtr window,uint message,IntPtr w,IntPtr l,uint flags,uint timeout,out IntPtr result);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr process,uint flags,StringBuilder text,ref uint size);
  public static string ProcessImage(uint pid){var handle=OpenProcess(0x1000,false,pid);if(handle==IntPtr.Zero)return null;try{var text=new StringBuilder(1024);uint size=(uint)text.Capacity;return QueryFullProcessImageNameW(handle,0,text,ref size)?text.ToString():null;}finally{CloseHandle(handle);}}
  public static List<long> VisibleForExecutable(string executable) { var result = new List<long>(); EnumWindows((window, ignored) => { if(!IsWindowVisible(window)) return true; uint pid; GetWindowThreadProcessId(window, out pid); var image = ProcessImage(pid); if(image != null && string.Equals(image, executable, StringComparison.OrdinalIgnoreCase)) result.Add(window.ToInt64()); return true; }, IntPtr.Zero); return result; }
  public static string ClassName(IntPtr window){var text=new StringBuilder(1024);GetClassNameW(window,text,text.Capacity);return text.ToString();}
  public static string Title(IntPtr window) { var text = new StringBuilder(4096); GetWindowTextW(window, text, text.Capacity); return text.ToString(); }
  public static List<long> Visible(uint ownPid) { var result = new List<long>(); EnumWindows((window, ignored) => { uint pid; GetWindowThreadProcessId(window, out pid); if(pid == ownPid && IsWindowVisible(window)) result.Add(window.ToInt64()); return true; }, IntPtr.Zero); return result; }
}
'@
  $handledNotices=[Collections.Generic.List[object]]::new()
  $unhandledModals=[Collections.Generic.List[object]]::new()
  function Dismiss-KnownR7Notice([IntPtr]$mainHandle) {
    if ($identity.host -cnotin @('r7-presentation','r7-sheet')) { return $false }
    Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
    $dialogs=@([SliderOwnedWindow]::Visible([uint32]$ownPid) | Where-Object {[SliderOwnedWindow]::GetWindow([IntPtr]$_,4) -eq $mainHandle})
    if ($dialogs.Count -ne 1) { return $false }
    $dialog=[IntPtr]$dialogs[0]
    $dialogPid=[uint32]0;$null=[SliderOwnedWindow]::GetWindowThreadProcessId($dialog,[ref]$dialogPid)
    $root=[Windows.Automation.AutomationElement]::FromHandle($dialog)
    $texts=[Collections.Generic.List[string]]::new();$buttons=[Collections.Generic.List[object]]::new()
    foreach($element in $root.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition)) {
      $data=$element.Current
      if($data.ControlType -eq [Windows.Automation.ControlType]::Text -and -not [string]::IsNullOrWhiteSpace($data.Name)){$texts.Add($data.Name)}
      if($data.ControlType -eq [Windows.Automation.ControlType]::Button -or $data.ClassName -ceq 'CCPushButton') {
        $handle=[IntPtr]$data.NativeWindowHandle;$buttonPid=[uint32]0
        $null=[SliderOwnedWindow]::GetWindowThreadProcessId($handle,[ref]$buttonPid)
        $buttons.Add(@{handle=$handle.ToInt64();root=[SliderOwnedWindow]::GetAncestor($handle,2).ToInt64();pid=$buttonPid;name=$data.Name;className=$data.ClassName;nativeClassName=[SliderOwnedWindow]::ClassName($handle);automationId=$data.AutomationId;enabled=$data.IsEnabled})
      }
    }
    $notice=@{handle=$dialog.ToInt64();pid=$dialogPid;owner=[SliderOwnedWindow]::GetWindow($dialog,4).ToInt64();className=[SliderOwnedWindow]::ClassName($dialog);title=[SliderOwnedWindow]::Title($dialog);texts=$texts.ToArray();buttons=$buttons.ToArray()}
    $updateTitle = 'Обновление программного обеспечения'
    $updateText = '^Доступна версия \d+(?:\.\d+){3} Р7-Офис\. Профессиональный \(десктопная версия\) \(текущая версия \d+(?:\.\d+){3}\)\. Хотите скачать ее прямо сейчас\?$'
    if ($Operation -eq 'notice' -and $notice.pid -eq $ownPid -and $notice.owner -eq $mainHandle.ToInt64() -and
        $notice.className -ceq '#32770' -and $notice.title.Trim() -cne '' -and $notice.title.Trim() -ceq $updateTitle -and
        @($notice.texts | Where-Object { ($_ -replace '\s+', ' ').Trim() -match $updateText }).Count -eq 1) {
      $current=Get-Process -Id $ownPid -ErrorAction Stop
      $verifiedPid=[uint32]0
      $null=[SliderOwnedWindow]::GetWindowThreadProcessId($dialog,[ref]$verifiedPid)
      if ($verifiedPid -ne $ownPid -or [SliderOwnedWindow]::GetWindow($dialog,4) -ne $mainHandle -or
          [SliderOwnedWindow]::Title($dialog).Trim() -cne $updateTitle -or
          -not [string]::Equals($current.Path,$identity.executable,[StringComparison]::OrdinalIgnoreCase) -or
          [decimal]::Truncate([decimal]$current.StartTime.ToUniversalTime().Ticks/10) -ne [decimal]::Truncate([decimal]$expectedStart.Ticks/10)) {
        throw 'NATIVE_UI: окно предложения обновления изменилось'
      }
      if (-not [SliderOwnedWindow]::PostMessage($dialog,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)) {
        throw 'NATIVE_UI: не удалось закрыть предложение обновления'
      }
      $deadline=[datetime]::UtcNow.AddSeconds(2)
      while ([SliderOwnedWindow]::IsWindowVisible($dialog)) {
        if ([datetime]::UtcNow -ge $deadline) { throw 'NATIVE_UI: предложение обновления не закрылось' }
        Start-Sleep -Milliseconds 25
      }
      $handledNotices.Add(@{kind='R7_UPDATE_OFFER';dialog=$dialog.ToInt64().ToString();action='OWNED_WM_CLOSE'})
      return $true
    }
    if (-not (Test-OwnedR7RegistrationNotice $notice $identity.host $ownPid $mainHandle.ToInt64())) { return $false }
    # Повторяем identity и native button ownership непосредственно перед BM_CLICK.
    $current=Get-Process -Id $ownPid -ErrorAction Stop
    if (-not [string]::Equals($current.Path,$identity.executable,[StringComparison]::OrdinalIgnoreCase) -or [decimal]::Truncate([decimal]$current.StartTime.ToUniversalTime().Ticks/10) -ne [decimal]::Truncate([decimal]$expectedStart.Ticks/10)) { throw 'NATIVE_UI: PID/path/start изменён перед OK' }
    $button=[IntPtr]$buttons[0].handle;$verifiedPid=[uint32]0
    $null=[SliderOwnedWindow]::GetWindowThreadProcessId($button,[ref]$verifiedPid)
    if ($verifiedPid -ne $ownPid -or [SliderOwnedWindow]::GetAncestor($button,2) -ne $dialog -or [SliderOwnedWindow]::ClassName($button) -cne 'Button' -or [SliderOwnedWindow]::Title($button) -cne 'OK' -or -not [SliderOwnedWindow]::IsWindowEnabled($button)) { throw 'NATIVE_UI: кнопка OK изменилась' }
    $result=[IntPtr]::Zero
    if([SliderOwnedWindow]::SendMessageTimeout($button,0x00F5,[IntPtr]::Zero,[IntPtr]::Zero,2,1000,[ref]$result) -eq [IntPtr]::Zero){throw ('NATIVE_UI: BM_CLICK отклонён error='+[Runtime.InteropServices.Marshal]::GetLastWin32Error())}
    $deadline=[datetime]::UtcNow.AddSeconds(2)
    while([SliderOwnedWindow]::IsWindowVisible($dialog)) {if([datetime]::UtcNow -ge $deadline){
      $visible=@([SliderOwnedWindow]::Visible([uint32]$ownPid) | ForEach-Object { $h=[IntPtr]$_; @{handle=$h.ToInt64();title=[SliderOwnedWindow]::Title($h);className=[SliderOwnedWindow]::ClassName($h);owner=[SliderOwnedWindow]::GetWindow($h,4).ToInt64();enabled=[SliderOwnedWindow]::IsWindowEnabled($h)} })
      throw ('NATIVE_UI: разрешённое предупреждение не закрылось '+(@{dialog=@{handle=$dialog.ToInt64();visible=[SliderOwnedWindow]::IsWindowVisible($dialog);enabled=[SliderOwnedWindow]::IsWindowEnabled($dialog);title=[SliderOwnedWindow]::Title($dialog);texts=$texts.ToArray();buttons=$buttons.ToArray()};visibleOwnedWindows=$visible}|ConvertTo-Json -Depth 6 -Compress))
    };Start-Sleep -Milliseconds 25}
    $handledNotices.Add(@{kind='R7_REGISTRATION_WARNING';dialog=$dialog.ToInt64().ToString();button=$button.ToInt64().ToString();action='OWNED_BM_CLICK_OK'})
    return $true
  }

  function Get-VerifiedWindow {
    $current = Get-Process -Id $ownPid -ErrorAction Stop
    if (-not [string]::Equals($current.Path, $identity.executable, [StringComparison]::OrdinalIgnoreCase)) { throw 'NATIVE_UI: executable изменён' }
    $actualStart = $current.StartTime.ToUniversalTime()
    if ([decimal]::Truncate([decimal]$actualStart.Ticks / 10) -ne [decimal]::Truncate([decimal]$expectedStart.Ticks / 10)) { throw 'NATIVE_UI: PID/start изменён' }
    $handle = $current.MainWindowHandle
    if ($handle -eq [IntPtr]::Zero) { throw 'NATIVE_UI: own HWND отсутствует' }
    $windowPid = [uint32]0
    $null = [SliderOwnedWindow]::GetWindowThreadProcessId($handle, [ref]$windowPid)
    if ($windowPid -ne $ownPid) { throw 'NATIVE_UI: HWND принадлежит другому PID' }
    $title = [SliderOwnedWindow]::Title($handle)
    $basename = [regex]::Escape([IO.Path]::GetFileName($identity.document))
    $titlePattern = "(?:^\*?|[\s\[({])$basename(?=$|[\s\])}*])"
    if ($title -notmatch $titlePattern) {
      # Мультидокументный процесс: MainWindowHandle мог указать на окно другого документа.
      # Каждое окно документа может жить в отдельном процессе R7, поэтому в notice-режиме
      # ищем по точному пути executable среди всех процессов.
      $candidates = if ($Operation -eq 'notice') { @([SliderOwnedWindow]::VisibleForExecutable($identity.executable)) } else { @([SliderOwnedWindow]::Visible([uint32]$ownPid)) }
      $matched = @($candidates | ForEach-Object { [IntPtr]$_ } | Where-Object {
        [SliderOwnedWindow]::Title($_) -match $titlePattern })
      if ($matched.Count -eq 1) { $handle = $matched[0]; $title = [SliderOwnedWindow]::Title($handle) }
      elseif ($Operation -eq 'notice') {
        # Окно своего документа не определено однозначно: закрываем известное
        # модальное окно у любого собственного окна, если оно есть.
        $allTitles=@($candidates | ForEach-Object { [SliderOwnedWindow]::Title([IntPtr]$_) })
        @{ mainTitle=$title; visibleTitles=$allTitles; matchedCount=$matched.Count; mainHandle=$handle.ToInt64() } | ConvertTo-Json -Compress | Add-Content -LiteralPath (Join-Path $identity.runRoot 'notice-debug.ndjson') -Encoding utf8
        foreach ($candidate in $candidates) {
          $candidateHandle = [IntPtr]$candidate
          if (-not [SliderOwnedWindow]::IsWindowEnabled($candidateHandle)) { $null = Dismiss-KnownR7Notice $candidateHandle }
        }
        return @{ handle = $handle; title = $title; startedAt = $actualStart.ToString('o'); executable = $current.Path }
      }
      else { throw ('NATIVE_UI: окно другого документа main="' + $title + '" visible="' + ((@([SliderOwnedWindow]::Visible([uint32]$ownPid) | ForEach-Object { [SliderOwnedWindow]::Title([IntPtr]$_) })) -join ' | ') + '"') }
    }
    if (-not [SliderOwnedWindow]::IsWindowEnabled($handle) -and -not (Dismiss-KnownR7Notice $handle)) {
      if ($Operation -ne 'notice') { throw 'CLEANUP_FAILED: own окно заблокировано неизвестным модальным диалогом' }
      # License-only hook не является общей проверкой готовности GUI. Чужой
      # сценарный диалог остаётся нетронутым и фиксируется отдельно от ACK.
      $windows=@(foreach($value in [SliderOwnedWindow]::Visible([uint32]$ownPid)) {
        $other=[IntPtr]$value
        if([SliderOwnedWindow]::GetWindow($other,4) -eq $handle) {@{handle=$value.ToString();owner=$handle.ToInt64().ToString();title=[SliderOwnedWindow]::Title($other);className=[SliderOwnedWindow]::ClassName($other)}}
      })
      $unhandledModals.Add(@{mainHandle=$handle.ToInt64().ToString();mainEnabled=$false;windows=$windows;action='NONE';reason='NO_KNOWN_REGISTRATION_MATCH'})
    }
    return @{ handle = $handle; title = $title; startedAt = $actualStart.ToString('o'); executable = $current.Path }
  }
  # Только ожидание собственного PID: окно документа создаётся позже процесса.
  $readyDeadline = [datetime]::UtcNow.AddSeconds(10)
  do {
    try { $window = Get-VerifiedWindow; break }
    catch {
      $pending = $_.Exception.Message -in @('NATIVE_UI: own HWND отсутствует', 'NATIVE_UI: окно другого документа')
      if ($Operation -notin @('assert','notice') -or -not $pending -or [datetime]::UtcNow -ge $readyDeadline) { throw }
      Start-Sleep -Milliseconds 50
    }
  } while ($true)
  if ($Operation -eq 'close') {
    # requestClose отправляет только запрос собственному main HWND.
    # Фактический exit всех процессов проверяет WindowsOwnedHostBackend.waitForExit.
    # Disabled во время shutdown не доказывает save prompt; дополнительные окна не трогаем.
    $window = Get-VerifiedWindow
    if($identity.host -ceq 'powerpoint'){
      . (Join-Path $PSScriptRoot 'owned-powerpoint-close.ps1')
      $closeRequests=@(Invoke-OwnedPowerPointClose $identity {Read-OwnedPowerPointState $identity} {param($frame)Send-OwnedPowerPointClose $identity $frame} {[Environment]::TickCount64} {Start-Sleep -Milliseconds 50} 8000)
    }else{
      if (-not [SliderOwnedWindow]::PostMessage($window.handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)) { throw 'CLEANUP_FAILED: WM_CLOSE отклонён' }
    }
  }
  $receipt = @{ notices = $handledNotices.ToArray(); status = 'PASS'; operation = $Operation; pid = $ownPid; handle = $window.handle.ToInt64().ToString(); title = $window.title; startedAt = $window.startedAt; executable = $window.executable }
  if($Operation -eq 'close' -and $identity.host -ceq 'powerpoint'){$receipt.closeRequests=$closeRequests}
  if($Operation -eq 'notice') {$receipt.noticeStatus=if($handledNotices.Count){'ACKNOWLEDGED'}else{'NO_MATCH'};$receipt.unhandledModals=$unhandledModals.ToArray()}
  $json = $receipt | ConvertTo-Json -Depth 5 -Compress
  $json | Add-Content -LiteralPath (Join-Path $identity.runRoot 'native-ui-events.ndjson') -Encoding utf8
  [Console]::Out.WriteLine($json)
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
