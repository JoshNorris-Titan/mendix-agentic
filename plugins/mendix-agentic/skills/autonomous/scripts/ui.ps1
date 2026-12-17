# UI Automation helpers for the box's Studio Pro scripts. Dot-source it. Everything targets the Studio Pro that holds
# the app's .mpr.lock (config.ps1), never "the first studiopro", because another app may be open beside it.
# Taken from the studio-pro-box spike helpers; the lessons are in their comments.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [Windows.Automation.AutomationElement]
$Desc = [Windows.Automation.TreeScope]::Descendants
$Kids = [Windows.Automation.TreeScope]::Children
$Any = [Windows.Automation.Condition]::TrueCondition
$CT = [Windows.Automation.ControlType]
function Cond($prop, $val) { New-Object Windows.Automation.PropertyCondition($prop, $val) }
function Both($a, $b) { New-Object Windows.Automation.AndCondition($a, $b) }

# SPB-095 (the same helpers as run-app-ui.ps1; keep the two alike, test/uia-find.test.mjs checks): every UI Automation query
# here goes through Find-Uia. When Studio Pro doesn't answer in time (busy starting the app, or held by a dialog), the
# UI Automation client gives up with 0x80131505 (a COMException); on 11.17 a search of the main window's whole tree did
# that. That timeout bounds one try (75 s measured on 11.17 with Studio Pro frozen). Find-Uia tries $UiaTries times
# ($UiaRetryMs apart) and then throws a TimeoutException that names what it was looking for, so a caller can tell a
# slow Studio Pro from a missing element; worked out from those figures, a frozen Studio Pro costs about 2.5 minutes
# a query. $where (a filter) and $sort run inside the same try. They read properties with Read-Uia, never
# $e.Current.X: PowerShell 5.1 turns an exception from a .NET property getter into $null, so a .Current read that times
# out waits the 75 s and then quietly gives nothing, and the filter drops the element. Any other error is thrown at once.
# Returns the matches (nothing when there are none); $First returns only the first.
$UiaTries = 2; $UiaRetryMs = 1000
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
# as the .Current getters did, so a filter drops it.
function Read-Uia($el, [string]$prop, [string]$what = "an element's $prop") {
  try { $v = $el.GetCurrentPropertyValue($AE::"$($prop)Property") } catch {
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
      if ($n -ge $tries) {
        $times = if ($n -eq 1) { '1 try' } else { "$n tries, 0x80131505 each time" }
        throw (New-Object TimeoutException("Studio Pro didn't answer UI Automation while looking for $what ($times). It may be busy or held by an open dialog (in it or in another Studio Pro): close any dialog, wait, and run this again."))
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
function Find-TopMenu($main, [string]$menu, [int]$tries = $UiaTries) {
  $isMenu = Both (Cond $AE::NameProperty $menu) (Cond $AE::ControlTypeProperty $CT::MenuItem)
  foreach ($bar in @(Find-Uia $main $Kids (Cond $AE::ControlTypeProperty $CT::Menu) "the menus of Studio Pro's main window" -tries $tries)) {
    $m = Find-Uia $bar $Kids $isMenu "the $menu menu" -First -tries $tries
    if ($m) { return $m }
  }
  Find-Uia $main $Desc $isMenu "the $menu menu" -First -tries $tries
}

function Get-AppStudioPro([string]$App) {
  . (Join-Path $PSScriptRoot 'config.ps1'); $apps = Get-AutoConfig
  if (-not $App) { $App = $apps.app }
  $a = $apps.apps.$App
  if (-not $a) { throw "This workspace's app is '$($apps.app)', not '$App'" }
  $id = try { (Get-Content -LiteralPath "$($a.mpr).lock" -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
  $p = if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'studiopro' } }
  if (-not $p) { throw "$App isn't open in Studio Pro" }
  $p
}
# the Studio Pro that has this .mpr open, from its lock file, for a workspace with no autonomous block
function Get-MprStudioPro([string]$Mpr) {
  $id = try { (Get-Content -LiteralPath "$Mpr.lock" -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
  $p = if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'studiopro' } }
  if (-not $p) { throw "$Mpr isn't open in Studio Pro" }
  $p
}
# the dialogs of that Studio Pro: its other top-level windows and the windows inside its main one. The toast window
# ("Notification Stack") is left out: its own Close button once took a click meant for a dialog.
function Get-Dialogs($p) {
  $main = $AE::FromHandle($p.MainWindowHandle)
  @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" {
      (Read-Uia $_ NativeWindowHandle) -ne $p.MainWindowHandle -and ($dlgName = Read-Uia $_ Name) -and $dlgName -ne 'Notification Stack' }) +
    @(Find-Uia $main $Kids (Cond $AE::ControlTypeProperty $CT::Window) "the dialogs in Studio Pro's main window" {
      ($dlgName = Read-Uia $_ Name) -and $dlgName -ne 'Notification Stack' })
}
function Wait-Dialog($p, [scriptblock]$match, [int]$seconds = 30) {
  $until = (Get-Date).AddSeconds($seconds)
  do { $d = Get-Dialogs $p | Where-Object $match | Select-Object -First 1; if ($d) { return $d }; Start-Sleep -Milliseconds 500 } until ((Get-Date) -gt $until)
  $null
}
# a menu item by name; refuses a disabled one
function Invoke-Menu($p, [string]$menu, [string]$itemLike) {
  Assert-DesktopConnected $p
  $main = $AE::FromHandle($p.MainWindowHandle)
  $m = Find-TopMenu $main $menu
  if (-not $m) { throw "$menu menu not found" }
  $ec = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern)
  try { $ec.Expand() } catch { if (Test-UiaTimeout $_) { throw (New-Object TimeoutException("Studio Pro didn't answer UI Automation while opening the $menu menu (0x80131505).")) }; throw }
  $until = (Get-Date).AddSeconds(5)
  try {
    do { Start-Sleep -Milliseconds 400; $i = Find-Uia $m $Desc $Any "$menu > $itemLike" { (Read-Uia $_ Name) -like $itemLike } -First } until ($i -or (Get-Date) -gt $until)
    if ($i) { $enabled = Read-Uia $i IsEnabled "whether $menu > $itemLike is enabled" }
  } catch { Close-Menu $ec $_; throw }
  if (-not $i) {
    # a menu that never opened has no items to find, which isn't the same as an item that isn't there
    $shut = "$($ec.Current.ExpandCollapseState)" -eq 'Collapsed'
    Close-Menu $ec
    if ($shut) { throw "the $menu menu didn't open, so $itemLike couldn't be looked for" }
    throw "$menu > $itemLike not found"
  }
  if (-not $enabled) { Close-Menu $ec; throw "$menu > $itemLike is disabled" }
  Invoke-Uia $i "$menu > $itemLike"
}
# an element in a dialog by AutomationId or name, buttons first: a heading can share a button's name and id
function Find-In($dlg, [string]$name, $type = $null) {
  # (the dialog's own name isn't read for the message: on a Studio Pro that doesn't answer, that read would wait too)
  Find-Uia $dlg $Desc $Any "'$name' in a dialog" -First `
    { ((Read-Uia $_ AutomationId) -eq $name -or (Read-Uia $_ Name) -eq $name) -and (Read-Uia $_ IsEnabled) -and (-not $type -or (Read-Uia $_ ControlType) -eq $type) } `
    -sort { if ((Read-Uia $_ ControlType) -eq $CT::Button) { 0 } else { 1 } }
}
function Press($el, [string]$what = 'a button') { if (-not $el) { throw 'nothing to press' }; Invoke-Uia $el $what }
function Set-Text($el, [string]$text) {
  $v = $el.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern); $v.SetValue($text)
  if ($v.Current.Value -ne $text) { throw "read-back was '$($v.Current.Value)'" }
}
# the text of every message in a dialog (error and information boxes put it in an element with id "message")
# When the ids are missing (11.12.6), the dialog's texts other than its buttons' own words.
function Get-Message($dlg) {
  $m = (Find-Uia $dlg $Desc (Cond $AE::AutomationIdProperty 'message') 'the message of a dialog' -First).Current.Name
  if ($m) { return $m }
  $buttons = @(Find-Uia $dlg $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'the buttons of a dialog' | ForEach-Object { $_.Current.Name })
  (@(Find-Uia $dlg $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'the texts of a dialog' | ForEach-Object { $_.Current.Name } | Where-Object { $_ -and $_ -notin $buttons }) | Select-Object -Unique) -join ' '
}
# a button by its own name or, when it has none (11.12.6; 11.15's message boxes), by the text inside it ("_Yes" for Yes)
function Find-Button($d, [string]$name) {
  $b = Find-In $d $name $CT::Button
  if ($b) { return $b }
  Find-Uia $d $Desc (Cond $AE::ControlTypeProperty $CT::Button) "the '$name' button in a dialog" -First {
    (Read-Uia $_ IsEnabled) -and @(Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::Text) "the text of a button" { ((Read-Uia $_ Name) -replace '_', '') -eq $name }).Count }
}

# Studio Pro's version-control Sign In box (no saved sign-in for the server): only a person can answer it, so it is
# cancelled. Cancelling it doesn't end the step: Studio Pro goes on to "Prepare commit" and then opens its Commit window
# a few seconds later (about 4 s on 11.12.6, SPB-150), and a window left open holds Studio Pro (the next menu step, a
# save, closing it). So this presses Cancel (or OK on an Error) on the Sign In box and on every window the step opens
# after it, until none has shown for $quiet seconds (15: a margin over the 4 s measured), at most $seconds.
# $also: the step's own windows that ask before anything is done (Commit, Merge, Revert), closed the same way.
# $only: close just these instead. Once a step is under way the callers pass -only 'Sign In', so Studio Pro's own
# windows (Commit, Committing, Pushing, Pull, Rebase complete...) are never pressed mid-operation.
# A Warning is never closed here: its answer is Get-CommitWarningRefusal's (never Yes); one left open is only named.
# Returns { Left; Why }: Left names what may still be open, Why says why (empty only when no window of that Studio Pro
# is open at all). Never clean when it can't be sure: any of its windows still open, listed or not (named, nothing
# pressed on one it doesn't know); the cap reached while windows kept coming back (the last one seen is named);
# Studio Pro not answering UI Automation; Studio Pro closing meanwhile. A window opening later than $quiet after the
# last one isn't seen (the known limit, studio-pro-authoring tested-limits.md).
# sp-commit.ps1 and sp-merge.ps1 share it.
function Close-AfterSignIn($p, [string[]]$also = @(), [int]$quiet = 15, [int]$seconds = 60, [string[]]$only = @()) {
  $names = @('Sign In', 'Prepare commit', 'Commit', 'Committing', 'Pushing', 'Error') + @($also | Where-Object { $_ })
  if ($only) { $names = @($only) }
  $names = @($names | Where-Object { $_ -ne 'Warning' })
  $until = (Get-Date).AddSeconds($seconds); $calm = (Get-Date).AddSeconds($quiet); $last = $null; $capped = $false
  try {
    do {
      $w = @(Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -in $names })
      foreach ($d in $w) {
        $last = Read-Uia $d Name
        $c = Find-In $d 'Cancel' $CT::Button; if (-not $c) { $c = Find-Button $d 'OK' }
        try { if ($c) { Press $c } else { $d.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern).Close() } } catch { if (Test-UiaTimeout $_) { throw } }
      }
      if ($w) { $calm = (Get-Date).AddSeconds($quiet) }
      Start-Sleep -Milliseconds 500
      if ((Get-Date) -gt $until -and (Get-Date) -le $calm) { $capped = $true }
    } until ((Get-Date) -gt $calm -or (Get-Date) -gt $until)
    # every window of that Studio Pro still open, whether this closes it or not
    $open = @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ } | Select-Object -Unique)
  } catch {
    $what = if ($last) { $last } else { 'Sign In' }
    if (Test-UiaGone $_) { return [pscustomobject]@{ Left = @($what); Why = "Studio Pro's windows went away while they were being closed (did Studio Pro close?), so the step didn't finish cleanly and its $what window may be still open" } }
    if (-not (Test-UiaTimeout $_) -and $_.Exception -isnot [TimeoutException]) { throw }
    return [pscustomobject]@{ Left = @($what); Why = "Studio Pro didn't answer UI Automation while its windows were being closed, so its $what window may be still open" }
  }
  $why = @()
  $listed = @($open | Where-Object { $_ -in $names }); $other = @($open | Where-Object { $_ -notin $names })
  if ($listed) { $why += "Studio Pro's $($listed -join ', ') window is still open" }
  if ($capped -and $last -notin $listed) { $why += "Studio Pro's $last window kept opening again for $seconds s and may be still open" }
  if ($other) { $why += "Studio Pro's $($other -join ', ') window may be still open (left as it is)" }
  $left = @(@($listed) + @($other) + @(if ($capped -and $last -notin $listed) { $last }) | Where-Object { $_ })
  [pscustomobject]@{ Left = $left; Why = ($why -join '; ') }
}
# the failure for a step that met the Sign In box, after Close-AfterSignIn ($r). -Started: the box came after the
# step was under way, so the step may still finish: "didn't finish", never "nothing done"
function Get-SignInRefusal($r, [switch]$Started) {
  $m = "Studio Pro asks to sign in to the version control server; sign in once in Studio Pro with 'Keep me signed in', then ask again"
  if ($Started) { $m = "the step didn't finish: Studio Pro asked to sign in to the version control server after the step had started, and the box was cancelled, so Studio Pro may still finish it: check git log and the server before running it again. Sign in once in Studio Pro with 'Keep me signed in'" }
  if ($r -and $r.Why) { "$m. $($r.Why): look at Studio Pro and deal with it there first" } else { $m }
}

# SPB-050: when the app has errors, Studio Pro's Commit asks a Warning, "The project contains errors. Do you still
# want to commit?" (_Yes / _No, named only by their text; seen on 11.15), before its Commit window or after. Never Yes:
# an app with errors isn't committed (the ticket's recommended answer, taken under the run's standing pre-approval).
# This answers No (or Cancel), waits for it to close, and returns the failure to report, without "FAILED: " (the
# caller fails or throws with it). sp-merge.ps1 (vc.mjs) and sp-commit.ps1 (commit.mjs) share it. Anything that
# leaves the outcome open (not answered, still open, gone before it could be read) says "still open" or "didn't
# finish", which vc.mjs reads as unsettled (lib/vc-pass.mjs UNSETTLED), so Josh's ask stays spent.
function Get-CommitWarningRefusal($p, $w) {
  # a look that times out (Studio Pro not answering UI Automation, SPB-095) counts as still open: never as closed
  $openNow = { try { [bool](@(Get-Dialogs $p) | Where-Object { (Read-Uia $_ Name) -eq 'Warning' }) } catch { $true } }
  # the button texts (_Yes _No) aren't part of the question
  $m = try { ((Get-Message $w) -replace '(\s+_\w+)+\s*$', '').Trim() } catch { if (Test-UiaTimeout $_) { 'TIMEOUT' } else { $null } }
  if ($m -eq 'TIMEOUT') {
    return "the step didn't finish: Studio Pro showed a Warning before committing and didn't answer UI Automation while it was read, so it wasn't answered here and may be still open. Answer it No in Studio Pro and check git log before committing again"
  }
  if ($null -eq $m) {
    return "the step didn't finish: Studio Pro showed a Warning before committing that closed before it could be read or answered here, so whether anything was committed is unknown. Look at Studio Pro and git log before committing again; if it is still open, answer it No"
  }
  $b = try { Find-Button $w 'No' } catch { $null }; if (-not $b) { $b = try { Find-Button $w 'Cancel' } catch { $null } }
  $pressed = $false
  if ($b) { try { Press $b 'the Warning''s No'; $pressed = $true } catch {} }
  $until = (Get-Date).AddSeconds(15)
  while ((& $openNow) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 500 }
  $open = & $openNow
  $errors = $m -like '*contains errors*'
  if ($pressed -and -not $open) {
    if ($errors) { return 'ERRORS: the app has errors, so nothing was committed (Studio Pro asked whether to commit anyway and was answered No). Fix them (check-all.mjs, mx check), then commit again.' }
    return "Studio Pro asked before committing: '$m'. Answered No; nothing was committed."
  }
  $what = if ($pressed) { "No was pressed but the Warning is still open in Studio Pro: answer it No there" }
          elseif ($open) { "it was NOT answered (no No or Cancel button could be pressed) and is still open in Studio Pro: answer it No there" }
          else { "the step didn't finish: it was NOT answered here (no No or Cancel button could be pressed) and closed on its own, so whether anything was committed is unknown: check git log before committing again" }
  if ($errors) { return "ERRORS: the app has errors and Studio Pro asks whether to commit anyway; $what." }
  "Studio Pro asked before committing: '$m'; $what."
}

# Mouse and focus, for the steps UI Automation patterns can't do (App Explorer rows, context menus). From the spike helpers.
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class BoxInput {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
  // the top-level window a real click at (x, y) would go to
  public static IntPtr RootAt(int x, int y) { POINT pt; pt.X = x; pt.Y = y; return GetAncestor(WindowFromPoint(pt), 2); }
  public static IntPtr RootOf(IntPtr h) { return GetAncestor(h, 2); }
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  public static void Click(int x, int y, bool right) { SetCursorPos(x, y); mouse_event(right ? 8u : 2u, 0, 0, 0, UIntPtr.Zero); mouse_event(right ? 16u : 4u, 0, 0, 0, UIntPtr.Zero); }
}
'@
[BoxInput]::SetProcessDPIAware() | Out-Null  # physical pixels
# The machine-wide input lock shared with studio-agentic: one agent at a time on the mouse and keyboard.
. (Join-Path $PSScriptRoot 'input-lock.ps1')
. (Join-Path $PSScriptRoot 'desktop-state.ps1')   # whether the session Studio Pro runs in has a desktop to drive
Assert-UiInputLock   # taken as this file loads, so a script that loads it has the lock before its first UI
                     # Automation call or click, and refuses while another agent holds it
# Brings Studio Pro to the front (an Alt tap lets a background process take focus, then Esc disarms the menu bar),
# and refuses to go on unless one of its windows is in front. Menus only show their items then.
# First of all it takes the input lock, or refuses while another agent holds it; every click and key in
# these scripts comes after an Assert-Front.
function Assert-Front($p) {
  Assert-UiInputLock
  Assert-DesktopUsable $p
  # a minimized window keeps its UI Automation tree, but nothing is drawn where it says, so clicks and hit tests land
  # elsewhere; bringing it forward doesn't un-minimize it, so restore it first
  if ([BoxInput]::IsIconic($p.MainWindowHandle)) { [BoxInput]::ShowWindow($p.MainWindowHandle, 9) | Out-Null; Start-Sleep -Milliseconds 800 }
  $fg = 0; try { $fg = $AE::FromHandle([BoxInput]::GetForegroundWindow()).Current.ProcessId } catch {}
  if ($fg -ne $p.Id) {
    [BoxInput]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [BoxInput]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    [BoxInput]::SetForegroundWindow($p.MainWindowHandle) | Out-Null; Start-Sleep -Milliseconds 600
    try { $fg = $AE::FromHandle([BoxInput]::GetForegroundWindow()).Current.ProcessId } catch {}
    if ($fg -ne $p.Id) { throw 'Studio Pro is not in the foreground; not acting' }
    Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 200
  }
}
# The point a click on an element would use, or $null unless the element (or something inside it) is what's under it
function Test-ClickPoint($p, $e) {
  $r = $e.Current.BoundingRectangle
  if ($r.IsEmpty -or $r.Width -eq 0) { throw "'$($e.Current.Name)' isn't on screen" }
  $x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)
  $at = $AE::FromPoint((New-Object Windows.Point($x, $y))); $want = $e.GetRuntimeId() -join '.'
  $walk = [Windows.Automation.TreeWalker]::ControlViewWalker; $ok = $false
  for ($a = $at; $a; $a = $walk.GetParent($a)) { if (($a.GetRuntimeId() -join '.') -eq $want) { $ok = $true; break } }
  # UI Automation's hit test can report an element that real input passes through (seen in testing: over the App Explorer it
  # returned one fixed element for every point, yet a plain click expanded the tree). Then ask Windows which top-level
  # window a click there would actually reach, and accept it when that's the target's own window. A dialog or popup
  # over the target is a different top-level window, so it still refuses. Inside that window it also refuses when the
  # point is outside any scrolling container of the target (a row scrolled out of its list; only those, since a tab's
  # own rectangle is just its header though its content sits under it) or inside one of Studio Pro's
  # inner windows the target isn't part of (they live in the main window, so Windows can't tell them apart).
  if (-not $ok) {
    $targetRoot = [IntPtr]$e.Current.NativeWindowHandle
    for ($a = $e; $a -and $targetRoot -eq [IntPtr]::Zero; $a = $walk.GetParent($a)) { $targetRoot = [IntPtr]$a.Current.NativeWindowHandle }
    $ok = $targetRoot -ne [IntPtr]::Zero -and [BoxInput]::RootAt($x, $y) -eq [BoxInput]::RootOf($targetRoot)
    $mine = @{}
    for ($a = $walk.GetParent($e); $ok -and $a; $a = $walk.GetParent($a)) {
      $mine[$a.GetRuntimeId() -join '.'] = $true
      $ar = $a.Current.BoundingRectangle
      if ($a.GetCurrentPropertyValue($AE::IsScrollPatternAvailableProperty) -and -not $ar.IsEmpty -and -not $ar.Contains($x, $y)) { $ok = $false }
    }
    if ($ok) {
      $top = $AE::FromHandle([BoxInput]::RootOf($targetRoot))
      $over = Find-Uia $top $Desc (Cond $AE::ControlTypeProperty $CT::Window) "Studio Pro's inner windows" { -not (Read-Uia $_ IsOffscreen) -and (Read-Uia $_ BoundingRectangle).Contains($x, $y) -and -not $mine[$_.GetRuntimeId() -join '.'] }
      if ($over) { $ok = $false }
    }
  }
  if ($ok) { ,@($x, $y) } else { $null }
}
# A click on an element, refused unless the element (or something inside it) is what's under that point
function Click-At($p, $e, [switch]$Right) {
  Assert-Front $p
  $pt = Test-ClickPoint $p $e
  if (-not $pt) { throw "Something else is over '$($e.Current.Name)'; not clicking" }
  [BoxInput]::Click($pt[0], $pt[1], [bool]$Right)
}
