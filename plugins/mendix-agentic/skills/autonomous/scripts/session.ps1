# Runs one unattended session (kickoff.ps1 -Print) and returns when its process exits, not when its output closes (SPB-113).
# The session's output goes straight into the log file, so nothing it leaves running can hold a pipe this script waits
# on. While it runs, the processes it starts are tracked every -PollSeconds, by parent, so a leftover is still found
# after the shell that started it has gone. A process started and orphaned between two looks (its starter came and went
# in under -PollSeconds) isn't seen; it can't hold the run up, since nothing here waits on a pipe. When the session
# exits, what it started gets -GraceSeconds to end by itself; whatever is still running then is stopped and named, one
# line each, which run.mjs records in the phase:
#   left running, stopped: <pid> <name> <command line>
#   left running, not stopped: <pid> <name> <command line> (<why>)
# Kept, with everything they started: Studio Pro and the review page server (serve.mjs), which the run needs after the
# phase, and hooks: this plugin's own and any in a .claude\...\hooks folder (an async hook such as the backup push can
# still be running as the session exits; stopping git mid-commit would leave the workspace's index locked). A hook seen
# only through a detached child started between two looks isn't recognised.
# Usage: powershell -File session.ps1 -Exe <path> -Arguments <arg>... -Log <file> [-WorkDir <dir>] [-PollSeconds 2]
#        [-GraceSeconds 3]
# The exit code is the session's.
param([Parameter(Mandatory)][string]$Exe, [string[]]$Arguments = @(), [Parameter(Mandatory)][string]$Log,
  [string]$WorkDir = (Get-Location).Path, [double]$PollSeconds = 2, [double]$GraceSeconds = 3)
$ErrorActionPreference = 'Stop'
# the lines below go to run.mjs, which reads them as UTF-8 (a command line can hold any character)
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$pluginRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path.TrimEnd('\')

# one Windows command line from an argument list, quoted as the C runtime splits it again (CommandLineToArgvW rules)
function Quote([string]$a) {
  if ($a -ne '' -and $a -notmatch '[\s"]') { return $a }
  $out = '"'; $slashes = 0
  foreach ($c in $a.ToCharArray()) {
    if ($c -eq '\') { $slashes++; continue }
    if ($c -eq '"') { $out += '\' * ($slashes * 2 + 1) + '"' } else { $out += '\' * $slashes + $c }
    $slashes = 0
  }
  return $out + '\' * ($slashes * 2) + '"'
}

# every process now; $null when the look fails (a WMI hiccup), which skips that look rather than ending this script while
# the session carries on untracked
function Snapshot {
  try { @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, CreationDate, Name, CommandLine -ErrorAction Stop) }
  catch { $null }
}
# adds to $tracked every process whose parent is tracked and that started after it. A process id can be reused once its
# process ends: a child older than its tracked parent, or whose parent's id now belongs to a newer process, isn't ours
function Track($procs) {
  $now = @{}; foreach ($p in $procs) { $now[[int]$p.ProcessId] = $p }
  do {
    $grew = $false
    foreach ($p in $procs) {
      if ($tracked.ContainsKey([int]$p.ProcessId)) { continue }
      $parent = $tracked[[int]$p.ParentProcessId]
      if (-not $parent -or $p.CreationDate -lt $parent.CreationDate) { continue }
      $live = $now[[int]$p.ParentProcessId]
      if ($live -and $live.CreationDate -ne $parent.CreationDate) { continue }
      $tracked[[int]$p.ProcessId] = $p; $grew = $true
    }
  } while ($grew)
}
# the tracked processes still running (same id, same start time), oldest first, leaving out the session itself
function Leftovers($procs) {
  $byId = @{}; foreach ($p in $procs) { $byId[[int]$p.ProcessId] = $p }
  @($tracked.Values | Where-Object {
    $_.ProcessId -ne $proc.Id -and $byId[[int]$_.ProcessId] -and $byId[[int]$_.ProcessId].CreationDate -eq $_.CreationDate
  } | Sort-Object CreationDate)
}
# why a tracked process is kept, or $null to stop it; a kept process's descendants are kept silently ('')
function KeepReason($p) {
  $cmd = "$($p.CommandLine)".Replace('/', '\')
  if ($p.Name -eq 'studiopro.exe') { return 'Studio Pro' }
  if ($p.Name -eq 'node.exe' -and $cmd -match '(^|[\\/\s"])serve\.mjs("|\s|$)') { return 'the review page server' }
  if ($cmd.IndexOf("$pluginRoot\hooks\", [StringComparison]::OrdinalIgnoreCase) -ge 0 -or $cmd -match 'suite-release\.mjs') {
    return "the suite's hook"
  }
  # Josh's and a project's own hooks (~\.claude\hooks, <workspace>\.claude\hooks) and other plugins' hooks: an async or
  # detaching one (archiving sessions as the session ends) is cut off the same way
  if ($cmd -match '\\\.claude\\(.+\\)?hooks\\[^\\"]+\.(mjs|cjs|js|ps1|sh|py|cmd|bat)\b') { return 'a Claude Code hook' }
  return $null
}
# marks in $keep each tracked process that is kept, with its reason, and the descendants of a kept one with ''
function UpdateKeep {
  foreach ($p in ($tracked.Values | Sort-Object CreationDate)) {
    if ($keep.ContainsKey([int]$p.ProcessId)) { continue }
    if ($keep.ContainsKey([int]$p.ParentProcessId)) { $keep[[int]$p.ProcessId] = ''; continue }
    $why = KeepReason $p
    if ($why) { $keep[[int]$p.ProcessId] = $why }
  }
}

# the session writes the log itself (Start-Process opens the file and hands it over as its output); stderr stays this
# script's own
$start = @{ FilePath = $Exe; WorkingDirectory = $WorkDir; NoNewWindow = $true; PassThru = $true; RedirectStandardOutput = $Log }
if ($Arguments.Count) { $start.ArgumentList = ($Arguments | ForEach-Object { Quote $_ }) -join ' ' }
$proc = Start-Process @start
$null = $proc.Handle  # keeps the exit code readable after the process is gone

$tracked = @{}
$self = try { Get-CimInstance Win32_Process -Filter "ProcessId = $($proc.Id)" -ErrorAction Stop } catch { $null }
if ($self) { $tracked[[int]$proc.Id] = $self }
while (-not $proc.HasExited) {
  $s = Snapshot; if ($s) { Track $s }
  [void]$proc.WaitForExit([int]($PollSeconds * 1000))
}
$code = $proc.ExitCode

# what the session started gets the grace period to end by itself (what is kept isn't waited for)
$keep = @{}; $named = @{}
$deadline = (Get-Date).AddSeconds($GraceSeconds)
do {
  $s = Snapshot
  if ($s) {
    Track $s; UpdateKeep
    if (-not @(Leftovers $s | Where-Object { -not $keep.ContainsKey([int]$_.ProcessId) }).Count) { break }
  }
  Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $deadline)

# then stop what's left; a second look catches anything a leftover started as it was being stopped
for ($pass = 0; $pass -lt 3; $pass++) {
  $s = Snapshot; if (-not $s) { Start-Sleep -Milliseconds 500; continue }
  Track $s; UpdateKeep
  $todo = @(Leftovers $s | Where-Object { -not $named.ContainsKey([int]$_.ProcessId) })
  if (-not $todo.Count) { break }
  foreach ($p in $todo) {
    $named[[int]$p.ProcessId] = $true
    $cmd = ("$($p.CommandLine)" -replace '\s+', ' ').Trim()
    if ($cmd.Length -gt 200) { $cmd = $cmd.Substring(0, 200) + '...' }
    if ($keep.ContainsKey([int]$p.ProcessId)) {
      if ($keep[[int]$p.ProcessId]) { "left running, not stopped: $($p.ProcessId) $($p.Name) $cmd ($($keep[[int]$p.ProcessId]) is kept)" }
      continue
    }
    try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop; "left running, stopped: $($p.ProcessId) $($p.Name) $cmd" }
    catch {
      # it may have ended on its own as its parent was stopped
      if (Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue) { "left running, not stopped: $($p.ProcessId) $($p.Name) $cmd ($($_.Exception.Message))" }
      else { "left running, stopped: $($p.ProcessId) $($p.Name) $cmd" }
    }
  }
}
exit $code
