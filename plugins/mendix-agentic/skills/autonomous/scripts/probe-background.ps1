# Finds out which Studio Pro steps work with Studio Pro BEHIND other windows (SPB-063): no Assert-Front, no key, no
# real mouse. Every step only uses UI Automation patterns or posted window messages, and checks afterwards that Studio
# Pro still isn't in front. Run it on a throwaway or proof app, never on an app someone is working in: -Invoke opens
# App Settings (then cancels it) and presses File > Save All.
# Studio Pro must already be behind another window when it starts; it refuses otherwise rather than move anything.
# Prints one line per step (PASS / FAIL / SKIP, whether Studio Pro came to the front, detail) and a JSON summary.
# -Behind <pid>: on a machine nobody is using, the window of that process is put back in front after any step that
# brought Studio Pro forward, and the probe carries on; without it, the probe stops at the first such step.
# Usage: powershell -NoProfile -File probe-background.ps1 -Mpr <full path to the .mpr> [-Invoke] [-Json <out.json>] [-Behind <pid>]
param([Parameter(Mandatory = $true)][string]$Mpr, [switch]$Invoke, [string]$Json, [int]$Behind)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'ui.ps1')
try {   # ui.ps1 took the input lock as it loaded; the finally at the end releases it
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class ProbeMsg {
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
}
'@
$p = Get-MprStudioPro $Mpr
$version = (Get-Item -LiteralPath $p.Path).VersionInfo.ProductVersion
$main = $AE::FromHandle($p.MainWindowHandle)
# every search goes through Find-Uia (Find-TopMenu for the top menus) and every read through Read-Uia (SPB-118)
function Get-FgPid { Get-ForegroundPid }
if ([BoxInput]::IsIconic($p.MainWindowHandle)) { throw 'Studio Pro is minimized; restore it, then put another window in front of it' }
if ((Get-FgPid) -eq $p.Id) { throw 'Studio Pro is in front; click another window first (this probe never moves windows)' }
$results = New-Object System.Collections.ArrayList
function Step([string]$name, [scriptblock]$body) {
  $ok = $false; $detail = ''
  try { $r = & $body; $ok = [bool]$r[0]; $detail = "$($r[1])" } catch { $detail = "error: $($_.Exception.Message)" }
  Start-Sleep -Milliseconds 300
  $front = (Get-FgPid) -eq $p.Id
  $state = if ($detail -like 'skip:*') { 'SKIP' } elseif ($ok -and -not $front) { 'PASS' } else { 'FAIL' }
  [void]$results.Add([ordered]@{ step = $name; result = $state; cameToFront = $front; detail = $detail })
  '{0,-4} {1,-34} front={2,-5} {3}' -f $state, $name, $front, $detail
  if ($front -and -not $Behind) { throw "Studio Pro came to the front during '$name'; stopping so nothing else moves. Click another window and run again to test the rest." }
  if ($front) {
    $w = (Get-Process -Id $Behind).MainWindowHandle
    [BoxInput]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [BoxInput]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    [BoxInput]::SetForegroundWindow($w) | Out-Null; Start-Sleep -Milliseconds 800
    if ((Get-FgPid) -ne $Behind) { throw "couldn't put pid $Behind back in front after '$name'; stopping" }
  }
}
function Patterns($e) { ($e.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName -replace 'PatternIdentifiers.Pattern', '' }) -join ',' }
# a top menu's items, listed with the menu expanded in the background; collapses it again
function Probe-Menu([string]$menu, [string[]]$want) {
  $m = Find-TopMenu $main $menu
  if (-not $m) { return $false, "$menu menu not found" }
  $ec = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern); $ec.Expand()
  try {
    $until = (Get-Date).AddSeconds(5); $found = @()
    do { Start-Sleep -Milliseconds 400; $items = @(Find-Uia $m $Desc $Any "the $menu menu's items" { (Read-Uia $_ ControlType) -eq $CT::MenuItem }); $found = @($want | Where-Object { $w = $_; $items | Where-Object { (Read-Uia $_ Name) -like $w } }) } until ($found.Count -eq $want.Count -or (Get-Date) -gt $until)
    $enabled = @($want | ForEach-Object { $w = $_; $i = $items | Where-Object { (Read-Uia $_ Name) -like $w } | Select-Object -First 1; if ($i) { "$w=$(if (Read-Uia $i IsEnabled) { 'on' } else { 'off' })" } else { "$w=missing" } })
    return ($found.Count -eq $want.Count), "$($items.Count) items; $($enabled -join ', ')"
  } finally { Close-Menu $ec }
}
# context-menu items Studio Pro shows anywhere (popups are their own top-level windows)
function Get-ContextItems { @(@(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" { (Read-Uia $_ NativeWindowHandle) -ne [int]$p.MainWindowHandle } | ForEach-Object { Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'the context menu''s items' }) | Where-Object { -not (Read-Uia $_ IsOffscreen) }) }
# closes an open context menu without a key: Esc posted to the popup's own window
function Close-ContextMenu {
  foreach ($w in @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" { (Read-Uia $_ NativeWindowHandle) -ne [int]$p.MainWindowHandle -and @(Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'a popup''s menu items').Count })) {
    $h = [IntPtr][int](Read-Uia $w NativeWindowHandle)
    [void][ProbeMsg]::PostMessage($h, 0x100, [IntPtr]0x1B, [IntPtr]::Zero); [void][ProbeMsg]::PostMessage($h, 0x101, [IntPtr]0x1B, [IntPtr]::Zero)
  }
  Start-Sleep -Milliseconds 600
  (Get-ContextItems).Count -eq 0
}
$rows = { @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) "the App Explorer's rows" { -not (Read-Uia $_ IsOffscreen) }) }
# 11.17 names a node row "Expand <label> <label>" / "Collapse <label> <label>"; earlier versions name it "<label>"
function Label($r) { $n = Read-Uia $r Name; if ($n -match "^(?:Expand|Collapse) (.+?) \1") { $Matches[1] } else { $n } }
# the explorer only exposes the rows on screen (11.17): scroll it to the top, where the app node is
"Studio Pro $version, pid $($p.Id); $Mpr"
Step 'App Explorer scroll to top' {
  $first = & $rows | Where-Object { (Read-Uia $_ Name) -match '^(?:Expand|Collapse) ' -or (Label $_) -like "App '*" -or (Label $_) -in 'Settings', 'System' } | Select-Object -First 1
  if (-not $first) { return $false, 'no explorer node row on screen' }
  for ($n = $first; $n; $n = [Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($n)) {
    try { $c = $n.GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern); if ($c.Current.VerticallyScrollable) { $c.SetScrollPercent(-1, 0); Start-Sleep -Milliseconds 800; return $true, 'scrolled' } } catch {}
  }
  $true, 'nothing to scroll'
}
$appRow = & $rows | Where-Object { (Label $_) -like "App '*" } | Select-Object -First 1
# a row to aim the context menu at: the first explorer row that isn't the app node or another pane's row
$target = & $rows | Where-Object { ($rn = Read-Uia $_ Name) -and (Label $_) -notlike "App '*" -and $rn -notlike '*ViewModel' } | Select-Object -First 1
Step 'File > Save All listed' { Probe-Menu 'File' @('Save All*') }
Step 'Run > Run Locally / Stop listed' { Probe-Menu 'Run' @('Run Locally*', 'Stop*') }
Step 'Version Control > Commit listed' { Probe-Menu 'Version Control' @('Commit*') }
Step 'App Explorer row patterns' {
  if (-not $target) { return $false, 'no App Explorer row on screen' }
  $true, "row '$(Read-Uia $target Name)': $(Patterns $target); app node: $(if ($appRow) { Patterns $appRow } else { 'not found' })"
}
Step 'App Explorer row select' {
  if (-not $target) { return $false, 'no App Explorer row on screen' }
  $s = $target.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern); $s.Select(); Start-Sleep -Milliseconds 400
  $s.Current.IsSelected, "selected '$(Read-Uia $target Name)': $($s.Current.IsSelected)"
}
Step 'App node expand button' {
  if (-not $appRow) { return $false, 'app node not found' }
  $b = Find-Uia $appRow $Desc (Cond $AE::ControlTypeProperty $CT::Button) "the app node's expand button" -First
  $ec = $null; try { $ec = $appRow.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern) } catch {}
  $true, "row expand pattern: $(if ($ec) { $ec.Current.ExpandCollapseState } else { 'none' }); button: $(if ($b) { Patterns $b } else { 'none' })"
}
$settings = & $rows | Where-Object { (Label $_) -eq 'Settings' } | Select-Object -First 1
# the button toggles: only on a node 11.17 names as closed ("Expand ..."), so an open one is never collapsed
if (-not $settings -and $appRow -and (Read-Uia $appRow Name) -like 'Expand *') {
  Step 'App node expanded by its button' {
    $b = Find-Uia $appRow $Desc (Cond $AE::ControlTypeProperty $CT::Button) "the app node's expand button" -First
    if (-not $b) { return $false, 'no expand button on the app node' }
    $b.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); Start-Sleep -Seconds 2
    $script:settings = & $rows | Where-Object { (Label $_) -eq 'Settings' } | Select-Object -First 1
    [bool]$script:settings, "invoked; Settings row now $(if ($script:settings) { 'on screen' } else { 'still missing' })"
  }
}
Step 'Settings row patterns' {
  if (-not $settings) { return $false, 'no Settings row on screen (app node collapsed?)' }
  $true, (Patterns $settings)
}
if ($Invoke) {
  Step 'Settings row opens App Settings' {
    if (-not $settings) { return $false, 'skip: no Settings row on screen' }
    $how = $null
    try { $settings.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); $how = 'Invoke' } catch {}
    if (-not $how) { try { $settings.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep -Milliseconds 300; $h = [IntPtr]$p.MainWindowHandle; [void][ProbeMsg]::PostMessage($h, 0x100, [IntPtr]0x0D, [IntPtr]::Zero); [void][ProbeMsg]::PostMessage($h, 0x101, [IntPtr]0x0D, [IntPtr]::Zero); $how = 'select + posted Enter' } catch {} }
    if (-not $how) { return $false, 'no Invoke or SelectionItem on the row' }
    $d = Wait-Dialog $p { (Read-Uia $_ Name) -eq 'App Settings' } 15
    if (-not $d) { return $false, "$how sent; App Settings didn't open" }
    Press (Find-In $d 'Cancel' $CT::Button); Start-Sleep -Milliseconds 800
    $true, "opened by $how, then cancelled"
  }
}
Step 'Context menu by UIA3 ShowContextMenu' {
  if (-not $target) { return $false, 'no App Explorer row on screen' }
  $dll = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\UIAVerify\Interop.UIAutomationClient.dll" -ErrorAction SilentlyContinue | Select-Object -Last 1
  if (-not $dll) { return $false, 'skip: no Interop.UIAutomationClient.dll (Windows SDK) on this machine' }
  if (-not ('ProbeUia3' -as [type])) {
    # loaded first, so the compiled helper finds it at run time (Add-Type's reference alone only serves the compile)
    [void][Reflection.Assembly]::LoadFrom($dll.FullName)
    Add-Type -ReferencedAssemblies $dll.FullName -TypeDefinition @'
using System; using UIAutomationClient;
public static class ProbeUia3 {
  public static string Show(IntPtr main, int[] rid) {
    var u = new CUIAutomation8();
    var root = u.ElementFromHandle(main);
    // UIA3's own search, in C#: the one search in the plugin outside Find-Uia (a probe's; test/uia-find.test.mjs allows it)
    var el = root.FindFirst(TreeScope.TreeScope_Descendants, u.CreatePropertyCondition(30000, rid));
    if (el == null) return "row not found by runtime id";
    var e3 = el as IUIAutomationElement3;
    if (e3 == null) return "no IUIAutomationElement3";
    e3.ShowContextMenu(); return "called";
  }
}
'@
  }
  $before = (Get-ContextItems).Count
  $r = [ProbeUia3]::Show($p.MainWindowHandle, $target.GetRuntimeId())
  Start-Sleep -Milliseconds 1200
  $items = Get-ContextItems
  $names = ($items | Select-Object -First 6 | ForEach-Object { Read-Uia $_ Name }) -join ' / '
  $closed = if ($items.Count) { Close-ContextMenu } else { $true }
  ($items.Count -gt $before), "$r; $($items.Count) menu items ($names); closed without a key: $closed"
}
Step 'Context menu by posted WM_CONTEXTMENU' {
  if (-not $target) { return $false, 'no App Explorer row on screen' }
  # no Select first: selecting a row brought Studio Pro forward on 11.17; this asks for the menu of whatever has focus
  $h = [IntPtr]$p.MainWindowHandle
  [void][ProbeMsg]::PostMessage($h, 0x7B, $h, [IntPtr](-1))   # -1: "from the keyboard", menu for the focused element
  Start-Sleep -Milliseconds 1200
  $items = Get-ContextItems
  $names = ($items | Select-Object -First 6 | ForEach-Object { Read-Uia $_ Name }) -join ' / '
  $closed = if ($items.Count) { Close-ContextMenu } else { $true }
  ($items.Count -gt 0), "$($items.Count) menu items ($names); closed without a key: $closed"
}
if ($Invoke) {
  $mtime = { (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc }
  Step 'File > Save All invoked' {
    Invoke-Menu $p 'File' 'Save All*'; Start-Sleep -Seconds 2
    $open = @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -ne 'Progress' })
    ($open.Count -eq 0), "invoked; dialogs after: $(if ($open) { $open -join ', ' } else { 'none' })"
  }
}
$summary = [ordered]@{ studioPro = $version; mpr = $Mpr; at = (Get-Date).ToString('yyyy-MM-dd HH:mm'); steps = $results }
if ($Json) { $summary | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $Json -Encoding utf8 }
$summary | ConvertTo-Json -Depth 5 -Compress
} finally { Exit-UiInputLock }   # release the input lock however the script ends
