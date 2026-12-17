# Runs a PowerShell script in Josh's logged-on desktop session (needed for Studio Pro windows and UI Automation),
# from an SSH session, which has no desktop. Waits for it, prints its output, removes the task. Made by the
# studio-box autonomous session, 2026-12-11.
#   powershell -File sb-run.ps1 -Script <path.ps1> [-TimeoutMin 60]
# The last line says how it went:
#   sb-run exit: <code>                              the script ended with that code: 1 when an error stopped it or
#                                                    the script is missing or doesn't parse, -1 or 1 when its
#                                                    process was killed
#   sb-run: the task ended without an exit file ...  the task's own process was killed; reported at once
#   sb-run: timed out after <n> min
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

# A missing script, or one that doesn't parse, is an error (1). The script itself isn't run inside a try: that would
# turn errors it carries on after into ones that stop it.
@"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding `$false
if (-not (Test-Path -LiteralPath $(Format-Quoted $Script) -PathType Leaf)) { [Console]::Error.WriteLine('sb-run: no script at ' + $(Format-Quoted $Script)); exit 1 }
`$sbRunParseErrors = `$null; `$null = [Management.Automation.Language.Parser]::ParseFile($(Format-Quoted $Script), [ref]`$null, [ref]`$sbRunParseErrors)
if (`$sbRunParseErrors) {
  [Console]::Error.WriteLine('sb-run: the script has syntax errors: ' + $(Format-Quoted $Script))
  foreach (`$e in `$sbRunParseErrors) { [Console]::Error.WriteLine("  line `$(`$e.Extent.StartLineNumber): `$(`$e.Message)") }
  exit 1
}
Remove-Variable sbRunParseErrors
`$global:LASTEXITCODE = 0
& $(Format-Quoted $Script)
exit `$LASTEXITCODE
"@ | Set-Content -LiteralPath $inner -Encoding UTF8
# The runner stops the script at $TimeoutMin min itself, so that holds even when sb-run isn't waiting any more. It
# stops only the processes it started (cmd and the script's PowerShell, by pid), never a program the script started.
# Task Scheduler's own limit, 2 min later, is a backstop. The exit file is written under another name first, so it's
# never seen half written: a number, or "timeout".
@"
`$code = '1'; `$out = `$null; `$p = `$null
`$deadline = (Get-Date).AddMinutes($TimeoutMin)
try {
  `$out = New-Object IO.FileStream($(Format-Quoted $log), [IO.FileMode]::Create, [IO.FileAccess]::Write, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
  `$si = New-Object Diagnostics.ProcessStartInfo 'cmd.exe', ('/d /c powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + $(Format-Quoted $inner) + '" 2>&1')
  `$si.UseShellExecute = `$false; `$si.RedirectStandardOutput = `$true
  `$p = [Diagnostics.Process]::Start(`$si)
  `$copy = `$p.StandardOutput.BaseStream.CopyToAsync(`$out)
  `$ms = [int][Math]::Max(0, [Math]::Min([int]::MaxValue, (`$deadline - (Get-Date)).TotalMilliseconds))
  if (`$p.WaitForExit(`$ms)) { `$code = "`$(`$p.ExitCode)" }
  else {
    `$code = 'timeout'
    foreach (`$k in @(Get-CimInstance Win32_Process -Filter "ParentProcessId=`$(`$p.Id) AND Name='powershell.exe'")) { Stop-Process -Id `$k.ProcessId -Force -ErrorAction SilentlyContinue }
    Stop-Process -Id `$p.Id -Force -ErrorAction SilentlyContinue
  }
  # a program the script started can hold the pipe open: give the output a moment, then close the log anyway
  `$null = `$copy.Wait(3000)
} catch {
  try { `$b = [Text.Encoding]::UTF8.GetBytes("sb-run runner: `$(`$_.Exception.Message)``r``n"); `$out.Write(`$b, 0, `$b.Length) } catch { }
} finally {
  if (`$out) { try { `$out.Flush(); `$out.Dispose() } catch { } }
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
$s = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes ($TimeoutMin + 2)) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
try {
  Register-ScheduledTask -TaskName $name -Action $a -Principal $p -Settings $s | Out-Null
  $started = Get-Date
  Start-ScheduledTask -TaskName $name
  $deadline = $started.AddMinutes($TimeoutMin + 3)
  $end = [pscustomobject]@{ Result = $null; Ended = $false }
  do { Start-Sleep 2; $end = Get-TaskEnd } until ($end.Ended -or (Test-Path $done) -or (Get-Date) -ge $deadline)
  # the exit file comes just before the task ends: give it a moment, so its own result can be read
  if (Test-Path $done) { for ($i = 0; $i -lt 10 -and -not $end.Ended; $i++) { Start-Sleep -Milliseconds 500; $end = Get-TaskEnd } }
  if (-not (Test-Path $done)) { $left = Stop-Leftover }
  if (Test-Path $log) { Get-Content $log -Encoding UTF8 }
  "sb-run task: last result $(Format-Result $end.Result)"
  $code = if (Test-Path $done) { Get-Content $done | Select-Object -First 1 }
  if ($code -and $code -ne 'timeout') { "sb-run exit: $code" }
  elseif (-not $code -and $end.Ended -and -not ($end.Result -eq $stopped -and (Get-Date) -ge $started.AddMinutes($TimeoutMin))) {
    "sb-run: the task ended without an exit file after $([int]((Get-Date) - $started).TotalSeconds) s (last result $(Format-Result $end.Result))$(if ($left) { "; stopped the script's process it left behind ($left)" })"
  } else { "sb-run: timed out after $TimeoutMin min" }
} finally {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
  Remove-Item $log, $done, "$done.tmp", $runner, $inner -ErrorAction SilentlyContinue
}
