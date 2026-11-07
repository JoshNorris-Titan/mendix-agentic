# The machine-wide input lock shared with studio-agentic (studio-agentic SAG-041; its decision
# planning/decisions/2026-11-06-mouse-and-keyboard.md, rule 4). Only one agent may drive the mouse and keyboard on this
# machine at a time, across suites: the lock is the named mutex Global\agentic-input, the same one studio-agentic's AI
# Studio driver takes. Below the marker line this file is studio-agentic's plugins/studio-agentic/scripts/input-lock.ps1
# with only the default -Suite changed (keep the two the same), plus Assert-UiInputLock at the end for this suite's
# one-shot UI scripts. Dot-source it; it defines functions only and takes nothing on load.
#
# Assert-UiInputLock  what Assert-Front (ui.ps1, run-app-ui.ps1) calls before any foreground switch, key or click: takes
#                     the lock the first time (WaitOne(0): now or a refusal, never a wait), holds it until the script's
#                     process exits, and checks this thread really holds it. Throws "refused: ..." when another agent
#                     holds it, so the script stops before touching the screen.
# Enter-InputLock / Exit-InputLock / Test-InputLock / Assert-InputLock / Get-InputLockRecord   as in studio-agentic.
#
# A finished or dead owner frees the mutex: when the owning process exits holding it (this suite's scripts do; they
# hold it for their whole run), Windows marks it abandoned and the next taker gets it with Abandoned = $true.
# %ProgramData%\agentic-input\input.lock is an information record only, never read to decide anything.

# ---- copied from studio-agentic input-lock.ps1 ----
$script:InputLockName       = 'Global\agentic-input'
$script:InputLockRecordPath = Join-Path $env:ProgramData 'agentic-input\input.lock'

# A second thread's view of the mutex: 'taken', 'free' or 'abandoned'. WaitOne(0) on the owning thread also succeeds on
# a FREE mutex, so ownership is confirmed only when another thread finds it taken.
function Get-InputLockOtherThreadView([System.Threading.Mutex]$Mutex) {
  $ps = [powershell]::Create()
  try {
    @($ps.AddScript('param($m) try { if ($m.WaitOne(0)) { $m.ReleaseMutex(); "free" } else { "taken" } } catch [System.Threading.AbandonedMutexException] { $m.ReleaseMutex(); "abandoned" }').AddArgument($Mutex).Invoke())[0]
  } finally { $ps.Dispose() }
}

function Test-InputLock {
  [CmdletBinding()] param($Lock)
  $why = New-Object System.Collections.Generic.List[string]
  try {
    if ($null -eq $Lock) { $why.Add('no input lock object (call Enter-InputLock first)') }
    else {
      $m = if ($Lock.PSObject.Properties['Mutex']) { $Lock.Mutex } else { $null }
      if ($m -isnot [System.Threading.Mutex] -or $Lock.Held -ne $true) { $why.Add('the input lock is not held') }
      else {
        $own = $false; $abandoned = $false
        try { $own = $m.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $own = $true; $abandoned = $true }
        catch { $own = $false }
        if ($own) { $m.ReleaseMutex() }   # undo the count WaitOne just added
        $other = if ($own -and -not $abandoned) { Get-InputLockOtherThreadView $m } else { 'unknown' }
        if (-not $own) { $why.Add('the input lock is held by another process or thread') }
        elseif ($abandoned) { $why.Add('the input lock was abandoned, so this lock object did not hold it') }
        elseif ($other -ne 'taken') { $why.Add("this lock object does not hold the mutex (another thread found it $other)") }
        if ($Lock.ExpiresUtc -isnot [DateTime] -or $Lock.ExpiresUtc -le [DateTime]::UtcNow) {
          $why.Add('the job time limit on the input lock has passed') }
      }
    }
  } catch { $why.Add("the input lock could not be checked: $($_.Exception.Message)") }
  [pscustomobject]@{ held = ($why.Count -eq 0); reasons = @($why) }
}

function Assert-InputLock {
  [CmdletBinding()] param($Lock)
  $t = Test-InputLock $Lock
  if (-not $t.held) { throw "refused: this process does not hold the machine-wide input lock ($($t.reasons -join '; '))" }
}

function Enter-InputLock {
  [CmdletBinding()]
  param([string]$Name = $script:InputLockName, [string]$RecordPath = $script:InputLockRecordPath,
        [string]$Suite = 'mendix-agentic', [string]$Ticket = '', [string]$Purpose = '', [int]$MaxSeconds = 600)
  if (-not $Name) { throw 'no lock name' }   # an unnamed mutex would lock nothing
  if ($MaxSeconds -le 0) { throw 'MaxSeconds must be positive' }
  $slot = "agentic-input-held:$Name"
  if ([AppDomain]::CurrentDomain.GetData($slot)) { throw "input lock is already held by this process: $Name" }
  $m = New-Object System.Threading.Mutex($false, $Name)
  $abandoned = $false
  try { $got = $m.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $got = $true; $abandoned = $true }
  if (-not $got) { $m.Dispose(); throw "input lock is held: $Name" }
  [AppDomain]::CurrentDomain.SetData($slot, $true)
  $now = [DateTime]::UtcNow
  $lock = [pscustomobject][ordered]@{ Name = $Name; Mutex = $m; Held = $true; Abandoned = $abandoned; Pid = $PID
                                      StartUtc = $now; ExpiresUtc = $now.AddSeconds($MaxSeconds); RecordPath = $RecordPath
                                      RecordError = $null }
  if ($RecordPath) {
    try {
      $dir = Split-Path $RecordPath -Parent; if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force $dir | Out-Null }
      $info = [ordered]@{ note = 'information only; the lock is the mutex'; mutex = $Name; pid = $PID
                          processStartUtc = (Get-Process -Id $PID).StartTime.ToUniversalTime().ToString('o')
                          suite = $Suite; ticket = $Ticket; purpose = $Purpose; startUtc = $now.ToString('o')
                          expiresUtc = $lock.ExpiresUtc.ToString('o'); tookAbandoned = $abandoned }
      [IO.File]::WriteAllText($RecordPath, ($info | ConvertTo-Json))
    } catch { $lock.RecordError = $_.Exception.Message }
  }
  $lock
}

function Exit-InputLock {
  [CmdletBinding()] param($Lock)
  if ($null -eq $Lock -or $Lock.Held -ne $true) { return }
  # prove we own it before touching the record: re-entering a mutex this thread owns succeeds without an abandon
  $own = $false; $abandoned = $false
  try { $own = $Lock.Mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $own = $true; $abandoned = $true }
  if ($own) { $Lock.Mutex.ReleaseMutex() }
  $other = if ($own -and -not $abandoned) { Get-InputLockOtherThreadView $Lock.Mutex } else { 'unknown' }
  if (-not $own -or $abandoned -or $other -ne 'taken') { throw "not our lock: $($Lock.Name)" }
  if ($Lock.RecordPath) { Remove-Item -LiteralPath $Lock.RecordPath -Force -ErrorAction SilentlyContinue }
  try { $Lock.Mutex.ReleaseMutex() } catch [System.ApplicationException] { throw "not our lock: $($Lock.Name)" }
  $Lock.Held = $false
  [AppDomain]::CurrentDomain.SetData("agentic-input-held:$($Lock.Name)", $null)
  $Lock.Mutex.Dispose()
}

function Get-InputLockRecord([string]$RecordPath = $script:InputLockRecordPath) {
  try { Get-Content -LiteralPath $RecordPath -Raw -ErrorAction Stop | ConvertFrom-Json } catch { $null }
}

# ---- end of the copy ----

# The lock for this suite's one-shot UI scripts: taken on the first Assert-Front, held until the process exits. The job
# limit is long (2 h) so a slow Studio Pro step isn't cut off here; the scripts' own timeouts end them.
function Assert-UiInputLock {
  if (-not $global:AgenticUiInputLock -or $global:AgenticUiInputLock.Held -ne $true) {
    $global:AgenticUiInputLock = $null
    try { $global:AgenticUiInputLock = Enter-InputLock -Suite 'mendix-agentic' -Purpose 'Studio Pro UI script' -MaxSeconds 7200 }
    catch { throw "refused: another agent is using the mouse and keyboard on this machine (input lock $script:InputLockName); not acting. $($_.Exception.Message)" }
  }
  Assert-InputLock $global:AgenticUiInputLock
}
