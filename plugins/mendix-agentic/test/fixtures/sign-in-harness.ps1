# SPB-150 test harness (sign-in-box-close.test.mjs): runs the real Expect (sp-merge.ps1) and Close-AfterSignIn /
# Get-SignInRefusal (ui.ps1) on fake windows, with a fake clock, no UI Automation and no Studio Pro. The windows follow
# what 11.12.6 did with no saved sign-in: Sign In over Prepare commit; Sign In cancelled, Prepare commit stays, and the
# Commit window opens a few seconds later anyway. Prints one JSON array: per case, the windows left open, the buttons
# pressed (window:button) and the failure text.
param([Parameter(Mandatory)][string]$Scripts)
$ErrorActionPreference = 'Stop'
function Fns($file) { $ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts $file), [ref]$null, [ref]$null); $ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) }
foreach ($f in (Fns 'ui.ps1') | Where-Object Name -in 'Close-AfterSignIn', 'Get-SignInRefusal') { . ([scriptblock]::Create($f.Extent.Text)) }
foreach ($f in (Fns 'sp-merge.ps1') | Where-Object Name -in 'Expect') { . ([scriptblock]::Create($f.Extent.Text)) }

$CT = @{ Button = 'Button' }
# the fake clock: Start-Sleep moves it, so waits cost nothing
$script:now = [datetime]'2026-12-17T12:00:00'
function Get-Date { $script:now }
function Start-Sleep([int]$Seconds = 0, [int]$Milliseconds = 0) { $script:now = $script:now.AddSeconds($Seconds).AddMilliseconds($Milliseconds) }
function Win($name) { $w = [pscustomobject]@{ Current = [pscustomobject]@{ Name = $name } }; $w | Add-Member ScriptMethod GetCurrentPattern { param($x) throw 'no window pattern' }; $w }
function Read-Uia($el, [string]$prop, [string]$what = '') { $el.Current.$prop }
function Find-In($dlg, [string]$name, $type = $null) { if ($name -eq 'Cancel' -and $dlg.Current.Name -ne 'Error') { [pscustomobject]@{ Win = $dlg.Current.Name; Btn = 'Cancel' } } }
function Find-Button($dlg, [string]$name) { [pscustomobject]@{ Win = $dlg.Current.Name; Btn = $name } }
function Press($b, [string]$what = '') {
  if ($script:stuck -contains $b.Win) { return }
  $script:pressed += "$($b.Win):$($b.Btn)"
  $script:open = @($script:open | Where-Object { $_ -ne $b.Win })
  if ($b.Win -eq 'Sign In') { $script:commitAt = $script:now.AddSeconds(4) }
}
function Get-Dialogs($p) {
  if ($script:commitAt -and $script:now -ge $script:commitAt) { $script:commitAt = $null; $script:open += 'Commit' }
  @($script:open | ForEach-Object { Win $_ })
}
function Wait-Dialog($p, [scriptblock]$match, [int]$seconds = 30) { Get-Dialogs $p | Where-Object $match | Select-Object -First 1 }
function Fail($m) { throw "FAILED: $m" }
$p = $null
$out = @()
function Case($name, [string[]]$stuck = @()) {
  $script:open = @('Sign In', 'Prepare commit'); $script:pressed = @(); $script:commitAt = $null; $script:stuck = $stuck
  $failed = try { $null = Expect @('Commit') 90; $null } catch { "$_" }
  # whatever Studio Pro still had to open has opened by now
  Start-Sleep -Seconds 30
  $script:out += [pscustomobject]@{ name = $name; open = @(Get-Dialogs $p | ForEach-Object { $_.Current.Name }); pressed = @($script:pressed); failed = $failed }
}
Case 'closes-what-follows'
Case 'commit-window-stuck' -stuck 'Commit'
$out | ConvertTo-Json -Depth 4 -Compress
