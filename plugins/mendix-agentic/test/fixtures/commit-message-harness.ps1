# SPB-200 test harness (commit-window-left-open.test.mjs): runs the real Set-CommitMessage / Close-CommitUnpressed
# (ui.ps1), Commit-Window / Find-CommitLocally / Pick-Radio (sp-merge.ps1) and Get-CommitButton (sp-commit.ps1) on a stand-in Commit window shaped like 11.12.6's (a GroupBox with the id
# 'Message' around the text box with the same id; or no ids at all), with no UI Automation and no Studio Pro. Prints
# one JSON array: per case, the buttons pressed, whether the Commit window is still open, the message the text box
# holds, what a lookup by the id alone finds first, and the failure text.
param([Parameter(Mandatory)][string]$Scripts)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
function Fns($file) { $ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts $file), [ref]$null, [ref]$null); $ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) }
foreach ($f in @(@(Fns 'ui.ps1') + @(Fns 'uia.ps1')) | Where-Object Name -in 'Set-CommitMessage', 'Close-CommitUnpressed', 'Test-UiaTimeout') { . ([scriptblock]::Create($f.Extent.Text)) }
foreach ($f in (Fns 'sp-merge.ps1') | Where-Object Name -in 'Commit-Window', 'Wait-CommitClosed', 'Expect', 'Refuse-CommitWarning', 'Find-CommitLocally', 'Pick-Radio', 'Select-Radio') { . ([scriptblock]::Create($f.Extent.Text)) }
foreach ($f in (Fns 'sp-commit.ps1') | Where-Object Name -in 'Get-CommitButton', 'Press-CommitButton', 'Stop-OnSignIn') { . ([scriptblock]::Create($f.Extent.Text)) }
# sp-commit.ps1's own lines after the window arrives, run as written there (from Get-CommitButton's call to the press)
$spc = Get-Content (Join-Path $Scripts 'sp-commit.ps1')
$at = [array]::IndexOf($spc, '$script:CommitButton = $null')
$spcLines = [scriptblock]::Create(($spc[$at..($at + 2)]) -join "`n")

$CT = @{ Button = 'Button'; Text = 'Text'; Edit = 'Edit'; Group = 'Group'; RadioButton = 'Radio' }
$AE = @{ ControlTypeProperty = 'ControlType'; NameProperty = 'Name'; AutomationIdProperty = 'AutomationId' }
$Desc = 'desc'; $Any = $null
function Cond($prop, $val) { @{ prop = $prop; val = $val } }
function El($name, $type, $id = '', $kids = @(), $enabled = $true) {
  $o = [pscustomobject]@{ Current = [pscustomobject]@{ Name = $name; ControlType = $type; AutomationId = $id; IsEnabled = $enabled }; Kids = $kids; Value = '' }
  # depth first, parent before its children: the order UI Automation's FindFirst / FindAll walk a window
  $o | Add-Member ScriptMethod FindAll { param($scope, $c)
    $all = New-Object System.Collections.ArrayList
    $walk = { param($e) foreach ($k in @($e.Kids)) { [void]$all.Add($k); & $walk $k } }; & $walk $this
    if (-not $c) { return ,$all.ToArray() }
    ,@($all | Where-Object { $_.Current.($c.prop) -eq $c.val }) }
  $o
}
function Find-Uia($el, $scope, $cond, [string]$what, [scriptblock]$where = $null, [switch]$First, [int]$tries = 2, [scriptblock]$sort = $null) {
  if ($script:uiaTimesOutFor -and $what -like "*$script:uiaTimesOutFor*") { throw [TimeoutException]"Studio Pro didn't answer UI Automation while looking for $what" }
  $found = @($el.FindAll($scope, $cond)); if ($where) { $found = @($found | Where-Object $where) }
  if ($sort) { $found = @($found | Sort-Object $sort) }
  if ($First) { return ($found | Select-Object -First 1) }; $found
}
function Read-Uia($el, [string]$prop, [string]$what = '') {
  if ($script:readTimesOutFor -and ($what -eq $script:readTimesOutFor -or ($prop -eq 'Name' -and $el.Current.Name -eq $script:readTimesOutFor))) { throw [TimeoutException]"Studio Pro didn't answer UI Automation while reading $what" }
  $el.Current.$prop
}
function Find-In($dlg, [string]$name, $type = $null) { if ($name -eq $script:findTimesOutFor) { throw [TimeoutException]"Studio Pro didn't answer UI Automation while looking for '$name'" }; Find-Uia $dlg $Desc $Any "'$name'" -First { ((Read-Uia $_ AutomationId) -eq $name -or (Read-Uia $_ Name) -eq $name) -and (Read-Uia $_ IsEnabled) -and (-not $type -or (Read-Uia $_ ControlType) -eq $type) } -sort { if ((Read-Uia $_ ControlType) -eq $CT::Button) { 0 } else { 1 } } }
# like UI Automation: only a text box has a value to set; anything else is "Unsupported Pattern."
function Set-Text($el, [string]$text) {
  if ($el.Current.ControlType -ne 'Edit') { throw 'Exception calling "GetCurrentPattern" with "1" argument(s): "Unsupported Pattern."' }
  if ($script:readBackFails) { throw "read-back was ''" }
  $el.Value = $text
}
function Press($el, [string]$what = '') {
  if (-not $el) { throw 'nothing to press' }
  if ($script:pressThrowsFor -eq $el.Current.Name) { $script:pressed += "$($el.Current.Name)(failed)"; throw [TimeoutException]"Studio Pro didn't answer UI Automation while pressing $what" }
  $script:pressed += $el.Current.Name
  if ($el.Current.Name -eq 'Cancel' -and -not $script:stuck) { $script:open = $false }
  if ($el.Current.Name -in 'Commit and Push', 'Commit and combine') { $script:open = $false }
}
function Get-Dialogs($p) { if ($script:goneAfterMessage -and $script:edit.Value) { $script:open = $false }; if ($script:open) { ,@($script:dlg) } else { ,@() } }
function Wait-Dialog($p, [scriptblock]$match, [int]$seconds = 30) { @(Get-Dialogs $p) | Where-Object $match | Select-Object -First 1 }
function Get-Message($d) { '' }
function Get-CommitWarningRefusal($p, $w) { 'WARNING' }
function Get-SignInRefusal($r, [switch]$Started) { 'SIGN-IN' }
function Close-AfterSignIn { }
function Fail($m) { throw "FAILED: $m" }
function Finish-Combine($how, [switch]$local) { "combined by $how" }
function G { }
function Start-Sleep { }
$p = $null
$out = @()
# 11.12.6 with ids (spb-047-evidence/commit-window-11.12.6.txt): GroupBox 'Message' > ComboBox 'Recentmessages', TextBox 'Message'
function Window-WithIds([switch]$noCancel, [switch]$noMain) {
  $script:edit = El '' 'Edit' 'Message'
  $buttons = @()
  if (-not $noMain) { $buttons += (El 'Commit and Push' 'Button' 'CommitandPush'); $buttons += (El '' 'Button' '') }
  if (-not $noCancel) { $buttons += (El 'Cancel' 'Button' 'Cancel') }
  El 'Commit' 'Window' '' (@((El '' 'Group' 'Message' @((El '' 'ComboBox' 'Recentmessages'), $script:edit))) + $buttons)
}
# 11.12.6 on studio-box-2 (SPB-150-evidence): no ids at all
function Window-NoIds([int]$edits = 1) {
  $boxes = @(1..$edits | ForEach-Object { El '' 'Edit' '' }); $script:edit = $boxes[0]
  El 'Commit' 'Window' '' (@((El '' 'Group' '' $boxes)) + @((El 'Commit and Push' 'Button' ''), (El '' 'Button' ''), (El 'Cancel' 'Button' '')))
}
# server ahead: only Commit and combine; -radio adds the Rebase option, which can't be picked when $script:radioThrows
function Window-Combine([switch]$radio) {
  $script:edit = El '' 'Edit' 'Message'
  $kids = @((El '' 'Group' 'Message' @($script:edit)), (El 'Commit and combine' 'Button' ''), (El 'Cancel' 'Button' 'Cancel'))
  if ($radio) {
    $rb = El 'Rebase' 'Radio' 'Rebase'
    $rb | Add-Member ScriptMethod GetCurrentPattern { param($x) if ($script:radioThrows) { throw 'Exception calling "GetCurrentPattern" with "1" argument(s): "Unsupported Pattern."' }
      $o = [pscustomobject]@{ Current = [pscustomobject]@{ IsSelected = $true } }; $o | Add-Member ScriptMethod Select { }; $o }
    $kids += $rb
  }
  El 'Commit' 'Window' '' $kids
}
function Case($name, $dlg, [scriptblock]$run, [switch]$readBackFails, [switch]$stuck, [string]$findTimesOutFor = '', [string]$uiaTimesOutFor = '', [switch]$radioThrows,
              [string]$readTimesOutFor = '', [string]$pressThrowsFor = '', [switch]$goneAfterMessage) {
  $script:dlg = $dlg; $script:open = $true; $script:pressed = @(); $script:readBackFails = [bool]$readBackFails; $script:stuck = [bool]$stuck
  $script:findTimesOutFor = $findTimesOutFor; $script:uiaTimesOutFor = $uiaTimesOutFor; $script:radioThrows = [bool]$radioThrows
  $script:readTimesOutFor = $readTimesOutFor; $script:pressThrowsFor = $pressThrowsFor; $script:goneAfterMessage = [bool]$goneAfterMessage
  $byIdOnly = $dlg.FindAll($Desc, (Cond $AE::AutomationIdProperty 'Message')) | Select-Object -First 1
  $failed = try { $null = & $run; $null } catch { "$_" }
  $script:findTimesOutFor = ''; $script:uiaTimesOutFor = ''; $script:readTimesOutFor = ''; $script:pressThrowsFor = ''; $script:goneAfterMessage = $false
  $script:out += [pscustomobject]@{ name = $name; pressed = @($script:pressed); open = [bool]$script:open; message = $script:edit.Value
    byIdOnly = $(if ($byIdOnly) { $byIdOnly.Current.ControlType } else { $null }); failed = $failed }
}
$cw = { Commit-Window 'SPB-200: a whole message' }
$sc = { $dlg = $script:dlg; $Message = 'SPB-200: a whole message'; . $spcLines }
foreach ($w in @(@('', $cw), @('spc-', $sc))) {
  $x = $w[0]; $run = $w[1]
  Case "${x}ids" (Window-WithIds) $run
  Case "${x}no-ids" (Window-NoIds) $run
  Case "${x}read-back-fails" (Window-WithIds) $run -readBackFails
  Case "${x}cancel-does-not-close" (Window-WithIds) $run -readBackFails -stuck
  Case "${x}no-cancel-button" (Window-WithIds -noCancel) $run -readBackFails
  Case "${x}two-text-boxes" (Window-NoIds 2) $run
  Case "${x}no-main-button" (Window-WithIds -noMain) $run
  # after the message is set: Studio Pro stops answering while the button is looked up
  Case "${x}button-lookup-times-out" (Window-WithIds) $run -findTimesOutFor 'CommitandPush'
  # second review: a Cancel whose press throws; a window that goes away without Cancel (someone pressed its button);
  # the window's name read timing out; the button's own press failing
  Case "${x}cancel-press-throws" (Window-NoIds 2) $run -pressThrowsFor 'Cancel'
  Case "${x}gone-without-cancel" (Window-WithIds -noCancel) $run -findTimesOutFor 'CommitandPush' -goneAfterMessage
  Case "${x}name-read-times-out" (Window-WithIds) $run -readTimesOutFor "the commit dialog's name"
  Case "${x}press-fails" (Window-WithIds) $run -pressThrowsFor 'Commit and Push'
}
# the Pull window's option (Select-Radio): missing, and missing with its name read timing out: cancelled either way
$pullWin = { El 'Pull' 'Window' '' @((El 'Cancel' 'Button' 'Cancel')) }
Case 'pull-no-radio' (& $pullWin) { Select-Radio $script:dlg 'Rebase' }
Case 'pull-no-radio-name-times-out' (& $pullWin) { Select-Radio $script:dlg 'Rebase' } -readTimesOutFor 'Pull'
Case 'spc-change-counts-time-out' (Window-WithIds) $sc -uiaTimesOutFor 'change counts'
Case 'combine-without-flag' (Window-Combine) $cw
Case 'combine-no-radio' (Window-Combine) { Commit-Window 'SPB-200: a whole message' 'Rebase' }
Case 'combine-radio-select-throws' (Window-Combine -radio) { Commit-Window 'SPB-200: a whole message' 'Rebase' } -radioThrows
Case 'combine-ok' (Window-Combine -radio) { Commit-Window 'SPB-200: a whole message' 'Rebase' }
# -Local: the stand-in has no screen positions, so no arrow is found beside the main button
Case 'local-no-arrow' (Window-WithIds) { Commit-Window 'SPB-200: a whole message' '' -local }
# what the Brookfield script did: the first element with the id 'Message', whatever its type, then Set-Text on it
Case 'old-lookup-by-id-only' (Window-WithIds) { $e = $script:dlg.FindAll($Desc, (Cond $AE::AutomationIdProperty 'Message')) | Select-Object -First 1; Set-Text $e 'm' }
$out | ConvertTo-Json -Depth 4 -Compress
