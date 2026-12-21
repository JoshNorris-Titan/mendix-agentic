# SPB-034 harness (convert-ui-search.test.mjs): convert-ui.ps1's own functions (Find-DocRow and everything it calls),
# taken from the script, run through real UI Automation against fixtures/app-explorer-standin.ps1, and the script's own
# finally that gives the search box back. convert-ui.ps1 itself isn't run (it loads ui.ps1, which takes the machine's
# input lock, and clicks): uia.ps1 is loaded whole. The one function that drives (Open-ModuleRow: a click and the Right
# key) is replaced by a stand-in that records which row it was given; nothing is clicked and no key is sent. The search
# box is set through its value, as the script does. Prints one JSON object.
#   -Case search            the marketplace tree: the gap, the right box, the search, the folder check, the box given back
#   -Case folder-module     the folder-module tree: a folder named after a module is neither the module nor its end
#   -Case fallback          a search that shows nothing (-SearchFindsNothing, Main open): the old route finds the flow
#   -Case fallback-missing  the search shows the name but not under the module: the old route, then a plain failure
param([Parameter(Mandatory)][string]$Scripts, [Parameter(Mandatory)][int]$StandIn, [Parameter(Mandatory)][string]$Case)
$ErrorActionPreference = 'Stop'
. (Join-Path $Scripts 'uia.ps1')
$ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts 'convert-ui.ps1'), [ref]$null, [ref]$null)
$want = 'Find-DocRow', 'Get-ExplorerSearch', 'Set-ExplorerSearch', 'Restore-ExplorerSearch', 'Reset-ExplorerScroll', 'Find-Doc',
  'Find-ModuleRow', 'Test-ModuleRow', 'Test-FolderRow', 'Get-RowIcons'
$fns = @($ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) | Where-Object Name -in $want)
foreach ($f in $fns) { . ([scriptblock]::Create($f.Extent.Text)) }
# the script's own finally that gives the box back (the try around everything after the lock is taken)
$try = @($ast.FindAll({ $args[0] -is [System.Management.Automation.Language.TryStatementAst] -and $args[0].Finally -and $args[0].Finally.Extent.Text -match 'Restore-ExplorerSearch' }, $true))
$fin = $try[0].Finally.Extent.Text; $fin = [scriptblock]::Create($fin.Substring(1, $fin.Length - 2))
# the drive, replaced: record the row it would open
$script:opened = @()
function Open-ModuleRow($p, $mod) { $script:opened += "$(Read-Uia $mod Name)=$(Read-Uia $mod HelpText)" }
$out = [ordered]@{ case = $Case; functions = @($fns | ForEach-Object Name); finallies = $try.Count }
$p = Get-Process -Id $StandIn
$main = $AE::FromHandle($p.MainWindowHandle)
$rows = { @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) "the App Explorer's rows") }
$shown = { @(& $rows | Where-Object { -not (Read-Uia $_ IsOffscreen) } | ForEach-Object { Read-Uia $_ Name }) }
$boxes = { @(Find-Uia $main $Desc (Cond $AE::AutomationIdProperty 'SearchBox') 'the search boxes') }
$boxOf = { param($help) & $boxes | Where-Object { (Read-Uia $_ HelpText) -eq $help } | Select-Object -First 1 }
$valueOf = { param($b) "$($b.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value)" }
# one Find-DocRow as the script runs it, then the script's own finally; what it found, how, and the box afterwards
function Invoke-Find([string]$Module, [string]$Name, [string[]]$allModules) {
  $st = @{ Box = $null; Was = $null; Restored = $false; Notes = @(); Doc = $null; Route = $null }
  $r = [ordered]@{}
  $script:opened = @()
  try {
    try { Find-DocRow $p $main $rows $Module $Name $allModules $st } catch { $r.error = "$($_.Exception.Message)" }
    $r.doc = if ($st.Doc) { Read-Uia $st.Doc HelpText }; $r.route = $st.Route
    $r.shownWhileFound = & $shown
  } finally { . $fin }
  $r.notes = @($st.Notes); $r.opened = @($script:opened); $r.restored = $st.Restored
  $r.boxAfter = & $valueOf (& $boxOf 'explorer'); $r.after = & $shown
  $r
}
try {
  switch ($Case) {
    'search' {
      $mods = 'Administration', 'System', 'MyFirstModule', 'Main'
      $out.before = & $shown
      # what a search of the whole main window would take first: the other pane's box
      $out.firstBoxInWindow = Read-Uia (& $boxes | Select-Object -First 1) HelpText
      # text already in the App Explorer's box (only the System row shows): the box is found from a module's row
      (& $boxOf 'explorer').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('Sys'); Start-Sleep -Milliseconds 500
      $out.preset = & $shown
      $out.box = Read-Uia (Get-ExplorerSearch $main (& $rows) $mods) HelpText
      $out.admin = Invoke-Find 'Administration' 'MF_Probe' $mods
      $out.main = Invoke-Find 'Main' 'MF_Probe' $mods
      $out.otherBox = & $valueOf (& $boxOf 'toolbox')
      # with no folder check, the folder named as the flow (it comes first) would be taken
      function Test-FolderRow($r) { $false }
      $out.adminNoFolderCheck = Invoke-Find 'Administration' 'MF_Probe' $mods
    }
    'folder-module' {
      $mods = 'Admin', 'Reporting'
      $out.reporting = Invoke-Find 'Reporting' 'MF_Export' $mods
      $out.admin = Invoke-Find 'Admin' 'MF_Export' $mods
      # a module row taken by its name alone (as before the review): the folder named Reporting in Admin is taken
      function Test-ModuleRow($r) { $true }
      $out.reportingByNameOnly = Invoke-Find 'Reporting' 'MF_Export' $mods
    }
    'fallback' { $out.main = Invoke-Find 'Main' 'MF_Probe' @('Administration', 'System', 'MyFirstModule', 'Main') }
    'fallback-missing' { $out.mfm = Invoke-Find 'MyFirstModule' 'MF_Probe' @('Administration', 'System', 'MyFirstModule', 'Main') }
  }
} catch { $out.error = "$($_.Exception.Message)" }
$out | ConvertTo-Json -Depth 5 -Compress
