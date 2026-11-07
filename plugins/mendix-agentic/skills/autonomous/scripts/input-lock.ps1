# The machine-wide input lock shared with studio-agentic (studio-agentic SAG-041; its decision
# planning/decisions/2026-11-06-mouse-and-keyboard.md, rule 4). Only one agent may drive the mouse and keyboard on this
# machine at a time, across suites: the lock is the named mutex Global\agentic-input, the same one studio-agentic's AI
# Studio driver takes. Between the marker lines this file is studio-agentic's plugins/studio-agentic/scripts/input-lock.ps1
# (from its $script:InputLockName line to the end) with only the default -Suite changed; keep the two the same
# (test/input-lock.test.mjs pins the copy by hash). After the copy: Assert-UiInputLock and Exit-UiInputLock for this
# suite's UI scripts. Dot-source it; it defines functions only and takes nothing on load.
#
# Assert-UiInputLock  takes the lock the first time (WaitOne(0): now or a refusal, never a wait) and checks this thread
#                     really holds it. Throws "refused: ..." when another agent holds it, so the script stops before
#                     touching Studio Pro. Called as ui.ps1 / run-app-ui.ps1 load, at the top of open-app.ps1 and
#                     close-app.ps1, and first thing in both Assert-Fronts.
# Exit-UiInputLock    releases it; each script that takes it calls this in a finally around its whole body.
# Enter-InputLock / Exit-InputLock / Test-InputLock / Assert-InputLock / Get-InputLockRecord   as in studio-agentic.
#
# A dead owner frees the mutex: when a script dies holding it, Windows marks it abandoned and the next taker gets it
# with Abandoned = $true. A normal end releases it (Exit-UiInputLock).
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

# What Enter-InputLock recorded for this name in this process: { Mutex; ManagedThreadId; NativeThreadId; ExpiresUtc; Lock }.
function Get-InputLockSlot([string]$Name) { [AppDomain]::CurrentDomain.GetData("agentic-input-held:$Name") }

# $null when $Lock is the object Enter-InputLock made in this process and this is the thread that took it; else why not.
function Get-InputLockSlotProblem($Lock) {
  $slot = Get-InputLockSlot "$($Lock.Name)"
  if ($null -eq $slot) { return 'this process holds no input lock by that name (never taken, or released)' }
  # the very object Enter-InputLock returned: a hand-built one that reuses the slot's mutex is refused too
  if (-not [object]::ReferenceEquals($slot.Lock, $Lock) -or -not [object]::ReferenceEquals($slot.Mutex, $Lock.Mutex)) {
    return 'this lock object was not made by Enter-InputLock' }
  if ($slot.ManagedThreadId -ne [System.Threading.Thread]::CurrentThread.ManagedThreadId) {
    return 'the input lock was taken on another thread; every lock call must run on the thread that took it' }
  $null
}

function Test-InputLock {
  [CmdletBinding()] param($Lock)
  $why = New-Object System.Collections.Generic.List[string]
  try {
    if ($null -eq $Lock) { $why.Add('no input lock object (call Enter-InputLock first)') }
    else {
      $m = if ($Lock.PSObject.Properties['Mutex']) { $Lock.Mutex } else { $null }
      if ($m -isnot [System.Threading.Mutex] -or $Lock.Held -ne $true) { $why.Add('the input lock is not held') }
      elseif ($p = Get-InputLockSlotProblem $Lock) { $why.Add($p) }
      else {
        $own = $false; $abandoned = $false
        try { $own = $m.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $own = $true; $abandoned = $true }
        catch { $own = $false }
        if ($own) { $m.ReleaseMutex() }   # undo the count WaitOne just added
        $other = if ($own -and -not $abandoned) { Get-InputLockOtherThreadView $m } else { 'unknown' }
        if (-not $own) { $why.Add('the input lock is held by another process or thread') }
        elseif ($abandoned) { $why.Add('the input lock was abandoned, so this lock object did not hold it') }
        elseif ($other -ne 'taken') { $why.Add("this lock object does not hold the mutex (another thread found it $other)") }
        # the limit Enter-InputLock stored in the slot, not the object's own (editable) ExpiresUtc
        $limit = (Get-InputLockSlot "$($Lock.Name)").ExpiresUtc
        if ($limit -isnot [DateTime] -or $limit -le [DateTime]::UtcNow) {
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
  $key = "agentic-input-held:$Name"
  $stale = $null
  $slot = Get-InputLockSlot $Name
  if ($null -ne $slot) {
    # this thread is alive by definition, so a hold it took is never stale, whatever the slot's other fields say
    if ($slot.ManagedThreadId -eq [System.Threading.Thread]::CurrentThread.ManagedThreadId) {
      throw "input lock is already held by this process: $Name" }
    $alive = @([System.Diagnostics.Process]::GetCurrentProcess().Threads | ForEach-Object { $_.Id }) -contains $slot.NativeThreadId
    if ($alive) { throw "input lock is already held by this process, on another thread: $Name" }
    $stale = $slot   # its thread looks ended; dropped below, but only once the mutex is really ours
  }
  $m = New-Object System.Threading.Mutex($false, $Name)
  $abandoned = $false
  try { $got = $m.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $got = $true; $abandoned = $true }
  # Not ours: leave a stale-looking slot exactly as it is (if its thread is in fact alive, it still holds the lock).
  if (-not $got) { $m.Dispose(); throw "input lock is held: $Name" }
  if ($stale) {   # the mutex is ours now (free or abandoned), so the old hold really was dead: forget it
    $stale.Lock.Held = $false
    try { $stale.Mutex.Dispose() } catch { }
  }
  # Abandoned: say whose job died, from the record it left (information only; $null when there is none)
  $previous = $null
  if ($abandoned -and $RecordPath) {
    $r = Get-InputLockRecord $RecordPath
    if ($r) { $previous = [pscustomobject]@{ suite = "$($r.suite)"; pid = $r.pid; ticket = "$($r.ticket)"
                                             purpose = "$($r.purpose)"; startUtc = "$($r.startUtc)" } }
  }
  $now = [DateTime]::UtcNow
  $lock = [pscustomobject][ordered]@{ Name = $Name; Mutex = $m; Held = $true; Abandoned = $abandoned
                                      AbandonedBy = $previous; Pid = $PID
                                      ThreadId = [System.Threading.Thread]::CurrentThread.ManagedThreadId
                                      StartUtc = $now; ExpiresUtc = $now.AddSeconds($MaxSeconds); RecordPath = $RecordPath
                                      RecordError = $null }
  [AppDomain]::CurrentDomain.SetData($key, @{ Mutex = $m; ManagedThreadId = $lock.ThreadId; ExpiresUtc = $lock.ExpiresUtc
                                               NativeThreadId = [AppDomain]::GetCurrentThreadId(); Lock = $lock })
  if ($RecordPath) {
    try {
      $dir = Split-Path $RecordPath -Parent; if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force $dir | Out-Null }
      $info = [ordered]@{ note = 'information only; the lock is the mutex'; mutex = $Name; pid = $PID
                          processStartUtc = (Get-Process -Id $PID).StartTime.ToUniversalTime().ToString('o')
                          suite = $Suite; ticket = $Ticket; purpose = $Purpose; startUtc = $now.ToString('o')
                          expiresUtc = $lock.ExpiresUtc.ToString('o'); tookAbandoned = $abandoned; abandonedBy = $previous }
      [IO.File]::WriteAllText($RecordPath, ($info | ConvertTo-Json))
    } catch { $lock.RecordError = $_.Exception.Message }
  }
  $lock
}

function Exit-InputLock {
  [CmdletBinding()] param($Lock)
  if ($null -eq $Lock -or $Lock.Held -ne $true) { return }
  if ($Lock.Mutex -isnot [System.Threading.Mutex]) { throw "not our lock: $($Lock.Name)" }
  if ($p = Get-InputLockSlotProblem $Lock) { throw "not our lock: $($Lock.Name) ($p)" }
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

# The lock for this suite's UI scripts, held until the script's finally calls Exit-UiInputLock. The job limit is long
# (2 h) so a slow Studio Pro step isn't cut off here; the scripts' own timeouts end them.
function Assert-UiInputLock {
  if (-not $global:AgenticUiInputLock -or $global:AgenticUiInputLock.Held -ne $true) {
    $global:AgenticUiInputLock = $null
    try { $global:AgenticUiInputLock = Enter-InputLock -Suite 'mendix-agentic' -Purpose 'Studio Pro UI script' -MaxSeconds 7200 }
    catch {
      $msg = $_.Exception.Message
      if ($msg -like 'input lock is held:*') {
        throw "refused: another agent is using the mouse and keyboard on this machine (input lock $script:InputLockName); not acting. $msg" }
      throw "refused: the input lock could not be taken; not acting. $msg"
    }
  }
  Assert-InputLock $global:AgenticUiInputLock
}

# Release the lock at the end of the script that took it, so after a normal run the next taker doesn't see an abandoned
# mutex (a false "the last job died") and the record doesn't name a dead process. Never throws, so it can't hide the
# script's own error. A PowerShell.Exiting handler can't do this: it runs on another thread, and only the thread that
# took a mutex can release it.
function Exit-UiInputLock {
  if ($global:AgenticUiInputLock -and $global:AgenticUiInputLock.Held -eq $true) { try { Exit-InputLock $global:AgenticUiInputLock } catch { } }
}
