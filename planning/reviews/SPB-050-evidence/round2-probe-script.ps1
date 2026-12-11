# Round 2 of the reviewer's probe: the real Get-CommitWarningRefusal / Find-Button (ui.ps1), Refuse-CommitWarning /
# Commit-Window / Wait-CommitClosed (sp-merge.ps1) and sp-commit.ps1's Warning handling, run on fake UI elements
# (no real UI Automation, no Studio Pro). Prints one line per case: what was pressed and the failure text.
param([string]$Scripts)
$ErrorActionPreference = 'Stop'
function Fns($file) { $ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts $file), [ref]$null, [ref]$null); $ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) }
foreach ($f in (Fns 'ui.ps1') | Where-Object Name -in 'Get-CommitWarningRefusal', 'Find-Button') { . ([scriptblock]::Create($f.Extent.Text)) }
foreach ($f in (Fns 'sp-merge.ps1') | Where-Object Name -in 'Refuse-CommitWarning', 'Commit-Window', 'Wait-CommitClosed', 'Expect') { . ([scriptblock]::Create($f.Extent.Text)) }

# fakes
$CT = @{ Button = 'Button'; Text = 'Text'; Edit = 'Edit'; RadioButton = 'Radio' }
$AE = @{ ControlTypeProperty = 'ControlType'; NameProperty = 'Name'; AutomationIdProperty = 'AutomationId' }
$Desc = 'desc'; $Any = $null
function Cond($prop, $val) { @{ prop = $prop; val = $val } }
function El($name, $type, $kids = @(), $id = '', $enabled = $true) {
  $o = [pscustomobject]@{ Current = [pscustomobject]@{ Name = $name; ControlType = $type; AutomationId = $id; IsEnabled = $enabled }; Kids = $kids }
  $o | Add-Member ScriptMethod FindAll { param($scope, $c)
    $all = New-Object System.Collections.ArrayList
    $stack = @($this.Kids); while ($stack.Count) { $x = $stack[0]; $stack = @($stack | Select-Object -Skip 1); [void]$all.Add($x); $stack += @($x.Kids) }
    if (-not $c) { return ,$all.ToArray() }
    ,@($all | Where-Object { $_.Current.($c.prop) -eq $c.val }) }
  $o
}
function Find-In($dlg, [string]$name, $type = $null) { @($dlg.FindAll($Desc, $Any) | Where-Object { ($_.Current.AutomationId -eq $name -or $_.Current.Name -eq $name) -and $_.Current.IsEnabled -and (-not $type -or $_.Current.ControlType -eq $type) }) | Select-Object -First 1 }
function Get-Message($d) { if ($script:msgThrows) { throw 'element not available' }; $script:msg }
function Press($el) {
  if (-not $el) { throw 'nothing to press' }; if ($script:pressThrows) { throw 'no pattern' }
  $script:log += 'pressed:' + ((@($el.FindAll($Desc, (Cond 'ControlType' 'Text')) | ForEach-Object { $_.Current.Name }) -join '|') + $el.Current.Name)
  if (-not $script:stuck) { $script:open = $false }
}
function Get-Dialogs($p) { $l = New-Object System.Collections.ArrayList; if ($script:open) { [void]$l.Add($script:warn) }; foreach ($o in @($script:others)) { if ($o) { [void]$l.Add($o) } }; $l.ToArray() }
function Wait-Dialog($p, [scriptblock]$match, [int]$seconds = 30) { Get-Dialogs $p | Where-Object $match | Select-Object -First 1 }
function Fail($m) { throw "FAILED: $m" }
function Start-Sleep { }   # no real waiting
$p = $null
$yes = { El '' 'Button' @((El '_Yes' 'Text')) }; $no = { El '' 'Button' @((El '_No' 'Text')) }
$Q = 'The project contains errors. Do you still want to commit? _Yes _No'
function Reset($buttons, $msg, $others = @(), [switch]$pressThrows, [switch]$msgThrows, [switch]$stuck, [switch]$closed) {
  $script:warn = El 'Warning' 'Window' $buttons; $script:msg = $msg; $script:open = -not $closed; $script:log = @(); $script:others = $others
  $script:pressThrows = [bool]$pressThrows; $script:msgThrows = [bool]$msgThrows; $script:stuck = [bool]$stuck
}
function Show($label, [scriptblock]$run) {
  try { $r = & $run; $r = "returned: $r" } catch { $r = "$_" }
  "{0,-58} {1} | {2}" -f $label, ($(if ($script:log) { $script:log -join ',' } else { 'pressed nothing' })), $r
}
'--- Refuse-CommitWarning (sp-merge.ps1, vc.mjs route)'
Reset @((& $yes), (& $no)) $Q; Show '11.15 shape (_Yes/_No by text)' { Refuse-CommitWarning $script:warn }
Reset @((El 'Yes' 'Button'), (El 'No' 'Button')) 'The project contains errors. Do you still want to commit?'; Show 'named Yes/No buttons' { Refuse-CommitWarning $script:warn }
Reset @((& $yes), (El 'Cancel' 'Button')) 'Something else? _Yes _Cancel'; Show 'other Warning, Yes + Cancel only' { Refuse-CommitWarning $script:warn }
Reset @((& $yes)) $Q; Show 'Yes only (no No/Cancel): not answered, still open' { Refuse-CommitWarning $script:warn }
Reset @((& $yes), (El '' 'Button' @((El '_No' 'Text')) '' $false)) $Q; Show 'No disabled' { Refuse-CommitWarning $script:warn }
Reset @((& $yes), (& $no)) $Q -pressThrows; Show 'Press throws' { Refuse-CommitWarning $script:warn }
Reset @((& $yes), (& $no)) $Q -stuck; Show 'No pressed, Warning stays open' { Refuse-CommitWarning $script:warn }
Reset @((& $yes), (& $no)) $Q -msgThrows -closed; Show 'Warning gone before it could be read' { Refuse-CommitWarning $script:warn }
Reset @((& $yes)) $Q -closed; Show 'not answered, closed on its own' { Refuse-CommitWarning $script:warn }
'--- Commit-Window: Warning first (sp-merge.ps1)'
Reset @((& $yes), (& $no)) $Q; Show 'Commit-Window, Warning before the window' { Commit-Window 'm' }
'--- Wait-CommitClosed: Warning after the Commit window''s button (sp-merge.ps1)'
Reset @((& $yes), (& $no)) $Q -others @((El 'Commit' 'Window')); Show 'Warning while the Commit window is open' { Wait-CommitClosed }
'--- sp-commit.ps1 (commit.mjs route): its own Warning steps, as written in the script'
$spc = Get-Content (Join-Path $Scripts 'sp-commit.ps1') -Raw
$first = [regex]::Match($spc, "if \(\`$dlg\.Current\.Name -eq 'Warning'\) \{ throw \(Get-CommitWarningRefusal \`$p \`$dlg\) \}").Value
$loop = [regex]::Match($spc, "if \(\`$warn\) \{ throw \(Get-CommitWarningRefusal \`$p \`$warn\) \}").Value
"sp-commit waits for: $([regex]::Match($spc, "Wait-Dialog \`$p \{[^}]+\}").Value)"
Reset @((& $yes), (& $no)) $Q; $dlg = $script:warn; Show 'sp-commit, Warning before the window' { . ([scriptblock]::Create($first)) }
Reset @((& $yes), (& $no)) $Q; $warn = $script:warn; Show 'sp-commit, Warning after the button' { . ([scriptblock]::Create($loop)) }
