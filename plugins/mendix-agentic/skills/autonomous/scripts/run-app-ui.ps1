# UI helpers for run-app.ps1 (from studio-pro-box SPB-015). Dot-source it. Everything targets the Studio Pro process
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
# Top-level windows owned by the app's Studio Pro process (dialogs are separate top-level windows)
function Get-TopWindows($procId) { $AE::RootElement.FindAll($Kids, (Cond $AE::ProcessIdProperty $procId)) }
function Wait-Window($procId, [scriptblock]$match, $seconds = 15) {
  $until = (Get-Date).AddSeconds($seconds)
  do {
    $w = Get-TopWindows $procId | Where-Object $match | Select-Object -First 1
    if ($w) { return $w }
    # some dialogs are children of the main window rather than top-level
    $main = $AE::FromHandle((Get-Process -Id $procId).MainWindowHandle)
    $w = $main.FindAll($Kids, (Cond $AE::ControlTypeProperty $CT::Window)) | Where-Object $match | Select-Object -First 1
    if ($w) { return $w }
    Start-Sleep -Milliseconds 500
  } until ((Get-Date) -gt $until)
  $null
}
function Invoke-El($e) { $e.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
function Open-Menu($procId, [string]$menu, [string]$itemLike) {
  $main = $AE::FromHandle((Get-Process -Id $procId).MainWindowHandle)
  $m = $main.FindAll($Desc, (Cond $AE::NameProperty $menu)) | Where-Object { $_.Current.ControlType -eq $CT::MenuItem } | Select-Object -First 1
  if (-not $m) { throw "$menu menu not found" }
  $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
  # the items render a moment after the menu opens; the first View > Marketplace try missed them
  $until = (Get-Date).AddSeconds(5)
  do { Start-Sleep -Milliseconds 500; $i = $m.FindAll($Desc, $Any) | Where-Object { $_.Current.Name -like $itemLike } | Select-Object -First 1 } until ($i -or (Get-Date) -gt $until)
  if (-not $i) { $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Collapse(); throw "$menu > $itemLike not found" }
  if (-not $i.Current.IsEnabled) { $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Collapse(); throw "$menu > $itemLike is disabled" }
  Invoke-El $i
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
# The machine-wide input lock shared with studio-agentic (SPB-250): one agent at a time on the mouse and keyboard.
. (Join-Path $PSScriptRoot 'input-lock.ps1')
Assert-UiInputLock   # taken as this file loads, so a script that loads it has the lock before its first UI
                     # Automation call or click, and refuses while another agent holds it (SPB-250)
# Bring the app's Studio Pro forward (Alt tap only when another process is in front, then Esc to disarm the
# menu bar, per SPB-014) and refuse to go on unless one of its windows is in front. First of all it takes the input
# lock, or refuses while another agent holds it (SPB-250).
function Assert-Front($p) {
  Assert-UiInputLock
  # a minimized window keeps its UI Automation tree but draws nothing, and its Run menu lists no items (SPB-070/073)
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
