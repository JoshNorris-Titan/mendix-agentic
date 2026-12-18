# SPB-050 test harness (guard-vc.test.mjs): runs the real Get-CommitWarningRefusal / Find-Button (ui.ps1) and
# Refuse-CommitWarning / Commit-Window / Wait-CommitClosed / Expect (sp-merge.ps1) on fake UI elements, with no UI
# Automation and no Studio Pro, and prints one JSON array: per case, the buttons pressed and the failure text.
param([Parameter(Mandatory)][string]$Scripts)
$ErrorActionPreference = 'Stop'
function Fns($file) { $ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts $file), [ref]$null, [ref]$null); $ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) }
foreach ($f in @(@(Fns 'ui.ps1') + @(Fns 'uia.ps1')) | Where-Object Name -in 'Get-CommitWarningRefusal', 'Find-Button', 'Test-UiaTimeout') { . ([scriptblock]::Create($f.Extent.Text)) }
foreach ($f in (Fns 'sp-merge.ps1') | Where-Object Name -in 'Refuse-CommitWarning', 'Commit-Window', 'Wait-CommitClosed', 'Expect') { . ([scriptblock]::Create($f.Extent.Text)) }

$CT = @{ Button = 'Button'; Text = 'Text'; Edit = 'Edit'; RadioButton = 'Radio' }
$AE = @{ ControlTypeProperty = 'ControlType'; NameProperty = 'Name'; AutomationIdProperty = 'AutomationId' }
$Desc = 'desc'; $Any = $null
function Cond($prop, $val) { @{ prop = $prop; val = $val } }
function El($name, $type, $kids = @(), $enabled = $true) {
  $o = [pscustomobject]@{ Current = [pscustomobject]@{ Name = $name; ControlType = $type; AutomationId = ''; IsEnabled = $enabled }; Kids = $kids }
  $o | Add-Member ScriptMethod FindAll { param($scope, $c)
    $all = New-Object System.Collections.ArrayList
    $stack = @($this.Kids); while ($stack.Count) { $x = $stack[0]; $stack = @($stack | Select-Object -Skip 1); [void]$all.Add($x); $stack += @($x.Kids) }
    if (-not $c) { return ,$all.ToArray() }
    ,@($all | Where-Object { $_.Current.($c.prop) -eq $c.val }) }
  $o
}
# stand-ins for SPB-095's helpers (the real ones read GetCurrentPropertyValue, which the fakes don't have)
function Find-Uia($el, $scope, $cond, [string]$what, [scriptblock]$where = $null, [switch]$First, [int]$tries = 2, [scriptblock]$sort = $null) {
  $found = @($el.FindAll($scope, $cond)); if ($where) { $found = @($found | Where-Object $where) }
  if ($First) { return ($found | Select-Object -First 1) }; $found
}
function Read-Uia($el, [string]$prop, [string]$what = '') { $el.Current.$prop }
function Find-In($dlg, [string]$name, $type = $null) { Find-Uia $dlg $Desc $Any "'$name'" -First { ((Read-Uia $_ AutomationId) -eq $name -or (Read-Uia $_ Name) -eq $name) -and (Read-Uia $_ IsEnabled) -and (-not $type -or (Read-Uia $_ ControlType) -eq $type) } }
function Get-Message($d) {
  if ($script:msgTimesOut) { throw (New-Object TimeoutException("Studio Pro didn't answer UI Automation while looking for the message of a dialog")) }
  if ($script:msgThrows) { throw 'element not available' }; $script:msg
}
function Press($el, [string]$what = '') {
  if (-not $el) { throw 'nothing to press' }; if ($script:pressThrows) { throw 'no pattern' }
  $script:pressed += ((@($el.FindAll($Desc, (Cond 'ControlType' 'Text')) | ForEach-Object { $_.Current.Name }) -join '') + $el.Current.Name) -replace '_', ''
  if (-not $script:stuck) { $script:open = $false }
}
function Get-Dialogs($p) { $l = New-Object System.Collections.ArrayList; if ($script:open) { [void]$l.Add($script:warn) }; foreach ($o in @($script:others)) { if ($o) { [void]$l.Add($o) } }; $l.ToArray() }
function Wait-Dialog($p, [scriptblock]$match, [int]$seconds = 30) { Get-Dialogs $p | Where-Object $match | Select-Object -First 1 }
function Fail($m) { throw "FAILED: $m" }
function Start-Sleep { }
$p = $null
$yes = { El '' 'Button' @((El '_Yes' 'Text')) }; $no = { El '' 'Button' @((El '_No' 'Text')) }
$Q = 'The project contains errors. Do you still want to commit? _Yes _No'
$out = @()
function Case($name, $buttons, $msg, [scriptblock]$run, $others = @(), [switch]$pressThrows, [switch]$msgThrows, [switch]$msgTimesOut, [switch]$stuck, [switch]$closed) {
  $script:warn = El 'Warning' 'Window' $buttons; $script:msg = $msg; $script:open = -not $closed; $script:pressed = @(); $script:others = $others
  $script:pressThrows = [bool]$pressThrows; $script:msgThrows = [bool]$msgThrows; $script:msgTimesOut = [bool]$msgTimesOut; $script:stuck = [bool]$stuck
  $failed = try { & $run; $null } catch { "$_" }
  $script:out += [pscustomobject]@{ name = $name; pressed = @($script:pressed); failed = $failed }
}
$r = { Refuse-CommitWarning $script:warn }
Case 'text-buttons' @((& $yes), (& $no)) $Q $r
Case 'named-buttons' @((El 'Yes' 'Button'), (El 'No' 'Button')) 'The project contains errors. Do you still want to commit?' $r
Case 'other-warning' @((& $yes), (El 'Cancel' 'Button')) 'Something else? _Yes _Cancel' $r
Case 'yes-only' @((& $yes)) $Q $r
Case 'no-disabled' @((& $yes), (El '' 'Button' @((El '_No' 'Text')) $false)) $Q $r
Case 'press-throws' @((& $yes), (& $no)) $Q $r -pressThrows
Case 'stays-open' @((& $yes), (& $no)) $Q $r -stuck
Case 'gone-before-read' @((& $yes), (& $no)) $Q $r -msgThrows -closed
Case 'closed-unanswered' @((& $yes)) $Q $r -closed
Case 'read-timed-out' @((& $yes), (& $no)) $Q $r -msgTimesOut
Case 'commit-window-first' @((& $yes), (& $no)) $Q { Commit-Window 'm' }
Case 'after-commit-button' @((& $yes), (& $no)) $Q { Wait-CommitClosed } -others @((El 'Commit' 'Window'))
$out | ConvertTo-Json -Depth 4 -Compress
