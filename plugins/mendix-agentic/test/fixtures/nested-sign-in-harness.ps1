# SPB-242 harness (nested-sign-in.test.mjs): the real Get-Dialogs, Close-AfterSignIn and Get-SignInRefusal (ui.ps1) and
# Finish-Combine (sp-merge.ps1), run through real UI Automation against the stand-in windows of
# fixtures/nested-wpf-windows.ps1 (a Sign In box inside a Rebase window inside a main window). ui.ps1 itself isn't
# loaded (it takes the machine's input lock as it loads): its functions are taken from it, uia.ps1 is loaded whole.
# Nothing but the stand-in's own Cancel button is pressed. Prints one JSON object.
#   -Case look      what Get-Dialogs sees, and what the old look (top-level windows and the main window's children) saw
#   -Case combine   Finish-Combine 'Rebase' -local, as a pull's combine: how it ends and how long it took
param([Parameter(Mandatory)][string]$Scripts, [Parameter(Mandatory)][int]$StandIn, [Parameter(Mandatory)][string]$Case, [string]$Checkout)
$ErrorActionPreference = 'Stop'
. (Join-Path $Scripts 'uia.ps1')
function Fns($file) { $ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts $file), [ref]$null, [ref]$null); $ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) }
foreach ($f in (Fns 'ui.ps1') | Where-Object Name -in 'Get-Dialogs', 'Wait-Dialog', 'Find-In', 'Press', 'Get-Message', 'Find-Button', 'Close-AfterSignIn', 'Get-SignInRefusal') { . ([scriptblock]::Create($f.Extent.Text)) }
foreach ($f in (Fns 'sp-merge.ps1') | Where-Object Name -in 'Finish-Combine', 'G', 'Combine-Open', 'Clashing', 'Level', 'Close-Message', 'Merge-Bar', 'Backed-Out') { . ([scriptblock]::Create($f.Extent.Text)) }
# sp-merge.ps1's Fail exits the script: here it throws, so the harness can report it
function Fail($m) { throw "FAILED: $m" }
function Refuse-CommitWarning($w) { Fail 'WARNING' }
$checkout = $Checkout
$p = Get-Process -Id $StandIn
$out = [ordered]@{ case = $Case }
$sw = [Diagnostics.Stopwatch]::StartNew()
try {
  switch ($Case) {
    'look' {
      $out.dialogs = @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name })
      # the look before SPB-242: Studio Pro's other top-level windows and the main window's own children only
      $main = $AE::FromHandle($p.MainWindowHandle)
      $out.twoLevel = @(@(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) 'top' { (Read-Uia $_ NativeWindowHandle) -ne $p.MainWindowHandle }) +
        @(Find-Uia $main $Kids (Cond $AE::ControlTypeProperty $CT::Window) 'main''s children') | ForEach-Object { Read-Uia $_ Name })
    }
    'combine' {
      $r = Finish-Combine 'Rebase' -local
      $out.result = "$r"
    }
  }
} catch { $out.failed = "$_" }
$out.seconds = [Math]::Round($sw.Elapsed.TotalSeconds, 1)
$out.after = @(try { Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name } } catch { "error: $_" })
$out | ConvertTo-Json -Compress -Depth 4
