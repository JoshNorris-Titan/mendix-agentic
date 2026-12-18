# UI helpers for run-app.ps1 (from the studio-pro-box spikes). Dot-source it. Everything targets the Studio Pro process
# run-app.ps1 found by the app's .mpr.lock, never "the first studiopro", because another app's may be open beside it.
$ErrorActionPreference = 'Stop'
# the UI Automation names and the bounded helpers (Find-Uia, Read-Uia, Invoke-Uia, Find-TopMenu...): uia.ps1 (SPB-095, SPB-118)
. (Join-Path $PSScriptRoot 'uia.ps1')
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
# an element in one line, for a message (read with Read-Uia, SPB-118; an element gone away reads as blanks)
function Line($e) { $t = Read-Uia $e ControlType; "{0} | {1} | {2}" -f $(if ($t) { $t.ProgrammaticName.Replace('ControlType.', '') }), (Read-Uia $e Name), (Read-Uia $e AutomationId) }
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
  # the window in front from Windows, not UI Automation (uia.ps1 Get-ForegroundPid, SPB-118)
  $fgPid = Get-ForegroundPid
  if ($fgPid -ne $p.Id) {
    [W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    [W]::SetForegroundWindow($p.MainWindowHandle) | Out-Null; Start-Sleep -Milliseconds 600
    # check before the Esc, so a refused switch can't send it to another app (or another Studio Pro)
    $fgPid = Get-ForegroundPid
    if ($fgPid -ne $p.Id) { throw 'Studio Pro for the app is not in the foreground; not acting' }
    Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 200
  }
  if ($fgPid -ne $p.Id) { throw 'Studio Pro for the app is not in the foreground; not acting' }
}
function Click-El($p, $e, [switch]$Double) {
  Assert-Front $p
  # read with Read-Uia (SPB-118): a read Studio Pro doesn't answer is a named TimeoutException, not an empty rectangle
  $r = if ($e) { Read-Uia $e BoundingRectangle 'where the element to click is' }
  if (-not $r -or $r.IsEmpty -or $r.Width -eq 0) { throw "No on-screen element to click" }
  $name = Read-Uia $e Name; $x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)
  # refuse unless the element itself (or something inside it) is what's at that point: an open menu or
  # popup over it would otherwise take the click
  $at = $AE::FromPoint((New-Object Windows.Point($x, $y))); $want = $e.GetRuntimeId() -join '.'
  $walk = [Windows.Automation.TreeWalker]::ControlViewWalker; $hitOk = $false
  for ($a = $at; $a; $a = $walk.GetParent($a)) { if (($a.GetRuntimeId() -join '.') -eq $want) { $hitOk = $true; break } }
  if (-not $hitOk) { throw "Something else is over '$name' at $x,$y ($(Line $at)); not clicking" }
  [M]::Click($x, $y); if ($Double) { Start-Sleep -Milliseconds 80; [M]::Click($x, $y) }
  "clicked '$name' at $x,$y"
}
function Save-Shot([string]$path) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object Drawing.Bitmap $b.Width, $b.Height
  [Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $bmp.Save($path); $bmp.Dispose()
}
