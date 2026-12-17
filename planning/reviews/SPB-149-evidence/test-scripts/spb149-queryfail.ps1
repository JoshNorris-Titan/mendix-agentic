# Runs sb-run.ps1 in this session with Get-ScheduledTask failing for its task on the 1st, 2nd and 4th calls
# (a function shadows the cmdlet inside the script), to show a failed query doesn't end the wait.
param([string]$SbRun)
# load the module first: loading it later (sb-run's first Task Scheduler command does) would replace the function below
Import-Module ScheduledTasks
$global:calls = 0
function Get-ScheduledTask { param([string]$TaskName)
  if ($TaskName -like 'sb-run-*') { $global:calls++; if ($global:calls -in 1, 2, 4) { [Console]::Error.WriteLine("   (test: query $global:calls made to fail)"); throw "test: Task Scheduler query failed" } }
  ScheduledTasks\Get-ScheduledTask -TaskName $TaskName }
"== query-fail ($(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')): sb-run.ps1 -Script spb149-ok.ps1, queries 1, 2 and 4 fail"
$sw = [Diagnostics.Stopwatch]::StartNew()
& $SbRun -Script "$env:TEMP\spb149\spb149-ok.ps1" -TimeoutMin 2 | ForEach-Object { "   | $_" }
"   took $([Math]::Round($sw.Elapsed.TotalSeconds,1)) s; Get-ScheduledTask calls for its task: $global:calls"
"   left: tasks $(@(ScheduledTasks\Get-ScheduledTask -TaskName 'sb-run-*' -ErrorAction SilentlyContinue).Count), temp files $(@(Get-ChildItem "$env:TEMP\sb-run-*").Count)"
