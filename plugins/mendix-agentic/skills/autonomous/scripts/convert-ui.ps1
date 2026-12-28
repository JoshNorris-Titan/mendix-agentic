# Studio Pro's own right-click "Convert to nanoflow" / "Convert to microflow" in the App Explorer, for convert.mjs
# (from an earlier spike's convert.ps1). convert.mjs reads the model back afterwards; this checks that the build is approved too, so running
# it directly can't skip the approval. Prints what it did; fails on an error box or a missing or disabled menu item.
# Usage: powershell -File convert-ui.ps1 [-App <app> | -Mpr <path>] -Module MyFirstModule -Name MF_X -To nanoflow -Modules A,B,... [-DocId <the document's id in the model>] [-ModuleId <the module's>]
#   -Mpr: an interactive session (mendix-nanoflows' convert-flow.mjs): Studio Pro is found by that .mpr's lock and
#   the approval isn't checked (there is no hands-off approval store; the session's own approvals of the work and the plan cover it).
#   Without -Mpr this is a hands-off run and the build must be approved.
# Studio Pro's warning that some usages can't be re-pointed is never answered with Convert: this presses its
# Show usages button (which converts nothing), prints each usage as "USAGE: <text>" and exits 3.
#   -Modules: every module name in the app, so the row is taken only from under -Module, never a same-named flow
#   in another module (the App Explorer is a flat grid of rows)
# The document is brought into view with the App Explorer's own search box (SPB-034): a search shows every row that
# matches with all its ancestors opened, so a flow in a Marketplace module (in the App's collapsed "Marketplace modules"
# group on 11.12.6) or in a collapsed folder is reached like any other. The box gets its text back afterwards; the
# groups and folders the search opened stay open (on 11.17 they close again, all but the ones around the selected flow). Without a search box, or when the search doesn't show the document,
# this falls back to opening the module's row, as before SPB-034. Only the App Explorer grid's own rows are used, paged
# from the top. Before Convert is pressed, the right-clicked row must still be the document found (Test-DocStill), or the
# menu is closed and nothing is converted. A context menu that has closed before that is opened again (Open-ConvertItem).
# 11.17's App Explorer is a web page (SPB-292; its rows as seen: SPB-292's evidence). Each row is a TreeItem named by its
# label, with a DataItem inside named "Expand X X" (Get-RowLabel), and its automation id ends in the document's own id in
# the model. Its icons have no ids, so a folder can't be told from a module or a flow by them: there the document is the row
# with -DocId's id and nothing else, and the module's row the one with -ModuleId's (convert-flow.mjs and convert.mjs pass
# both); without the document's id nothing is converted.
param([string]$App, [string]$Mpr, [Parameter(Mandatory)][string]$Module, [Parameter(Mandatory)][string]$Name,
      [Parameter(Mandatory)][ValidateSet('microflow', 'nanoflow')][string]$To, [Parameter(Mandatory)][string]$Modules, [string]$DocId, [string]$ModuleId)
. (Join-Path $PSScriptRoot 'ui.ps1')
try {   # the whole script holds the input lock; the finally at the end releases it
Add-Type -AssemblyName System.Windows.Forms
if ($Mpr) { $p = Get-MprStudioPro $Mpr }
else {
  $gate = & node (Join-Path $PSScriptRoot 'gate.mjs') developer
  if ($LASTEXITCODE -ne 0) { throw "The build isn't approved: $gate" }
  $p = Get-AppStudioPro $App
}
$main = $AE::FromHandle($p.MainWindowHandle)
$allModules = $Modules -split ','
# every search goes through Find-Uia, and the rows' names are read with Read-Uia (SPB-118). The rows are the App
# Explorer grid's only (Get-ExplorerRows), never another pane's rows that happen to share a name.
$rows = { Get-ExplorerRows $main $allModules }
# The App Explorer's grid, found once and kept; $null while it isn't in the tree. Where the App Explorer is a web page
# (seen on 11.16.0 and 11.17.0) it is the grid in that page. Else it is the nearest element that scrolls above its App row
# (or, with the App's row hidden, a module's row), never one inside a web page: another pane's cell can be named as a
# module (Find Results' are). $script:axWeb, whether it is a web page, comes from seeing the page itself, never from a row
# or a version number, and once true stays so. Until the page is seen (its tab behind another, still loading) there is no
# grid, and nothing is converted.
$script:axGrid = $null; $script:axWeb = $false
# a pane that is a web page, by its address (".../component/app-explorer/?...", ".../component/find-results/?...")
function Get-WebPage($main, [string]$component) {
  Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::Document) "the $component page" { (Read-Uia $_ ([Windows.Automation.ValuePattern]::ValueProperty)) -like "*/component/$component/*" } -First
}
function Get-RowName($r) { Get-RowLabel (Read-Uia $r Name) }
# the document's id a web row's automation id ends in ("react-aria123-:rr:-<id>"), '' for any other row
function Get-RowDocId($r) { if ((Read-Uia $r AutomationId) -match '-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$') { $Matches[1] } else { '' } }
function Get-ExplorerGrid($main, [string[]]$allModules) {
  if ($script:axGrid -and (Get-UiaId $script:axGrid)) { return $script:axGrid }
  $script:axGrid = $null
  $page = Get-WebPage $main 'app-explorer'
  if ($page) { $script:axWeb = $true }
  if ($script:axWeb) {
    if ($page) { $script:axGrid = Find-Uia $page $Desc $Any "the App Explorer's grid" { (Read-Uia $_ ControlType) -in $CT::DataGrid, $CT::Tree } -First }
    return $script:axGrid
  }
  $all = @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) "the rows in Studio Pro's main window")
  $top = Get-UiaId $main
  foreach ($row in @($all | Where-Object { (Get-RowName $_) -like "App '*'" }) + @($all | Where-Object { $allModules -contains (Get-RowName $_) -and (Test-ModuleRow $_) })) {
    $grid = $null
    for ($up = Get-UiaParent $row; $up -and (Get-UiaId $up) -ne $top; $up = Get-UiaParent $up) {
      if ((Read-Uia $up ControlType) -eq $CT::Document) { $grid = $null; break }
      if (-not $grid -and (Read-Uia $up IsScrollPatternAvailable)) { $grid = $up }
    }
    if ($grid) { $script:axGrid = $grid; return $grid }
  }
  $null
}
# The App Explorer grid's rows (none while its grid isn't found)
function Get-ExplorerRows($main, [string[]]$allModules) {
  $g = Get-ExplorerGrid $main $allModules
  if (-not $g) { return @() }
  $kind = if ($script:axWeb) { $CT::TreeItem } else { $CT::DataItem }
  @(Find-Uia $g $Desc (Cond $AE::ControlTypeProperty $kind) "the App Explorer's rows")
}
# The App Explorer grid's scrolling, $null when it has none or doesn't scroll
function Get-ExplorerScroll($main, [string[]]$allModules) {
  $sp = $null; try { $sp = (Get-ExplorerGrid $main $allModules).GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern) } catch {}
  if ($sp -and $sp.Current.VerticallyScrollable) { $sp }
}
# Runs $look, which pages through the grid. A filter that lands meanwhile can leave rows that all fit, and a grid that no
# longer scrolls refuses the next page: then it looks again from the top, three times at most.
function Invoke-Paged([scriptblock]$look) {
  for ($try = 1; ; $try++) { try { return (& $look) } catch { if ($try -ge 3 -or (Test-UiaTimeout $_)) { throw }; Start-Sleep -Milliseconds 500 } }
}
# The App Explorer only has rows for what's on screen, so a big app's document can be out of view (Titan Time,
# seen in testing), and so can a module's row below a page of search results: both are looked for from the top of the
# grid a page at a time. Find-Doc keeps track of whether it's between $Module's row and the next module's row. A name is
# unique within a module, so the first document row named $Name in there is the one; a folder row of that name (a search
# shows the folders on the way down) is passed over. A row counts as a module's only by its icon too (Test-ModuleRow): a
# folder named after a module, which a search opens, is neither the start nor the end. In the web page the row is the one
# with the document's own id ($id), wherever it is.
function Find-Doc($main, $rows, [string]$Module, [string]$Name, [string[]]$allModules, [string]$id = '') { Invoke-Paged {
  $sp = Get-ExplorerScroll $main $allModules
  if ($sp) { $sp.SetScrollPercent(-1, 0); Start-Sleep -Milliseconds 400 }
  $inside = $false
  for ($page = 0; $page -lt 200; $page++) {
    foreach ($r in & $rows) {
      # rows kept just outside the view can't be clicked; every row is on screen on some page, so judge it there
      if (Read-Uia $r IsOffscreen) { continue }
      $n = Get-RowName $r
      if ($script:axWeb) { if ($id -and $n -eq $Name -and (Get-RowDocId $r) -eq $id) { return $r } else { continue } }
      if ($allModules -contains $n -and (Test-ModuleRow $r)) {
        if ($n -eq $Module) { $inside = $true; continue }
        if ($inside) { return $null } else { continue }
      }
      if ($inside -and $n -eq $Name -and -not (Test-FolderRow $r)) { return $r }
    }
    if (-not $sp -or $sp.Current.VerticalScrollPercent -ge 99.9) { return $null }
    $sp.ScrollVertical([Windows.Automation.ScrollAmount]::LargeIncrement); Start-Sleep -Milliseconds 400
  }
  $null
} }
# $Module's own row (by its name and Test-ModuleRow), on screen: the grid is paged from the top until it shows. In the web
# page a folder of the module's name passes Test-ModuleRow, so there the row must have the module's own id when it's given.
function Find-ModuleRow($main, $rows, [string]$Module, [string[]]$allModules, [string]$modId = '') { Invoke-Paged {
  $here = { & $rows | Where-Object { (Get-RowName $_) -eq $Module -and -not (Read-Uia $_ IsOffscreen) -and (Test-ModuleRow $_) -and (-not $script:axWeb -or -not $modId -or (Get-RowDocId $_) -eq $modId) } | Select-Object -First 1 }
  $m = & $here
  $sp = Get-ExplorerScroll $main $allModules
  if ($m -or -not $sp) { return $m }
  $sp.SetScrollPercent(-1, 0); Start-Sleep -Milliseconds 400
  for ($page = 0; $page -lt 200; $page++) {
    $m = & $here; if ($m) { return $m }
    if ($sp.Current.VerticalScrollPercent -ge 99.9) { return $null }
    $sp.ScrollVertical([Windows.Automation.ScrollAmount]::LargeIncrement); Start-Sleep -Milliseconds 400
  }
  $null
} }
# The automation ids of an App Explorer row's icons. On 11.12.6 each row has its kind's icon (8-row-icons-11.12.6.txt and
# 12-row-icons-deeper-11.12.6.txt in SPB-034's evidence): 'Project' (the App), 'Module' (an app's own module),
# 'ModuleNotEditable' (System), 'ModuleImported' (the Marketplace group, Administration), 'ModuleResource' (another
# Marketplace module), 'Folder', 'Microflow', 'Nanoflow', ... beside 'ExpandPath' (the expand arrow) and 'RevNormalSmall'.
function Get-RowIcons($r) {
  @(Find-Uia $r $Desc (Cond $AE::ControlTypeProperty $CT::Image) 'the icons of an App Explorer row' | ForEach-Object { Read-Uia $_ AutomationId } | Where-Object { $_ })
}
# Whether a row is a folder: it has the 'Folder' icon. A row with no such icon counts as a document, as every row named
# $Name did before SPB-034.
function Test-FolderRow($r) { (Get-RowIcons $r) -contains 'Folder' }
# Whether a row is a module's: it has a module icon (an id starting 'Module'). A row with no icon ids at all is taken by
# its name, as before SPB-034; one with any other icon (a folder, a document) is not a module, whatever its name.
function Test-ModuleRow($r) {
  $icons = @(Get-RowIcons $r | Where-Object { $_ -notin 'ExpandPath', 'CollapsePath', 'RevNormalSmall' })
  (-not $icons.Count) -or [bool]($icons | Where-Object { $_ -like 'Module*' })
}
# The App Explorer's own search box: the nearest box named SearchBox above its grid, looked for in the panes around the
# grid first and never in the whole main window, which holds other panes' boxes. $null when there is none. In the web page
# the box has no such id: it is the page's one box, named "Search.".
function Get-ExplorerSearch($main, [string[]]$allModules) {
  $g = Get-ExplorerGrid $main $allModules
  if (-not $g) { return $null }
  $isBox = Both (Cond $AE::ControlTypeProperty $CT::Edit) (Cond $AE::AutomationIdProperty 'SearchBox')
  $top = Get-UiaId $main
  for ($up = Get-UiaParent $g; $up -and (Get-UiaId $up) -ne $top; $up = Get-UiaParent $up) {
    $box = Find-Uia $up $Desc $isBox "the App Explorer's search box" -First
    if ($box) { return $box }
    if ($script:axWeb) {
      $boxes = @(Find-Uia $up $Desc (Cond $AE::ControlTypeProperty $CT::Edit) "the App Explorer's search box" { (Read-Uia $_ Name) -like 'Search*' })
      if ($boxes.Count) { if ($boxes.Count -eq 1) { return $boxes[0] } else { return $null } }
      if ((Read-Uia $up ControlType) -eq $CT::Document) { return $null }   # the page's edge: beyond it are other panes
    }
  }
  $null
}
# Puts $text in the search box (its value, not keystrokes) and waits up to $seconds for the filter to have run: the rows
# on screen are the same on two looks in a row and one of them is named $text, and either they are no longer the ones
# there before or the box held $text already, or they have stayed so for three looks (the box's earlier text, such as
# 'MF_Prob' for 'MF_Probe', showed the same rows). $true when that happened, $false when the wait ran out. In the web page,
# where the document is then looked for by its id, a row holding $text is enough: the one named so may be further down.
function Set-ExplorerSearch($box, [string]$text, $rows, [int]$seconds = 10) {
  $vp = $box.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
  $same = "$($vp.Current.Value)" -eq $text
  $shown = { @(& $rows | Where-Object { -not (Read-Uia $_ IsOffscreen) } | ForEach-Object { "$(Get-UiaId $_)|$(Get-RowName $_)" }) -join "`n" }
  $before = & $shown
  $vp.SetValue($text)
  $until = (Get-Date).AddSeconds($seconds); $last = $null; $steady = 0
  do {
    Start-Sleep -Milliseconds 500
    $now = & $shown
    if ($now -eq $last) { $steady++ } else { $steady = 0 }
    $has = [bool]($now -split "`n" | Where-Object { $rn = ($_ -split '\|', 2)[1]; $rn -eq $text -or ($script:axWeb -and $rn -and $rn.IndexOf($text, [StringComparison]::OrdinalIgnoreCase) -ge 0) })
    $hit = $has -and $steady -ge 1 -and ($same -or $now -ne $before -or $steady -ge 2)
    $last = $now
  } until ($hit -or (Get-Date) -gt $until)
  [bool]$hit
}
# Gives the search box back what it held ($st.Was), once; never throws (a warning instead)
function Restore-ExplorerSearch($st) {
  if (-not $st.Box -or $st.Restored) { return }
  $st.Restored = $true
  try { $st.Box.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue("$($st.Was)"); Start-Sleep -Milliseconds 500 }
  catch { Write-Warning "couldn't give the App Explorer's search box back its text: $($_.Exception.Message)" }
}
# Back to the top of the App Explorer's own grid. Only when its grid isn't found (none of its rows in the tree) are all
# the grids in the main window scrolled, as before SPB-034, so that its App row comes into the tree.
function Reset-ExplorerScroll($main, [string[]]$allModules) {
  $sp = Get-ExplorerScroll $main $allModules
  if ($sp) { $sp.SetScrollPercent(-1, 0) }
  elseif (-not (Get-ExplorerGrid $main $allModules)) {
    foreach ($g in @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataGrid) "the main window's grids")) {
      $s = $null; try { $s = $g.GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern) } catch {}
      if ($s -and $s.Current.VerticallyScrollable) { $s.SetScrollPercent(-1, 0) }
    }
  }
  Start-Sleep -Milliseconds 400
}
# The old route (before SPB-034): open the module's row so its documents get rows
function Open-ModuleRow($p, $mod) {
  # an expanded row may not offer the expand pattern any more (the original spike had the same guard); then it's open already
  $ec = $null; try { $ec = $mod.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern) } catch {}
  if ($ec -and $ec.Current.ExpandCollapseState -ne 'Expanded') { $ec.Expand(); Start-Sleep -Seconds 2 }
  if (-not $ec) {
    # 11.12.2's rows offer no expand pattern at all, and what follows a closed module's row varies (the next
    # module, the Marketplace group, nothing): select it and press Right, which opens a closed module and only moves the
    # selection into an open one. Not the row's expand button through UI Automation (SPB-063): it toggles, and these rows
    # don't say whether they're open, so it could close the module. The right-click below needs the real mouse too: no
    # way tried opened the context menu without it (UIA3 ShowContextMenu, a posted WM_CONTEXTMENU; 11.17 probe).
    Click-At $p $mod; Start-Sleep -Milliseconds 500; [Windows.Forms.SendKeys]::SendWait('{RIGHT}'); Start-Sleep -Seconds 2
  }
}
# Finds the document's row into $st.Doc ($st.Route says how; $st.Notes, what to print). First the App Explorer's search;
# if there is no search box, or the search doesn't show the document under $Module's row, the box is given back and the
# old route is taken: the module's row (paged to from the top) is opened and the document looked for under it.
function Find-DocRow($p, $main, $rows, [string]$Module, [string]$Name, [string[]]$allModules, $st, [string]$id = '', [string]$modId = '') {
  if (-not (Get-ExplorerGrid $main $allModules)) { Reset-ExplorerScroll $main $allModules }
  if (-not (Get-ExplorerGrid $main $allModules)) { throw "Module row '$Module' not found (no App Explorer rows in Studio Pro's window); is the App Explorer showing?" }
  if ($script:axWeb) {
    if (-not $id) { throw "This Studio Pro's App Explorer doesn't say which rows are folders, so '$Name' can only be found by its id: run convert-flow.mjs or convert.mjs, which pass it" }
    $have = @(& $rows)   # none: the box holds text that matches nothing
    if ($have.Count -and -not @($have | Where-Object { Get-RowDocId $_ }).Count) { throw "This Studio Pro's App Explorer rows don't carry the documents' ids, so a row that only looks like '$Name' can't be ruled out; not converting" }
  }
  $st.Box = Get-ExplorerSearch $main $allModules
  if ($st.Box) {
    $st.Was = "$($st.Box.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value)"
    $matched = Set-ExplorerSearch $st.Box $Name $rows
    if ($matched -or $script:axWeb) {   # the web page is paged through by id even when no row on its first screen matched
      $mod = $script:axWeb -or (Find-ModuleRow $main $rows $Module $allModules)   # a web row is known by its id alone
      if ($mod) { $doc = Find-Doc $main $rows $Module $Name $allModules $id; if ($doc) { $st.Doc = $doc; $st.Route = 'search'; $st.Notes += "searched the App Explorer for '$Name'"; return } }
    }
    $st.Notes += "searching the App Explorer for '$Name' didn't show it under '$Module'$(if (-not $matched) { ' (no row of that name appeared)' }); trying the module's row"
    Restore-ExplorerSearch $st
  }
  $mod = Find-ModuleRow $main $rows $Module $allModules $modId
  if (-not $mod) {
    $how = if ($st.Box) { "searched for '$Name' too" } else { 'the App Explorer has no search box' }
    throw "Module row '$Module' not found ($how); is the App Explorer showing? (Marketplace modules sit in a closed group under the App's row)"
  }
  Open-ModuleRow $p $mod
  $doc = Find-Doc $main $rows $Module $Name $allModules $id
  if (-not $doc) { throw "No row named '$Name' under '$Module' in the App Explorer, scrolled top to bottom" }
  $st.Doc = $doc; $st.Route = 'module row'
}
# Brings a web row wholly on screen: one at the edge of the page counts as on screen though its middle, where the click
# goes, may not be
function Show-WebRow($doc) {
  if (-not $script:axWeb) { return }
  try { $doc.GetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView(); Start-Sleep -Milliseconds 400 } catch {}
}
# Why the row about to be converted may no longer be the document found, or $null when it still is. The grid can
# refresh between finding the row and pressing the menu item (a model change, a search catching up) and put another flow
# under the pointer, which the right-click then selects. So the row must still be in the grid, named $Name, selected (the
# clicks select it), the only row selected, and the nearest module row above it on screen, if one is, $Module's (in the web
# page, where a folder can pass for a module, it must still have the document's own id instead).
function Test-DocStill($rows, $doc, [string]$Module, [string]$Name, [string[]]$allModules, [string]$docId = '') {
  # a row found while the App Explorer's page wasn't there is another pane's
  if (-not $script:axWeb -and (Get-WebPage $main 'app-explorer')) { return "the App Explorer is showing now, and the row '$Name' isn't from it" }
  $id = Get-UiaId $doc
  if (-not $id) { return "the row '$Name' is gone" }
  $n = Get-RowName $doc
  if ($n -ne $Name) { return "the row clicked is now '$n'" }
  if (($script:axWeb -or (Get-RowDocId $doc)) -and (-not $docId -or (Get-RowDocId $doc) -ne $docId)) { return "the row clicked is another '$n' now" }
  $isSel = [Windows.Automation.SelectionItemPattern]::IsSelectedProperty
  if ((Read-Uia $doc $isSel "whether the row '$Name' is selected") -ne $true) { return "the row '$Name' isn't the selected one" }
  $found = $false; $above = $null
  foreach ($r in & $rows) {
    if ((Get-UiaId $r) -eq $id) {
      if ($above -and $above -ne $Module) { return "the row '$Name' is under '$above' now" }
      $found = $true; continue
    }
    if ((Read-Uia $r $isSel "whether an App Explorer row is selected") -eq $true) { return "another row, '$(Get-RowName $r)', is selected too" }
    if (-not $script:axWeb -and -not $found -and -not (Read-Uia $r IsOffscreen)) { $rn = Get-RowName $r; if ($allModules -contains $rn -and (Test-ModuleRow $r)) { $above = $rn } }
  }
  if (-not $found) { return "the row '$Name' isn't in the App Explorer any more" }
  $null
}
# The menu items in Studio Pro's windows but the menu bar's own, which sits in the menus right under the main window (as
# Find-TopMenu goes by; the bar can change as another editor comes up): an open context menu's, a window of its own
# A window that closes while it is being read has no items: a menu that has just closed (SPB-258)
function Get-MenuItems($p, $main) {
  $isItem = Cond $AE::ControlTypeProperty $CT::MenuItem; $isMenu = Cond $AE::ControlTypeProperty $CT::Menu; $bar = @{}
  $in = { param($el, $scope, $what) try { Find-Uia $el $scope $isItem $what } catch { if (-not (Test-UiaGone $_)) { throw } } }
  foreach ($m in @(Find-Uia $main $Kids $isMenu "the menus of Studio Pro's main window")) { foreach ($i in @(& $in $m $Kids "the menu bar's items")) { $bar["$(Get-UiaId $i)"] = $true } }
  @(@(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows") + @(Find-Uia $main $Desc $isMenu "the menus in Studio Pro's main window") |
    ForEach-Object { & $in $_ $Desc 'the context menu''s items' } | Where-Object { ($i = Get-UiaId $_) -and -not $bar["$i"] })
}
# Closes the context menu Open-ConvertItem opened, with Esc: only while it is open ($had: the items that were there before
# it), Studio Pro is in front and none of its dialogs is open, since Esc would cancel the dialog or go to another program.
# Never throws: when that can't be told, no key is sent.
function Close-FlowMenu($p, $main, $had) {
  try {
    for ($n = 0; $n -lt 3; $n++) {
      if ((Get-ForegroundPid) -ne $p.Id -or @(Get-Dialogs $p).Count) { return }
      if (-not @(Get-MenuItems $p $main | Where-Object { -not $had["$(Get-UiaId $_)"] }).Count) { return }
      [Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 300
    }
  } catch { }
}
# the program in front when it isn't Studio Pro, '' when it is
function Get-OtherInFront($p) {
  $id = Get-ForegroundPid
  if (-not $id -or $id -eq $p.Id) { return '' }
  "$(try { (Get-Process -Id $id -ErrorAction Stop).ProcessName } catch { 'process' }) (pid $id)"
}
# Right-clicks the document's row and gives { Item; Name }, the menu's Convert command, enabled, once the row is known to be
# the document still (Test-DocStill). Another program's window coming to the front closes the menu (SPB-258: seen on
# 11.18.0; a look at the empty menu then read as "no Convert"). So when the menu isn't open, has closed, or the row can't be
# clicked because another program's window is in front or over it, it is tried again, three times in all. A dialog of Studio
# Pro's own ends it at once, untouched. Only up to here: once this has given the item nothing is tried again, and nothing in
# here presses Convert. A menu that is open without the command isn't tried again: what it offers is printed. The menu is
# closed on every way out but that one (Close-FlowMenu). $st.Said: what to print, however this ends; $st.Before: the windows
# open just before. $seconds is when the last look at the menu may start, not a limit on it: a slow Studio Pro can take longer.
function Open-ConvertItem($p, $main, $rows, $doc, $st, [int]$seconds = 5, [int]$tries = 3, [int]$between = 3) {
  $st.Said = @(); $fronts = [ordered]@{}; $clicked = $false
  $noDialog = { param($open)
    $own = @($open | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -and $_ -ne 'Progress' }) -join ', '
    if ($own) { throw "Not converting: Studio Pro's own window '$own' is open; it was left as it is, deal with it there first" }
  }
  for ($try = 1; $try -le $tries; $try++) {
    if ($try -gt 1) { Start-Sleep -Seconds $between }
    $other = ''; $why = ''; $had = @{}; $opened = $false; $given = $false   # this try's only
    & $noDialog @(Get-Dialogs $p)
    try {
      try {
        Click-At $p $doc
        Start-Sleep -Milliseconds 500
        foreach ($i in @(Get-MenuItems $p $main)) { $had["$(Get-UiaId $i)"] = $true }   # what is there already isn't the new menu's
        Click-At $p $doc -Right; $opened = $true; $clicked = $true
      } catch {
        # another program's window in front, or over the row; anything else (a window of Studio Pro's own over it, the row
        # gone, Windows' own question, the lock) ends it
        $why = "$($_.Exception.Message)"
        if ($why -match 'is not in the foreground; not acting(?: \(in front: ([^,)]+))?' -or $why -match "^Something else is over .*\(another program's window: ([^)]+)\)") { $other = "$($Matches[1])".Trim() }
        else { throw }
      }
      if (-not $why) {
        $until = (Get-Date).AddSeconds($seconds); $shown = $false; $want = $null
        do {
          Start-Sleep -Milliseconds 500
          $items = @(Get-MenuItems $p $main | Where-Object { -not $had["$(Get-UiaId $_)"] })
          $want = $items | Where-Object { (Read-Uia $_ Name) -like "Convert to $To*" } | Select-Object -First 1
          $now = Get-OtherInFront $p; if ($now) { $other = $now }
          $closed = $shown -and -not $items.Count; if ($items.Count) { $shown = $true }
        } until ($want -or $closed -or (Get-Date) -gt $until)
        # what the open menu holds, when Convert isn't in it. An item that can't be read has gone: the menu closed meanwhile
        $names = @(); $gone = $false
        if (-not $want) {
          foreach ($i in $items) {
            $n = Read-Uia $i Name; $on = Read-Uia $i IsEnabled
            if ($null -eq $on) { $gone = $true } elseif ($n) { $names += $(if ($on) { $n } else { "$n (disabled)" }) }
          }
        }
        if ($want -or ($names.Count -and -not $gone)) {
          # the row under the menu must still be the document found (Test-DocStill), or the menu is another row's
          $moved = Test-DocStill $rows $doc $Module $Name $allModules $DocId
          if ($moved) { throw "Not converting: $moved (the App Explorer changed under the pointer)" }
        }
        $open = @(Get-Dialogs $p); & $noDialog $open
        if ($want) {
          $st.Before = @($open | ForEach-Object { Read-Uia $_ NativeWindowHandle })
          $wantName = Read-Uia $want Name "the context menu's Convert to $To"
          $on = Read-Uia $want IsEnabled "whether Convert to $To is enabled"
          if ($wantName -and $null -ne $on) {   # else the menu has closed meanwhile
            if (-not $on) { throw "'$wantName' is disabled" }
            $st.Said += "right-clicked the App Explorer row '$(Read-Uia $doc Name)' under '$Module' (found by $($st.Route); still selected)"
            $given = $true
            return @{ Item = $want; Name = $wantName }
          }
        } elseif ($names.Count -and -not $gone) {
          $st.Said += "the context menu of $Module.$Name offered: $(@($names | Select-Object -Unique) -join ' | ')"
          # as for a nanoflow in an imported (Marketplace) module on 11.18.0: Open, Find usages, Show history and the like
          $fixed = if (-not ($names -like 'Rename*') -and -not ($names -like 'Delete*')) { ", nor anything else that changes it: its module looks read-only. On 11.18.0 an imported (Marketplace) module is, while 'Imported module' is on in its settings; whether to turn that off is Josh's choice, as an update of the module replaces what is changed in it" }
          throw "No 'Convert to $To' in the context menu$fixed"
        }
        $why = "the context menu closed, or didn't open, before 'Convert to $To' could be pressed$(if ($other) { " ($other was in front)" })"
      }
    } finally { if ($opened -and -not $given) { Close-FlowMenu $p $main $had } }
    $st.Said += "try ${try}: $why"
    if ($other) { $n = $other -replace ' \(pid \d+\)?$'; $fronts[$n] = @($fronts[$n] | Where-Object { $_ }) + $try }
  }
  $by = if ($fronts.Count) { "; in front of Studio Pro: $(@($fronts.Keys | ForEach-Object { "$_ on try $($fronts[$_] -join ', ')" }) -join '; ')" }
  if (-not $clicked) { throw "The right-click on '$Name' was refused, $tries times, so no menu was opened$by" }
  throw "The context menu didn't stay open, $tries times$by"
}
# the rows of Studio Pro's Find Results tab, where Show usages lists them: each row is a DataItem named after its
# view model (FindResultViewModel), with the document and the element as its texts (seen on 11.12.6). Only the
# selected Find Results tab's rows are in the UI tree.
function Get-UsageRows($p) {
  $m = $AE::FromHandle($p.MainWindowHandle)
  @(Find-Uia $m $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'the Find Results rows' { (Read-Uia $_ Name) -like '*FindResultViewModel' } | ForEach-Object {
    (@(Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'the texts of a Find Results row' | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ }) | Select-Object -Unique) -join ' | '
  } | Where-Object { $_ })
}
# The same from 11.17's Find Results, a web page: { For; Total; Rows }, $null when the page isn't there. A grid "Find results
# table" has a row named by its number for each usage, holding its cells, under a text "Found <n> usage(s) of microflow
# '<Module.Name>'" (seen on 11.17.0). The grid may hold only the rows near the screen.
function Get-WebUsages($p) {
  $page = Get-WebPage $AE::FromHandle($p.MainWindowHandle) 'find-results'
  if (-not $page) { return $null }
  $u = @{ For = ''; Total = 0; Rows = @() }
  foreach ($t in @(Find-Uia $page $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'what Find Results found' | ForEach-Object { Read-Uia $_ Name })) {
    if ($t -match "^Found (\d[^a-z]*) usage.* '([^']+)'") { $u.For = $Matches[2]; $u.Total = [int]($Matches[1] -replace '\D'); break }
  }
  $isItem = Cond $AE::ControlTypeProperty $CT::DataItem
  $grid = Find-Uia $page $Desc (Both (Cond $AE::ControlTypeProperty $CT::DataGrid) (Cond $AE::NameProperty 'Find results table')) 'the Find Results table' -First
  if ($grid) {
    $u.Rows = @(Find-Uia $grid $Kids $isItem 'the Find Results rows' { (Read-Uia $_ Name) -match '^\d[^a-z]*$' } | ForEach-Object {
      @(Find-Uia $_ $Desc $isItem 'the cells of a Find Results row' | ForEach-Object { Read-Uia $_ Name } | Where-Object { "$_".Trim() }) -join ' | ' })
  }
  $u
}
# What Find Results showed before Show usages was pressed, for Wait-Usages
function Read-Usages($p) { if ($script:axWeb) { Get-WebUsages $p } else { @(Get-UsageRows $p) } }
# The usages of $flow (Module.Name) to print, once Find Results shows them; $was is what it showed before. An earlier
# search's rows are never given: when the list doesn't change, or in the web page doesn't say it is $flow's, in time, one
# line says so instead. The web page's text can change before its rows, so there the rows must have changed too and be the
# same on several looks; after an earlier search for this same flow, whose rows may well be the same, on more of them.
function Wait-Usages($p, [string]$flow, $was, [int]$seconds = $(if ($script:axWeb) { 20 } else { 10 })) {
  $until = (Get-Date).AddSeconds($seconds)
  if (-not $script:axWeb) {
    do { Start-Sleep -Milliseconds 500; $now = @(Get-UsageRows $p) } until (($now.Count -and (Compare-Object $now @($was))) -or (Get-Date) -gt $until)
    if (-not $now.Count) { return '(Studio Pro showed no list; open Find Results in Studio Pro)' }
    if (-not (Compare-Object $now @($was))) { return "(Studio Pro's list didn't change, so it may be an earlier search's; open Find Results in Studio Pro)" }
    return $now
  }
  $again = $was -and $was.For -eq $flow; $need = if ($again) { 6 } else { 3 }; $old = if ($was) { $was.Rows -join "`n" }; $last = $null; $steady = 0
  do {
    Start-Sleep -Milliseconds 500
    $u = Get-WebUsages $p
    $key = if ($u -and $u.For -eq $flow -and $u.Rows.Count -and $u.Rows.Count -le $u.Total -and ($again -or ($u.Rows -join "`n") -ne $old)) { "$($u.Total)`n$($u.Rows -join "`n")" }
    if ($key -and $key -eq $last) { $steady++ } else { $steady = [int][bool]$key }
    $last = $key
  } until ($steady -ge $need -or (Get-Date) -gt $until)
  if ($steady -lt $need) { return "(Studio Pro's list of what uses $flow couldn't be read; open Find Results in Studio Pro)" }
  $u.Rows
  if ($u.Total -gt $u.Rows.Count) { "(and $($u.Total - $u.Rows.Count) more; open Find Results in Studio Pro)" }
}
$st = @{ Box = $null; Was = $null; Restored = $false; Notes = @(); Doc = $null; Route = $null; Said = @(); Before = @() }
# a dialog of Studio Pro's own is never clicked past, nor sent a key: before anything is touched
$own = @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -and $_ -ne 'Progress' }) -join ', '
if ($own) { throw "Not converting: Studio Pro's own window '$own' is open; it was left as it is, deal with it there first" }
try {   # the search box is given back in this try's finally, however the script ends
try { Find-DocRow $p $main $rows $Module $Name $allModules $st $DocId $ModuleId } finally { $st.Notes }
$doc = $st.Doc
Show-WebRow $doc
try { $want = Open-ConvertItem $p $main $rows $doc $st } finally { $st.Said }
$before = $st.Before
$wantName = $want.Name; $want = $want.Item
"pressing '$wantName' on $Module.$Name"   # from here on it may have happened, whatever fails: convert-flow.mjs and convert.mjs read the model back
Press $want "the context menu's $wantName"
"invoked '$wantName' on $Module.$Name"
# 11.12.6 asks nothing. Only windows that appeared since the click are looked at: one about converting with a
# Yes/Convert button is answered; anything else is reported, and the script fails without pressing Yes.
Start-Sleep -Seconds 3
foreach ($d in Get-Dialogs $p) {
  if ($before -contains (Read-Uia $d NativeWindowHandle) -or (Read-Uia $d Name) -eq 'Progress') { continue }
  $msg = Get-Message $d
  $yes = Find-In $d 'Yes' $CT::Button; if (-not $yes) { $yes = Find-In $d 'Convert' $CT::Button }
  $show = Find-In $d 'Show usages' $CT::Button
  if ($show) {
    # usages that can't be re-pointed: never Convert. Show usages lists them and converts nothing.
    $shownBefore = Read-Usages $p
    Press $show
    "usages warning '$((Read-Uia $d Name))': $msg"
    $usages = @(Wait-Usages $p "$Module.$Name" $shownBefore)
    foreach ($d2 in Get-Dialogs $p) { if ($before -notcontains (Read-Uia $d2 NativeWindowHandle) -and (Read-Uia $d2 Name) -ne 'Progress') { $c = Find-In $d2 'Cancel' $CT::Button; if ($c) { Press $c } } }
    $usages | ForEach-Object { "USAGE: $_" }
    exit 3   # the finally below still releases the lock
  }
  if ($yes -and "$((Read-Uia $d Name)) $msg" -match 'onvert') { Press $yes; "answered '$((Read-Uia $d Name))': $msg"; continue }
  throw "Studio Pro showed '$((Read-Uia $d Name))': $msg (not answered)"
}
'done'
} finally {
  # the search box's text back as it was (an empty box shows the whole tree again; the rows the search opened stay open; on 11.17 only those around the selected flow)
  Restore-ExplorerSearch $st
}
} finally { Exit-UiInputLock }   # release the input lock however the script ends
