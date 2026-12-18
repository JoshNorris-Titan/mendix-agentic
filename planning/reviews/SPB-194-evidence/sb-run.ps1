# sb-run's own exit code (SPB-194, 2026-12-18; before, it was always 0):
#   <the script's code>  the script ended with that code (last line "sb-run exit: <code>"): 0 when it succeeded,
#                        1 when it failed without a code of its own, -1 or 1 when its process was killed; 1 when
#                        its code isn't 0 but its low byte is (256, 512, -256), which SSH would carry as 0
#   124                  timed out (last line "sb-run: timed out after <n> min"), -TimeoutMin 0 included
#   125                  the task ended without an exit file (last line "sb-run: the task ended without an exit file ...")
#   1                    sb-run itself failed before its last line (it couldn't register or start the task)
# The last line is the reliable result; the exit code is a quick check. A script can exit 124 or 125 itself: the
# last line tells them apart. Over SSH the code arrives modulo 256 (-1 as
# 255). Read it with powershell -File sb-run.ps1 ...; under -Command, add "; exit $LASTEXITCODE".
#
# Runs a PowerShell script in Josh's logged-on desktop session (needed for Studio Pro windows and UI Automation),
# from an SSH session, which has no desktop. Waits for it, prints its output, removes the task. Made by the
# studio-box autonomous session, 2026-12-11.
#   powershell -File sb-run.ps1 -Script <path.ps1> [-TimeoutMin 60]
# The last line says how it went:
#   sb-run exit: <code>                              the script ended with that code: 1 when an error stopped it,
#                                                    it couldn't run, or it is missing or (a .ps1) doesn't parse;
#                                                    -1 or 1 when its process was killed
#   sb-run: the task ended without an exit file ...  the task's own process was killed; reported at once
#   sb-run: timed out after <n> min
# -TimeoutMin 0 means no limit, as before: sb-run stops waiting after 1 min and reports a timeout; the script runs on.
# SPB-149 (2026-12-17): the task runs a small runner. The runner starts the script in a process of its own, writes
# its output (stdout and stderr together) to the log, stops it at the time limit, and writes the exit file from a
# finally. Before, PowerShell's *>&1 sent the output to the log, and a script with ErrorActionPreference Stop was
# ended by the first native command that wrote to stderr, with no exit file written.
# The runner, not the script, holds the log, so a program the script starts can't keep it open.
# Known limits:
# - A task that never starts (Task Scheduler's "hasn't run", 0x41303, for example when nobody is signed in) is
#   waited for until the time limit, then reported as timed out.
# - If sb-run is stopped (an SSH drop, Ctrl+C), the runner still stops the script at the time limit, but the task,
#   the log and the exit file stay behind, as they did before. If the runner's own process is killed while sb-run
#   isn't waiting any more, the script runs on.
param([Parameter(Mandatory)][string]$Script, [int]$TimeoutMin = 60)
$ErrorActionPreference = 'Stop'
$name = "sb-run-" + [guid]::NewGuid().ToString('N').Substring(0, 8)
$log = Join-Path $env:TEMP "$name.log"
$done = Join-Path $env:TEMP "$name.done"
$runner = Join-Path $env:TEMP "$name.task.ps1"     # what the task runs: starts the one below, logs it, writes the exit file
$inner = Join-Path $env:TEMP "$name.script.ps1"    # runs the script
function Format-Quoted([string]$s) { "'" + $s.Replace("'", "''") + "'" }

# A script that can't be found, a .ps1 that doesn't parse, and one that can't run (a #requires it doesn't meet, a
# blocked file) are errors (1). Anything else -Script names (a .cmd, a path without .ps1) runs as it did before.
# The script itself isn't run inside a try: that would turn errors it carries on after into ones that stop it.
@"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding `$false
`$sbRunIsFile = Test-Path -LiteralPath $(Format-Quoted $Script) -PathType Leaf
if (-not `$sbRunIsFile -and -not (Get-Command -Name $(Format-Quoted $Script) -ErrorAction SilentlyContinue)) { [Console]::Error.WriteLine('sb-run: no script at ' + $(Format-Quoted $Script)); exit 1 }
if (`$sbRunIsFile -and $(Format-Quoted $Script) -like '*.ps1') {
  `$sbRunParseErrors = `$null; `$null = [Management.Automation.Language.Parser]::ParseFile($(Format-Quoted $Script), [ref]`$null, [ref]`$sbRunParseErrors)
  if (`$sbRunParseErrors) {
    [Console]::Error.WriteLine('sb-run: the script has syntax errors: ' + $(Format-Quoted $Script))
    foreach (`$e in `$sbRunParseErrors) { [Console]::Error.WriteLine("  line `$(`$e.Extent.StartLineNumber): `$(`$e.Message)") }
    exit 1
  }
}
Remove-Variable sbRunIsFile, sbRunParseErrors -ErrorAction SilentlyContinue
`$global:LASTEXITCODE = `$null
& $(Format-Quoted $Script)
# no exit code set: 0, or 1 when the call itself failed (the script couldn't run, or its last command failed)
if (`$?) { `$sbRunOk = `$true } else { `$sbRunOk = `$false }
if (`$null -eq `$global:LASTEXITCODE) { if (`$sbRunOk) { exit 0 } else { exit 1 } }
exit `$global:LASTEXITCODE
"@ | Set-Content -LiteralPath $inner -Encoding UTF8
# The runner stops the script at $TimeoutMin min itself, so that holds even when sb-run isn't waiting any more. It
# stops only the processes it started (cmd and the script's PowerShell, by pid), never a program the script started.
# Task Scheduler's own limit, 2 min later, is a backstop. -TimeoutMin 0 means no limit, as it always has.
# The log has no buffer: each piece of output reaches the file as it arrives, so it survives the runner being killed.
# The exit file is written under another name first, so it's never seen half written: a number, or "timeout".
@"
`$code = '1'; `$out = `$null; `$p = `$null; `$copy = `$null; `$cts = New-Object Threading.CancellationTokenSource
`$limitMin = $TimeoutMin
try {
  `$out = New-Object IO.FileStream($(Format-Quoted $log), [IO.FileMode]::Create, [IO.FileAccess]::Write, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete), 1)
  `$si = New-Object Diagnostics.ProcessStartInfo 'cmd.exe', ('/d /c powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + $(Format-Quoted $inner) + '" 2>&1')
  `$si.UseShellExecute = `$false; `$si.RedirectStandardOutput = `$true
  `$p = [Diagnostics.Process]::Start(`$si)
  `$cmdStart = `$p.StartTime
  `$copy = `$p.StandardOutput.BaseStream.CopyToAsync(`$out, 4096, `$cts.Token)
  `$ms = if (`$limitMin -le 0) { -1 } else { [int][Math]::Min([int]::MaxValue, `$limitMin * 60000.0) }
  if (`$p.WaitForExit(`$ms)) { `$code = "`$(`$p.ExitCode)" }
  else {
    `$code = 'timeout'
    # its own PowerShell: a child of this cmd, started after it (a pid alone can have been reused)
    foreach (`$k in @(Get-CimInstance Win32_Process -Filter "ParentProcessId=`$(`$p.Id) AND Name='powershell.exe'")) {
      if (`$k.CreationDate -ge `$cmdStart) { Stop-Process -Id `$k.ProcessId -Force -ErrorAction SilentlyContinue } }
    try { `$p.Kill() } catch { }
  }
  # a program the script started can hold the pipe open: give the output a moment, then stop the copy
  `$copied = try { `$copy.Wait(3000) } catch { `$true }
  if (-not `$copied) { `$cts.Cancel(); try { `$null = `$copy.Wait(2000) } catch { } }
} catch {
  try { `$b = [Text.Encoding]::UTF8.GetBytes("sb-run runner: `$(`$_.Exception.InnerException.Message) `$(`$_.Exception.Message)``r``n"); `$out.Write(`$b, 0, `$b.Length) } catch { }
} finally {
  if (`$copy -and -not `$copy.IsCompleted) { try { `$cts.Cancel() } catch { } }
  if (`$out) { try { `$out.Dispose() } catch { } }
  [IO.File]::WriteAllText($(Format-Quoted "$done.tmp"), `$code)
  [IO.File]::Move($(Format-Quoted "$done.tmp"), $(Format-Quoted $done))
  Remove-Item -LiteralPath $(Format-Quoted $inner), $(Format-Quoted $runner) -ErrorAction SilentlyContinue
}
if (`$code -match '^-?\d+$') { exit [int]`$code } else { exit 258 }
"@ | Set-Content -LiteralPath $runner -Encoding UTF8

# Task Scheduler's results that aren't an exit code
$notRunYet = 0x41303; $running = 0x41301; $stopped = 0x41306
function Format-Result($r) {
  if ($null -eq $r) { return "unknown (Task Scheduler didn't answer)" }
  $hex = '0x{0:X}' -f [long]$r
  switch ([long]$r) { $notRunYet { "$hex, hasn't run" } $running { "$hex, still running" } $stopped { "$hex, stopped by Task Scheduler" } default { "$hex ($r)" } }
}
# Ended means it started and is no longer running. Just after the start a task can still read Ready or Queued with
# "hasn't run" as its result, and that isn't ended. A query that fails counts as not ended; the next one tries again.
function Get-TaskEnd {
  try {
    $state = "$((Get-ScheduledTask -TaskName $name).State)"
    $result = (Get-ScheduledTaskInfo -TaskName $name).LastTaskResult
  } catch { return [pscustomobject]@{ Result = $null; Ended = $false } }
  [pscustomobject]@{ Result = $result; Ended = $state -notin 'Running', 'Queued' -and $result -notin $notRunYet, $running }
}

# The script runs in a process of its own, which can outlive the task's. Stops this run's own processes only (their
# command lines hold its name), never a program the script started, such as Studio Pro.
function Stop-Leftover {
  $mine = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='cmd.exe'" | Where-Object { $_.CommandLine -like "*\$name.*.ps1*" })
  foreach ($m in $mine) { Stop-Process -Id $m.ProcessId -Force -ErrorAction SilentlyContinue }
  if ($mine) { Start-Sleep 1; "pid $($mine.ProcessId -join ', ')" }
}

$a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runner`""
$p = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
# -TimeoutMin 0, as before: no Task Scheduler limit (a zero limit means none), and sb-run stops waiting after 1 min,
# reports a timeout and leaves the script running
$limit = if ($TimeoutMin -le 0) { New-TimeSpan } else { New-TimeSpan -Minutes ($TimeoutMin + 2) }
$s = New-ScheduledTaskSettingsSet -ExecutionTimeLimit $limit -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$sbRunExit = 1
try {
  Register-ScheduledTask -TaskName $name -Action $a -Principal $p -Settings $s | Out-Null
  $started = Get-Date
  Start-ScheduledTask -TaskName $name
  $deadline = if ($TimeoutMin -le 0) { $started.AddMinutes(1) } else { $started.AddMinutes($TimeoutMin + 3) }
  $end = [pscustomobject]@{ Result = $null; Ended = $false }
  do { Start-Sleep 2; $end = Get-TaskEnd } until ($end.Ended -or (Test-Path $done) -or (Get-Date) -ge $deadline)
  # the exit file comes just before the task ends: give it a moment, so its own result can be read
  if (Test-Path $done) { for ($i = 0; $i -lt 10 -and -not $end.Ended; $i++) { Start-Sleep -Milliseconds 500; $end = Get-TaskEnd } }
  if (-not (Test-Path $done) -and ($TimeoutMin -gt 0 -or $end.Ended)) { $left = Stop-Leftover }
  if (Test-Path $log) { Get-Content $log -Encoding UTF8 }
  "sb-run task: last result $(Format-Result $end.Result)"
  $code = if (Test-Path $done) { Get-Content $done | Select-Object -First 1 }
  if ($code -and $code -ne 'timeout') {
    "sb-run exit: $code"
    # the script's own code; anything that isn't a whole number (never written by the runner) counts as a failure
    $n = 0; $sbRunExit = if ([int]::TryParse("$code".Trim(), [ref]$n)) { $n } else { 1 }
    # a failing code whose low byte is 0 (256, 512, -256) would reach an SSH caller as 0, a success: send 1 instead
    if ($sbRunExit -ne 0 -and ($sbRunExit -band 0xFF) -eq 0) { $sbRunExit = 1 }
  }
  elseif (-not $code -and $end.Ended -and -not ($end.Result -eq $stopped -and (Get-Date) -ge $started.AddMinutes($TimeoutMin))) {
    "sb-run: the task ended without an exit file after $([int]((Get-Date) - $started).TotalSeconds) s (last result $(Format-Result $end.Result))$(if ($left) { "; stopped the script's process it left behind ($left)" })"
    $sbRunExit = 125
  } else { "sb-run: timed out after $TimeoutMin min"; $sbRunExit = 124 }
} finally {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
  Remove-Item $log, $done, "$done.tmp", $runner, $inner -ErrorAction SilentlyContinue
}
# after the finally, so the task and its files are always cleaned up first (SPB-194; the codes are at the top)
exit $sbRunExit
