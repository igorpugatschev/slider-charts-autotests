param([switch]$RunUnitControls)
. (Join-Path $PSScriptRoot 'owned-identity.ps1')
function Get-OwnedPowerPointFrames($State,$Identity) {
  if($State.alive -eq $false){return @()}
  if($State.alive -ne $true -or $Identity.host -cne 'powerpoint' -or $State.pid -ne $Identity.pid -or -not[string]::Equals($State.executable,$Identity.executable,[StringComparison]::OrdinalIgnoreCase)){throw 'PPT_CLOSE_OWNERSHIP_CHANGED'}
  $actual=Convert-OwnedTimestamp $State.startedAt;$expected=Convert-OwnedTimestamp $Identity.startedAt
  if([decimal]::Truncate([decimal]$actual.Ticks/10) -ne [decimal]::Truncate([decimal]$expected.Ticks/10)){throw 'PPT_CLOSE_OWNERSHIP_CHANGED'}
  $visible=@($State.windows|Where-Object {$_.visible -eq $true})
  $frames=@($visible|Where-Object {$_.className -ceq 'PPTFrameClass'})
  $basename=[regex]::Escape([IO.Path]::GetFileName($Identity.document))
  $pattern='^'+$basename+'(?: \[Последнее сохранение пользователем\])? - PowerPoint$'
  foreach($frame in $frames){
    if($frame.pid -ne $Identity.pid -or $frame.handle -le 0 -or $frame.owner -ne 0 -or ([regex]::Replace($frame.title.Trim(),'\s+',' ')) -notmatch $pattern){throw 'PPT_CLOSE_OTHER_DOCUMENT_OR_FRAME'}
  }
  $handles=@($frames|ForEach-Object {$_.handle})
  $modals=@($visible|Where-Object {$_.className -ceq '#32770' -or ($_.owner -ne 0 -and $handles -contains $_.owner)})
  if($modals.Count){throw 'PPT_CLOSE_MODAL_NO_ACTION'}
  return $frames
}
function Invoke-OwnedPowerPointClose($Identity,[scriptblock]$Read,[scriptblock]$Send,[scriptblock]$Now,[scriptblock]$Wait,[int]$DeadlineMs=10000) {
  $deadline=(&$Now)+$DeadlineMs;$sent=[Collections.Generic.HashSet[string]]::new();$requests=[Collections.Generic.List[object]]::new()
  while((&$Now) -lt $deadline){
    $state=&$Read;$frames=@(Get-OwnedPowerPointFrames $state $Identity)
    # Это только завершение запросов окон; exit всей process family докажет backend.
    if($state.alive -eq $false -or $frames.Count -eq 0){return $requests.ToArray()}
    foreach($frame in $frames){
      $key=$frame.handle.ToString()+'|'+$frame.title
      # Один запрос на наблюдённое состояние окна. Новое HWND или LastSaved
      # допускает следующий запрос, но неизменное окно не получает спам WM_CLOSE.
      if($frame.enabled -eq $true -and -not $sent.Contains($key) -and (&$Send $frame)){
        $null=$sent.Add($key);$requests.Add(@{handle=$frame.handle.ToString();title=$frame.title;action='OWNED_WM_CLOSE'})
      }
    }
    &$Wait
  }
  throw 'PPT_CLOSE_DEADLINE'
}
function Read-OwnedPowerPointState($Identity) {
  try{$process=Get-Process -Id ([int]$Identity.pid) -ErrorAction Stop}
  catch{if($_.FullyQualifiedErrorId -notlike 'NoProcessFoundForGivenId,*'){throw};return @{alive=$false}}
  $windows=@(foreach($raw in [SliderOwnedWindow]::Visible([uint32]$Identity.pid)){
    $handle=[IntPtr]$raw;$windowPid=[uint32]0;$null=[SliderOwnedWindow]::GetWindowThreadProcessId($handle,[ref]$windowPid)
    if($windowPid -eq 0 -and -not[SliderOwnedWindow]::IsWindowVisible($handle)){continue}
    if($windowPid -ne $Identity.pid){throw 'PPT_CLOSE_OWNERSHIP_CHANGED'}
    @{pid=$windowPid;handle=$raw;title=[SliderOwnedWindow]::Title($handle);className=[SliderOwnedWindow]::ClassName($handle);owner=[SliderOwnedWindow]::GetWindow($handle,4).ToInt64();visible=[SliderOwnedWindow]::IsWindowVisible($handle);enabled=[SliderOwnedWindow]::IsWindowEnabled($handle)}
  })
  return @{alive=$true;pid=$process.Id;executable=$process.Path;startedAt=$process.StartTime.ToUniversalTime().ToString('o');windows=$windows}
}
function Send-OwnedPowerPointClose($Identity,$Frame) {
  # Повторяем полную ownership/document/modal проверку непосредственно перед WM_CLOSE.
  $state=Read-OwnedPowerPointState $Identity;$frames=@(Get-OwnedPowerPointFrames $state $Identity)
  if($state.alive -eq $false){return $false}
  $current=@($frames|Where-Object {$_.handle -eq $Frame.handle -and $_.title -ceq $Frame.title -and $_.enabled -eq $true})
  if($current.Count -ne 1){return $false}
  if(-not[SliderOwnedWindow]::PostMessage([IntPtr]$Frame.handle,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)){throw 'CLEANUP_FAILED: WM_CLOSE отклонён'}
  return $true
}
function Invoke-PowerPointCloseControls {
  $identity=@{pid=42;host='powerpoint';executable='C:\Office\POWERPNT.EXE';startedAt='2026-10-29T01:02:03.123456Z';document='C:\runs\own.pptx'}
  $base=@{alive=$true;pid=42;executable=$identity.executable;startedAt=$identity.startedAt;windows=@(@{handle=100;pid=42;owner=0;className='PPTFrameClass';title='own.pptx - PowerPoint';enabled=$true;visible=$true})}
  $clone={param($value) $value|ConvertTo-Json -Depth 8|ConvertFrom-Json -AsHashtable}
  $last=&$clone $base;$last.windows[0].handle=200;$last.windows[0].title='own.pptx [Последнее сохранение пользователем] - PowerPoint'
  $same=&$clone $last;$same.windows[0].handle=100
  $foreign=&$clone $last;$foreign.windows[0].title='borrowed.pptx - PowerPoint'
  $save=&$clone $last;$save.windows[0].enabled=$false;$save.windows+=@{handle=201;pid=42;owner=200;className='#32770';title='Сохранить изменения?';enabled=$true;visible=$true}
  $changed=&$clone $last;$changed.pid=43
  $start=&$clone $last;$start.startedAt='2026-10-29T01:02:04Z'
  $exe=&$clone $last;$exe.executable='C:\foreign.exe'
  $unknown=&$clone $last;$unknown.windows[0].title='own.pptx [Неизвестное состояние] - PowerPoint'
  $background=&$clone $last;$background.windows+=@{handle=999;pid=42;owner=998;className='WindowsForms10.Window';title='Слайдер Диаграммы';enabled=$true;visible=$true}
  $cases=@(
    @{name='second own LastSaved frame';states=@($base,$last,@{alive=$false});sent=@(100,200);error=$null},
    @{name='same HWND changed LastSaved title';states=@($base,$same,@{alive=$false});sent=@(100,100);error=$null},
    @{name='background Slider window is not closed';states=@($base,$background,@{alive=$false});sent=@(100,200);error=$null},
    @{name='foreign document after first close';states=@($base,$foreign);sent=@(100);error='PPT_CLOSE_OTHER_DOCUMENT_OR_FRAME'},
    @{name='save prompt after first close';states=@($base,$save);sent=@(100);error='PPT_CLOSE_MODAL_NO_ACTION'},
    @{name='changed PID';states=@($base,$changed);sent=@(100);error='PPT_CLOSE_OWNERSHIP_CHANGED'},
    @{name='changed start';states=@($base,$start);sent=@(100);error='PPT_CLOSE_OWNERSHIP_CHANGED'},
    @{name='changed executable';states=@($base,$exe);sent=@(100);error='PPT_CLOSE_OWNERSHIP_CHANGED'},
    @{name='unknown title suffix';states=@($base,$unknown);sent=@(100);error='PPT_CLOSE_OTHER_DOCUMENT_OR_FRAME'},
    @{name='unchanged window is not spammed';states=@($base);sent=@(100);error='PPT_CLOSE_DEADLINE'}
  )
  $results=@(foreach($case in $cases){
    $trace=@{index=0;now=0;sent=[Collections.Generic.List[long]]::new()};$failure=$null
    $read={ $index=[Math]::Min($trace.index,$case.states.Count-1);$trace.index++;return $case.states[$index] }
    $send={param($frame)$trace.sent.Add([long]$frame.handle);return $true};$now={$trace.now};$wait={$trace.now++}
    try{$null=Invoke-OwnedPowerPointClose $identity $read $send $now $wait 5}catch{$failure=$_.Exception.Message}
    $actual=@($trace.sent.ToArray());$sameSent=($actual -join ',') -ceq ($case.sent -join ',');$sameError=$failure -ceq $case.error
    @{name=$case.name;status=$(if($sameSent -and $sameError){'PASS'}else{'FAIL'});sent=$actual;expectedSent=$case.sent;error=$failure;expectedError=$case.error}
  })
  $results|ConvertTo-Json -Depth 6 -Compress;if(@($results|Where-Object status -ne 'PASS').Count){exit 1}
}
if($RunUnitControls){Invoke-PowerPointCloseControls}
