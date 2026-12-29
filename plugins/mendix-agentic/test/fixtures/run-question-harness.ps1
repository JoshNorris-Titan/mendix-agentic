# Test harness (run-question.test.mjs): the real functions of run-question.ps1 and, with -Loop, the real wait loop and
# Get-UnsavedFailure of run-app.ps1, on stand-in windows with a fake clock: no UI Automation, no Studio Pro.
param([Parameter(Mandatory)][string]$Scripts, [string]$Loop, [string]$Child)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
function Tree($file) { [Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts $file), [ref]$null, [ref]$null) }
function Fns($file) { (Tree $file).FindAll({ $args[0] -is [Management.Automation.Language.FunctionDefinitionAst] }, $true) }
$script:now = [datetime]'2026-01-01'
function Get-Date { $script:now }
function Start-Sleep([int]$Seconds = 0, [int]$Milliseconds = 0) { $script:now = $script:now.AddSeconds($Seconds).AddMilliseconds($Milliseconds) }
if (-not $Loop) {
  foreach ($f in @(Fns 'run-question.ps1') + @(Fns 'ui.ps1' | Where-Object Name -eq 'Get-QuestionDocs')) { . ([scriptblock]::Create($f.Extent.Text)) }
  function Read-Uia($e, $p) { $e.$p }
  function Get-Dialogs($p) { if ($script:open) { [pscustomobject]@{ Name = 'Notification Stack' }; [pscustomobject]@{ Name = 'Question' } } }
  function Get-Message($q) { $m = $script:msgs[0]; if ($script:msgs.Count -gt 1) { $script:msgs = @($script:msgs[1..($script:msgs.Count - 1)]) }; $m }
  function Find-Button($q, $n) { if (-not $script:noButton) { $n } }
  function Press($b, $w) { if (-not $b) { if ($script:personCloses) { $script:open = $false }; throw 'nothing to press' }; $script:pressed += $b; if (-not $script:stuck) { $script:open = $false } }
  $H = 'The following documents contain unsaved changes. Do you want to save these changes and continue?'
  function Case($name, [string[]]$msgs, [bool]$look = $false, [switch]$NoButton, [switch]$PersonCloses, [switch]$Stuck, [switch]$None) {
    $script:open = -not $None; $script:msgs = $msgs; $script:pressed = @(); $script:noButton = $NoButton; $script:personCloses = $PersonCloses; $script:stuck = $Stuck
    [pscustomobject]@{ name = $name; said = "$(Answer-RunQuestion 1 $look)"; pressed = $script:pressed -join ',' }
  }
  $one = "$H`r`n`r`nMicroflow 'M.A'"
  $cases = @(
    (Case 'one' @($one)), (Case 'two' @("$one`r`nPage 'M.B' Do not ask me again")), (Case 'buttons' @("$one _Do not ask me again _Save and continue _Cancel"))
    (Case 'look' @($one) $true), (Case 'look, none' @($one) $true -None), (Case 'none' @($one) -None), (Case 'other' @('Close the app?'))
    (Case 'late words' @('', $one)), (Case 'no words' @('')), (Case 'stuck' @($one) -Stuck)
    (Case 'no button' @($one) -NoButton), (Case 'no button, a person closed it' @($one) -NoButton -PersonCloses))
  ConvertTo-Json @($cases) -Compress; exit 0
}
# the loop: the question on the first round only; the app answers from the second on. $env:HARNESS_LOCK is the input lock
$tree = Tree 'run-app.ps1'
$App = 'x'; $Action = 'start'; $TimeoutSec = 30; $UiaTimeoutSec = 75; $a = [pscustomobject]@{ mpr = 'C:\a b\My App.mpr' }; $appUrlFile = Join-Path $Child 'state\app-url'
$AE = @{ ControlTypeProperty = 1 }; $CT = @{ Text = 1 }; $Desc = 1; $env:HARNESS_LOCK = 'held'
function Exit-UiInputLock { $env:HARNESS_LOCK = '' }
function Assert-UiInputLock { if ($Loop -eq 'lock-taken') { throw 'refused: another agent' }; $env:HARNESS_LOCK = 'held' }
function Clear-DebuggerBox {}; function Cond {}; function Save-Shot {}; function Fail($m) { [Console]::Out.WriteLine("FAILED: $m"); exit 1 }
function Test-UiaTimeout { $false }; function Find-Uia($w) { $w }; function Read-Uia { 'The following documents contain unsaved changes. Do you' }
function Get-AppPorts { 8123 }; function Invoke-WebRequest { if ($env:HARNESS_LOCK -ne 'held') { throw 'watching without the lock' }; [pscustomobject]@{ StatusCode = 200 } }; function Get-WindowsPrompt {}
$script:n = 0; $others = { param($t) if ($script:n++ -lt 1) { 'dlg' } }
$t0 = Get-Date; $uiaMissed = 0
$fn = $tree.Find({ $args[0] -is [Management.Automation.Language.FunctionDefinitionAst] -and $args[0].Name -eq 'Get-UnsavedFailure' }, $true)
$while = $tree.Find({ $args[0] -is [Management.Automation.Language.WhileStatementAst] -and $args[0].Condition.Extent.Text -match '\$TimeoutSec' }, $true)
. ([scriptblock]::Create($fn.Extent.Text.Replace('$PSScriptRoot', '$Child')))
. ([scriptblock]::Create($while.Extent.Text))
