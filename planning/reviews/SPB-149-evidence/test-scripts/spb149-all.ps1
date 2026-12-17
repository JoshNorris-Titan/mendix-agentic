$d = "$env:TEMP\spb149"; $T = 'C:\Users\Josh\sb-run.ps1'
function Run { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$d\spb149-drive.ps1" @args }
1..5 | % { Run -SbRun $T -Case "launch-$_" -TestScript spb149-ok.ps1 }
Run -SbRun $T -Case killed-task -TestScript spb149-long.ps1 -Kill task
Run -SbRun $T -Case killed-script -TestScript spb149-long.ps1 -Kill script
Run -SbRun $T -Case after-stderr -TestScript spb149-stderr.ps1 -TimeoutMin 1
Run -SbRun $T -Case after-throw -TestScript spb149-throw.ps1 -TimeoutMin 1
Run -SbRun $T -Case after-timeout -TestScript spb149-long.ps1 -TimeoutMin 1 -Kill none
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$d\spb149-race.ps1"
"ALLDONE"
