# Runs one unattended session (kickoff.ps1 -Print) and returns when its process exits, not when its output closes (SPB-113).
# The session's output goes straight into the log file, so nothing it leaves running can hold a pipe this script waits
# on. A session that has written its result but stays alive (claude -p waits on a background command the session
# started, up to its 10-minute background limit) is ended -ResultGraceSeconds after its result, unless a new turn has
# started in the log since; it then counts by that result (exit 0 unless the result is an error), and this prints
#   session ended by the run: <seconds> s after its result
# (SPB-163). Stopping it skips its SessionEnd hooks (the suite has none). What the session starts is found two ways: the session is put in a job object of its own as it starts, so
# every process started under it is in that job however briefly its starter lived (the Bash tool's background shell
# comes and goes in under a second); and every -PollSeconds the processes it starts are tracked by parent, which still
# works if the job can't be made. When the session exits, what it started gets -GraceSeconds to end
# by itself; whatever is still running then is stopped and named, one line each, which run.mjs records in the phase:
#   left running, stopped: <pid> <name> <command line>
#   left running, not stopped: <pid> <name> <command line> (<why>)
# Kept, with everything they started: Studio Pro and the review page server (serve.mjs), which the run needs after the
# phase, git (mid-write it would leave the index locked), and hooks: this plugin's own and any in a .claude\...\hooks folder (an async hook such as the backup push can
# still be running as the session exits; stopping git mid-commit would leave the workspace's index locked). A hook seen
# only through a detached child started between two looks (found through the job alone) isn't recognised.
# Usage: powershell -File session.ps1 -Exe <path> -Arguments <arg>... -Log <file> [-WorkDir <dir>] [-PollSeconds 2]
#        [-GraceSeconds 3] [-ResultGraceSeconds 10]
# The exit code is the session's.
param([Parameter(Mandatory)][string]$Exe, [string[]]$Arguments = @(), [Parameter(Mandatory)][string]$Log,
  [string]$WorkDir = (Get-Location).Path, [double]$PollSeconds = 2, [double]$GraceSeconds = 3,
  [double]$ResultGraceSeconds = 10)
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
# a job object holding the session and so everything started under it. Only the session goes in, as soon as it starts,
# never this script: this script sits in the job node puts run.mjs's children in, which kills its members when run.mjs
# exits, and a job made inside it would make the session's processes members too, so what is kept (Studio Pro, the
# review page server, a hook mid-commit) would die with run.mjs. The session itself is outside that job (node's job lets
# its members' children leave it), so its job stands alone; it has no kill-on-close, so what is kept outlives it. A
# process the session starts before it is put in the job is still tracked by parent
$job = [IntPtr]::Zero
try {
  Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class MxSessionJob {
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attrs, string name);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool QueryInformationJobObject(IntPtr job, int cls, IntPtr info, int length, IntPtr returned);
  // a new job holding the process, or IntPtr.Zero when it can't be made or the process can't be put in it
  public static IntPtr Hold(IntPtr process) {
    IntPtr job = CreateJobObject(IntPtr.Zero, null);
    if (job == IntPtr.Zero) return job;
    return AssignProcessToJobObject(job, process) ? job : IntPtr.Zero;
  }
  // the ids of the processes in the job now (JobObjectBasicProcessIdList), or null when the query fails
  public static int[] Members(IntPtr job) {
    int room = 8192, size = 8 + room * IntPtr.Size;
    IntPtr buf = Marshal.AllocHGlobal(size);
    try {
      if (!QueryInformationJobObject(job, 3, buf, size, IntPtr.Zero)) return null;
      int count = Marshal.ReadInt32(buf, 4);
      int[] ids = new int[count];
      for (int i = 0; i < count; i++) ids[i] = (int)Marshal.ReadIntPtr(buf, 8 + i * IntPtr.Size).ToInt64();
      return ids;
    } finally { Marshal.FreeHGlobal(buf); }
  }
}
"@
} catch { [Console]::Error.WriteLine("session.ps1: no job object ($($_.Exception.Message)); tracking by parent only") }
# adds to $tracked every process in the job but this script
function TrackJob($procs) {
  if ($job -eq [IntPtr]::Zero) { return }
  $ids = [MxSessionJob]::Members($job); if (-not $ids) { return }
  $inJob = @{}; foreach ($i in $ids) { $inJob[[int]$i] = $true }
  foreach ($p in $procs) {
    $id = [int]$p.ProcessId
    if ($id -ne $PID -and $inJob.ContainsKey($id) -and -not $tracked.ContainsKey($id)) { $tracked[$id] = $p }
  }
}
# reads what the session added to its log since the last look, whole lines only. A result line starts the wait for the
# session to exit; a line of a new turn clears it
function ReadLog {
  try {
    $fs = [IO.File]::Open($Log, 'Open', 'Read', 'ReadWrite, Delete')
    try {
      if ($fs.Length -le $script:logPos) { return }
      $null = $fs.Seek($script:logPos, 'Begin')
      $buf = New-Object byte[] ([int][Math]::Min($fs.Length - $script:logPos, 64MB))
      $n = $fs.Read($buf, 0, $buf.Length)
    } finally { $fs.Dispose() }
  } catch { return }
  if ($n -le 0) { return }
  $end = [Array]::LastIndexOf($buf, [byte]10, $n - 1)
  if ($end -lt 0) { return }
  $script:logPos += $end + 1
  foreach ($line in [Text.Encoding]::UTF8.GetString($buf, 0, $end + 1) -split "`n") {
    if (-not $line.Trim()) { continue }
    # the result's keys come in no fixed order, and a tool's input can hold the same text, so a line that has it is
    # parsed to check it is the result itself
    $m = $null
    if ($line -match '"type":"result"') { try { $m = $line | ConvertFrom-Json } catch { $m = $null } }
    if ($m -and $m.type -eq 'result') {
      $script:resultAt = Get-Date; $script:resultOk = -not $m.is_error
    } elseif ($line -notmatch '"subtype":"(hook_(started|progress|response)|task_[a-z_]+|background_tasks_changed)"') {
      # a new turn writes its init, thinking and assistant lines; hook events and a background task's news (it started,
      # ended or changed) come without one
      $script:resultAt = $null
    }
  }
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
  # git mid-write (a hook's detached commit or push, found through the job after its starter exited) would leave the
  # workspace's index locked; a session's own git commands have ended by the time it does
  if ($p.Name -match '^git(-[a-z0-9-]+)?\.exe$') { return 'a git command' }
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
if ('MxSessionJob' -as [type]) {
  $job = [MxSessionJob]::Hold($proc.Handle)
  if ($job -eq [IntPtr]::Zero) {
    [Console]::Error.WriteLine("session.ps1: no job object (error $([Runtime.InteropServices.Marshal]::GetLastWin32Error())); tracking by parent only")
  }
}

$tracked = @{}; $logPos = 0; $resultAt = $null; $resultOk = $false; $ended = $null
$self = try { Get-CimInstance Win32_Process -Filter "ProcessId = $($proc.Id)" -ErrorAction Stop } catch { $null }
if ($self) { $tracked[[int]$proc.Id] = $self }
while (-not $proc.HasExited) {
  $s = Snapshot; if ($s) { Track $s; TrackJob $s }
  ReadLog
  if ($resultAt -and ((Get-Date) - $resultAt).TotalSeconds -ge $ResultGraceSeconds) {
    # its result is written and no new turn has started: what it still waits on is stopped below with the rest
    $ended = [Math]::Round(((Get-Date) - $resultAt).TotalSeconds)
    try { Stop-Process -Id $proc.Id -Force -ErrorAction Stop } catch {}
    [void]$proc.WaitForExit(5000)
    break
  }
  [void]$proc.WaitForExit([int]($PollSeconds * 1000))
}
if ($null -ne $ended -and -not $proc.HasExited) {
  # it couldn't be stopped: the phase fails rather than move on with the session still writing its log
  "left running, not stopped: $($proc.Id) $(if ($self) { $self.Name } else { 'session' }) (the session itself could not be stopped after its result)"
  $code = 1
} elseif ($null -ne $ended) {
  "session ended by the run: $ended s after its result"
  $code = if ($resultOk) { 0 } else { 1 }
} else { $code = $proc.ExitCode }

# what the session started gets the grace period to end by itself (what is kept isn't waited for)
$keep = @{}; $named = @{}
$deadline = (Get-Date).AddSeconds($GraceSeconds)
do {
  $s = Snapshot
  if ($s) {
    Track $s; TrackJob $s; UpdateKeep
    if (-not @(Leftovers $s | Where-Object { -not $keep.ContainsKey([int]$_.ProcessId) }).Count) { break }
  }
  Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $deadline)

# then stop what's left; a second look catches anything a leftover started as it was being stopped
for ($pass = 0; $pass -lt 3; $pass++) {
  $s = Snapshot; if (-not $s) { Start-Sleep -Milliseconds 500; continue }
  Track $s; TrackJob $s; UpdateKeep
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
    # the console host Windows gives a hidden shell lives as long as what it hosts; it is stopped, but not named
    if ($p.Name -eq 'conhost.exe') { try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop } catch {}; continue }
    try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop; "left running, stopped: $($p.ProcessId) $($p.Name) $cmd" }
    catch {
      # it may have ended on its own as its parent was stopped
      if (Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue) { "left running, not stopped: $($p.ProcessId) $($p.Name) $cmd ($($_.Exception.Message))" }
      else { "left running, stopped: $($p.ProcessId) $($p.Name) $cmd" }
    }
  }
}
exit $code
