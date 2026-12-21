# SPB-034 harness (convert-ui-search.test.mjs): convert-ui.ps1's own Get-ExplorerSearch, Set-ExplorerSearch, Find-Doc and
# Test-FolderRow, taken from the script, run through real UI Automation against fixtures/app-explorer-standin.ps1. convert-ui.ps1
# itself isn't run (it loads ui.ps1, which takes the machine's input lock, and clicks): uia.ps1 is loaded whole, ui.ps1's
# helpers aren't needed. Nothing is clicked and no key is sent: the search box is set through its value, as the script does.
# Prints one JSON object.
param([Parameter(Mandatory)][string]$Scripts, [Parameter(Mandatory)][int]$StandIn)
$ErrorActionPreference = 'Stop'
. (Join-Path $Scripts 'uia.ps1')
$ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts 'convert-ui.ps1'), [ref]$null, [ref]$null)
$want = 'Get-ExplorerSearch', 'Set-ExplorerSearch', 'Find-Doc', 'Test-FolderRow'
$fns = @($ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) | Where-Object Name -in $want)
foreach ($f in $fns) { . ([scriptblock]::Create($f.Extent.Text)) }
$out = [ordered]@{ functions = @($fns | ForEach-Object Name) }
$main = $AE::FromHandle((Get-Process -Id $StandIn).MainWindowHandle)
$rows = { @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) "the App Explorer's rows") }
$shown = { @(& $rows | Where-Object { -not (Read-Uia $_ IsOffscreen) } | ForEach-Object { Read-Uia $_ Name }) }
$allModules = 'Administration', 'System', 'MyFirstModule', 'Main'
$boxes = { @(Find-Uia $main $Desc (Cond $AE::AutomationIdProperty 'SearchBox') 'the search boxes') }
$valueOf = { param($b) "$($b.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value)" }
$modRow = { param($n) & $rows | Where-Object { (Read-Uia $_ Name) -eq $n -and -not (Read-Uia $_ IsOffscreen) } | Select-Object -First 1 }
try {
  $out.before = & $shown
  # what a search of the whole main window would take first: the other pane's box
  $out.firstBoxInWindow = Read-Uia (& $boxes | Select-Object -First 1) HelpText
  # text already in the App Explorer's box (only the System row shows): found from a module's row, and given back after
  (& $boxes | Where-Object { (Read-Uia $_ HelpText) -eq 'explorer' }).GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('Sys')
  Start-Sleep -Milliseconds 500
  $out.preset = & $shown
  $box = Get-ExplorerSearch $main (& $rows) $allModules
  $out.box = Read-Uia $box HelpText
  $was = & $valueOf $box
  Set-ExplorerSearch $box 'MF_Probe' $rows
  $out.searched = & $shown
  $out.doc = Read-Uia (Find-Doc $rows (& $modRow 'Administration') 'Administration' 'MF_Probe' $allModules) HelpText
  $out.docMain = Read-Uia (Find-Doc $rows (& $modRow 'Main') 'Main' 'MF_Probe' $allModules) HelpText
  $out.docMissing = $null -eq (Find-Doc $rows (& $modRow 'Administration') 'Administration' 'MF_Nope' $allModules)
  # what Find-Doc would take with no folder check: the folder named as the flow, which comes first
  function Test-FolderRow($r) { $false }
  $out.docNoFolderCheck = Read-Uia (Find-Doc $rows (& $modRow 'Administration') 'Administration' 'MF_Probe' $allModules) HelpText
  $out.otherBox = (& $boxes | Where-Object { (Read-Uia $_ HelpText) -eq 'toolbox' } | ForEach-Object { & $valueOf $_ }) -join ''
  # given back as convert-ui.ps1's finally does
  $box.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($was)
  Start-Sleep -Milliseconds 500
  $out.restored = & $valueOf $box
  $out.after = & $shown
} catch { $out.error = "$($_.Exception.Message)" }
$out | ConvertTo-Json -Depth 4 -Compress
