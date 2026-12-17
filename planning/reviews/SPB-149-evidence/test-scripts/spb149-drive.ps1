param([string]$SbRun, [string]$Case, [string]$TestScript, [int]$TimeoutMin = 60, [string]$Kill = '')
$d = "$env:TEMP\spb149"; $out = "$d\out-$Case.txt"; $before = @(Get-ScheduledTask -TaskName 'sb-run-*' -ErrorAction SilentlyContinue)
if ($before.Count) { "a sb-run task already exists, stopping: $($before.TaskName)"; exit 9 }
"== $Case ($(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')): $(Split-Path $SbRun -Leaf) -Script $TestScript -TimeoutMin $TimeoutMin"
$sw = [Diagnostics.Stopwatch]::StartNew()
$p = Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$SbRun`" -Script `"$d\$TestScript`" -TimeoutMin $TimeoutMin" -RedirectStandardOutput $out -RedirectStandardError "$out.err" -PassThru -WindowStyle Hidden
$null = $p.Handle; $tree = @()
if ($Kill) {
  for ($i = 0; $i -lt 40 -and $tree.Count -lt 3; $i++) { Start-Sleep -Milliseconds 500
    $tree = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'sb-run-[0-9a-f]{8}\.(task|script)\.ps1' -or $_.CommandLine -match '%SB_INNER%' }) }
  Start-Sleep 3
  foreach ($t in $tree) { "   process $($t.ProcessId) (parent $($t.ParentProcessId)) $($t.Name)" }
  if ($Kill -ne 'none') {
    $victim = $tree | Where-Object { $_.Name -eq 'powershell.exe' -and $_.CommandLine -match "\.$Kill\.ps1" } | Select-Object -First 1
    Stop-Process -Id $victim.ProcessId -Force; $k = $sw.Elapsed.TotalSeconds; "   killed the $Kill process, pid $($victim.ProcessId), at $([int]$k) s" }
}
$p.WaitForExit()
Get-Content $out -Encoding UTF8 | ForEach-Object { "   | $($_.Substring(0, [Math]::Min(150, $_.Length)))" }; Get-Content "$out.err" | ForEach-Object { "   err| $_" }
"   took $([Math]::Round($sw.Elapsed.TotalSeconds,1)) s$(if ($k) { ", $([Math]::Round($sw.Elapsed.TotalSeconds - $k,1)) s after the kill" }); sb-run's own exit code $($p.ExitCode)"
foreach ($t in $tree) { $l = Get-Process -Id $t.ProcessId -ErrorAction SilentlyContinue; "   afterwards pid $($t.ProcessId): $(if ($l) { 'STILL RUNNING' } else { 'gone' })" }
"   left: tasks $(@(Get-ScheduledTask -TaskName 'sb-run-*' -ErrorAction SilentlyContinue).Count), temp files $(@(Get-ChildItem "$env:TEMP\sb-run-*").Count)"
