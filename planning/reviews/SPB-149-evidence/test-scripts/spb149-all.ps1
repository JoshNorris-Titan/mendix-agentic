param([string]$T = 'C:\Users\Josh\sb-run.ps1')
$d = "$env:TEMP\spb149"
function Run { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$d\spb149-drive.ps1" -SbRun $T @args }
1..5 | % { Run -Case "launch-$_" -TestScript spb149-ok.ps1 }
Run -Case killed-task -TestScript spb149-long.ps1 -Kill task
Run -Case killed-script -TestScript spb149-long.ps1 -Kill script
Run -Case stderr -TestScript spb149-stderr.ps1 -TimeoutMin 1
Run -Case throw -TestScript spb149-throw.ps1 -TimeoutMin 1
Run -Case missing -TestScript spb149-no-such-script.ps1 -TimeoutMin 1
Run -Case syntax -TestScript spb149-syntax.ps1 -TimeoutMin 1
Run -Case helper-holds-output -TestScript spb149-grandchild.ps1 -TimeoutMin 1
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$d\spb149-queryfail.ps1" -SbRun $T
Run -Case r3-fix1-task-killed-output-kept -TestScript spb149-twolines.ps1 -Kill task
Run -Case r3-fix2-requires -TestScript spb149-requires.ps1 -TimeoutMin 1
Run -Case r3-fix3-cmd-file -TestScript spb149-batch.cmd -TimeoutMin 1
Run -Case r3-fix3-path-without-ps1 -TestScript spb149-ok -TimeoutMin 1
Run -Case r3-fix5-helper-writes-after-exit -TestScript spb149-chatty.ps1 -TimeoutMin 1
Run -Case r3-fix6-timeout -TestScript spb149-long150.ps1 -TimeoutMin 1 -Kill none
Run -Case r3-fix4-timeoutmin-0 -TestScript spb149-long150.ps1 -TimeoutMin 0 -Kill none -StopLeft
"ALLDONE"
