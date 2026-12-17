# Runs a PowerShell script in Josh's logged-on desktop session (needed for Studio Pro windows and UI Automation),
# from an SSH session, which has no desktop. Waits for it, prints its output, removes the task. Made by the
# studio-box autonomous session, 2026-12-11.
#   powershell -File sb-run.ps1 -Script <path.ps1> [-TimeoutMin 60]
# The last line says how it went:
#   sb-run exit: <code>                              the script ended (1 when an error stopped it, -1 or 1 when its
#                                                    process was killed)
#   sb-run: the task ended without an exit file ...  the task's own process was killed; reported at once
#   sb-run: timed out after <n> min
# SPB-149 (2026-12-17): the script's output is sent to the log by cmd, not by PowerShell's *>&1. With *>&1, a script
# with ErrorActionPreference Stop was ended by the first native command that wrote to stderr, and no exit file was
# written. The exit file is now written from a finally, and the task's own last result is printed.
param([Parameter(Mandatory)][string]$Script, [int]$TimeoutMin = 60)
$ErrorActionPreference = 'Stop'
$name = "sb-run-" + [guid]::NewGuid().ToString('N').Substring(0, 8)
$log = Join-Path $env:TEMP "$name.log"
$done = Join-Path $env:TEMP "$name.done"
$runner = Join-Path $env:TEMP "$name.task.ps1"     # what the task runs: starts the one below with its output to the log, then writes the exit file
$inner = Join-Path $env:TEMP "$name.script.ps1"    # runs the script
function Format-Quoted([string]$s) { "'" + $s.Replace("'", "''") + "'" }

# The script isn't run inside a try: that would turn errors it carries on after into ones that stop it.
@"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding `$false
`$global:LASTEXITCODE = 0
& $(Format-Quoted $Script)
exit `$LASTEXITCODE
"@ | Set-Content -LiteralPath $inner -Encoding UTF8
# The exit file is written under another name first, so it's never seen half written.
@"
`$code = 1
try {
  `$env:SB_INNER = $(Format-Quoted $inner); `$env:SB_LOG = $(Format-Quoted $log)
  cmd.exe /d /c 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SB_INNER%" > "%SB_LOG%" 2>&1'
  `$code = `$LASTEXITCODE
} finally {
  [IO.File]::WriteAllText($(Format-Quoted "$done.tmp"), "`$code")
  [IO.File]::Move($(Format-Quoted "$done.tmp"), $(Format-Quoted $done))
}
exit `$code
"@ | Set-Content -LiteralPath $runner -Encoding UTF8

# Task Scheduler's results that aren't an exit code
$notRunYet = 0x41303; $running = 0x41301; $stopped = 0x41306
function Format-Result($r) {
  $hex = '0x{0:X}' -f [long]$r
  switch ([long]$r) { $notRunYet { "$hex, hasn't run" } $running { "$hex, still running" } $stopped { "$hex, stopped by Task Scheduler" } default { "$hex ($r)" } }
}
# Ended means it started and is no longer running. Just after the start a task can still read Ready or Queued with
# "hasn't run" as its result, and that isn't ended.
function Get-TaskEnd {
  $state = "$((Get-ScheduledTask -TaskName $name).State)"
  $result = (Get-ScheduledTaskInfo -TaskName $name).LastTaskResult
  [pscustomobject]@{ Result = $result; Ended = $state -notin 'Running', 'Queued' -and $result -notin $notRunYet, $running }
}

# The script runs in a process of its own, which can outlive the task's. Stops this run's own processes only (their
# command lines hold its name), never a program the script started, such as Studio Pro.
function Stop-Leftover {
  $mine = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like "*\$name.*.ps1*" })
  foreach ($m in $mine) { Stop-Process -Id $m.ProcessId -Force -ErrorAction SilentlyContinue }
  if ($mine) { Start-Sleep 1; "pid $($mine.ProcessId -join ', ')" }
}

$a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runner`""
$p = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$s = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes $TimeoutMin) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
try {
  Register-ScheduledTask -TaskName $name -Action $a -Principal $p -Settings $s | Out-Null
  $started = Get-Date
  Start-ScheduledTask -TaskName $name
  $deadline = $started.AddMinutes($TimeoutMin + 1)
  do { Start-Sleep 2; $end = Get-TaskEnd } until ($end.Ended -or (Test-Path $done) -or (Get-Date) -ge $deadline)
  # the exit file comes just before the task ends: give it a moment, so its own result can be read
  if (Test-Path $done) { for ($i = 0; $i -lt 10 -and -not $end.Ended; $i++) { Start-Sleep -Milliseconds 500; $end = Get-TaskEnd } }
  if (-not (Test-Path $done)) { $left = Stop-Leftover }
  if (Test-Path $log) { Get-Content $log -Encoding UTF8 }
  "sb-run task: last result $(Format-Result $end.Result)"
  if (Test-Path $done) { $code = (Get-Content $done | Select-Object -First 1); "sb-run exit: $code" }
  elseif ($end.Ended -and -not ($end.Result -eq $stopped -and (Get-Date) -ge $started.AddMinutes($TimeoutMin))) {
    "sb-run: the task ended without an exit file after $([int]((Get-Date) - $started).TotalSeconds) s (last result $(Format-Result $end.Result))$(if ($left) { "; stopped the script's process it left behind ($left)" })"
  } else { "sb-run: timed out after $TimeoutMin min" }
} finally {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
  Remove-Item $log, $done, "$done.tmp", $runner, $inner -ErrorAction SilentlyContinue
}
