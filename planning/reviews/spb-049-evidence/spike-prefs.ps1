# SPB-049 spike: open Preferences in one Studio Pro and close it without changing anything (Cancel, then OK).
param([Parameter(Mandatory)][string]$Mpr, [ValidateSet('Cancel', 'OK')][string]$Button = 'Cancel')
$suite = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a4df77283c50ba0cd\plugins\mendix-agentic\skills'
. "$suite\autonomous\scripts\ui.ps1"
try {
  $p = Get-MprStudioPro $Mpr
  "studiopro pid $($p.Id): opening Preferences"
  $menus = @('Edit', 'File')
  $done = $false
  foreach ($m in $menus) { try { Invoke-Menu $p $m '*Preferences*'; $done = $true; "via $m menu"; break } catch { "  $m menu: $($_.Exception.Message)" } }
  if (-not $done) { throw 'no Preferences menu item' }
  $d = Wait-Dialog $p { $_.Current.Name -like '*Preferences*' } 30
  if (-not $d) { throw "Preferences didn't open; dialogs: $((Get-Dialogs $p | ForEach-Object { $_.Current.Name }) -join ', ')" }
  "dialog: $($d.Current.Name)"
  Start-Sleep -Seconds 3
  $b = Find-In $d $Button $CT::Button
  if (-not $b) { throw "no $Button button" }
  Press $b
  Start-Sleep -Seconds 3
  "pressed $Button; dialogs left: $((Get-Dialogs $p | ForEach-Object { $_.Current.Name }) -join ', ')"
} finally { Exit-UiInputLock }
