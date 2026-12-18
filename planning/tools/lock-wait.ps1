# Waits until an app's .mpr.lock is rewritten after a launch and names a live Studio Pro (open-app.ps1; SPB-226).
# Dot-source it. A lock left from an earlier session doesn't count, only one written at or after $Launched (less 2 s).
#   -Holder    scriptblock given the .mpr path, returning the owning process or $null (open-app.ps1: Get-LockHolder)
#   -OnPoll    scriptblock run before each look (open-app.ps1: the "Sign In Later" click); its output is dropped
# Returns @{ owner; seconds }: owner is $null when the wait ran out; seconds is how long after $Launched it ended.
# SPB-226: Studio Pro 11.17.0 on studio-box-2 took about 6 minutes from start to the app open (log.txt: started
# 08:59:22, "has started" 09:04:50, project opened 09:05:30), past the old fixed 5-minute wait, so the wait is a setting.
$script:LockWaitDefaultMinutes = 10
function Wait-FreshLock {
  param([Parameter(Mandatory)][string]$Mpr, [Parameter(Mandatory)][datetime]$Launched, [double]$Minutes = $script:LockWaitDefaultMinutes,
    [double]$PollSeconds = 3, [Parameter(Mandatory)][scriptblock]$Holder, [scriptblock]$OnPoll)
  $lock = "$Mpr.lock"
  $deadline = $Launched.AddMinutes($Minutes); $owner = $null
  do {
    Start-Sleep -Milliseconds ([int]($PollSeconds * 1000))
    if ($OnPoll) { $null = & $OnPoll }
    $item = Get-Item -LiteralPath $lock -Force -ErrorAction SilentlyContinue
    if ($item -and $item.LastWriteTime -ge $Launched.AddSeconds(-2)) { $owner = & $Holder $Mpr }
  } until ($owner -or (Get-Date) -gt $deadline)
  @{ owner = $owner; seconds = [int]((Get-Date) - $Launched).TotalSeconds }
}
