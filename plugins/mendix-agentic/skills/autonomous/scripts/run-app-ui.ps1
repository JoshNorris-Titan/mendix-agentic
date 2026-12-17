# UI helpers for run-app.ps1 (from the studio-pro-box spikes). Dot-source it. Everything targets the Studio Pro process
# run-app.ps1 found by the app's .mpr.lock, never "the first studiopro", because another app's may be open beside it.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
}
'@
$AE = [Windows.Automation.AutomationElement]
$Desc = [Windows.Automation.TreeScope]::Descendants
$Kids = [Windows.Automation.TreeScope]::Children
$Any = [Windows.Automation.Condition]::TrueCondition
$CT = [Windows.Automation.ControlType]
function Line($e) { $c = $e.Current; "{0} | {1} | {2}" -f $c.ControlType.ProgrammaticName.Replace('ControlType.', ''), $c.Name, $c.AutomationId }
function Cond($prop, $val) { New-Object Windows.Automation.PropertyCondition($prop, $val) }
function Both($a, $b) { New-Object Windows.Automation.AndCondition($a, $b) }

# SPB-095 (the same helpers as ui.ps1; keep the two alike, test/uia-find.test.mjs checks): every UI Automation query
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
# Top-level windows owned by the app's Studio Pro process (dialogs are separate top-level windows)
function Get-TopWindows($procId) { Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $procId) "Studio Pro's windows" }
# $match runs inside Find-Uia's retried try; read properties in it with Read-Uia (see Find-Uia)
function Wait-Window($procId, [scriptblock]$match, $seconds = 15) {
  $until = (Get-Date).AddSeconds($seconds)
  do {
    $w = Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $procId) "Studio Pro's windows" $match -First
    if ($w) { return $w }
    # some dialogs are children of the main window rather than top-level
    $main = $AE::FromHandle((Get-Process -Id $procId).MainWindowHandle)
    $w = Find-Uia $main $Kids (Cond $AE::ControlTypeProperty $CT::Window) "the dialogs in Studio Pro's main window" $match -First
    if ($w) { return $w }
    Start-Sleep -Milliseconds 500
  } until ((Get-Date) -gt $until)
  $null
}
function Invoke-El($e, [string]$what = 'an element') { Invoke-Uia $e $what }
function Open-Menu($procId, [string]$menu, [string]$itemLike) {
  Assert-DesktopConnected (Get-Process -Id $procId)
  $main = $AE::FromHandle((Get-Process -Id $procId).MainWindowHandle)
  $m = Find-TopMenu $main $menu
  if (-not $m) { throw "$menu menu not found" }
  $ec = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern)
  try { $ec.Expand() } catch { if (Test-UiaTimeout $_) { throw (New-Object TimeoutException("Studio Pro didn't answer UI Automation while opening the $menu menu (0x80131505).")) }; throw }
  # the items render a moment after the menu opens; the first View > Marketplace try missed them
  $until = (Get-Date).AddSeconds(5)
  try {
    do { Start-Sleep -Milliseconds 500; $i = Find-Uia $m $Desc $Any "$menu > $itemLike" { (Read-Uia $_ Name) -like $itemLike } -First } until ($i -or (Get-Date) -gt $until)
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
  Invoke-El $i "$menu > $itemLike"
}
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class M {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  public static void Click(int x, int y) { SetCursorPos(x, y); mouse_event(2, 0, 0, 0, UIntPtr.Zero); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
}
'@
[M]::SetProcessDPIAware() | Out-Null  # physical pixels; the screen is scaled 150%
# The machine-wide input lock shared with studio-agentic: one agent at a time on the mouse and keyboard.
. (Join-Path $PSScriptRoot 'input-lock.ps1')
. (Join-Path $PSScriptRoot 'desktop-state.ps1')   # whether the session Studio Pro runs in has a desktop to drive
Assert-UiInputLock   # taken as this file loads, so a script that loads it has the lock before its first UI
                     # Automation call or click, and refuses while another agent holds it
# Bring the app's Studio Pro forward (Alt tap only when another process is in front, then Esc to disarm the
# menu bar) and refuse to go on unless one of its windows is in front. First of all it takes the input
# lock, or refuses while another agent holds it.
function Assert-Front($p) {
  Assert-UiInputLock
  Assert-DesktopUsable $p
  # a minimized window keeps its UI Automation tree but draws nothing, and its Run menu lists no items
  if ([W]::IsIconic($p.MainWindowHandle)) { [W]::ShowWindow($p.MainWindowHandle, 9) | Out-Null; Start-Sleep -Milliseconds 800 }
  $fgPid = 0; try { $fgPid = $AE::FromHandle([W]::GetForegroundWindow()).Current.ProcessId } catch {}
  if ($fgPid -ne $p.Id) {
    [W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    [W]::SetForegroundWindow($p.MainWindowHandle) | Out-Null; Start-Sleep -Milliseconds 600
    # check before the Esc, so a refused switch can't send it to another app (or another Studio Pro)
    try { $fgPid = $AE::FromHandle([W]::GetForegroundWindow()).Current.ProcessId } catch {}
    if ($fgPid -ne $p.Id) { throw 'Studio Pro for the app is not in the foreground; not acting' }
    Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 200
  }
  if ($fgPid -ne $p.Id) { throw 'Studio Pro for the app is not in the foreground; not acting' }
}
function Click-El($p, $e, [switch]$Double) {
  Assert-Front $p
  if (-not $e -or $e.Current.BoundingRectangle.IsEmpty -or $e.Current.BoundingRectangle.Width -eq 0) { throw "No on-screen element to click" }
  $r = $e.Current.BoundingRectangle; $x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)
  # refuse unless the element itself (or something inside it) is what's at that point: an open menu or
  # popup over it would otherwise take the click
  $at = $AE::FromPoint((New-Object Windows.Point($x, $y))); $want = $e.GetRuntimeId() -join '.'
  $walk = [Windows.Automation.TreeWalker]::ControlViewWalker; $hitOk = $false
  for ($a = $at; $a; $a = $walk.GetParent($a)) { if (($a.GetRuntimeId() -join '.') -eq $want) { $hitOk = $true; break } }
  if (-not $hitOk) { throw "Something else is over '$($e.Current.Name)' at $x,$y ($(Line $at)); not clicking" }
  [M]::Click($x, $y); if ($Double) { Start-Sleep -Milliseconds 80; [M]::Click($x, $y) }
  "clicked '$($e.Current.Name)' at $x,$y"
}
function Save-Shot([string]$path) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object Drawing.Bitmap $b.Width, $b.Height
  [Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $bmp.Save($path); $bmp.Dispose()
}
