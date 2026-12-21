# Studio Pro's own right-click "Convert to nanoflow" / "Convert to microflow" in the App Explorer, for convert.mjs
# (from an earlier spike's convert.ps1). convert.mjs reads the model back afterwards; this checks Gate 3 itself too, so running
# it directly can't skip the approval. Prints what it did; fails on an error box or a missing or disabled menu item.
# Usage: powershell -File convert-ui.ps1 [-App <app> | -Mpr <path>] -Module MyFirstModule -Name MF_X -To nanoflow -Modules A,B,...
#   -Mpr: an interactive session (mendix-nanoflows' convert-flow.mjs): Studio Pro is found by that .mpr's lock and
#   Gate 3 isn't checked (there is no hands-off approval store; the session's own Gate 1 and plan approval cover it).
#   Without -Mpr this is a hands-off run and Gate 3 must be open.
# Studio Pro's warning that some usages can't be re-pointed is never answered with Convert: this presses its
# Show usages button (which converts nothing), prints each usage as "USAGE: <text>" and exits 3.
#   -Modules: every module name in the app, so the row is taken only from under -Module, never a same-named flow
#   in another module (the App Explorer is a flat grid of rows)
# The document is brought into view with the App Explorer's own search box (SPB-034): a search shows every row that
# matches with all its ancestors opened, so a flow in a Marketplace module (in the App's collapsed "Marketplace modules"
# group on 11.12.6) or in a collapsed folder is reached like any other. The box gets its text back afterwards; the
# groups and folders the search opened stay open. Without a search box, or when the search doesn't show the document,
# this falls back to opening the module's row, as before SPB-034.
param([string]$App, [string]$Mpr, [Parameter(Mandatory)][string]$Module, [Parameter(Mandatory)][string]$Name,
      [Parameter(Mandatory)][ValidateSet('microflow', 'nanoflow')][string]$To, [Parameter(Mandatory)][string]$Modules)
. (Join-Path $PSScriptRoot 'ui.ps1')
try {   # the whole script holds the input lock; the finally at the end releases it
Add-Type -AssemblyName System.Windows.Forms
if ($Mpr) { $p = Get-MprStudioPro $Mpr }
else {
  $gate = & node (Join-Path $PSScriptRoot 'gate.mjs') 3
  if ($LASTEXITCODE -ne 0) { throw "Gate 3: $gate" }
  $p = Get-AppStudioPro $App
}
$main = $AE::FromHandle($p.MainWindowHandle)
$allModules = $Modules -split ','
# every search goes through Find-Uia, and the rows' names are read with Read-Uia (SPB-118)
$rows = { @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) "the App Explorer's rows") }
# The App Explorer only has rows for what's on screen, so a big app's document can be out of view (Titan Time,
# seen in testing): scroll its grid from the top a page at a time, keeping track of whether we're between $Module's row and
# the next module's row. A name is unique within a module, so the first document row named $Name in there is the one;
# a folder row of that name (a search shows the folders on the way down) is passed over. A row counts as a module's only
# by its icon too (Test-ModuleRow): a folder named after a module, which a search opens, is neither the start nor the end.
function Find-Doc($rows, $mod, [string]$Module, [string]$Name, [string[]]$allModules) {
  # the nearest element above the module row that scrolls (its grid, past any grouping element in between)
  $sp = $null; $up = $mod; $root = Get-UiaId $AE::RootElement
  while (-not $sp -and ($up = Get-UiaParent $up) -and (Get-UiaId $up) -ne $root) {
    try { $sp = $up.GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern) } catch {}
  }
  if ($sp -and $sp.Current.VerticallyScrollable) { $sp.SetScrollPercent(-1, 0); Start-Sleep -Milliseconds 400 }
  $inside = $false
  for ($page = 0; $page -lt 200; $page++) {
    foreach ($r in & $rows) {
      # rows kept just outside the view can't be clicked; every row is on screen on some page, so judge it there
      if (Read-Uia $r IsOffscreen) { continue }
      $n = Read-Uia $r Name
      if ($allModules -contains $n -and (Test-ModuleRow $r)) {
        if ($n -eq $Module) { $inside = $true; continue }
        if ($inside) { return $null } else { continue }
      }
      if ($inside -and $n -eq $Name -and -not (Test-FolderRow $r)) { return $r }
    }
    if (-not ($sp -and $sp.Current.VerticallyScrollable) -or $sp.Current.VerticalScrollPercent -ge 99.9) { return $null }
    $sp.ScrollVertical([Windows.Automation.ScrollAmount]::LargeIncrement); Start-Sleep -Milliseconds 400
  }
  $null
}
# The automation ids of an App Explorer row's icons. On 11.12.6 each row has its kind's icon: 'Project' (the App),
# 'Module' (an app's own module), 'ModuleNotEditable' (System), 'ModuleImported' (the Marketplace group and a Marketplace
# module), 'ModuleResource' (another Marketplace module), 'Folder', 'Microflow', 'Nanoflow', ... beside 'ExpandPath' (the
# expand arrow) and 'RevNormalSmall'.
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
# The first row on screen that is $Module's own row (by its name and Test-ModuleRow)
function Find-ModuleRow($rows, [string]$Module) {
  & $rows | Where-Object { (Read-Uia $_ Name) -eq $Module -and -not (Read-Uia $_ IsOffscreen) -and (Test-ModuleRow $_) } | Select-Object -First 1
}
# The App Explorer's own search box: the nearest box named SearchBox above one of its rows (the App's row or a module's),
# looked for in the panes around the grid first and never in the whole main window, which holds other panes' boxes.
# $null when there is none.
function Get-ExplorerSearch($main, $rowsNow, [string[]]$allModules) {
  $row = $rowsNow | Where-Object { ($n = Read-Uia $_ Name) -like "App '*'" -or $allModules -contains $n } | Select-Object -First 1
  if (-not $row) { return $null }
  $isBox = Both (Cond $AE::ControlTypeProperty $CT::Edit) (Cond $AE::AutomationIdProperty 'SearchBox')
  $top = Get-UiaId $main
  for ($up = Get-UiaParent $row; $up -and (Get-UiaId $up) -ne $top; $up = Get-UiaParent $up) {
    $box = Find-Uia $up $Desc $isBox "the App Explorer's search box" -First
    if ($box) { return $box }
  }
  $null
}
# Puts $text in the search box (its value, not keystrokes) and waits up to $seconds for the filter to have run: the rows
# on screen are no longer the ones there before (unless the box held $text already), the same on two looks in a row, and
# one of them is named $text. $true when that happened, $false when the wait ran out.
function Set-ExplorerSearch($box, [string]$text, $rows, [int]$seconds = 10) {
  $vp = $box.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
  $same = "$($vp.Current.Value)" -eq $text
  $shown = { @(& $rows | Where-Object { -not (Read-Uia $_ IsOffscreen) } | ForEach-Object { "$(Get-UiaId $_)|$(Read-Uia $_ Name)" }) -join "`n" }
  $before = & $shown
  $vp.SetValue($text)
  $until = (Get-Date).AddSeconds($seconds); $last = $null
  do {
    Start-Sleep -Milliseconds 500
    $now = & $shown
    $hit = ($same -or $now -ne $before) -and $now -eq $last -and ($now -split "`n" | Where-Object { ($_ -split '\|', 2)[1] -eq $text })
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
# Back to the top of the App Explorer's own grid: the nearest scrolling element above one of its rows. Only when none of
# its rows is in the tree are all the grids scrolled, as before SPB-034.
function Reset-ExplorerScroll($main, $rowsNow, [string[]]$allModules) {
  $row = $rowsNow | Where-Object { ($n = Read-Uia $_ Name) -like "App '*'" -or $allModules -contains $n } | Select-Object -First 1
  $grids = @()
  if ($row) {
    $top = Get-UiaId $main
    for ($up = Get-UiaParent $row; $up -and (Get-UiaId $up) -ne $top; $up = Get-UiaParent $up) {
      if (Read-Uia $up IsScrollPatternAvailable) { $grids = @($up); break }
    }
  }
  if (-not $grids.Count) { $grids = @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataGrid) "the App Explorer's grids") }
  foreach ($g in $grids) {
    $s = $null; try { $s = $g.GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern) } catch {}
    if ($s -and $s.Current.VerticallyScrollable) { $s.SetScrollPercent(-1, 0) }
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
# old route is taken: the module's row (scrolled to from the top) is opened and the document looked for under it.
function Find-DocRow($p, $main, $rows, [string]$Module, [string]$Name, [string[]]$allModules, $st) {
  $st.Box = Get-ExplorerSearch $main (& $rows) $allModules
  if (-not $st.Box) { Reset-ExplorerScroll $main (& $rows) $allModules; $st.Box = Get-ExplorerSearch $main (& $rows) $allModules }
  if ($st.Box) {
    $st.Was = "$($st.Box.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value)"
    $matched = Set-ExplorerSearch $st.Box $Name $rows
    if ($matched) {
      $mod = Find-ModuleRow $rows $Module
      if ($mod) { $doc = Find-Doc $rows $mod $Module $Name $allModules; if ($doc) { $st.Doc = $doc; $st.Route = 'search'; $st.Notes += "searched the App Explorer for '$Name'"; return } }
    }
    $st.Notes += "searching the App Explorer for '$Name' didn't show it under '$Module'$(if (-not $matched) { ' (no row of that name appeared)' }); trying the module's row"
    Restore-ExplorerSearch $st
  }
  $mod = Find-ModuleRow $rows $Module
  if (-not $mod) { Reset-ExplorerScroll $main (& $rows) $allModules; $mod = Find-ModuleRow $rows $Module }
  if (-not $mod) {
    $how = if ($st.Box) { "searched for '$Name' too" } else { 'the App Explorer has no search box' }
    throw "Module row '$Module' not found ($how); is the App Explorer showing? (Marketplace modules sit in a closed group under the App's row)"
  }
  Open-ModuleRow $p $mod
  $doc = Find-Doc $rows $mod $Module $Name $allModules
  if (-not $doc) { throw "No row named '$Name' under '$Module' in the App Explorer, scrolled top to bottom" }
  $st.Doc = $doc; $st.Route = 'module row'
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
$st = @{ Box = $null; Was = $null; Restored = $false; Notes = @(); Doc = $null; Route = $null }
try {   # the search box is given back in this try's finally, however the script ends
try { Find-DocRow $p $main $rows $Module $Name $allModules $st } finally { $st.Notes }
$doc = $st.Doc
$before = @(Get-Dialogs $p | ForEach-Object { (Read-Uia $_ NativeWindowHandle) })
Click-At $p $doc
Start-Sleep -Milliseconds 500
Click-At $p $doc -Right
$until = (Get-Date).AddSeconds(5)
do {
  Start-Sleep -Milliseconds 500
  $items = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" | ForEach-Object { Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'the context menu''s items' }) +
           @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::Menu) "the menus in Studio Pro's main window" | ForEach-Object { Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'the context menu''s items' })
  $want = $items | Where-Object { (Read-Uia $_ Name) -like "Convert to $To*" } | Select-Object -First 1
} until ($want -or (Get-Date) -gt $until)
if (-not $want) { [Windows.Forms.SendKeys]::SendWait('{ESC}'); throw "No 'Convert to $To' in the context menu" }
$wantName = Read-Uia $want Name "the context menu's Convert to $To"
if (-not (Read-Uia $want IsEnabled "whether Convert to $To is enabled")) { [Windows.Forms.SendKeys]::SendWait('{ESC}'); throw "'$wantName' is disabled" }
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
    $shownBefore = @(Get-UsageRows $p)
    Press $show
    "usages warning '$((Read-Uia $d Name))': $msg"
    $until = (Get-Date).AddSeconds(10)
    do { Start-Sleep -Milliseconds 500; $rowsNow = @(Get-UsageRows $p) } until (($rowsNow.Count -and (Compare-Object $rowsNow $shownBefore)) -or (Get-Date) -gt $until)
    foreach ($d2 in Get-Dialogs $p) { if ($before -notcontains (Read-Uia $d2 NativeWindowHandle) -and (Read-Uia $d2 Name) -ne 'Progress') { $c = Find-In $d2 'Cancel' $CT::Button; if ($c) { Press $c } } }
    if ($rowsNow.Count) { $rowsNow | ForEach-Object { "USAGE: $_" } } else { "USAGE: (Studio Pro showed no list; open Find Results in Studio Pro)" }
    exit 3   # the finally below still releases the lock
  }
  if ($yes -and "$((Read-Uia $d Name)) $msg" -match 'onvert') { Press $yes; "answered '$((Read-Uia $d Name))': $msg"; continue }
  throw "Studio Pro showed '$((Read-Uia $d Name))': $msg (not answered)"
}
'done'
} finally {
  # the search box's text back as it was (an empty box shows the whole tree again; the rows the search opened stay open)
  Restore-ExplorerSearch $st
}
} finally { Exit-UiInputLock }   # release the input lock however the script ends
