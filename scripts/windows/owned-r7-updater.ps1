param([string]$IdentityJson,[string]$TargetVersion,[switch]$RunUnitControls)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
. (Join-Path $PSScriptRoot 'owned-identity.ps1')
function Normalize-UpdaterText([string]$value) { return [regex]::Replace($value.Trim(),'\s+',' ') }
function Read-UpdaterSnapshot([scriptblock]$Read) {
  # Инспектор пишет через Console.Out, а не в success stream PowerShell.
  $original=[Console]::Out;$capture=[IO.StringWriter]::new([cultureinfo]::InvariantCulture)
  try {[Console]::SetOut($capture);& $Read | Out-Null}
  finally {[Console]::SetOut($original)}
  try {return $capture.ToString() | ConvertFrom-Json -AsHashtable}
  finally {$capture.Dispose()}
}
function Test-UpdaterIdentity($Snapshot,$Identity) {
  if($Identity.host -cnotin @('r7-presentation','r7-sheet') -or $Snapshot.pid -ne $Identity.pid -or [int]$Identity.pid -le 0){return $false}
  if(-not [string]::Equals($Snapshot.executable,$Identity.executable,[StringComparison]::OrdinalIgnoreCase) -or -not [string]::Equals($Snapshot.document,$Identity.document,[StringComparison]::OrdinalIgnoreCase)){return $false}
  return [decimal]::Truncate([decimal](Convert-OwnedTimestamp $Snapshot.startedAt).Ticks/10) -eq [decimal]::Truncate([decimal](Convert-OwnedTimestamp $Identity.startedAt).Ticks/10)
}
function Test-UpdaterTexts($Elements,[string]$Version) {
  $texts=@($Elements | Where-Object {$_.controlType -ceq 'ControlType.Text'})
  if($texts.Count -ne 2){return $false}
  $instruction=@($texts | Where-Object {$_.automationId -ceq 'MainInstruction'})
  $content=@($texts | Where-Object {$_.automationId -ceq 'ContentText'})
  if($instruction.Count -ne 1 -or $content.Count -ne 1){return $false}
  if((Normalize-UpdaterText $instruction[0].name) -cne 'Доступна новая версия Р7-Офис. Профессиональный (десктопная версия)!'){return $false}
  $pattern='^Доступна версия '+[regex]::Escape($Version)+' Р7-Офис\. Профессиональный \(десктопная версия\) \(текущая версия \d+\.\d+\.\d+\.\d+\)\. Хотите скачать ее прямо сейчас\?$'
  return (Normalize-UpdaterText $content[0].name) -cmatch $pattern
}
function Get-UpdaterSkipButton($Elements) {
  $buttons=@($Elements | Where-Object {$_.controlType -ceq 'ControlType.Button' -or $_.className -ceq 'CCPushButton'})
  if($buttons.Count -ne 3){return $null}
  $expected=@{'CommandButton_4'='Пропустить эту версию';'CommandButton_7'='Напомнить позже';'CommandButton_6'='Скачать обновление'}
  foreach($entry in $expected.GetEnumerator()){
    $matches=@($buttons | Where-Object {$_.automationId -ceq $entry.Key})
    if($matches.Count -ne 1){return $null};$button=$matches[0]
    if((Normalize-UpdaterText $button.name) -cne $entry.Value -or $button.className -cne 'CCPushButton' -or $button.enabled -ne $true -or $button.offscreen -ne $false -or $button.nativeHandle -le 0){return $null}
  }
  return @($buttons | Where-Object {$_.automationId -ceq 'CommandButton_4'})[0]
}
function Find-OwnedUpdaterTarget($Snapshot,$Identity,[string]$Version) {
  if($Version -cne '2026.3.1.3617' -or -not(Test-UpdaterIdentity $Snapshot $Identity)){return $null}
  $main=@($Snapshot.windows | Where-Object {$_.handle -ceq $Snapshot.mainHandle})
  if($main.Count -ne 1 -or $main[0].visible -ne $true -or $main[0].enabled -ne $false){return $null}
  $basename=[regex]::Escape([IO.Path]::GetFileName($Identity.document))
  if($main[0].title -notmatch "(?:^|[\s\[({])$basename(?=$|[\s\])}*])"){return $null}
  $dialogs=@($Snapshot.windows | Where-Object {$_.visible -eq $true -and $_.owner -ceq $Snapshot.mainHandle})
  if($dialogs.Count -ne 1){return $null};$dialog=$dialogs[0]
  if($dialog.className -cne '#32770' -or (Normalize-UpdaterText $dialog.title) -cne 'Обновление программного обеспечения' -or $dialog.enabled -ne $true -or $null -eq $dialog.uia -or $dialog.uia.truncated -ne $false){return $null}
  if(-not(Test-UpdaterTexts $dialog.uia.elements $Version)){return $null}
  $button=Get-UpdaterSkipButton $dialog.uia.elements;if($null -eq $button){return $null}
  return @{mainHandle=[long]$Snapshot.mainHandle;dialogHandle=[long]$dialog.handle;buttonHandle=[long]$button.nativeHandle}
}
function Invoke-UpdaterControls {
  $identity=@{pid=42;host='r7-presentation';executable='C:\R7\editors.exe';startedAt='2026-10-29T01:02:03.123456Z';document='C:\runs\own.pptx'}
  $main=@{handle='100';title='own.pptx - Р7';visible=$true;enabled=$false;owner='0'}
  $dialog=@{handle='200';title='Обновление программного обеспечения';className='#32770';visible=$true;enabled=$true;owner='100';uia=@{truncated=$false;elements=@(
    @{controlType='ControlType.Text';automationId='MainInstruction';name='Доступна новая версия Р7-Офис. Профессиональный (десктопная версия)!'},
    @{controlType='ControlType.Text';automationId='ContentText';name='Доступна версия 2026.3.1.3617 Р7-Офис. Профессиональный (десктопная версия) (текущая версия 2025.4.1.1604). Хотите скачать ее прямо сейчас?'},
    @{controlType='ControlType.Pane';automationId='CommandButton_4';name='Пропустить эту версию';className='CCPushButton';enabled=$true;offscreen=$false;nativeHandle=300},
    @{controlType='ControlType.Pane';automationId='CommandButton_7';name='Напомнить позже';className='CCPushButton';enabled=$true;offscreen=$false;nativeHandle=301},
    @{controlType='ControlType.Pane';automationId='CommandButton_6';name='Скачать обновление';className='CCPushButton';enabled=$true;offscreen=$false;nativeHandle=302}
  )}}
  $base=@{pid=42;executable=$identity.executable;startedAt=$identity.startedAt;document=$identity.document;mainHandle='100';windows=@($main,$dialog)}
  $cases=@(
    @{name='exact updater';expected=$true;change={param($s)}},
    @{name='equivalent whitespace';expected=$true;change={param($s)$s.windows[1].uia.elements[1].name+='  ';$s.windows[1].title='  '+$s.windows[1].title }},
    @{name='foreign PID';change={param($s)$s.pid=43}},
    @{name='changed executable';change={param($s)$s.executable='C:\foreign.exe'}},
    @{name='changed start';change={param($s)$s.startedAt='2026-10-29T01:02:04Z'}},
    @{name='changed document';change={param($s)$s.document='C:\runs\foreign.pptx'}},
    @{name='wrong main HWND';change={param($s)$s.mainHandle='101'}},
    @{name='wrong document title';change={param($s)$s.windows[0].title='foreign.pptx - Р7'}},
    @{name='foreign owner';change={param($s)$s.windows[1].owner='101'}},
    @{name='unknown title';change={param($s)$s.windows[1].title='Неизвестное окно'}},
    @{name='different offered version';change={param($s)$s.windows[1].uia.elements[1].name=$s.windows[1].uia.elements[1].name.Replace('2026.3.1.3617','2027.1.1.1')}},
    @{name='unknown content';change={param($s)$s.windows[1].uia.elements[1].name='Скачать файл?'}},
    @{name='missing Skip';change={param($s)$s.windows[1].uia.elements[2].name='Напомнить позже'}},
    @{name='wrong button ID';change={param($s)$s.windows[1].uia.elements[2].automationId='CommandButton_6'}},
    @{name='disabled button';change={param($s)$s.windows[1].uia.elements[2].enabled=$false}},
    @{name='offscreen button';change={param($s)$s.windows[1].uia.elements[2].offscreen=$true}},
    @{name='missing button handle';change={param($s)$s.windows[1].uia.elements[2].nativeHandle=0}},
    @{name='wrong button class';change={param($s)$s.windows[1].uia.elements[2].className='Other'}},
    @{name='truncated tree';change={param($s)$s.windows[1].uia.truncated=$true}},
    @{name='ambiguous dialog';change={param($s)$s.windows+=@{}+$s.windows[1]}},
    @{name='extra text';change={param($s)$s.windows[1].uia.elements+=@{controlType='ControlType.Text';automationId='Unknown';name='Unknown'}}}
  )
  $results=@(foreach($case in $cases){$snapshot=$base|ConvertTo-Json -Depth 12|ConvertFrom-Json -AsHashtable;&$case.change $snapshot;$actual=$null -ne (Find-OwnedUpdaterTarget $snapshot $identity '2026.3.1.3617');$expected=$case.expected -eq $true;@{name=$case.name;expected=$expected;actual=$actual;status=$(if($actual -eq $expected){'PASS'}else{'FAIL'})}})
  $transport=Read-UpdaterSnapshot {[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);[Console]::Out.WriteLine('{"pid":42}')}
  $actual=$transport.pid -eq 42;$results+=@{name='Console JSON transport';expected=$true;actual=$actual;status=$(if($actual){'PASS'}else{'FAIL'})}
  $results|ConvertTo-Json -Compress;if(@($results|Where-Object status -ne 'PASS').Count){exit 1}
}
if($RunUnitControls){Invoke-UpdaterControls;exit 0}
try {
  if(-not $IsWindows -or $TargetVersion -cne '2026.3.1.3617'){throw 'UPDATER_INVALID_TARGET_VERSION_OR_PLATFORM'}
  $identity=$IdentityJson|ConvertFrom-Json -AsHashtable
  $snapshot=Read-UpdaterSnapshot {& (Join-Path $PSScriptRoot 'inspect-owned-host.ps1') -IdentityJson $IdentityJson}
  if(-not(Test-UpdaterIdentity $snapshot $identity)){throw 'UPDATER_OWNERSHIP_MISMATCH'}
  $target=Find-OwnedUpdaterTarget $snapshot $identity $TargetVersion
  $main=@($snapshot.windows|Where-Object handle -CEQ $snapshot.mainHandle)
  $receipt=@{pid=$identity.pid;executable=$identity.executable;startedAt=$identity.startedAt;document=$identity.document;targetVersion=$TargetVersion;mainHandle=$snapshot.mainHandle;inspection=$snapshot.output}
  if($null -eq $target){
    $otherDialogs=@($snapshot.windows|Where-Object {$_.visible -eq $true -and $_.handle -cne $snapshot.mainHandle -and ($_.owner -ceq $snapshot.mainHandle -or $_.className -ceq '#32770' -or (Normalize-UpdaterText $_.title) -ceq 'Обновление программного обеспечения')})
    if($main.Count -ne 1 -or $main[0].enabled -ne $true -or $main[0].visible -ne $true -or $otherDialogs.Count -ne 0){throw 'UPDATER_NO_EXACT_MATCH_NO_ACTION'}
    $receipt.status='NOT_OBSERVED';$receipt.action='NONE'
  }else{
    Add-Type @'
using System;using System.Runtime.InteropServices;
public static class SliderUpdaterAction {
 [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr window,uint flags);
 [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr window);
 [DllImport("user32.dll",SetLastError=true)] public static extern IntPtr SendMessageTimeout(IntPtr window,uint message,IntPtr w,IntPtr l,uint flags,uint timeout,out IntPtr result);
}
'@
    # Новый полный snapshot перед единственным разрешённым действием; после него повторов нет.
    $fresh=Read-UpdaterSnapshot {& (Join-Path $PSScriptRoot 'inspect-owned-host.ps1') -IdentityJson $IdentityJson}
    $verified=Find-OwnedUpdaterTarget $fresh $identity $TargetVersion
    if($null -eq $verified -or $verified.mainHandle -ne $target.mainHandle -or $verified.dialogHandle -ne $target.dialogHandle -or $verified.buttonHandle -ne $target.buttonHandle){throw 'UPDATER_TARGET_CHANGED_NO_ACTION'}
    $process=Get-Process -Id ([int]$identity.pid) -ErrorAction Stop
    $expected=Convert-OwnedTimestamp $identity.startedAt
    if(-not[string]::Equals($process.Path,$identity.executable,[StringComparison]::OrdinalIgnoreCase) -or [decimal]::Truncate([decimal]$process.StartTime.ToUniversalTime().Ticks/10) -ne [decimal]::Truncate([decimal]$expected.Ticks/10) -or $process.MainWindowHandle.ToInt64() -ne $target.mainHandle){throw 'UPDATER_OWNERSHIP_CHANGED_NO_ACTION'}
    $dialog=[IntPtr]$target.dialogHandle;$button=[IntPtr]$target.buttonHandle
    foreach($window in @($dialog,$button)){$windowPid=[uint32]0;$null=[SliderOwnedInspector]::GetWindowThreadProcessId($window,[ref]$windowPid);if($windowPid -ne $identity.pid){throw 'UPDATER_WINDOW_PID_CHANGED_NO_ACTION'}}
    if([SliderOwnedInspector]::GetWindow($dialog,4).ToInt64() -ne $target.mainHandle -or (Normalize-UpdaterText ([SliderOwnedInspector]::Title($dialog))) -cne 'Обновление программного обеспечения' -or [SliderOwnedInspector]::ClassName($dialog) -cne '#32770' -or [SliderUpdaterAction]::GetAncestor($button,2) -ne $dialog -or [SliderOwnedInspector]::ClassName($button) -cne 'Button' -or (Normalize-UpdaterText ([SliderOwnedInspector]::Title($button))) -cne 'Пропустить эту версию' -or -not[SliderOwnedInspector]::IsWindowEnabled($button)){throw 'UPDATER_NATIVE_TARGET_CHANGED_NO_ACTION'}
    $messageResult=[IntPtr]::Zero
    if([SliderUpdaterAction]::SendMessageTimeout($button,0x00F5,[IntPtr]::Zero,[IntPtr]::Zero,2,1000,[ref]$messageResult) -eq [IntPtr]::Zero){throw 'UPDATER_ACTION_OUTCOME_UNKNOWN'}
    $deadline=[datetime]::UtcNow.AddSeconds(3)
    while([SliderUpdaterAction]::IsWindow($dialog) -or -not[SliderOwnedInspector]::IsWindowEnabled([IntPtr]$target.mainHandle)){if([datetime]::UtcNow -ge $deadline){throw 'UPDATER_ACTION_PROOF_MISSING'};Start-Sleep -Milliseconds 25}
    $receipt.status='SKIPPED_VERSION';$receipt.action='OWNED_BM_CLICK_SKIP_VERSION';$receipt.dialogHandle=$target.dialogHandle.ToString();$receipt.buttonHandle=$target.buttonHandle.ToString();$receipt.inspection=$fresh.output
  }
  $json=$receipt|ConvertTo-Json -Depth 4 -Compress
  $json|Add-Content -LiteralPath (Join-Path $identity.runRoot 'owned-updater-events.ndjson') -Encoding utf8
  [Console]::Out.WriteLine($json)
}catch{[Console]::Error.WriteLine($_.Exception.Message);exit 1}
