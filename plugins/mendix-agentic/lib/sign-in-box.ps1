# Looks for Studio Pro's version-control sign-in box (its "Sign In" window, "Please enter the username and password for
# the version control server") in the Studio Pro that has the .mpr open, for lib/sign-in-box.mjs (SPB-074).
# READ-ONLY: it reads window names and texts through UI Automation and nothing else. It never clicks, types, focuses,
# moves, closes or brings anything forward, so it needs no input lock and can run while another agent drives the
# machine. Only a person answers the box.
# Prints one JSON line and exits 0 when it could look:
#   { "ok": true, "pid": <studiopro pid>, "signIn": true|false, "match": "name"|"text"|null, "windows": [<names>] }
# and { "ok": false, "error": "<why>" } (exit 0 too) when it couldn't (Studio Pro not open on the .mpr, UI Automation
# failed). -Tree adds "tree": the sign-in box's elements (type, name, automation id), for evidence.
# Usage: powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File sign-in-box.ps1 -Mpr <full .mpr path> [-Tree]
# -ProcessName: the program that must hold the lock, Studio Pro; only the tests change it, for a stand-in window.
param([Parameter(Mandatory = $true)][string]$Mpr, [switch]$Tree, [string]$ProcessName = 'studiopro')
$ErrorActionPreference = 'Stop'
function Out-Result($o) { $o | ConvertTo-Json -Compress -Depth 5; exit 0 }
try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $AE = [Windows.Automation.AutomationElement]
  $kids = [Windows.Automation.TreeScope]::Children
  $desc = [Windows.Automation.TreeScope]::Descendants
  $id = try { (Get-Content -LiteralPath "$Mpr.lock" -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
  $p = if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq $ProcessName } }
  if (-not $p) { Out-Result ([ordered]@{ ok = $false; error = "Studio Pro isn't open on $Mpr (no running $ProcessName in its lock file)" }) }
  # Studio Pro's dialogs: its other top-level windows, and the windows inside its main one (as ui.ps1's Get-Dialogs)
  $wins = @($AE::RootElement.FindAll($kids, (New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty, $p.Id))) |
    Where-Object { $_.Current.NativeWindowHandle -ne [int]$p.MainWindowHandle })
  $main = $null
  if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
    $main =$AE::FromHandle($p.MainWindowHandle)
    $wins += @($main.FindAll($kids, (New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [Windows.Automation.ControlType]::Window))))
  }
  $wins = @($wins | Where-Object { $_.Current.Name -ne 'Notification Stack' })
  $box = $null; $match = $null
  # by its title, the main window too: Windows may call an unowned box the process's main window
  $titled = @($wins) + @(if ($main) { $main })
  foreach ($w in $titled) {
    if ($w.Current.Name -eq 'Sign In') { $box = $w; $match = 'name'; break }
  }
  if (-not $box) {
    # a box with another title but Studio Pro's own words (seen on 11.15, SPB-069); dialogs only, never the main window
    foreach ($w in $wins) {
      $t = @($w.FindAll($desc, [Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.Name -like '*username and password*version control*' })
      if ($t.Count) { $box = $w; $match = 'text'; break }
    }
  }
  $out = [ordered]@{ ok = $true; pid = $p.Id; signIn = [bool]$box; match = $match; windows = @($wins | ForEach-Object { $_.Current.Name } | Where-Object { $_ }) }
  if ($Tree -and $box) {
    $out.tree = @(@($box) + @($box.FindAll($desc, [Windows.Automation.Condition]::TrueCondition)) | ForEach-Object {
      [ordered]@{ type = $_.Current.ControlType.ProgrammaticName; name = $_.Current.Name; id = $_.Current.AutomationId } })
  }
  Out-Result $out
} catch {
  Out-Result ([ordered]@{ ok = $false; error = "UI Automation failed: $($_.Exception.Message)" })
}
