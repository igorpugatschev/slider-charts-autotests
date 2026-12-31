param([Parameter(Mandatory=$true)][string]$RunRoot,[Parameter(Mandatory=$true)][ValidateSet('delayed-exit','extra-window','unknown-modal')][string]$Mode)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type 'using System;using System.Runtime.InteropServices;public static class SliderCloseControl{[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr window,int command);}'
$self=Get-Process -Id $PID
$documentName=if($Mode -eq 'unknown-modal'){'own-control.pptx'}else{'own-control.xlsx'}
$hostKind=if($Mode -eq 'unknown-modal'){'r7-presentation'}else{'excel'}
$identity=@{pid=$PID;executable=$self.Path;startedAt=$self.StartTime.ToUniversalTime().ToString('o');document=(Join-Path $RunRoot $documentName);runRoot=$RunRoot;host=$hostKind}
$identity | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $RunRoot 'identity.json') -Encoding utf8
$main=[Windows.Forms.Form]::new();$main.Text=$documentName+' - own control';$main.Width=320;$main.Height=200;$main.ShowInTaskbar=$true
$other=[Windows.Forms.Form]::new();$other.Text='own-control auxiliary';$other.Width=100;$other.Height=100;$other.ShowInTaskbar=$false
$state=@{closing=$false;exit=$false;requested=$false;auxClosedBeforeExit=$false}
$timer=[Windows.Forms.Timer]::new();$timer.Interval=1500
$timer.Add_Tick({$timer.Stop();$state.exit=$true;[Windows.Forms.Application]::Exit()})
$watchdog=[Windows.Forms.Timer]::new();$watchdog.Interval=if($Mode -eq 'unknown-modal'){16000}else{12000}
$watchdog.Add_Tick({$watchdog.Stop();$state.exit=$true;[Windows.Forms.Application]::Exit()})
$other.Add_FormClosing({if(-not $state.exit){$state.auxClosedBeforeExit=$true}})
$main.Add_FormClosing({param($sender,$eventArgs)if(-not $state.exit){$eventArgs.Cancel=$true;if(-not $state.closing){$state.closing=$true;$state.requested=$true;$main.Enabled=$false;$timer.Start()}}})
$main.Add_Shown({$null=[SliderCloseControl]::ShowWindow($main.Handle,4);if($Mode -eq 'extra-window'){$other.Show()};if($Mode -eq 'unknown-modal'){$other.Text='Ожидаемый диалог сценария';$other.Show($main);$main.Enabled=$false};$watchdog.Start()})
[Windows.Forms.Application]::Run($main)
@{mode=$Mode;closeRequested=$state.requested;auxClosedBeforeExit=$state.auxClosedBeforeExit} | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $RunRoot 'fixture-result.json') -Encoding utf8
$timer.Dispose();$watchdog.Dispose();$other.Dispose();$main.Dispose()
