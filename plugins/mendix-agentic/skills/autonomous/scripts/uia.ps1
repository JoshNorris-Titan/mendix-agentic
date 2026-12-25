# The bounded UI Automation helpers every Studio Pro script uses (SPB-095, SPB-118). Dot-source it. It defines functions
# and the UI Automation names only: it takes no input lock and drives nothing, so a read-only script (lib/sign-in-box.ps1)
# can load it too. ui.ps1 and run-app-ui.ps1 load it (and take the lock); test/uia-find.test.mjs pins that no script in
# the plugin makes a UI Automation search (FindAll / FindFirst) outside Find-Uia.
# Limits (SPB-118): every call here is as bounded as the managed UI Automation client makes it. A frozen Studio Pro
# times out (0x80131505, about 75 s a call); a busy one may be waited on as long as it stays busy, since this client
# takes no time limit. Find-Uia bounds how many such waits a search makes, and names the one that ended it; while
# Windows says Studio Pro isn't responding it waits up to $UiaHungWaitSec (300 s) for the whole search, nested searches
# included (SPB-228, below); the click
# helpers' single calls (Get-UiaAt, Get-UiaParent, Get-UiaId) are never retried. Control-pattern reads other than
# ExpandCollapseState (ValuePattern, TogglePattern, ScrollPattern .Current) are still made directly by their scripts.
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [Windows.Automation.AutomationElement]
$Desc = [Windows.Automation.TreeScope]::Descendants
$Kids = [Windows.Automation.TreeScope]::Children
$Any = [Windows.Automation.Condition]::TrueCondition
$CT = [Windows.Automation.ControlType]
# Studio Pro's main window (SPB-302). .NET's MainWindowHandle is the first visible window without an owner, front to back,
# and a mouse hint (nameless, 43x26, no owner; seen on 11.18.0) is one: the real window was then taken for an open dialog,
# and a save was refused. So for a studiopro process, in every script that loads this, MainWindowHandle is .NET's answer when
# that window has a title and no owner, else the first visible window of the process that has; without one, .NET's answer.
if (-not ('UiaMainWindow' -as [type])) { Add-Type @'
using System; using System.Runtime.InteropServices;
public static class UiaMainWindow {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  static bool Is(IntPtr h, uint pid) { uint p; GetWindowThreadProcessId(h, out p); return p == pid && IsWindowVisible(h) && GetWindow(h, 4) == IntPtr.Zero && GetWindowTextLength(h) > 0; }
  public static IntPtr Of(int pid, IntPtr net) {
    if (net != IntPtr.Zero && Is(net, (uint)pid)) return net;
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { if (!Is(h, (uint)pid)) return true; found = h; return false; }, IntPtr.Zero);
    return found != IntPtr.Zero ? found : net;
  }
}
'@ }
Update-TypeData -TypeName System.Diagnostics.Process -MemberType ScriptProperty -MemberName MainWindowHandle -Force -Value {
  $net = $this.PSBase.MainWindowHandle; if ($this.PSBase.ProcessName -eq 'studiopro') { [UiaMainWindow]::Of($this.PSBase.Id, $net) } else { $net }
}
function Cond($prop, $val) { New-Object Windows.Automation.PropertyCondition($prop, $val) }
function Both($a, $b) { New-Object Windows.Automation.AndCondition($a, $b) }

# Every UI Automation query goes through Find-Uia. When Studio Pro doesn't answer in time (busy starting the app, or
# held by a dialog), the UI Automation client gives up with 0x80131505 (a COMException); on 11.17 a search of the main
# window's whole tree did that. That timeout bounds one try (75 s measured on 11.17 with Studio Pro frozen). Find-Uia
# tries $UiaTries times ($UiaRetryMs apart) and then throws a TimeoutException that names what it was looking for, so a
# caller can tell a slow Studio Pro from a missing element; worked out from those figures, a frozen Studio Pro costs
# about 2.5 minutes a query. $where (a filter) and $sort run inside the same try. They read properties with Read-Uia,
# never $e.Current.X: PowerShell 5.1 turns an exception from a .NET property getter into $null, so a .Current read that
# times out waits the 75 s and then quietly gives nothing, and the filter drops the element. Any other error is thrown
# at once. Returns the matches (nothing when there are none); $First returns only the first.
# That 75 s is not a hard limit: against a window whose UI thread was busy (not suspended) the managed client waited
# the whole 140 s until it answered (SPB-118). A hard limit per call needs UI Automation's COM client and its
# TransactionTimeout: planning/reviews/SPB-118-evidence/hard-timeout-answer.txt. A busy WPF window can also give an
# empty or PARTIAL answer, late (6 of 9 elements after 41 s), which no retry here catches; UIA3 failed at once with
# 0x80131505 there. Costed in planning/reviews/SPB-225-evidence/notes.txt (same elements and speed; the cost is moving
# every caller to the COM types): not done. Find-Uia asks Windows whether Studio Pro is responding instead, before and
# after each search, and waits while it isn't (Wait-UiaResponding, SPB-228).
$UiaTries = 2; $UiaRetryMs = 1000
# What Find-Uia throws once it has given up: a TimeoutException (Test-UiaTimeout knows it), of its own type so that a
# Find-Uia inside another one's filter (a row that holds a text) ends the outer search at once, naming the inner one,
# instead of the outer retrying it: nested retries would multiply the wait (SPB-118 review).
if (-not ('UiaGaveUpException' -as [type])) {
  # .Hung: it gave up because Windows said Studio Pro wasn't responding (SPB-228), not on a UI Automation timeout
  Add-Type 'public class UiaGaveUpException : System.TimeoutException { public bool Hung; public UiaGaveUpException(string m) : base(m) { } public UiaGaveUpException(string m, bool hung) : base(m) { Hung = hung; } }' -WarningAction SilentlyContinue
}
function Test-UiaGaveUp($err) {
  $e = if ($err -is [Management.Automation.ErrorRecord]) { $err.Exception } else { $err }
  for (; $e; $e = $e.InnerException) { if ($e -is [UiaGaveUpException]) { return $e } }
  $null
}
function Test-UiaTimeout($err) {
  $e = if ($err -is [Management.Automation.ErrorRecord]) { $err.Exception } else { $err }
  for (; $e; $e = $e.InnerException) {   # PowerShell wraps it in a MethodInvocationException
    if ($e -is [TimeoutException] -or $e.HResult -eq -2146233083) { return $true }
  }
  $false
}
# whether an error is UI Automation's ElementNotAvailableException: the element went away (its window closed) after it
# was found. Matched by type name, however PowerShell wraps it.
function Test-UiaGone($err) {
  $e = if ($err -is [Management.Automation.ErrorRecord]) { $err.Exception } else { $err }
  for (; $e; $e = $e.InnerException) { if ($e.GetType().Name -eq 'ElementNotAvailableException') { return $true } }
  $false
}
# an element's property (Name, AutomationId, ControlType, IsEnabled, NativeWindowHandle, BoundingRectangle, IsOffscreen,
# ...) through GetCurrentPropertyValue, a method, so a timeout is thrown (as a TimeoutException) instead of becoming $null.
# An element that has gone away, and a property it doesn't support (UI Automation's NotSupported marker), give $null,
# as the .Current getters did, so a filter drops it; so does no element at all ($null), as $null.Current.X did.
# $prop is an AutomationElement property's short name ('Name'), or a property object such as
# [Windows.Automation.ExpandCollapsePattern]::ExpandCollapseStateProperty.
function Read-Uia($el, $prop, [string]$what = '') {
  if ($null -eq $el) { return $null }
  $p = if ($prop -is [Windows.Automation.AutomationProperty]) { $prop } else { $AE::"$($prop)Property" }
  if ($null -eq $p) { throw "Read-Uia: UI Automation has no element property named '$prop'" }   # a misspelt name, not a timeout
  if (-not $what) { $what = "an element's $(if ($prop -is [Windows.Automation.AutomationProperty]) { $prop.ProgrammaticName } else { $prop })" }
  try { $v = $el.GetCurrentPropertyValue($p) } catch {
    if (Test-UiaGone $_) { return $null }
    if (Test-UiaTimeout $_) { throw (New-Object TimeoutException("Studio Pro didn't answer UI Automation while reading $what (0x80131505).")) }
    throw
  }
  if ([object]::ReferenceEquals($v, $AE::NotSupported)) { return $null }
  $v
}
# Invokes an element (presses a button or menu item); a timeout becomes a TimeoutException that names it
function Invoke-Uia($el, [string]$what = 'an element') {
  try { $el.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() } catch {
    if (Test-UiaTimeout $_) { throw (New-Object TimeoutException("Studio Pro didn't answer UI Automation while pressing $what (0x80131505).")) }
    throw
  }
}
# Whether Windows counts the process behind a search as not responding (SPB-228, as lib/sign-in-box.ps1 did first in
# SPB-224): a busy WPF window gives UI Automation empty or partial answers rather than a timeout, so Find-Uia asks
# Windows before and after each search whether any visible top-level window of that process is not responding. Asked of
# Windows only (user32 IsHungAppWindow over the window list): nothing is sent to the window and no UI Automation call is
# made. The process comes from the element's runtime id, which the client holds itself (42.<hwnd> for a window,
# 7.<pid>... for an element inside one; reading its ProcessId property instead waits on the busy window), and from a
# ProcessId condition, alone or inside an AndCondition (a search of the desktop for Studio Pro's windows). Anything else
# is not checked and searched as before: the desktop itself, a stand-in element in the tests, any other runtime-id form,
# and a ProcessId inside an OrCondition or NotCondition (no script searches that way). Windows counts a window as not
# responding only once its thread has taken no messages for 5 s, so a block shorter than that, or one that started less
# than about 5 s before the check, is not caught.
# While it is not responding Find-Uia WAITS, asking Windows again every $UiaHungPollMs, then searches; if it stopped
# responding during the search, the answer (which may be partial) is thrown away and, once it answers again, the search
# is made again. Only when the wait runs out does it throw its UiaGaveUpException (with .Hung set).
# The wait: -hungWaitSec seconds for the whole search, $UiaHungWaitSec (300 s) by default. 300 s is the longest loop of
# any caller in the plugin (sp-merge.ps1's 300 s waits for the merge to finish and for an expected window; run-app.ps1's
# -TimeoutSec defaults to 300), so a busy Studio Pro no longer stops a search that before SPB-228 would have answered
# once it was free, unless it stays busy longer than that (before, the managed client waited as long as it stayed busy;
# a frozen one timed out after about 75 s a try). Callers that make one try a round and state a round's cost as one UI
# Automation timeout (run-app.ps1's wait loop and Test-StopEnabled 1, close-app.ps1) pass -hungWaitSec $UiaTimeoutSec
# (75 s), the same bound they had. A script that must answer quickly (lib/sign-in-box.ps1) sets $UiaHungWaitSec = 0.
# A Find-Uia inside another one's filter shares the outer one's deadline ($UiaState.Deadline): nested waits never add up
# to more than the outer search's bound.
# Known limits (SPB-228): a complete answer is thrown away, and the search given up, if the window stops responding just
# after the search and stays so past the bound; the 5 s Windows takes to call a window not responding (above); and, not
# tested on a real Studio Pro, a visible Studio Pro window whose thread never takes messages would make every search wait
# the whole bound (an idle 11.17 showed none: planning/reviews/SPB-228-evidence/round3-live-1117.txt).
$UiaHungWaitSec = 300; $UiaHungPollMs = 250; $UiaTimeoutSec = 75
$UiaState = @{ Deadline = $null }
function Get-UiaPids($el, $cond) {
  $ids = @()
  if ($el -is [Windows.Automation.AutomationElement]) {
    $rid = try { $el.GetRuntimeId() } catch { $null }
    if ($rid) { $ids += [UiaHung]::PidOf([int[]]$rid) }
  }
  $todo = @($cond)
  for ($i = 0; $i -lt $todo.Count; $i++) {
    $c = $todo[$i]
    if ($c -is [Windows.Automation.PropertyCondition] -and $c.Property -eq $AE::ProcessIdProperty) { $ids += [int]$c.Value }
    elseif ($c -is [Windows.Automation.AndCondition]) { $todo += @($c.GetConditions()) }
  }
  @($ids | Where-Object { $_ -gt 0 } | Sort-Object -Unique)
}
# Waits until none of $pids has a window Windows counts as not responding. $false: none was (no wait); $true: one was,
# and it answers again now. Throws UiaGaveUpException (.Hung) if one still isn't responding at $deadline.
function Wait-UiaResponding([int[]]$pids, [string]$what, [string]$when, [datetime]$deadline, [datetime]$started) {
  $waited = $false
  while ($true) {
    $hung = @(foreach ($id in $pids) { $n = [UiaHung]::Count($id); if ($n) { [pscustomobject]@{ Id = $id; N = $n } } })
    if (-not $hung.Count) { return $waited }
    if ((Get-Date) -ge $deadline) {
      $h = $hung[0]; $s = [int]((Get-Date) - $started).TotalSeconds
      throw (New-Object UiaGaveUpException("Studio Pro (pid $($h.Id)) isn't responding $when looking for $what ($($h.N) of its windows not responding in Windows; waited $s s), so UI Automation can't be trusted to see it all. It may be busy or held by an open dialog (in it or in another Studio Pro): close any dialog, wait, and run this again.", $true))
    }
    $waited = $true
    Start-Sleep -Milliseconds $UiaHungPollMs
  }
}
function Find-Uia($el, $scope, $cond, [string]$what, [scriptblock]$where = $null, [switch]$First, [int]$tries = $UiaTries, [scriptblock]$sort = $null, [int]$hungWaitSec = $UiaHungWaitSec) {
  $pids = @(); $started = Get-Date; $deadline = $started.AddSeconds([Math]::Max(0, $hungWaitSec))
  # inside another Find-Uia's filter: no later than the outer search's deadline (restored when this one ends)
  $outer = $UiaState.Deadline
  if ($null -ne $outer -and $outer -lt $deadline) { $deadline = $outer }
  $UiaState.Deadline = $deadline
  try {
  if ($el -is [Windows.Automation.AutomationElement] -or $cond -is [Windows.Automation.Condition]) { $pids = @(Get-UiaPids $el $cond) }
  if ($pids.Count) { $null = Wait-UiaResponding $pids $what 'before' $deadline $started }
  $n = 0
  while ($true) {
    try {
      $found = @($el.FindAll($scope, $cond))
      if ($where) { $found = @($found | Where-Object $where) }
      if ($sort) { $found = @($found | Sort-Object $sort) }
      # an answer given while it was busy may be empty or partial: if it wasn't responding, wait and search again
      # (a give-up here is thrown on, never retried, by the catch below)
      if ($pids.Count -and (Wait-UiaResponding $pids $what 'after' $deadline $started)) { continue }
      if ($First) { return ($found | Select-Object -First 1) }
      return $found
    } catch {
      if (-not (Test-UiaTimeout $_)) { throw }
      # a Find-Uia in the filter already gave up after its own tries: pass that on, not retried here
      $inner = Test-UiaGaveUp $_; if ($inner) { throw $inner }
      $n++
      if ($n -ge $tries) {
        $times = if ($n -eq 1) { '1 try' } else { "$n tries, 0x80131505 each time" }
        throw (New-Object UiaGaveUpException("Studio Pro didn't answer UI Automation while looking for $what ($times). It may be busy or held by an open dialog (in it or in another Studio Pro): close any dialog, wait, and run this again."))
      }
      Start-Sleep -Milliseconds ($UiaRetryMs * $n)
    }
  }
  } finally { $UiaState.Deadline = $outer }
}
# Closes a menu opened with Expand(), never throwing, so the error that led here is the one the caller sees. After a
# timeout ($err) Studio Pro isn't answering, so it doesn't try (that would only wait out another timeout).
function Close-Menu($pat, $err = $null) {
  if ($err -and (Test-UiaTimeout $err)) { return }
  try { $pat.Collapse() } catch { }
}
# Studio Pro's top menu item by name, looked for in the menus that are children of the main window (on 11.17 the menu
# bar is a Menu there, and the main window has two), so a lookup reads a handful of elements, not the whole tree. A
# search of the whole tree, what the scripts did before SPB-095, is the fallback for a Studio Pro laid out otherwise.
# Checked on 11.17.0 for every top menu the scripts use (File, Run, Version Control; SPB-118).
function Find-TopMenu($main, [string]$menu, [int]$tries = $UiaTries, [int]$hungWaitSec = $UiaHungWaitSec) {
  $isMenu = Both (Cond $AE::NameProperty $menu) (Cond $AE::ControlTypeProperty $CT::MenuItem)
  foreach ($bar in @(Find-Uia $main $Kids (Cond $AE::ControlTypeProperty $CT::Menu) "the menus of Studio Pro's main window" -tries $tries -hungWaitSec $hungWaitSec)) {
    $m = Find-Uia $bar $Kids $isMenu "the $menu menu" -First -tries $tries -hungWaitSec $hungWaitSec
    if ($m) { return $m }
  }
  Find-Uia $main $Desc $isMenu "the $menu menu" -First -tries $tries -hungWaitSec $hungWaitSec
}

# The other UI Automation calls the click helpers make: the element at a point, an element's parent, its runtime id.
# One call each, never retried (a click aims at what is on screen now). They are as bounded as the UI Automation client
# makes them, no more: a timeout becomes a TimeoutException that names the call, an element gone away gives $null.
# Known limit: against a window that is busy rather than frozen the client may wait as long as it stays busy (see above);
# these calls, Read-Uia and Invoke-Uia make no not-responding check (SPB-228's is Find-Uia's only).
function Invoke-UiaCall([scriptblock]$call, [string]$what) {
  try { & $call } catch {
    if (Test-UiaGone $_) { return $null }
    if (Test-UiaTimeout $_) { throw (New-Object TimeoutException("Studio Pro didn't answer UI Automation while reading $what (0x80131505).")) }
    throw
  }
}
function Get-UiaAt([int]$x, [int]$y) { Invoke-UiaCall { $AE::FromPoint((New-Object Windows.Point($x, $y))) } "what is at $x,$y" }
function Get-UiaParent($el) { if ($null -eq $el) { return $null }; Invoke-UiaCall { [Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($el) } "an element's parent" }
# an element's runtime id as text ('42.1234.5'), $null for no element or one gone away
function Get-UiaId($el) { $id = Read-Uia $el RuntimeId "an element's runtime id"; if ($null -ne $id) { $id -join '.' } }

# The process that owns the window in front, from Windows itself (SPB-118). Not through UI Automation: the window in
# front may be another program's, and a UI Automation read of a program that doesn't answer waits out the 75 s.
# 0 when nothing is in front.
# UiaHung, for Find-Uia's check (SPB-228; lib/sign-in-box.ps1 uses it too): Count(pid) is how many of a process's
# visible top-level windows Windows counts as not responding; PidOf(runtime id) is the process behind an element's
# runtime id (42.<hwnd>: the window's process; 7.<pid>...: that pid; 0 for the desktop and any other form).
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class UiaFg {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static int Pid() { IntPtr h = GetForegroundWindow(); if (h == IntPtr.Zero) return 0; uint pid; GetWindowThreadProcessId(h, out pid); return (int)pid; }
}
public static class UiaHung {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
  public static int Count(int pid) {
    int n = 0;
    EnumProc f = (h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == (uint)pid && IsWindowVisible(h) && IsHungAppWindow(h)) n++; return true; };
    EnumWindows(f, IntPtr.Zero); GC.KeepAlive(f);
    return n;
  }
  public static int PidOf(int[] rid) {
    if (rid == null || rid.Length < 2) return 0;
    if (rid[0] == 7) return rid[1];
    if (rid[0] != 42) return 0;
    IntPtr h = new IntPtr(rid[1]);
    if (h == IntPtr.Zero || h == GetDesktopWindow()) return 0;
    uint p; GetWindowThreadProcessId(h, out p); return (int)p;
  }
}
'@
function Get-ForegroundPid { [UiaFg]::Pid() }
# What an App Explorer row shows, from its name (SPB-292). 11.17 names a row that can be opened "Expand <label> <label>"
# (or "Collapse ..."), a module's with its version after it ("Expand MyFirstModule MyFirstModule [1.0.0]",
# "Collapse Administration Administration [mp 4.3.2]"); every other row, and every row of earlier versions, is named by its
# label. The whole name must read that way, so a folder "Main Main" isn't read as "Main", nor "Expand Main Main2" as a module.
function Get-RowLabel([string]$name) {
  if ($name -cmatch '^(?:Expand|Collapse) (.+) \1(?: \[[^\[\]]*\])?$') { $Matches[1] } else { $name }
}
# The windows a Studio Pro dialog owns, and the windows those own, down to $depth levels (SPB-242; review round 1).
# On 11.12.2 the version-control Sign In box opened inside the Rebase window: an owned window, which UI Automation lists
# as a child of its owner. So only each window's direct Window-typed children are looked at (never the dialog's whole
# tree, which on a big dialog costs seconds a look), and a child counts only when Windows says the window it belongs to
# (GetWindow GW_OWNER) is that parent: a Window-typed element that is a pane or a child form inside the dialog is not
# a dialog. One exception: a direct child named "Sign In" is taken whatever its owner, so the box is found even if a
# Studio Pro shows it as a child window inside the dialog (review round 2; by its name only: a text search of every
# child would cost what the owner test saves). Each search is one try (-tries) and waits at most -hungWaitSec (5 s, or
# less when the caller's $UiaHungWaitSec is less) for a Studio Pro that isn't responding, so a polling loop's look
# can't take Find-Uia's 300 s per dialog. A window that closed meanwhile is skipped. Errors (a timeout) are thrown on
# to the caller, which decides (Get-Dialogs keeps the outer list; the sign-in probe calls the look failed).
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class UiaOwner {
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  public static long Of(long h) { return h == 0 ? 0 : GetWindow(new IntPtr(h), 4).ToInt64(); }
}
'@
function Get-InnerWindows($dlg, [int]$depth = 4, [int]$tries = 1, [int]$hungWaitSec = [Math]::Min(5, $UiaHungWaitSec)) {
  $out = @(); $level = @($dlg)
  for ($i = 0; $i -lt $depth -and $level.Count; $i++) {
    $next = @(foreach ($w in $level) {
      $h = [long](Read-Uia $w NativeWindowHandle)
      if (-not $h) { continue }
      try {
        Find-Uia $w $Kids (Cond $AE::ControlTypeProperty $CT::Window) "the windows inside a Studio Pro dialog" {
          ($n = Read-Uia $_ Name) -and $n -ne 'Notification Stack' -and ($n -eq 'Sign In' -or (($kh = [long](Read-Uia $_ NativeWindowHandle)) -and [UiaOwner]::Of($kh) -eq $h)) } -tries $tries -hungWaitSec $hungWaitSec
      } catch { if (-not (Test-UiaGone $_)) { throw } }
    })
    $out += $next; $level = $next
  }
  $out
}
