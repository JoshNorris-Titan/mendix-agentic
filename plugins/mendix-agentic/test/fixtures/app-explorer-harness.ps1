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
#   -Case many              -Tree many: the module's row is below the first screen of search results
#   -Case prefix            the box already holds 'MF_Prob', which shows the same rows as 'MF_Probe'
#   -Case other-pane        another pane's grid, after the App Explorer, has a row named as the flow (Main open)
#   -Case web, web-many, web-no-search, web-edge, web-usages, web-new-usages, old-usages, web-pane, web-gone, web-late, web-no-ids   11.17's web page (app-explorer-web-standin.ps1, SPB-292)
#   -Case still             Test-DocStill: the row found, selected, is still the document; after a refresh or with
#                           another row selected, it isn't
param([Parameter(Mandatory)][string]$Scripts, [Parameter(Mandatory)][int]$StandIn, [Parameter(Mandatory)][string]$Case)
$ErrorActionPreference = 'Stop'
. (Join-Path $Scripts 'uia.ps1')
$ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts 'convert-ui.ps1'), [ref]$null, [ref]$null)
$want = 'Find-DocRow', 'Get-ExplorerGrid', 'Get-ExplorerRows', 'Get-ExplorerScroll', 'Test-DocStill', 'Get-ExplorerSearch', 'Set-ExplorerSearch', 'Restore-ExplorerSearch', 'Reset-ExplorerScroll', 'Find-Doc',
  'Find-ModuleRow', 'Show-WebRow', 'Test-ModuleRow', 'Test-FolderRow', 'Get-RowIcons', 'Get-RowName', 'Get-RowDocId', 'Get-UsageRows', 'Get-WebUsages', 'Read-Usages', 'Wait-Usages', 'Get-WebPage', 'Invoke-Paged'
$fns = @($ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) | Where-Object Name -in $want)
foreach ($f in $fns) { . ([scriptblock]::Create($f.Extent.Text)) }
# the script's own finally that gives the box back (the try around everything after the lock is taken)
$try = @($ast.FindAll({ $args[0] -is [System.Management.Automation.Language.TryStatementAst] -and $args[0].Finally -and $args[0].Finally.Extent.Text -match 'Restore-ExplorerSearch' }, $true))
$fin = $try[0].Finally.Extent.Text; $fin = [scriptblock]::Create($fin.Substring(1, $fin.Length - 2))
# the drive, replaced: record the row it would open
$script:opened = @()
function Open-ModuleRow($p, $mod) {
  $script:opened += "$(Read-Uia $mod Name)=$(Read-Uia $mod HelpText)"
  if ($script:axWeb) { $mod.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Expand(); Start-Sleep -Milliseconds 800 }   # the script's own way there: no click
}
$out = [ordered]@{ case = $Case; functions = @($fns | ForEach-Object Name); finallies = $try.Count }
$p = Get-Process -Id $StandIn
$main = $AE::FromHandle($p.MainWindowHandle)
# the script's own rows: the App Explorer grid's (Get-ExplorerRows), for the modules of the case at hand
$script:mods = @()
$rows = { Get-ExplorerRows $main $script:mods }
$shown = { @(& $rows | Where-Object { -not (Read-Uia $_ IsOffscreen) } | ForEach-Object { Read-Uia $_ Name }) }
$boxes = { @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::Edit) 'the search boxes') }
$boxOf = { param($help) & $boxes | Where-Object { (Read-Uia $_ HelpText) -eq $help } | Select-Object -First 1 }
$valueOf = { param($b) "$($b.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value)" }
# one Find-DocRow as the script runs it, then the script's own finally; what it found, how, and the box afterwards
function Invoke-Find([string]$Module, [string]$Name, [string[]]$allModules, [string]$id = '', [string]$modId = '') {
  $script:axGrid = $null; $script:axWeb = $false; $script:mods = $allModules   # each run of the script starts with no grid found
  $st = @{ Box = $null; Was = $null; Restored = $false; Notes = @(); Doc = $null; Route = $null }
  $r = [ordered]@{}
  $script:opened = @()
  try {
    try { Find-DocRow $p $main $rows $Module $Name $allModules $st $id $modId } catch { $r.error = "$($_.Exception.Message)" }
    $r.doc = if ($st.Doc) { Read-Uia $st.Doc HelpText }; $r.route = $st.Route
    $r.shownWhileFound = & $shown
  } finally { . $fin }
  $r.notes = @($st.Notes); $r.opened = @($script:opened); $r.restored = $st.Restored
  $r.boxAfter = & $valueOf (& $boxOf 'explorer'); $r.after = & $shown
  $r
}
$select = { param($el) $el.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep -Milliseconds 400 }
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
      $script:mods = $mods; $out.box = Read-Uia (Get-ExplorerSearch $main $mods) HelpText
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
    'many' {
      $mods = @('Administration', 'Main') + @(1..15 | ForEach-Object { "Aaa$_" })
      $out.admin = Invoke-Find 'Administration' 'MF_Probe' $mods
      # the old route, too (a search that shows nothing): the module's row is paged to
      function Set-ExplorerSearch($box, [string]$text, $rows, [int]$seconds = 10) { $false }
      $out.adminOldRoute = Invoke-Find 'Administration' 'MF_Probe' $mods
    }
    'prefix' { $mods = 'Administration', 'System', 'MyFirstModule', 'Main'
      (& $boxOf 'explorer').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('MF_Prob'); Start-Sleep -Milliseconds 800
      $t0 = Get-Date; $out.admin = Invoke-Find 'Administration' 'MF_Probe' $mods; $out.seconds = [math]::Round(((Get-Date) - $t0).TotalSeconds, 1) }
    'other-pane' {
      $mods = 'Administration', 'System', 'MyFirstModule', 'Main'
      $out.allRowsInWindow = @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'every row' | ForEach-Object { Read-Uia $_ Name })
      $out.main = Invoke-Find 'Main' 'MF_Stray' $mods
      # rows taken from the whole main window (as before the review): the other pane's row is taken as Main's
      function Get-ExplorerRows($main, [string[]]$allModules) { @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'every row') }
      $out.mainByWindow = Invoke-Find 'Main' 'MF_Stray' $mods
    }
    'still' {
      $mods = 'Administration', 'System', 'MyFirstModule', 'Main'
      $script:axGrid = $null; $script:mods = $mods
      $st = @{ Box = $null; Was = $null; Restored = $false; Notes = @(); Doc = $null; Route = $null }
      Find-DocRow $p $main $rows 'Administration' 'MF_Probe' $mods $st
      $out.doc = Read-Uia $st.Doc HelpText
      & $select $st.Doc
      $out.selected = "$(Test-DocStill $rows $st.Doc 'Administration' 'MF_Probe' $mods)"
      $out.wrongModule = "$(Test-DocStill $rows $st.Doc 'Main' 'MF_Probe' $mods)"
      # another row selected (Main's MF_Probe), as a right-click on a row that moved under the pointer would
      $mainDoc = & $rows | Where-Object { (Read-Uia $_ HelpText) -eq 'main-doc' } | Select-Object -First 1
      & $select $mainDoc
      $out.otherSelected = "$(Test-DocStill $rows $st.Doc 'Administration' 'MF_Probe' $mods)"
      & $select $st.Doc
      # a refresh that keeps the row (the search runs again with text that still shows it): still the document
      (& $boxOf 'explorer').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('MF_'); Start-Sleep -Milliseconds 800
      $out.afterKeepingRefresh = "$(Test-DocStill $rows $st.Doc 'Administration' 'MF_Probe' $mods)"
      # a refresh that drops it (the grid rebuilt with other rows)
      (& $boxOf 'explorer').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('MF_Other'); Start-Sleep -Milliseconds 800
      $out.afterRefresh = "$(Test-DocStill $rows $st.Doc 'Administration' 'MF_Probe' $mods)"
      $st.Restored = $false; . $fin
    }
    'web' {
      $mods = 'Admin', 'Reporting'; $script:mods = $mods
      $tree = { param($help) & $rows | Where-Object { (Read-Uia $_ HelpText) -eq $help } | Select-Object -First 1 }
      $out.before = & $shown; $out.web = $script:axWeb; $out.grid = Read-Uia $script:axGrid Name; $out.gridScrolls = Read-Uia $script:axGrid IsScrollPatternAvailable
      $out.cells = @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'the cells' | ForEach-Object { Read-Uia $_ Name })
      $out.labels = @($out.cells | ForEach-Object { Get-RowLabel $_ })
      $set = { param($t) (& $boxOf 'explorer').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($t); Start-Sleep -Milliseconds 800 }
      & $set 'MF_'; $idOf = @{}; foreach ($h in 'admin-doc', 'reporting-doc', 'reporting-folder', 'reporting-2') { $idOf[$h] = Get-RowDocId (& $tree $h) }; & $set ''
      $out.reporting = Invoke-Find 'Reporting' 'MF_Export' $mods $idOf['reporting-doc']
      $out.admin = Invoke-Find 'Admin' 'MF_Export' $mods $idOf['admin-doc']
      $out.noId = Invoke-Find 'Reporting' 'MF_Export' $mods
      $out.strangeId = Invoke-Find 'Reporting' 'MF_Export' $mods 'ffffffff-1111-4222-8333-444455556666'
      $out.otherName = Invoke-Find 'Reporting' 'MF_Export' $mods $idOf['reporting-2']   # that id's row has another name
      # the check before Convert is pressed
      $script:axGrid = $null; & $set 'MF_'; $null = & $rows
      $doc = & $tree 'reporting-doc'; & $select $doc
      $still = { param($id) "$(Test-DocStill $rows $doc 'Reporting' 'MF_Export' $mods $id)" }
      $out.still = & $still $idOf['reporting-doc']; $out.stillOther = & $still $idOf['admin-doc']; $out.stillNoId = & $still ''
      & $select (& $tree 'reporting-folder'); $out.stillFolder = & $still $idOf['reporting-doc']
      & $set 'MF_Export2'; $out.stillGone = & $still $idOf['reporting-doc']
    }
    'web-many' {
      $mods = 'Aaa', 'Market', 'Reporting', 'Other'; $nth = { param($n) '{0:x8}-1111-4222-8333-444455556666' -f $n }   # rows are numbered as they are made
      $script:mods = $mods; $script:axGrid = $null; $null = & $rows
      $null = Set-ExplorerSearch (Get-ExplorerSearch $main $mods) 'MF_Export' $rows; $out.firstScreen = & $shown
      (& $boxOf 'explorer').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue(''); Start-Sleep -Milliseconds 800; $out.emptied = & $shown
      $out.market = Invoke-Find 'Market' 'MF_Export' $mods (& $nth 35); $out.folder = Invoke-Find 'Reporting' 'MF_Export' $mods (& $nth 38); $out.root = Invoke-Find 'Other' 'MF_Export' $mods (& $nth 40) }
    # the old route, with Admin open, whose folder is named as the module Reporting and comes first
    'web-no-search' {
      function Set-ExplorerSearch($box, [string]$text, $rows, [int]$seconds = 10) { $false }
      $doc = '00000008-1111-4222-8333-444455556666'
      $out.byName = Invoke-Find 'Reporting' 'MF_Export' @('Admin', 'Reporting') $doc
      $out.byId = Invoke-Find 'Reporting' 'MF_Export' @('Admin', 'Reporting') $doc '00000005-1111-4222-8333-444455556666' }
    # a row whose middle is below the page's edge is brought wholly on screen before it's clicked
    'web-edge' {
      $script:mods = 'Aaa', 'Market', 'Reporting', 'Other'; $null = & $rows
      $mid = { param($r) $b = Read-Uia $r BoundingRectangle; [Windows.Point]::new($b.X + $b.Width / 2, $b.Y + $b.Height / 2) }
      $page = Read-Uia $script:axGrid BoundingRectangle
      $row = & $rows | Where-Object { -not $page.Contains((& $mid $_)) } | Select-Object -First 1
      $out.before = $page.Contains((& $mid $row)); Show-WebRow $row; $out.after = $page.Contains((& $mid $row)) }
    'web-usages' { $script:axWeb = $true; $out.usages = @(Wait-Usages $p 'Reporting.MF_Export' $null) }
    # a new search while an earlier one's rows still show: never those
    'web-new-usages' { $script:axWeb = $true; $was = Read-Usages $p; $out.was = $was.For; (& $boxOf 'explorer').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('!usages'); $out.usages = @(Wait-Usages $p 'Reporting.MF_Export' $was 9) }
    # the older versions' list, by time: an earlier search's rows, then (or never) the new ones
    'old-usages' {
      function Get-UsageRows($p) { if ($script:t0 -and ((Get-Date) - $script:t0).TotalSeconds -gt $script:lands) { 'new' } else { 'old' } }
      $script:t0 = Get-Date; $script:lands = 1; $out.new = @(Wait-Usages $p 'A.B' @('old') 4)
      $script:t0 = Get-Date; $script:lands = 99; $out.never = @(Wait-Usages $p 'A.B' @('old') 2) }
    # the App Explorer scrolled down inside a big module, so none of its rows is the App's or a module's, and Find Results
    # after it, with cells named as a module and as the flow
    'web-pane' {
      $mods = 'Aaa', 'Market', 'Reporting', 'Other'; $script:mods = $mods
      $out.grid = Read-Uia (Get-ExplorerGrid $main $mods) Name; $out.before = & $shown
      $out.root = Invoke-Find 'Other' 'MF_Export' $mods '00000028-1111-4222-8333-444455556666'
      $out.strange = Invoke-Find 'Reporting' 'MF_Export' $mods 'ffffffff-1111-4222-8333-444455556666'
      # a row of another flow, were one ever handed on, is refused by its id whatever the script takes the page for
      $script:axGrid = $null; (& $boxOf 'explorer').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('MF_'); Start-Sleep -Milliseconds 800
      $doc = & $rows | Where-Object { (Get-RowName $_) -eq 'MF_Export' } | Select-Object -First 1; & $select $doc
      $script:axWeb = $false; $out.still = "$(Test-DocStill $rows $doc 'Reporting' 'MF_Export' $mods 'ffffffff-1111-4222-8333-444455556666')" }
    # its page isn't there at first: refused, and Find Results is never taken for it; once it shows, the flow is found by its
    # id, and the list of usages is read as the web page's
    'web-gone' {
      $find = { param($web) $script:axGrid = $null; $script:axWeb = $web; $st = @{ Box = $null; Was = $null; Restored = $false; Notes = @(); Doc = $null; Route = $null }; $script:mods = 'Reporting', 'Other'
        try { Find-DocRow $p $main $rows 'Reporting' 'MF_Export' $script:mods $st '00000028-1111-4222-8333-444455556666'; 'found' } catch { "$($_.Exception.Message)" } }
      $out.known = & $find $true; $out.unknown = & $find $false; $out.webBefore = $script:axWeb
      (Get-WebPage $main 'find-results').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('show'); Start-Sleep -Milliseconds 1000
      $mods = 'Aaa', 'Market', 'Reporting', 'Other'; $id = '00000028-1111-4222-8333-444455556666'; $script:mods = $mods
      $cell = Find-Uia (Get-WebPage $main 'find-results') $Desc (Both (Cond $AE::ControlTypeProperty $CT::DataItem) (Cond $AE::NameProperty 'MF_Export')) 'a cell' -First
      $out.cellStill = "$(Test-DocStill { @($cell) } $cell 'Reporting' 'MF_Export' $mods $id)"
      $out.noId = Invoke-Find 'Other' 'MF_Export' $mods; $out.root = Invoke-Find 'Other' 'MF_Export' $mods $id; $out.webAfter = $script:axWeb; $out.usagesFor = (Read-Usages $p).For }
    # the filter lands while the rows are paged through: they all fit then, and the page asked for next is refused
    'web-late' {
      function Set-ExplorerSearch($box, [string]$text, $rows, [int]$seconds = 10) { $true }
      $script:looks = 0
      $rows = { $r = @(Get-ExplorerRows $main $script:mods); $script:looks++; if ($script:looks -eq 3) { (& $boxOf 'explorer').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('Zz_'); Start-Sleep -Milliseconds 800 }; $r }
      $out.late = Invoke-Find 'Other' 'Zz_Late' @('Aaa', 'Market', 'Reporting', 'Other') '00000029-1111-4222-8333-444455556666'; $out.looks = $script:looks }
    'web-no-ids' { $out.reporting = Invoke-Find 'Reporting' 'MF_Export' @('Admin', 'Reporting') '00000008-1111-4222-8333-444455556666' }
    'fallback' { $out.main = Invoke-Find 'Main' 'MF_Probe' @('Administration', 'System', 'MyFirstModule', 'Main') }
    'fallback-missing' { $out.mfm = Invoke-Find 'MyFirstModule' 'MF_Probe' @('Administration', 'System', 'MyFirstModule', 'Main') }
  }
} catch { $out.error = "$($_.Exception.Message)" }
$out | ConvertTo-Json -Depth 5 -Compress
