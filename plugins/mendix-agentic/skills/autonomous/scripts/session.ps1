# Runs one unattended session (kickoff.ps1 -Print) and returns when its process exits, not when its output closes (SPB-113).
# The session's output goes straight into the log file, so nothing it leaves running can hold a pipe this script waits
# on. While it runs, the processes it starts are tracked every -PollSeconds, by parent, so a leftover is still found
# after the shell that started it has gone. A process started and orphaned between two looks (its starter came and went
# in under -PollSeconds) isn't seen; it can't hold the run up, since nothing here waits on a pipe. When the session
# exits, whatever it started and left running is stopped and named, one line each, which run.mjs records in the phase:
#   left running, stopped: <pid> <name> <command line>
#   left running, not stopped: <pid> <name> <command line> (<why>)
# Studio Pro and the review page server (serve.mjs), with everything they started, are never stopped: the run needs both
# after the phase.
# Usage: powershell -File session.ps1 -Exe <path> -Arguments <arg>... -Log <file> [-WorkDir <dir>] [-PollSeconds 2]
# The exit code is the session's.
param([Parameter(Mandatory)][string]$Exe, [string[]]$Arguments = @(), [Parameter(Mandatory)][string]$Log,
  [string]$WorkDir = (Get-Location).Path, [double]$PollSeconds = 2)
$ErrorActionPreference = 'Stop'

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

function Snapshot { @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, CreationDate, Name, CommandLine) }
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

# the session writes the log itself (Start-Process opens the file and hands it over as its output); stderr stays this
# script's own
$start = @{ FilePath = $Exe; WorkingDirectory = $WorkDir; NoNewWindow = $true; PassThru = $true; RedirectStandardOutput = $Log }
if ($Arguments.Count) { $start.ArgumentList = ($Arguments | ForEach-Object { Quote $_ }) -join ' ' }
$proc = Start-Process @start
$null = $proc.Handle  # keeps the exit code readable after the process is gone

$tracked = @{}
$self = Get-CimInstance Win32_Process -Filter "ProcessId = $($proc.Id)"
if ($self) { $tracked[[int]$proc.Id] = $self }
while (-not $proc.HasExited) {
  Track (Snapshot)
  [void]$proc.WaitForExit([int]($PollSeconds * 1000))
}
$alive = Snapshot
Track $alive
$code = $proc.ExitCode

# what's still running from the tracked set: the same process id and the same start time
$byId = @{}; foreach ($p in $alive) { $byId[[int]$p.ProcessId] = $p }
$left = @($tracked.Values | Where-Object {
  $_.ProcessId -ne $proc.Id -and $byId[[int]$_.ProcessId] -and $byId[[int]$_.ProcessId].CreationDate -eq $_.CreationDate
} | Sort-Object CreationDate)
# Studio Pro (a session may reopen it, run.md) and the review page server are kept, with everything they started
$keep = @{}
foreach ($p in ($tracked.Values | Sort-Object CreationDate)) {
  if ($keep.ContainsKey([int]$p.ParentProcessId)) { $keep[[int]$p.ProcessId] = $null }
  elseif ($p.Name -eq 'studiopro.exe') { $keep[[int]$p.ProcessId] = 'Studio Pro' }
  elseif ("$($p.CommandLine)" -match 'serve\.mjs') { $keep[[int]$p.ProcessId] = 'the review page server' }
}
foreach ($p in $left) {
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
exit $code
