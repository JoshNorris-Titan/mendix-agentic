param([string]$T = 'C:\Users\Josh\sb-run.ps1')
$d = "$env:TEMP\spb194"
function Run { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$d\spb194-drive.ps1" -SbRun $T @args }
Run -Case r2-script-exit-256 -TestScript spb194-exit256.ps1 -TimeoutMin 1
Run -Case r2-script-exit-minus-256 -TestScript spb194-exitm256.ps1 -TimeoutMin 1
Run -Case ok-exit-0 -TestScript spb194-ok0.ps1 -TimeoutMin 1
Run -Case script-exit-7 -TestScript spb194-exit7.ps1 -TimeoutMin 1
Run -Case script-exit-200 -TestScript spb194-exit200.ps1 -TimeoutMin 1
Run -Case throw-no-code -TestScript spb194-throw.ps1 -TimeoutMin 1
Run -Case last-command-fails-no-code -TestScript spb194-lastfails.ps1 -TimeoutMin 1
Run -Case missing-script -TestScript spb194-no-such-script.ps1 -TimeoutMin 1
Run -Case killed-script-process -TestScript spb194-long.ps1 -Kill script
Run -Case killed-task-no-exit-file -TestScript spb194-long.ps1 -Kill task
Run -Case timeout -TestScript spb194-long150.ps1 -TimeoutMin 1 -Kill none
Run -Case timeoutmin-0 -TestScript spb194-long150.ps1 -TimeoutMin 0 -Kill none -StopLeft
"ALLDONE"
