# The bounded UI Automation helpers every Studio Pro script uses (SPB-095, SPB-118). Dot-source it. It defines functions
# and the UI Automation names only: it takes no input lock and drives nothing, so a read-only script (lib/sign-in-box.ps1)
# can load it too. ui.ps1 and run-app-ui.ps1 load it (and take the lock); test/uia-find.test.mjs pins that no script in
# the plugin makes a UI Automation search (FindAll / FindFirst) outside Find-Uia.
# Limits (SPB-118): every call here is as bounded as the managed UI Automation client makes it. A frozen Studio Pro
# times out (0x80131505, about 75 s a call); a busy one may be waited on as long as it stays busy, since this client
# takes no time limit. Find-Uia bounds how many such waits a search makes, and names the one that ended it; the click
# helpers' single calls (Get-UiaAt, Get-UiaParent, Get-UiaId) are never retried. Control-pattern reads other than
# ExpandCollapseState (ValuePattern, TogglePattern, ScrollPattern .Current) are still made directly by their scripts.
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [Windows.Automation.AutomationElement]
$Desc = [Windows.Automation.TreeScope]::Descendants
$Kids = [Windows.Automation.TreeScope]::Children
$Any = [Windows.Automation.Condition]::TrueCondition
$CT = [Windows.Automation.ControlType]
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
# every caller to the COM types): not done. lib/sign-in-box.ps1 asks Windows whether Studio Pro is responding instead.
$UiaTries = 2; $UiaRetryMs = 1000
# What Find-Uia throws once it has given up: a TimeoutException (Test-UiaTimeout knows it), of its own type so that a
# Find-Uia inside another one's filter (a row that holds a text) ends the outer search at once, naming the inner one,
# instead of the outer retrying it: nested retries would multiply the wait (SPB-118 review).
if (-not ('UiaGaveUpException' -as [type])) {
  Add-Type 'public class UiaGaveUpException : System.TimeoutException { public UiaGaveUpException(string m) : base(m) { } }' -WarningAction SilentlyContinue   # (it adds no members: a warning, kept off stdout)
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
function Find-Uia($el, $scope, $cond, [string]$what, [scriptblock]$where = $null, [switch]$First, [int]$tries = $UiaTries, [scriptblock]$sort = $null) {
  for ($n = 1; ; $n++) {
    try {
      $found = @($el.FindAll($scope, $cond))
      if ($where) { $found = @($found | Where-Object $where) }
      if ($sort) { $found = @($found | Sort-Object $sort) }
      if ($First) { return ($found | Select-Object -First 1) }
      return $found
    } catch {
      if (-not (Test-UiaTimeout $_)) { throw }
      # a Find-Uia in the filter already gave up after its own tries: pass that on, not retried here
      $inner = Test-UiaGaveUp $_; if ($inner) { throw $inner }
      if ($n -ge $tries) {
        $times = if ($n -eq 1) { '1 try' } else { "$n tries, 0x80131505 each time" }
        throw (New-Object UiaGaveUpException("Studio Pro didn't answer UI Automation while looking for $what ($times). It may be busy or held by an open dialog (in it or in another Studio Pro): close any dialog, wait, and run this again."))
      }
      Start-Sleep -Milliseconds ($UiaRetryMs * $n)
    }
  }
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
function Find-TopMenu($main, [string]$menu, [int]$tries = $UiaTries) {
  $isMenu = Both (Cond $AE::NameProperty $menu) (Cond $AE::ControlTypeProperty $CT::MenuItem)
  foreach ($bar in @(Find-Uia $main $Kids (Cond $AE::ControlTypeProperty $CT::Menu) "the menus of Studio Pro's main window" -tries $tries)) {
    $m = Find-Uia $bar $Kids $isMenu "the $menu menu" -First -tries $tries
    if ($m) { return $m }
  }
  Find-Uia $main $Desc $isMenu "the $menu menu" -First -tries $tries
}

# The other UI Automation calls the click helpers make: the element at a point, an element's parent, its runtime id.
# One call each, never retried (a click aims at what is on screen now). They are as bounded as the UI Automation client
# makes them, no more: a timeout becomes a TimeoutException that names the call, an element gone away gives $null.
# Known limit: against a window that is busy rather than frozen the client may wait as long as it stays busy (see above).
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
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class UiaFg {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static int Pid() { IntPtr h = GetForegroundWindow(); if (h == IntPtr.Zero) return 0; uint pid; GetWindowThreadProcessId(h, out pid); return (int)pid; }
}
'@
function Get-ForegroundPid { [UiaFg]::Pid() }
