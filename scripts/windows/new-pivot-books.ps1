param([Parameter(Mandatory)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
if(Get-Process EXCEL -ErrorAction SilentlyContinue){throw 'Сначала закройте Excel'}
$dir=(New-Item -ItemType Directory -Path $OutputDirectory).FullName
$app=New-Object -ComObject Excel.Application
try {
 foreach($mode in 'pivot','totals','single','blank','large'){
  $book=$app.Workbooks.Add()
  $src=$book.Worksheets.Item(1)
  $src.Name='Raw'
  $sheet=$book.Worksheets.Add()
  $sheet.Name='Pivot'
  $base=$mode -in 'pivot','totals'
  $rows=if($base){5}elseif($mode -eq 'large'){200}elseif($mode -eq 'blank'){3}else{4}
  $data=[object[,]]::new(($rows+1),3)
  $data[0,0]='Series'
  $data[0,1]='Category'
  $data[0,2]='Amount'
  for($i=1;$i -le $rows;$i++){
   if($base){
    $data[$i,0]=@('A','A','A','B','B')[$i-1]
    $data[$i,1]=@('East','West','East','East','West')[$i-1]
    $data[$i,2]=[double](@(1,4,2,5,6)[$i-1])
   }else{
    $data[$i,0]='S{0:D3}' -f [int][Math]::Ceiling($i/2)
    $data[$i,1]=if($i%2){'East'}else{'West'}
    $data[$i,2]=[double]$i
   }
  }
  $src.Range("A1:C$($rows+1)").Value2=$data
  $cache=$book.PivotCaches().Create(1,"Raw!R1C1:R$($rows+1)C3")
  $pivot=$cache.CreatePivotTable($sheet.Range('A1'),'Sales')
  $pivot.PivotFields('Series').Orientation=1
  $pivot.PivotFields('Category').Orientation=2
  $null=$pivot.AddDataField($pivot.PivotFields('Amount'),'Revenue',-4157)
  $pivot.RowGrand=($mode -eq 'totals')
  $pivot.ColumnGrand=($mode -eq 'totals')
  if($mode -eq 'single'){
   $pivot.PivotFields('Series').PivotItems('S002').Visible=$false
   $pivot.PivotFields('Category').PivotItems('West').Visible=$false
  }
  foreach($n in 1,2){
   if($n -eq 2){$src.Range('C2').Value2=if($base){8.0}else{777.0}}
   $cache.Refresh()
   if(!$pivot.RefreshTable()){throw "Не обновлена сводная $mode"}
   $expected=if($base){@(3,10)[$n-1]}else{@(1,777)[$n-1]}
   if($sheet.Range('B3').Value2 -ne $expected){throw "Неверная сумма B3: $mode"}
   $book.SaveAs((Join-Path $dir "$mode-$n.xlsx"),51)
  }
  $book.Close($false)
  $book=$null
 }
} finally {
 try {if($book){$book.Close($false)}} finally {$app.Quit()}
}
