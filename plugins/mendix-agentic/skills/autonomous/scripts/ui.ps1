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
  @(@($AE::RootElement.FindAll($Kids, (Cond $AE::ProcessIdProperty $p.Id)) | Where-Object { $_.Current.NativeWindowHandle -ne $p.MainWindowHandle }) +
    @($main.FindAll($Kids, (Cond $AE::ControlTypeProperty $CT::Window)))) | Where-Object { $_.Current.Name -and $_.Current.Name -ne 'Notification Stack' }
}
function Wait-Dialog($p, [scriptblock]$match, [int]$seconds = 30) {
  $until = (Get-Date).AddSeconds($seconds)
  do { $d = Get-Dialogs $p | Where-Object $match | Select-Object -First 1; if ($d) { return $d }; Start-Sleep -Milliseconds 500 } until ((Get-Date) -gt $until)
  $null
}
# a menu item by name; refuses a disabled one
function Invoke-Menu($p, [string]$menu, [string]$itemLike) {
  $main = $AE::FromHandle($p.MainWindowHandle)
  $m = $main.FindAll($Desc, (Cond $AE::NameProperty $menu)) | Where-Object { $_.Current.ControlType -eq $CT::MenuItem } | Select-Object -First 1
  if (-not $m) { throw "$menu menu not found" }
  $ec = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern); $ec.Expand()
  $until = (Get-Date).AddSeconds(5)
  do { Start-Sleep -Milliseconds 400; $i = $m.FindAll($Desc, $Any) | Where-Object { $_.Current.Name -like $itemLike } | Select-Object -First 1 } until ($i -or (Get-Date) -gt $until)
  if (-not $i) { $ec.Collapse(); throw "$menu > $itemLike not found" }
  if (-not $i.Current.IsEnabled) { $ec.Collapse(); throw "$menu > $itemLike is disabled" }
  $i.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
}
# an element in a dialog by AutomationId or name, buttons first: a heading can share a button's name and id
function Find-In($dlg, [string]$name, $type = $null) {
  @($dlg.FindAll($Desc, $Any) | Where-Object { ($_.Current.AutomationId -eq $name -or $_.Current.Name -eq $name) -and $_.Current.IsEnabled -and (-not $type -or $_.Current.ControlType -eq $type) }) |
    Sort-Object { if ($_.Current.ControlType -eq $CT::Button) { 0 } else { 1 } } | Select-Object -First 1
}
function Press($el) { if (-not $el) { throw 'nothing to press' }; $el.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
function Set-Text($el, [string]$text) {
  $v = $el.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern); $v.SetValue($text)
  if ($v.Current.Value -ne $text) { throw "read-back was '$($v.Current.Value)'" }
}
# the text of every message in a dialog (error and information boxes put it in an element with id "message")
# When the ids are missing (11.12.6), the dialog's texts other than its buttons' own words.
function Get-Message($dlg) {
  $m = ($dlg.FindAll($Desc, (Cond $AE::AutomationIdProperty 'message')) | Select-Object -First 1).Current.Name
  if ($m) { return $m }
  $buttons = @($dlg.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ForEach-Object { $_.Current.Name })
  (@($dlg.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Text)) | ForEach-Object { $_.Current.Name } | Where-Object { $_ -and $_ -notin $buttons }) | Select-Object -Unique) -join ' '
}
# a button by its own name or, when it has none (11.12.6; 11.15's message boxes), by the text inside it ("_Yes" for Yes)
function Find-Button($d, [string]$name) {
  $b = Find-In $d $name $CT::Button
  if ($b) { return $b }
  @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | Where-Object { $_.Current.IsEnabled -and @($_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Text)) | Where-Object { ($_.Current.Name -replace '_', '') -eq $name }).Count }) | Select-Object -First 1
}

# SPB-050: when the app has errors, Studio Pro's Commit asks a Warning, "The project contains errors. Do you still
# want to commit?" (_Yes / _No, named only by their text; seen on 11.15), before its Commit window or after. Never Yes:
# an app with errors isn't committed (the ticket's recommended answer, taken under the run's standing pre-approval).
# This answers No (or Cancel), waits for it to close, and returns the failure to report, without "FAILED: " (the
# caller fails or throws with it). sp-merge.ps1 (vc.mjs) and sp-commit.ps1 (commit.mjs) share it. Anything that
# leaves the outcome open (not answered, still open, gone before it could be read) says "still open" or "didn't
# finish", which vc.mjs reads as unsettled (lib/vc-pass.mjs UNSETTLED), so Josh's ask stays spent.
function Get-CommitWarningRefusal($p, $w) {
  $openNow = { [bool](@(Get-Dialogs $p) | Where-Object { $_.Current.Name -eq 'Warning' }) }
  # the button texts (_Yes _No) aren't part of the question
  $m = try { ((Get-Message $w) -replace '(\s+_\w+)+\s*$', '').Trim() } catch { $null }
  if ($null -eq $m) {
    return "the step didn't finish: Studio Pro showed a Warning before committing that closed before it could be read or answered here, so whether anything was committed is unknown. Look at Studio Pro and git log before committing again; if it is still open, answer it No"
  }
  $b = Find-Button $w 'No'; if (-not $b) { $b = Find-Button $w 'Cancel' }
  $pressed = $false
  if ($b) { try { Press $b; $pressed = $true } catch {} }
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
Assert-UiInputLock   # taken as this file loads, so a script that loads it has the lock before its first UI
                     # Automation call or click, and refuses while another agent holds it
# Brings Studio Pro to the front (an Alt tap lets a background process take focus, then Esc disarms the menu bar),
# and refuses to go on unless one of its windows is in front. Menus only show their items then.
# First of all it takes the input lock, or refuses while another agent holds it; every click and key in
# these scripts comes after an Assert-Front.
function Assert-Front($p) {
  Assert-UiInputLock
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
      $over = @($top.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Window))) | Where-Object { -not $_.Current.IsOffscreen -and $_.Current.BoundingRectangle.Contains($x, $y) -and -not $mine[$_.GetRuntimeId() -join '.'] }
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
