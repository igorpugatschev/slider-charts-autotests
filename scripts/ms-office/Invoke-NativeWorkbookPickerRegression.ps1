[CmdletBinding()]
param(
 [Parameter(Mandatory)][string]$Presentation,
 [string]$ExpectedSource,
 [Parameter(Mandatory)][string]$OutputDirectory,
 [ValidateSet('PowerPoint','Excel')][string]$OfficeHost='PowerPoint',
 [switch]$ExpectNoLink,
 [string]$RetryWorkbook,
 [string]$RetrySheet,
 [string]$ExpectedSheet='Формулы',
 [string]$ExpectedRange='A1:B4'
)

$ErrorActionPreference='Stop'
if($RetryWorkbook -or $RetrySheet){
 if(!$ExpectNoLink -or !$RetrySheet -or [IO.Path]::GetExtension($RetryWorkbook) -ne '.xlsx'){
  throw 'Для повторного выбора нужны -ExpectNoLink, -RetryWorkbook (.xlsx) и -RetrySheet'
 }
 $RetryWorkbook=(Resolve-Path -LiteralPath $RetryWorkbook).Path
}
$source=[IO.Path]::GetFullPath((Resolve-Path -LiteralPath $Presentation).Path)
$expectedFile=$null
if(-not $ExpectNoLink){
 if(-not $ExpectedSource){throw 'Укажите ожидаемую книгу или явно выберите сценарий без сохранённой привязки'}
 $expectedFile=[IO.Path]::GetFullPath((Resolve-Path -LiteralPath $ExpectedSource).Path)
}
$extension=if($OfficeHost -eq 'Excel'){'.xlsx'}else{'.pptx'}
if([IO.Path]::GetExtension($source) -ne $extension){throw 'Формат fixture не соответствует Office host'}
$run=Join-Path (New-Item -ItemType Directory -Force -Path $OutputDirectory).FullName ("29192-"+[guid]::NewGuid())
New-Item -ItemType Directory -Path $run | Out-Null
$document=[IO.Path]::GetFullPath((Join-Path $run ("qa-29192-reopen"+$extension)))
Copy-Item -LiteralPath $source -Destination $document
. (Join-Path $PSScriptRoot 'lib/os-win.ps1')
if(Get-Process POWERPNT,EXCEL -ErrorAction SilentlyContinue){throw 'Already running'}
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9345'
$app=New-Object -ComObject "$OfficeHost.Application"
if($OfficeHost -eq 'Excel'){
 $app.Visible=$true
 $doc=$app.Workbooks.Open($document)
 $processName='EXCEL'
 $windowClass='XLMAIN'
}else{
 $app.Visible=-1
 $doc=$app.Presentations.Open($document,0,0,-1)
 $processName='POWERPNT'
 $windowClass='PPTFrameClass'
}
$pidRef=(Get-Process $processName).Id
function Call-Cdp([string[]]$Arguments) {
 $lines=& node (Join-Path $PSScriptRoot "native-workbook-picker-editor.mjs") @Arguments
 if($LASTEXITCODE -ne 0){throw "CDP failed: $Arguments"}
 return ($lines | Out-String | ConvertFrom-Json)
}
function Open-Picker {
 Call-Cdp @('links') | Out-Null
 Start-Sleep -Milliseconds 550
 Call-Cdp @('click','Из другого файла') | Out-Null
 $timer=[Diagnostics.Stopwatch]::StartNew()
 do {
  Start-Sleep -Milliseconds 250
  $dialogs=@(Get-ModalDialogs -HostPid $pidRef)
 }until($dialogs.Count -gt 0 -or $timer.Elapsed.TotalSeconds -ge 15)
 Start-Sleep -Milliseconds 600
 $dialogs=@(Get-ModalDialogs -HostPid $pidRef)
 if($dialogs.Count -ne 1 -or $dialogs[0].title -notmatch '^Открытие|^Открыть|^Open'){throw ('Unexpected dialog: '+($dialogs|ConvertTo-Json -Compress))}
 return $dialogs[0]
}
function Cancel-Picker($dialog) {
 Initialize-Win32Types
 $element=[System.Windows.Automation.AutomationElement]::FromHandle([IntPtr][long]$dialog.hwnd)
 $condition=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
 $buttons=@($element.FindAll([System.Windows.Automation.TreeScope]::Descendants,$condition))
 $button=@($buttons | Where-Object {$_.Current.Name -match '^(Отмена|Cancel)$'})
 if($button.Count -ne 1){throw 'Could not uniquely identify Cancel'}
 $invoke=$button[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
 $invoke.Invoke()
 Start-Sleep -Milliseconds 600
 if(@(Get-ModalDialogs -HostPid $pidRef).Count -ne 0){throw 'Unexpected dialog after Cancel'}
}
function Confirm-Workbook($dialog){
 $root=[Windows.Automation.AutomationElement]::FromHandle([intptr]$dialog.hwnd)
 if($root.Current.ProcessId -ne $pidRef){throw 'Изменился владелец диалога'}
 $controls=$root.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition)
 $edit=@($controls | Where-Object {$_.Current.ControlType -eq [Windows.Automation.ControlType]::Edit -and ($_.Current.Name -match '^(Имя файла|File name)' -or $_.Current.AutomationId -eq '1148')})
 $open=@($controls | Where-Object {$_.Current.ControlType -eq [Windows.Automation.ControlType]::Button -and $_.Current.Name -match '^(Открыть|Open)$'})
 if($edit.Count -ne 1 -or $open.Count -ne 1){throw 'Не удалось однозначно определить имя файла и кнопку открытия'}
 $field=$edit[0].GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
 $field.SetValue($RetryWorkbook)
 if($field.Current.Value -ne $RetryWorkbook){throw 'Имя книги не совпало'}
 $open[0].GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
}
function Wait-EditorAction([string]$Action){
 $deadline=(Get-Date).AddSeconds(20)
 do{
  if(Call-Cdp @($Action,$RetrySheet)){return}
  Start-Sleep -Milliseconds 300
 }while((Get-Date) -lt $deadline)
 throw "Редактор не подтвердил действие: $Action"
}
function Assert-RetryLink($links){
 if($links.Count -ne 1 -or $links[0].path -ne $RetryWorkbook -or $links[0].sheet -ne $RetrySheet -or $links[0].range -ne 'A1:B3'){
  throw 'Ожидалась одна привязка к диапазону A1:B3 выбранной книги и листа'
 }
}
try {
 if($OfficeHost -eq 'Excel'){
  $doc.Worksheets.Item(1).Activate()
  $doc.Worksheets.Item(1).Shapes.Item(1).Select()|Out-Null
 }else{
  $doc.Windows.Item(1).Activate()
  $doc.Windows.Item(1).View.GotoSlide(1)|Out-Null
  $doc.Slides.Item(1).Shapes.Item(1).Select()|Out-Null
 }
 Start-Sleep -Milliseconds 700
 Invoke-UiaRibbon -HostPid $pidRef -ClassName $windowClass -TabPattern 'Слайдер Диаграммы' -ButtonPattern '^Изменить диаграмму$' | Out-Null
 $target=Wait-CdpTarget -Port 9345 -UrlPattern 'editor\.html' -TimeoutSeconds 40
 if(-not $target){throw 'Editor CDP missing'}
 $baselineReady=$false
 for($attempt=0;$attempt -lt 30;$attempt++){
  $baseline=Call-Cdp @('inspect')
  if($baseline.PSObject.Properties['links']){
   $baselineReady=if($ExpectNoLink){$baseline.links.Count -eq 0}else{
    $baseline.links.Count -eq 1 -and $baseline.links[0].range -eq $ExpectedRange -and $baseline.links[0].sheet -eq $ExpectedSheet -and $baseline.links[0].path -eq $expectedFile
   }
  }
  if($baselineReady){break}
  Start-Sleep -Milliseconds 350
 }
 if(-not $baselineReady){throw 'Исходная модель привязок не совпала с fixture'}
 $first=Open-Picker
 Cancel-Picker $first
 $after=Call-Cdp @('inspect')
 if(($after.links | ConvertTo-Json -Depth 9 -Compress) -ne ($baseline.links | ConvertTo-Json -Depth 9 -Compress)){throw 'Cancel changed saved link'}
 $second=Open-Picker
 if($RetryWorkbook){
  Confirm-Workbook $second
  Wait-EditorAction 'range'
  Wait-EditorAction 'merge'
  Wait-EditorAction 'linked'
  $imported=Call-Cdp @('inspect')
  Assert-RetryLink $imported.links
  $imported | ConvertTo-Json -Depth 12 | Set-Content "$run/imported.json"
  Call-Cdp @('save') | Out-Null
  $deadline=(Get-Date).AddSeconds(20)
  do{
   Start-Sleep -Milliseconds 300
   $targets=@(Get-CdpTargets -Port 9345 | Where-Object url -Match 'editor\.html')
  }while($targets.Count -and (Get-Date) -lt $deadline)
  if($targets.Count){throw 'Редактор не закрылся после сохранения'}
  $doc.Save()
  & node (Join-Path $PSScriptRoot 'read-document-models.mjs') --file $document --out "$run/readback.json" | Out-Null
  if($LASTEXITCODE){throw 'Не удалось прочитать сохранённую модель'}
  $charts=(Get-Content "$run/readback.json" -Raw | ConvertFrom-Json).charts
  if($charts.Count -ne 1){throw 'Ожидалась одна диаграмма'}
  Assert-RetryLink $charts[0].model.dataLinks
 }else{Cancel-Picker $second}
 @{host=$OfficeHost;baseline=$baseline;first=$first;second=$second;after=$after;status='PASS'} | ConvertTo-Json -Depth 12 | Set-Content "$run/cancel-result.json" -Encoding utf8
 Write-Output "SD-29192-02: CANCEL_AND_SECOND_PICKER=PASS, evidence=$run"
} catch {
 @{error=$_.Exception.Message;stack=$_.ScriptStackTrace} | ConvertTo-Json | Set-Content "$run/error.json" -Encoding utf8
 throw
} finally {
 foreach($dialog in @(Get-ModalDialogs -HostPid $pidRef | Where-Object title -Match '^(Открытие|Открыть|Open)')){
  try{Cancel-Picker $dialog}catch{Write-Warning "Диалог остался в собственном окне: $_"}
 }
 try{
  if($OfficeHost -eq 'Excel'){$doc.Close($false)}else{$doc.Saved=-1;$doc.Close()}
  $app.Quit()
 } catch { Write-Warning "Закрытие Office не подтверждено: $_" }
}
