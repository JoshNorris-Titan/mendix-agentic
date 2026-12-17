param([string]$SbRun, [string]$Case, [string]$TestScript, [int]$TimeoutMin = 60, [string]$Kill = '', [int]$CheckAt = 0, [switch]$StopLeft)
# Starts sb-run hidden on a harmless test script, kills one test process by its own pid when asked
# (-Kill task | script | sbrun | none), and reports timings, the output and anything left behind.
$d = "$env:TEMP\spb149"; $out = "$d\out-$Case.txt"; $before = @(Get-ScheduledTask -TaskName 'sb-run-*' -ErrorAction SilentlyContinue)
if ($before.Count) { "a sb-run task already exists, stopping: $($before.TaskName)"; exit 9 }
"== $Case ($(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')): $(Split-Path $SbRun -Leaf) -Script $TestScript -TimeoutMin $TimeoutMin$(if ($Kill) { " -Kill $Kill" })"
$sw = [Diagnostics.Stopwatch]::StartNew()
$p = Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$SbRun`" -Script `"$d\$TestScript`" -TimeoutMin $TimeoutMin" -RedirectStandardOutput $out -RedirectStandardError "$out.err" -PassThru -WindowStyle Hidden
$null = $p.Handle; $tree = @(); $k = $null
if ($Kill) {
  for ($i = 0; $i -lt 40 -and $tree.Count -lt 3; $i++) { Start-Sleep -Milliseconds 500
    $tree = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'sb-run-[0-9a-f]{8}\.(task|script)\.ps1' }) }
  Start-Sleep 3
  foreach ($t in $tree) { "   process $($t.ProcessId) (parent $($t.ParentProcessId)) $($t.Name)" }
  if ($Kill -eq 'sbrun') {
    Start-Sleep 6; Stop-Process -Id $p.Id -Force; $k = $sw.Elapsed.TotalSeconds; "   killed sb-run itself, pid $($p.Id), at $([int]$k) s"
    $task = ([regex]::Match(($tree.CommandLine -join ' '), 'sb-run-[0-9a-f]{8}')).Value
    while ($sw.Elapsed.TotalSeconds -lt $CheckAt) { Start-Sleep 1 }
    "   at $([int]$sw.Elapsed.TotalSeconds) s: task $task $((Get-ScheduledTask -TaskName $task -EA 0).State), last result 0x$('{0:X}' -f (Get-ScheduledTaskInfo -TaskName $task -EA 0).LastTaskResult)"
    foreach ($t in $tree) { "   at $([int]$sw.Elapsed.TotalSeconds) s pid $($t.ProcessId) $($t.Name): $(if (Get-Process -Id $t.ProcessId -EA 0) { 'STILL RUNNING' } else { 'gone' })" }
    "   left behind: $((Get-ChildItem "$env:TEMP\$task.*" | ForEach-Object Name) -join ', ')"
    "   --- the log it left:"; Get-Content "$env:TEMP\$task.log" -Encoding UTF8 -EA 0 | ForEach-Object { "   | $_" }
    # this test's own leftovers: its task and files
    Unregister-ScheduledTask -TaskName $task -Confirm:$false -EA 0; Remove-Item "$env:TEMP\$task.*" -EA 0
  } elseif ($Kill -ne 'none') {
    $victim = $tree | Where-Object { $_.Name -eq 'powershell.exe' -and $_.CommandLine -match "\.$Kill\.ps1" } | Select-Object -First 1
    Stop-Process -Id $victim.ProcessId -Force; $k = $sw.Elapsed.TotalSeconds; "   killed the $Kill process, pid $($victim.ProcessId), at $([int]$k) s" }
}
if ($Kill -ne 'sbrun') {
  $p.WaitForExit()
  # sb-run's stdout here is in the console's code page, as over SSH
  Get-Content $out -Encoding Oem | ForEach-Object { "   | $($_.Substring(0, [Math]::Min(150, $_.Length)))" }; Get-Content "$out.err" | ForEach-Object { "   err| $_" }
  "   took $([Math]::Round($sw.Elapsed.TotalSeconds,1)) s$(if ($k) { ", $([Math]::Round($sw.Elapsed.TotalSeconds - $k,1)) s after the kill" }); sb-run's own exit code $($p.ExitCode)"
  foreach ($t in $tree) { $l = Get-Process -Id $t.ProcessId -ErrorAction SilentlyContinue; "   afterwards pid $($t.ProcessId): $(if ($l) { 'STILL RUNNING' } else { 'gone' })" }
  if ($StopLeft) {
    # this test's own processes, by the pids recorded at its start (still the same processes: same start time)
    $task = ([regex]::Match(($tree.CommandLine -join ' '), 'sb-run-[0-9a-f]{8}')).Value
    foreach ($t in $tree) { $l = Get-Process -Id $t.ProcessId -EA 0; if ($l -and [Math]::Abs(($l.StartTime - $t.CreationDate).TotalSeconds) -lt 1) { Stop-Process -Id $t.ProcessId -Force; "   test cleanup: stopped pid $($t.ProcessId)" } }
    Start-Sleep 3; Unregister-ScheduledTask -TaskName $task -Confirm:$false -EA 0; Remove-Item "$env:TEMP\$task.*" -EA 0
    "   test cleanup: files of $task left: $(@(Get-ChildItem "$env:TEMP\$task.*" -EA 0).Count)"
  }
}
"   left: tasks $(@(Get-ScheduledTask -TaskName 'sb-run-*' -ErrorAction SilentlyContinue).Count), temp files $(@(Get-ChildItem "$env:TEMP\sb-run-*").Count)"
# a test script that starts a helper writes its pid here; stop it by that pid
if (Test-Path "$d\grandchild.pid") { $g = [int](Get-Content "$d\grandchild.pid"); Remove-Item "$d\grandchild.pid"
  "   test helper pid $g $(if (Get-Process -Id $g -EA 0) { 'still running, stopped now' } else { 'already ended' })"; Stop-Process -Id $g -Force -EA 0 }
