# Finds out which Studio Pro steps work with Studio Pro BEHIND other windows (SPB-063): no Assert-Front, no key, no
# real mouse. Every step only uses UI Automation patterns or posted window messages, and checks afterwards that Studio
# Pro still isn't in front. Run it on a throwaway or proof app, never on an app someone is working in: -Invoke opens
# App Settings (then cancels it) and presses File > Save All.
# Studio Pro must already be behind another window when it starts; it refuses otherwise rather than move anything.
# Prints one line per step (PASS / FAIL / SKIP, whether Studio Pro came to the front, detail) and a JSON summary.
# Usage: powershell -NoProfile -File probe-background.ps1 -Mpr <full path to the .mpr> [-Invoke] [-Json <out.json>]
param([Parameter(Mandatory = $true)][string]$Mpr, [switch]$Invoke, [string]$Json)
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
function Get-FgPid { try { $AE::FromHandle([BoxInput]::GetForegroundWindow()).Current.ProcessId } catch { 0 } }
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
  if ($front) { throw "Studio Pro came to the front during '$name'; stopping so nothing else moves. Click another window and run again to test the rest." }
}
function Patterns($e) { ($e.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName -replace 'PatternIdentifiers.Pattern', '' }) -join ',' }
# a top menu's items, listed with the menu expanded in the background; collapses it again
function Probe-Menu([string]$menu, [string[]]$want) {
  $m = $main.FindAll($Desc, (Cond $AE::NameProperty $menu)) | Where-Object { $_.Current.ControlType -eq $CT::MenuItem } | Select-Object -First 1
  if (-not $m) { return $false, "$menu menu not found" }
  $ec = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern); $ec.Expand()
  try {
    $until = (Get-Date).AddSeconds(5); $found = @()
    do { Start-Sleep -Milliseconds 400; $items = @($m.FindAll($Desc, $Any) | Where-Object { $_.Current.ControlType -eq $CT::MenuItem }); $found = @($want | Where-Object { $w = $_; $items | Where-Object { $_.Current.Name -like $w } }) } until ($found.Count -eq $want.Count -or (Get-Date) -gt $until)
    $enabled = @($want | ForEach-Object { $w = $_; $i = $items | Where-Object { $_.Current.Name -like $w } | Select-Object -First 1; if ($i) { "$w=$(if ($i.Current.IsEnabled) { 'on' } else { 'off' })" } else { "$w=missing" } })
    return ($found.Count -eq $want.Count), "$($items.Count) items; $($enabled -join ', ')"
  } finally { try { $ec.Collapse() } catch {} }
}
# context-menu items Studio Pro shows anywhere (popups are their own top-level windows)
function Get-ContextItems { @(@($AE::RootElement.FindAll($Kids, (Cond $AE::ProcessIdProperty $p.Id)) | ForEach-Object { $_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)) }) | Where-Object { -not $_.Current.IsOffscreen }) }
# closes an open context menu without a key: Esc posted to the popup's own window
function Close-ContextMenu {
  foreach ($w in @($AE::RootElement.FindAll($Kids, (Cond $AE::ProcessIdProperty $p.Id)) | Where-Object { $_.Current.NativeWindowHandle -ne $p.MainWindowHandle -and $_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)).Count })) {
    $h = [IntPtr]$w.Current.NativeWindowHandle
    [void][ProbeMsg]::PostMessage($h, 0x100, [IntPtr]0x1B, [IntPtr]::Zero); [void][ProbeMsg]::PostMessage($h, 0x101, [IntPtr]0x1B, [IntPtr]::Zero)
  }
  Start-Sleep -Milliseconds 600
  (Get-ContextItems).Count -eq 0
}
$rows = { @($main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::DataItem)) | Where-Object { -not $_.Current.IsOffscreen }) }
$appRow = & $rows | Where-Object { $_.Current.Name -like "App '*" } | Select-Object -First 1
# a document row to aim the context menu at: the first row after the app node's own rows that isn't the app node
$target = & $rows | Where-Object { $_.Current.Name -and $_.Current.Name -notlike "App '*" -and $_.Current.Name -notlike '*ViewModel' } | Select-Object -First 1

"Studio Pro $version, pid $($p.Id); $Mpr"
Step 'File > Save All listed' { Probe-Menu 'File' @('Save All*') }
Step 'Run > Run Locally / Stop listed' { Probe-Menu 'Run' @('Run Locally*', 'Stop*') }
Step 'Version Control > Commit listed' { Probe-Menu 'Version Control' @('Commit*') }
Step 'App Explorer row patterns' {
  if (-not $target) { return $false, 'no App Explorer row on screen' }
  $true, "row '$($target.Current.Name)': $(Patterns $target); app node: $(if ($appRow) { Patterns $appRow } else { 'not found' })"
}
Step 'App Explorer row select' {
  if (-not $target) { return $false, 'no App Explorer row on screen' }
  $s = $target.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern); $s.Select(); Start-Sleep -Milliseconds 400
  $s.Current.IsSelected, "selected '$($target.Current.Name)': $($s.Current.IsSelected)"
}
Step 'App node expand button' {
  if (-not $appRow) { return $false, 'app node not found' }
  $b = $appRow.FindFirst($Desc, (Cond $AE::ControlTypeProperty $CT::Button))
  $ec = $null; try { $ec = $appRow.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern) } catch {}
  $true, "row expand pattern: $(if ($ec) { $ec.Current.ExpandCollapseState } else { 'none' }); button: $(if ($b) { Patterns $b } else { 'none' })"
}
$settings = & $rows | Where-Object { $_.Current.Name -eq 'Settings' } | Select-Object -First 1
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
    $d = Wait-Dialog $p { $_.Current.Name -eq 'App Settings' } 15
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
    Add-Type -ReferencedAssemblies $dll.FullName -TypeDefinition @'
using System; using UIAutomationClient;
public static class ProbeUia3 {
  public static string Show(IntPtr main, int[] rid) {
    var u = new CUIAutomation8();
    var root = u.ElementFromHandle(main);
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
  $names = ($items | Select-Object -First 6 | ForEach-Object { $_.Current.Name }) -join ' / '
  $closed = if ($items.Count) { Close-ContextMenu } else { $true }
  ($items.Count -gt $before), "$r; $($items.Count) menu items ($names); closed without a key: $closed"
}
Step 'Context menu by posted WM_CONTEXTMENU' {
  if (-not $target) { return $false, 'no App Explorer row on screen' }
  $target.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep -Milliseconds 300
  $h = [IntPtr]$p.MainWindowHandle
  [void][ProbeMsg]::PostMessage($h, 0x7B, $h, [IntPtr](-1))   # -1: "from the keyboard", menu for the focused element
  Start-Sleep -Milliseconds 1200
  $items = Get-ContextItems
  $names = ($items | Select-Object -First 6 | ForEach-Object { $_.Current.Name }) -join ' / '
  $closed = if ($items.Count) { Close-ContextMenu } else { $true }
  ($items.Count -gt 0), "$($items.Count) menu items ($names); closed without a key: $closed"
}
if ($Invoke) {
  $mtime = { (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc }
  Step 'File > Save All invoked' {
    Invoke-Menu $p 'File' 'Save All*'; Start-Sleep -Seconds 2
    $open = @(Get-Dialogs $p | Where-Object { $_.Current.Name -ne 'Progress' } | ForEach-Object { $_.Current.Name })
    ($open.Count -eq 0), "invoked; dialogs after: $(if ($open) { $open -join ', ' } else { 'none' })"
  }
}
$summary = [ordered]@{ studioPro = $version; mpr = $Mpr; at = (Get-Date).ToString('yyyy-MM-dd HH:mm'); steps = $results }
if ($Json) { $summary | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $Json -Encoding utf8 }
$summary | ConvertTo-Json -Depth 5 -Compress
} finally { Exit-UiInputLock }   # release the input lock however the script ends
