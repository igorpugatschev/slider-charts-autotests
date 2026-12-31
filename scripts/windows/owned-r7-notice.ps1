param([switch]$RunUnitControls)
$policyData=Get-Content -LiteralPath (Join-Path $PSScriptRoot '../../configs/known-ui-notices.json') -Raw | ConvertFrom-Json -AsHashtable
$policies=@($policyData.notices | Where-Object {$_.id -ceq 'R7_REGISTRATION_WARNING' -and $_.platforms -ccontains 'windows'})
if($policyData.version -ne 1 -or $policies.Count -ne 1 -or $policies[0].action -cne 'acknowledge-and-continue' -or $policies[0].comparison -cne 'trim-and-collapse-whitespace; case-sensitive'){throw 'NATIVE_UI: unknown notice policy'}
$registrationNoticePolicy=$policies[0]
function Normalize-OwnedNoticeText([string]$value){return ([regex]::Replace($value.Trim(),'\s+',' '))}

# Только точное ранее разрешённое предупреждение. Save/unknown сюда не относятся.
function Test-OwnedR7RegistrationNotice {
  param([Collections.IDictionary]$Notice,[string]$HostKind,[int]$OwnPid,[long]$MainHandle)
  if ($HostKind -cnotin @('r7-presentation','r7-sheet')) { return $false }
  if ($Notice.pid -ne $OwnPid -or $Notice.owner -ne $MainHandle -or $Notice.className -cne '#32770' -or (Normalize-OwnedNoticeText $Notice.title) -cne $registrationNoticePolicy.title) { return $false }
  $texts=@($Notice.texts)
  $expected=$registrationNoticePolicy.message
  if ($texts.Count -ne 1 -or (Normalize-OwnedNoticeText $texts[0]) -cne $expected) { return $false }
  $buttons=@($Notice.buttons)
  if ($buttons.Count -ne 1) { return $false }
  $button=$buttons[0]
  return (Normalize-OwnedNoticeText $button.name) -ceq $registrationNoticePolicy.button -and $button.className -ceq 'CCPushButton' -and $button.nativeClassName -ceq 'Button' -and $button.automationId -ceq 'CommandButton_1' -and $button.enabled -eq $true -and $button.pid -eq $OwnPid -and $button.root -eq $Notice.handle -and $button.handle -gt 0
}

if ($RunUnitControls) {
  $base=@{pid=42;owner=100;handle=200;className='#32770';title='  Р7-Офис';texts=@("Приложение не зарегистрировано.`nВы не можете дальше использовать приложение.");buttons=@(@{name='OK';className='CCPushButton';nativeClassName='Button';automationId='CommandButton_1';enabled=$true;pid=42;root=200;handle=300})}
  $cases=@(
    @{name='exact presentation';expected=$true;change={param($n)};hostKind='r7-presentation'},
    @{name='exact sheet';expected=$true;change={param($n)};hostKind='r7-sheet'},
    @{name='equivalent whitespace';expected=$true;change={param($n)$n.texts[0]='  '+$n.texts[0].Replace(' ', '  ')+'  '};hostKind='r7-sheet'},
    @{name='wrong host';expected=$false;change={param($n)};hostKind='excel'},
    @{name='changed text';expected=$false;change={param($n)$n.texts[0]=$n.texts[0].Replace('дальше','дольше')};hostKind='r7-sheet'},
    @{name='save prompt';expected=$false;change={param($n)$n.texts=@('Сохранить изменения?')};hostKind='r7-sheet'},
    @{name='wrong pid';expected=$false;change={param($n)$n.pid=43};hostKind='r7-sheet'},
    @{name='wrong owner';expected=$false;change={param($n)$n.owner=101};hostKind='r7-sheet'},
    @{name='wrong class';expected=$false;change={param($n)$n.className='OtherDialog'};hostKind='r7-sheet'},
    @{name='ambiguous button';expected=$false;change={param($n)$n.buttons+=@{}+$n.buttons[0]};hostKind='r7-sheet'},
    @{name='wrong button class';expected=$false;change={param($n)$n.buttons[0].className='Button'};hostKind='r7-sheet'},
    @{name='wrong native button class';expected=$false;change={param($n)$n.buttons[0].nativeClassName='OtherButton'};hostKind='r7-sheet'},
    @{name='wrong button parent';expected=$false;change={param($n)$n.buttons[0].root=201};hostKind='r7-sheet'},
    @{name='foreign button pid';expected=$false;change={param($n)$n.buttons[0].pid=43};hostKind='r7-sheet'},
    @{name='disabled button';expected=$false;change={param($n)$n.buttons[0].enabled=$false};hostKind='r7-sheet'}
  )
  $results=@(foreach($case in $cases){$notice=$base | ConvertTo-Json -Depth 8 | ConvertFrom-Json -AsHashtable;& $case.change $notice;$actual=Test-OwnedR7RegistrationNotice $notice $case.hostKind 42 100;@{name=$case.name;expected=$case.expected;actual=$actual;status=$(if($actual -eq $case.expected){'PASS'}else{'FAIL'})}})
  $results | ConvertTo-Json -Compress
  if (@($results | Where-Object {$_.status -ne 'PASS'}).Count) { exit 1 }
}
