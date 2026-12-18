# Probes Task Scheduler behaviour for SPB-206 with a harmless program (cmd.exe running ping); no Studio Pro.
$ErrorActionPreference = 'Stop'
$fake = "FAKETOKEN-$([guid]::NewGuid().ToString('N'))"
$me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
function New-Probe([string]$name, [string]$argsText, [string]$multi = 'IgnoreNew') {
  $a = New-ScheduledTaskAction -Execute 'C:\Windows\System32\cmd.exe' -Argument $argsText -WorkingDirectory 'C:\Users\Public'
  $p = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
  $s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances $multi
  $null = Register-ScheduledTask -TaskName $name -Action $a -Principal $p -Settings $s
}
function Get-Pings([string]$tag) { @(Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" | Where-Object { $_.CommandLine -like "*$tag*" }) }
$t0 = Get-Date
"== A: direct program action, ExecutionTimeLimit 0; does Unregister stop a running instance?"
New-Probe 'spb206 probe A' "/c ping -n 25 127.0.0.1 >nul & rem $fake-A"
Start-ScheduledTask 'spb206 probe A'
$until = (Get-Date).AddSeconds(20); do { Start-Sleep -Milliseconds 300; $st = "$((Get-ScheduledTask 'spb206 probe A').State)"; $r = (Get-ScheduledTaskInfo 'spb206 probe A').LastTaskResult } until ($st -eq 'Running' -or (Get-Date) -gt $until)
"state $st result $r after $([int]((Get-Date) - $t0).TotalMilliseconds) ms; cmd running: $(@(Get-Pings "$fake-A").Count); its folder test below"
Unregister-ScheduledTask 'spb206 probe A' -Confirm:$false
Start-Sleep -Seconds 3
"after Unregister: cmd still running: $(@(Get-Pings "$fake-A").Count)"
"== B: a second instance queued behind a running one (MultipleInstances Queue); Unregister, then does the queued one ever run?"
New-Probe 'spb206 probe B' "/c ping -n 8 127.0.0.1 >nul & rem $fake-B" 'Queue'
Start-ScheduledTask 'spb206 probe B'; Start-Sleep -Seconds 2; Start-ScheduledTask 'spb206 probe B'; Start-Sleep -Seconds 1
"running instances: $(@(Get-ScheduledTask 'spb206 probe B' | Get-ScheduledTaskInfo).Count); cmd: $(@(Get-Pings "$fake-B").Count); state $((Get-ScheduledTask 'spb206 probe B').State)"
Unregister-ScheduledTask 'spb206 probe B' -Confirm:$false
Start-Sleep -Seconds 14
"14 s later (first would have ended at ~8 s; a queued second would now be running): cmd with tag: $(@(Get-Pings "$fake-B").Count)"
"== C: the program's working folder and environment when -WorkingDirectory is given"
$out = Join-Path $env:TEMP "spb206-c-$PID.txt"
New-Probe 'spb206 probe C' "/c cd > `"$out`" & set USERNAME>> `"$out`" & set MENDIX_PROBE>> `"$out`" & rem $fake-C"
$env:MENDIX_PROBE = 'from-launcher'
Start-ScheduledTask 'spb206 probe C'; $until = (Get-Date).AddSeconds(20); while (-not (Test-Path $out) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 300 }; Start-Sleep 1
Unregister-ScheduledTask 'spb206 probe C' -Confirm:$false
Get-Content $out; Remove-Item $out
"== D: where the fake token went (Windows PowerShell log, TaskScheduler/Operational, System, Application) since $($t0.ToString('s'))"
foreach ($log in 'Windows PowerShell', 'Microsoft-Windows-TaskScheduler/Operational', 'Microsoft-Windows-PowerShell/Operational', 'System', 'Application') {
  $n = @(Get-WinEvent -FilterHashtable @{ LogName = $log; StartTime = $t0.AddSeconds(-5) } -ErrorAction SilentlyContinue | Where-Object { $_.Message -match 'FAKETOKEN' }).Count
  "$log : $n event(s) with the fake token"
}
"left tasks: $(@(Get-ScheduledTask | Where-Object TaskName -like 'spb206 probe*').Count)"
