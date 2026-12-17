param([string]$T = 'C:\Users\Josh\sb-run.ps1')
$d = "$env:TEMP\spb149"
function Run { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$d\spb149-drive.ps1" -SbRun $T @args }
1..5 | % { Run -Case "launch-$_" -TestScript spb149-ok.ps1 }
Run -Case killed-task -TestScript spb149-long.ps1 -Kill task
Run -Case killed-script -TestScript spb149-long.ps1 -Kill script
Run -Case stderr -TestScript spb149-stderr.ps1 -TimeoutMin 1
Run -Case throw -TestScript spb149-throw.ps1 -TimeoutMin 1
Run -Case utf8 -TestScript spb149-utf8.ps1 -TimeoutMin 1
Run -Case fix2-missing -TestScript spb149-no-such-script.ps1 -TimeoutMin 1
Run -Case fix2-syntax -TestScript spb149-syntax.ps1 -TimeoutMin 1
Run -Case fix3-helper-holds-output -TestScript spb149-grandchild.ps1 -TimeoutMin 1
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$d\spb149-queryfail.ps1" -SbRun $T
Run -Case timeout -TestScript spb149-long150.ps1 -TimeoutMin 1 -Kill none
Run -Case fix1-sbrun-killed -TestScript spb149-long150.ps1 -TimeoutMin 1 -Kill sbrun -CheckAt 82
"ALLDONE"
