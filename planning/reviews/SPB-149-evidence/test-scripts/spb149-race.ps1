# sb-run.ps1's own Get-TaskEnd, read from the installed file, on a task registered but not started, just started, running, ended
$ast=[Management.Automation.Language.Parser]::ParseFile('C:\Users\Josh\sb-run.ps1',[ref]$null,[ref]$null)
$f=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-TaskEnd'},$true); . ([scriptblock]::Create($f.Extent.Text))
$notRunYet = 0x41303; $running = 0x41301; $name='spb149-race-test'
function Show($w){ $e=Get-TaskEnd; "   ${w}: state $((Get-ScheduledTask -TaskName $name).State), last result 0x$('{0:X}' -f $e.Result), counts as ended: $($e.Ended)" }
"power: battery status $((Get-CimInstance Win32_Battery).BatteryStatus) (1 = on battery)"
"== start race ($(Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))"
$a=New-ScheduledTaskAction -Execute powershell.exe -Argument '-NoProfile -WindowStyle Hidden -Command "Start-Sleep 8; exit 3"'
$p=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$st=New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -Action $a -Principal $p -Settings $st | Out-Null
try { Show 'registered, not started'; Start-ScheduledTask -TaskName $name; Show 'just after the start'; Start-Sleep 3; Show 'running'; Start-Sleep 12; Show 'after it exited 3' } finally { Unregister-ScheduledTask -TaskName $name -Confirm:$false }

