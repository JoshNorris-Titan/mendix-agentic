# SPB-150 test harness (sign-in-box-close.test.mjs): runs the real Close-AfterSignIn / Get-SignInRefusal (ui.ps1) and
# Expect / Wait-CommitClosed / Finish-Combine (sp-merge.ps1) on stand-in windows, with a fake clock, no UI Automation and
# no Studio Pro. The windows follow what 11.12.6 did with no saved sign-in: Sign In over Prepare commit; Sign In
# cancelled, Prepare commit stays, and the Commit window opens a few seconds later anyway (4 s measured). Prints one JSON
# array: per case, the windows left open, the buttons pressed (window:button), the failure text and the fake seconds taken.
param([Parameter(Mandatory)][string]$Scripts)
$ErrorActionPreference = 'Stop'
function Fns($file) { $ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts $file), [ref]$null, [ref]$null); $ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) }
Add-Type -AssemblyName UIAutomationClient
foreach ($f in @(@(Fns 'ui.ps1') + @(Fns 'uia.ps1')) | Where-Object Name -in 'Close-AfterSignIn', 'Get-SignInRefusal', 'Test-UiaTimeout', 'Test-UiaGone') { . ([scriptblock]::Create($f.Extent.Text)) }
foreach ($f in (Fns 'sp-commit.ps1') | Where-Object Name -in 'Stop-OnSignIn') { . ([scriptblock]::Create($f.Extent.Text)) }
foreach ($f in (Fns 'sp-merge.ps1') | Where-Object Name -in 'Expect', 'Wait-CommitClosed', 'Finish-Combine') { . ([scriptblock]::Create($f.Extent.Text)) }

$CT = @{ Button = 'Button' }
# the fake clock: Start-Sleep moves it, so waits cost nothing
$script:start = [datetime]'2026-12-17T12:00:00'; $script:now = $script:start
function Get-Date { $script:now }
function Start-Sleep([int]$Seconds = 0, [int]$Milliseconds = 0) { $script:now = $script:now.AddSeconds($Seconds).AddMilliseconds($Milliseconds) }
function Win($name) { $w = [pscustomobject]@{ Current = [pscustomobject]@{ Name = $name } }; $w | Add-Member ScriptMethod GetCurrentPattern { param($x) throw 'no window pattern' }; $w }
function Read-Uia($el, [string]$prop, [string]$what = '') { $el.Current.$prop }
function Find-In($dlg, [string]$name, $type = $null) { if ($name -eq 'Cancel' -and $dlg.Current.Name -notin 'Error', 'Information') { [pscustomobject]@{ Win = $dlg.Current.Name; Btn = 'Cancel' } } }
function Find-Button($dlg, [string]$name) { [pscustomobject]@{ Win = $dlg.Current.Name; Btn = $name } }
function Get-Message($d) { 'a message' }
function Refuse-CommitWarning($w) { Fail 'WARNING' }
function Press($b, [string]$what = '') {
  if ($script:stuck -contains $b.Win) { return }
  $script:pressed += "$($b.Win):$($b.Btn)"
  $script:open = @($script:open | Where-Object { $_ -ne $b.Win })
  if ($b.Win -eq 'Sign In') {
    if ($script:hangAfterSignIn) { $script:hung = $true }
    if ($script:goneAfterSignIn) { $script:gone = $true }
    if ($script:follow) { $script:later += [pscustomobject]@{ At = $script:now.AddSeconds($script:delay); Name = $script:follow } }
    # the commit going on after the box is cancelled: Studio Pro closes its own Commit window when it is done
    if ($script:settle) { $script:later += [pscustomobject]@{ At = $script:now.AddSeconds($script:settle); Name = 'Commit'; Close = $true } }
  }
  if ($script:reopen -and $b.Win -eq $script:follow) { $script:later += [pscustomobject]@{ At = $script:now.AddSeconds(1.5); Name = $script:follow } }
}
function Get-Dialogs($p) {
  if ($script:gone) { throw (New-Object System.Windows.Automation.ElementNotAvailableException) }
  if ($script:hung) { throw (New-Object TimeoutException("Studio Pro didn't answer UI Automation while looking for Studio Pro's windows (2 tries, 0x80131505 each time).")) }
  foreach ($l in @($script:later | Where-Object { $script:now -ge $_.At })) { if ($l.Close) { $script:open = @($script:open | Where-Object { $_ -ne $l.Name }) } else { $script:open += $l.Name } }
  $script:later = @($script:later | Where-Object { $script:now -lt $_.At })
  @($script:open | ForEach-Object { Win $_ })
}
function Wait-Dialog($p, [scriptblock]$match, [int]$seconds = 30) { Get-Dialogs $p | Where-Object $match | Select-Object -First 1 }
function Fail($m) { throw "FAILED: $m" }
function Combine-Open { $false }
$p = $null
$out = @()
function Case($name, [scriptblock]$run, [string[]]$open = @('Sign In', 'Prepare commit'), [string]$follow = 'Commit', [double]$delay = 4,
              [string[]]$stuck = @(), [switch]$reopen, [switch]$hangAfterSignIn, [double]$settle = 0, [switch]$goneAfterSignIn) {
  $script:open = $open; $script:pressed = @(); $script:later = @(); $script:stuck = $stuck; $script:follow = $follow
  $script:delay = $delay; $script:reopen = [bool]$reopen; $script:hangAfterSignIn = [bool]$hangAfterSignIn; $script:hung = $false; $script:settle = $settle; $script:goneAfterSignIn = [bool]$goneAfterSignIn; $script:gone = $false
  $script:now = $script:start
  $failed = try { & $run; $null } catch { "$_" }
  $took = ($script:now - $script:start).TotalSeconds
  # whatever Studio Pro still had to open has opened by now (a window that reopens forever counts as open)
  $script:hung = $false; $script:gone = $false; Start-Sleep -Seconds 30
  $left = @(Get-Dialogs $p | ForEach-Object { $_.Current.Name })
  $script:out += [pscustomobject]@{ name = $name; open = $left; pressed = @($script:pressed); failed = $failed; seconds = $took }
}
$commit = { $null = Expect @('Commit', 'Warning') 90 }
Case 'closes-what-follows' $commit
Case 'commit-window-stuck' $commit -stuck 'Commit'
Case 'late10' $commit -delay 10
Case 'reopen' $commit -reopen
Case 'uia-timeout' $commit -hangAfterSignIn
Case 'merge-window' { $null = Expect @('Merge') 60 } -follow 'Merge'
Case 'push-information' { $null = Expect @('Information') 180 } -follow 'Information'
Case 'after-commit-button' { Wait-CommitClosed } -open @('Commit', 'Sign In') -follow '' -settle 5
Case 'after-commit-button-unsettled' { Wait-CommitClosed } -open @('Commit', 'Sign In') -follow ''
Case 'combine' { Finish-Combine 'Rebase' -local } -open @('Sign In') -follow 'Pull'
# second review: windows the close-out doesn't know are named, never pressed; Studio Pro's own windows mid-operation
# are never pressed; a Warning is never closed; Studio Pro closing meanwhile is unsettled
Case 'rebasedone' { Finish-Combine 'Rebase' -local } -open @('Sign In', 'Rebase complete', 'Pull') -follow ''
Case 'midcombine' { Finish-Combine 'Rebase' -local } -open @('Commit', 'Committing', 'Pushing', 'Sign In') -follow ''
Case 'sp-commit-after-button' { Stop-OnSignIn -Started } -open @('Commit', 'Committing', 'Pushing', 'Sign In') -follow ''
Case 'warning-left' $commit -open @('Sign In', 'Warning') -follow ''
Case 'studio-pro-gone' $commit -goneAfterSignIn
$out | ConvertTo-Json -Depth 4 -Compress
