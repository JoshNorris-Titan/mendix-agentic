# Waits until an app's .mpr.lock is rewritten after a launch and names a live Studio Pro (open-app.ps1; SPB-226).
# Dot-source it. A lock left from an earlier session doesn't count, only one written at or after the launch (less 2 s).
# SPB-226: Studio Pro 11.17.0 on studio-box-2 took about 6 minutes from start to the app open (log.txt: started
# 08:59:22, "has started" 09:04:50, project opened 09:05:30), past the old fixed 5-minute wait, so the wait is a setting.
$script:LockWaitDefaultMinutes = 10
# the most -LockWaitMinutes takes: 15, as the suite's launch.lockWaitMinutes, since the port guard open-app.ps1 starts
# (launch-core.ps1 $script:PortGuardSeconds) is sized for that (review round 2 of SPB-226; round 1: a huge value passed a
# "more than 0" check, then AddMinutes threw after Studio Pro had started)
$script:LockWaitMaxMinutes = 15
# how long no Studio Pro started by this launch may be seen running before the wait gives up early: one that crashed
# shouldn't cost the whole wait, but the started process can hand over to another, so a short gap is allowed.
# Known limit: a handover whose gap is longer than this reads as a crash, the launch fails (open-app.ps1 removes the
# token file) while the new Studio Pro may still open the app; close it and open again.
$script:LockWaitGoneGraceSeconds = 30
# after the lock, open-app.ps1 waits up to this long for MCP; the "Sign In Later" click is tried until both waits end
$script:McpWaitMinutes = 4

# Why a lock wait can't be used, as one line, or $null when it can: a number of minutes above 0, at most 15. Text that
# isn't a number is refused the same way (review round 2 of SPB-226).
function Get-LockWaitProblem($Minutes) {
  $m = if ($Minutes -is [string]) { $d = 0.0; if ([double]::TryParse($Minutes.Trim(), [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$d)) { $d } else { $null } } else { $Minutes -as [double] }
  if ($null -eq $m -or [double]::IsNaN($m) -or [double]::IsInfinity($m) -or $m -le 0 -or $m -gt $script:LockWaitMaxMinutes) {
    return "-LockWaitMinutes must be a number of minutes more than 0 and at most $($script:LockWaitMaxMinutes); got $Minutes"
  }
  $null
}

# Until when the "Sign In Later" click is tried: the whole lock wait and the MCP wait after it (review of SPB-226).
function Get-SignInDeadline([datetime]$Launched, [double]$LockWaitMinutes) { $Launched.AddMinutes($LockWaitMinutes + $script:McpWaitMinutes) }

# The ids of the Studio Pros this launch started: of this version (its install folder in the path) and not running before.
# -Processes is the process list (Get-Process studiopro), given so a test can hand in its own.
function Get-LaunchStudioPros([string]$Version, [int[]]$Before, $Processes) {
  @(@($Processes) | Where-Object { $_ -and "$($_.Path)" -like "*\$Version\*" -and @($Before) -notcontains $_.Id } | ForEach-Object { [int]$_.Id })
}

# Waits for the fresh lock. Returns @{ owner; seconds; gone }: owner is $null when the wait ran out, or ended early (gone)
# because -Alive found no Studio Pro of this launch for -GoneGraceSeconds in a row; seconds is how long after -Launched it ended.
#   -Holder    scriptblock given the .mpr path, returning the owning process or $null (open-app.ps1: Get-LockHolder)
#   -Alive     scriptblock returning the ids of the Studio Pros this launch started that still run; none given: never early
#   -OnPoll    scriptblock run before each look (open-app.ps1: the "Sign In Later" click); its output is dropped
function Wait-FreshLock {
  param([Parameter(Mandatory)][string]$Mpr, [Parameter(Mandatory)][datetime]$Launched, [double]$Minutes = $script:LockWaitDefaultMinutes,
    [double]$PollSeconds = 3, [Parameter(Mandatory)][scriptblock]$Holder, [scriptblock]$Alive, [scriptblock]$OnPoll,
    [double]$GoneGraceSeconds = $script:LockWaitGoneGraceSeconds)
  $bad = Get-LockWaitProblem $Minutes; if ($bad) { throw $bad }
  $lock = "$Mpr.lock"
  $deadline = $Launched.AddMinutes($Minutes); $owner = $null; $goneSince = $null; $gone = $false
  do {
    Start-Sleep -Milliseconds ([int]([math]::Max(0, $PollSeconds) * 1000))
    if ($OnPoll) { $null = & $OnPoll }
    $item = Get-Item -LiteralPath $lock -Force -ErrorAction SilentlyContinue
    if ($item -and $item.LastWriteTime -ge $Launched.AddSeconds(-2)) { $owner = & $Holder $Mpr }
    if (-not $owner -and $Alive) {
      if (@(& $Alive).Count) { $goneSince = $null }
      elseif (-not $goneSince) { $goneSince = Get-Date }
      elseif (((Get-Date) - $goneSince).TotalSeconds -ge $GoneGraceSeconds) { $gone = $true }
    }
  } until ($owner -or $gone -or (Get-Date) -gt $deadline)
  @{ owner = $owner; seconds = [int]((Get-Date) - $Launched).TotalSeconds; gone = $gone }
}

# The wait open-app.ps1 makes, with its failure as one line: @{ owner; seconds; message } (message only when no owner).
#   -Processes  scriptblock returning the studiopro process list (Get-Process studiopro), so a test can hand in its own
function Wait-AppLock {
  param([Parameter(Mandatory)][string]$App, [Parameter(Mandatory)][string]$Mpr, [Parameter(Mandatory)][string]$Version,
    [Parameter(Mandatory)][datetime]$Launched, [double]$Minutes = $script:LockWaitDefaultMinutes, [int[]]$Before = @(),
    [Parameter(Mandatory)][scriptblock]$Holder, [scriptblock]$OnPoll, [double]$PollSeconds = 3,
    [scriptblock]$Processes = { Get-Process studiopro -ErrorAction SilentlyContinue }, [double]$GoneGraceSeconds = $script:LockWaitGoneGraceSeconds)
  $alive = { Get-LaunchStudioPros $Version $Before (& $Processes) }.GetNewClosure()
  $w = Wait-FreshLock -Mpr $Mpr -Launched $Launched -Minutes $Minutes -PollSeconds $PollSeconds -Holder $Holder -Alive $alive -OnPoll $OnPoll -GoneGraceSeconds $GoneGraceSeconds
  $r = @{ owner = $w.owner; seconds = $w.seconds; message = $null }
  if (-not $w.owner) {
    $mine = @(Get-LaunchStudioPros $Version $Before (& $Processes))
    $still = if ($mine.Count) { "Studio Pro $Version pid $($mine -join ', ') started by this launch is still running (close it, or open again with a longer -LockWaitMinutes)" }
      else { "no Studio Pro $Version started by this launch is running" }
    $r.message = if ($w.gone) { "Studio Pro $Version stopped after $($w.seconds) s, before $App's .mpr.lock named it: $still (it crashed or was closed; see its log)" }
      else { "Timed out after $($w.seconds) s (-LockWaitMinutes $Minutes): $App's .mpr.lock wasn't rewritten by a running Studio Pro after the launch; $still" }
  }
  $r
}
