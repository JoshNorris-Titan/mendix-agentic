# The clicks of a Marketplace module update in Studio Pro 11.17.0, for marketplace.mjs (SPB-191), which does the checks
# around them; not meant to be run on its own. There is no other route: 11.17.0's own command-line update fails, and the
# connection treats Marketplace modules as read-only.
#   -Do start    App > Tools > Module Overview > the module > Update > From file, both packages, and its two questions
#   -Do resolve  every conflicted document: the ones in -KeepFile stay as the project has them, the others become the new
#                version. -SharedFile: the names more than one document has; any other name read twice is a misreading. Every conflicted file becomes the new one: marketplace.mjs puts back the files that stay
#   -Do roles    Changes > Security > Go to: deletes the spare one of each doubled module role. -UserRolesFile: how many of
#                the app's user roles hold each one (name, a tab, a number); marketplace.mjs gives those back after
#   -Do commit   the update bar's Commit, then "Commit locally"; never pushes
#   -Do cancel   the update bar's Cancel update: back to the last commit
#   -Do close    closes that Studio Pro (nothing unsaved is thrown away: its question is left open and reported)
#   -Do state    prints whether an update is open
# Prints plain lines; the last is "OK" (exit 0) or "FAILED: why" (exit 1). A question it doesn't know is never answered.
# Every search and read goes through uia.ps1's bounded helpers, and every click through ui.ps1's checks.
param([Parameter(Mandatory)][ValidateSet('start', 'resolve', 'roles', 'commit', 'cancel', 'close', 'state')][string]$Do,
      [Parameter(Mandatory)][string]$Mpr, [string]$Module, [string]$Original, [string]$New, [string]$KeepFile, [string]$SharedFile, [string]$OldRolesFile, [string]$UserRolesFile, [string]$MessageFile)
$here = Join-Path $PSScriptRoot '..\..\autonomous\scripts'
. (Join-Path $here 'ui.ps1')
try {   # ui.ps1 took the input lock as it loaded; the finally at the end releases it
try {
Add-Type -AssemblyName System.Windows.Forms
$p = Get-MprStudioPro $Mpr
$main = $AE::FromHandle($p.MainWindowHandle)
$Expand = [Windows.Automation.ExpandCollapsePattern]::Pattern
$ScrollP = [Windows.Automation.ScrollPattern]::Pattern
function Is($type) { Cond $AE::ControlTypeProperty $type }
function NameOf($e) { "$(Read-Uia $e Name)" }
function Texts($e) { @(Find-Uia $e $Desc (Is $CT::Text) 'the texts of a window' | ForEach-Object { NameOf $_ } | Where-Object { $_ } | Select-Object -Unique) }
function Read-List([string]$file) { if ($file) { @([IO.File]::ReadAllLines($file, [Text.Encoding]::UTF8) | Where-Object { $_ }) } else { @() } }
# the update bar across the top of the main window: its Commit and Cancel update buttons are there only while an update is open
function Get-BarButton([string]$id) {
  $top = (Read-Uia $main BoundingRectangle).Y
  Find-Uia $main $Desc (Both (Is $CT::Button) (Cond $AE::AutomationIdProperty $id)) "the update bar's $id" -First { $r = Read-Uia $_ BoundingRectangle; $r -and -not $r.IsEmpty -and $r.Y -lt $top + 100 }
}
function Get-BarText { (@(Find-Uia $main $Desc (Is $CT::Text) 'the update bar' { (NameOf $_) -match '^(Updating module|Update complete)' } | ForEach-Object { NameOf $_ } | Select-Object -Unique) -join ' ') }
function Test-UpdateOpen { [bool](Get-BarButton 'Cancelupdate') }
function Get-MenuItems([string]$like) {
  # on 11.17.0 a right-click menu, the overview's menu and the commit arrow's menu are all inside one of its windows
  @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" | ForEach-Object { Find-Uia $_ $Desc (Is $CT::MenuItem) "'$like' in a menu" { (NameOf $_) -like $like } })
}
# waits for windows and answers only the ones $answers knows (a script block: given name and text, the button to press or
# $null); returns when none has been open for $quiet looks. $busy: names that mean work is still going on.
function Wait-Quiet([scriptblock]$answers, [string]$busy, [int]$seconds = 300) {
  $until = (Get-Date).AddSeconds($seconds); $quiet = 0
  while ($quiet -lt 3) {
    if ((Get-Date) -gt $until) { throw "Studio Pro was still busy after $seconds s: $((Get-Dialogs $p | ForEach-Object { NameOf $_ }) -join ', ')" }
    Start-Sleep -Milliseconds 1000
    $ds = @(Get-Dialogs $p); if (-not $ds.Count) { $quiet++; continue }
    $quiet = 0
    foreach ($d in $ds) {
      $n = NameOf $d; if (-not $n -or $n -match $busy) { continue }
      $t = (Texts $d) -join ' / '
      if (-not (NameOf $d)) { continue }   # closed while it was read
      $b = & $answers $n $t
      if (-not $b) { throw "Studio Pro asks something this doesn't know, and it is left open. '$n': $t" }
      Press (Find-Button $d $b) "'$b' on '$n'"; "answered '$n' with $b"
    }
  }
}
function Open-Changes {
  $tab = Find-Uia $main $Desc (Both (Is $CT::TabItem) (Cond $AE::NameProperty 'Changes')) 'the Changes tab' -First
  if (-not $tab) { throw 'no Changes tab (View > Changes)' }
  Click-At $p $tab; Start-Sleep -Milliseconds 1200
  # a document's details were left open there: Back goes to the list
  if (-not (Get-ChangesGrid)) { $back = Find-Uia $main $Desc (Both (Is $CT::Button) (Cond $AE::NameProperty 'Back')) 'Back in Changes' -First { Read-Uia $_ IsEnabled }; if ($back) { Press $back; Start-Sleep -Milliseconds 1200 } }
  if (-not (Get-ChangesGrid)) { throw "the Changes list didn't show" }
}
# After Studio Pro 11.17.0 refreshes this list (which each answer makes it do), its rows can stay blank to UI Automation until
# it is restarted, though they are drawn.
$Unreadable = "the Changes list can't be read any more: close Studio Pro, open the app again, and run update again; the update stays open and goes on from here"
# every row's kind, in the order shown, from the grid itself: all rows, without scrolling
function Get-Kinds {
  $gp = (Get-ChangesGrid).GetCurrentPattern([Windows.Automation.GridPattern]::Pattern)
  $k = @(for ($i = 0; $i -lt $gp.Current.RowCount; $i++) { (NameOf ($gp.GetItem($i, 0))) -replace ', Column Display Index.*$', '' })
  if (@($k | Where-Object { $_ -notlike '*StatusItem' }).Count) { throw $Unreadable }
  $k
}
# Conflicts to the top of the list, by its Status header. Scrolling is what leaves rows with no readable text on 11.17.0
# (they are drawn, but UI Automation stays tied to a discarded cell until Studio Pro restarts), so scroll as little as can be.
function Sort-ByStatus {
  for ($n = 0; $n -lt 3; $n++) {
    $k = @(Get-Kinds); $c = @(0..($k.Count - 1) | Where-Object { $k[$_] -like '*Conflict*' }); $m = @(0..($k.Count - 1) | Where-Object { $k[$_] -like '*ModifiedStatusItem' })
    if (-not $c.Count -or ($c[-1] - $c[0] + 1 -eq $c.Count -and (-not $m.Count -or $c[0] -lt $m[0]))) { return }
    $h = Find-Uia (Get-ChangesGrid) $Desc (Both (Is $CT::HeaderItem) (Cond $AE::NameProperty 'Status')) "the Changes list's Status header" -First
    if (-not $h) { return }
    Click-At $p $h; Start-Sleep -Milliseconds 1200
  }
}
$script:Grid = $null
function Get-ChangesGrid {
  if ($script:Grid -and (Get-UiaId $script:Grid) -and -not (Read-Uia $script:Grid IsOffscreen)) { return $script:Grid }
  $script:Grid = Find-Uia $main $Desc (Is $CT::DataGrid) 'the Changes list' -First { [bool](Find-Uia $_ $Kids (Is $CT::DataItem) 'its rows' { (NameOf $_) -like '*VersionControl.Status*' } -First) }
  $script:Grid
}
# pages through the Changes list; $match gets { Status; Name } and the first matching row that can be clicked is returned.
# A row whose name isn't filled in yet (just scrolled into view) is read again, never guessed at.
$script:Unread = 0   # rows the last look couldn't read
function Find-Change([scriptblock]$match) {
  $script:Unread = 0
  $grid = Get-ChangesGrid; if (-not $grid) { throw 'the Changes list is gone' }
  $sp = $null; try { $sp = $grid.GetCurrentPattern($ScrollP) } catch {}
  if ($sp -and -not $sp.Current.VerticallyScrollable) { $sp = $null }
  if ($sp) { $sp.SetScrollPercent(-1, 0); Start-Sleep -Milliseconds 400 }
  $unreachable = $null   # a match seen but not clickable: never the same as no match
  for ($page = 0; $page -lt 300; $page++) {
    foreach ($r in @(Find-Uia $grid $Desc (Is $CT::DataItem) 'the changes' { -not (Read-Uia $_ IsOffscreen) })) {
      $cells = @()
      for ($try = 0; $try -lt 4 -and $cells.Count -lt 2; $try++) { if ($try) { Start-Sleep -Milliseconds 300 }; $cells = @(Find-Uia $r $Desc (Is $CT::Text) 'a change''s cells' | ForEach-Object { NameOf $_ } | Where-Object { $_ }) }
      if ($cells.Count -lt 2) { $script:Unread++; continue }
      $row = [pscustomobject]@{ El = $r; Status = $cells[0]; Name = $cells[1] }
      if (-not (& $match $row)) { continue }
      if (Test-ClickPoint $p $r) { return $row }
      # half in view at the grid's edge: bring it in, then make sure it is still the same row
      try { $r.GetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView(); Start-Sleep -Milliseconds 500 } catch {}
      $again = @(Find-Uia $r $Desc (Is $CT::Text) 'a change''s cells' | ForEach-Object { NameOf $_ } | Where-Object { $_ })
      if ($again.Count -ge 2 -and $again[0] -eq $row.Status -and $again[1] -eq $row.Name -and (Test-ClickPoint $p $r)) { return $row }
      $unreachable = $row.Name
    }
    if (-not $sp -or $sp.Current.VerticalScrollPercent -ge 99.9) { break }
    $sp.ScrollVertical([Windows.Automation.ScrollAmount]::SmallIncrement); Start-Sleep -Milliseconds 250
  }
  if ($unreachable) { throw "'$unreachable' is in the Changes list but can't be clicked (make Studio Pro's bottom pane taller)" }
  $null
}
# every conflicted document, once each. The grid says how many there are, so one whose words can't be read is noticed, never
# skipped. Not the files: Studio Pro 11.17.0 counts all conflicted files as equal, so UI Automation gives each of them the
# place and words of one and the same row.
function Get-Conflicts {
  $gp = (Get-ChangesGrid).GetCurrentPattern([Windows.Automation.GridPattern]::Pattern); $k = @(Get-Kinds); $out = @()
  $shared = @(Read-List $SharedFile | ForEach-Object { $_ -replace '\\', '/' })
  for ($i = 0; $i -lt $k.Count; $i++) {
    if ($k[$i] -notlike '*Conflict*' -or $k[$i] -like '*FileConflict*') { continue }
    $r = Get-UiaParent ($gp.GetItem($i, 0)); $cells = @(); $same = 0
    # out of view, a row gives the place and words of whichever row was drawn last: only one with a place of its own counts
    for ($try = 0; $try -lt 12; $try++) {
      # a row that stays blank is often drawn afresh after the list was scrolled to its other end
      if ($try -and $try % 4 -eq 0) { try { (Get-ChangesGrid).GetCurrentPattern($ScrollP).SetScrollPercent(-1, $(if ($i -gt $k.Count / 2) { 0 } else { 100 })) } catch {}; Start-Sleep -Milliseconds 400 }
      try { $r.GetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView() } catch {}
      Start-Sleep -Milliseconds 250; $cells = @()
      $r = Get-UiaParent ($gp.GetItem($i, 0)); $y = (Read-Uia $r BoundingRectangle).Y; $alone = -not (Read-Uia $r IsOffscreen)
      foreach ($o in ($i - 1), ($i + 1)) { if ($o -ge 0 -and $o -lt $k.Count) { if ((Read-Uia (Get-UiaParent ($gp.GetItem($o, 0))) BoundingRectangle).Y -eq $y) { if ($o -lt $i -or $try -lt 6) { $alone = $false } } } }
      if (-not $alone) { $same = 0; continue }
      $cells = @(Find-Uia $r $Desc (Is $CT::Text) 'a change''s cells' | ForEach-Object { NameOf $_ } | Where-Object { $_ })
      if ($cells.Count -ge 2 -and $out.Name -notcontains $cells[1]) { break }
      # a name seen before is usually the last row read again, but a module can have a page, a template and a snippet of one
      # name (WorkflowCommons, SPB-192): another one when the module has that name twice and the row itself is another, three
      # looks running
      $id = Get-UiaId $r
      if ($cells.Count -ge 2 -and $id -and $shared -contains ($cells[1] -replace '\\', '/') -and @($out | ForEach-Object { Get-UiaId $_.El }) -notcontains $id) { if (++$same -ge 3) { break } } else { $same = 0 }
      $cells = @()
    }
    if ($cells.Count -lt 2) { throw $Unreadable }
    $out += [pscustomobject]@{ El = $r; Status = $cells[0]; Name = $cells[1] }
  }
  $out
}
# clicks row $index of the Changes list by where it is drawn, worked out from the scroll position: a conflicted file's own
# element can't be trusted for that (above). What is under the point has to be a conflicted file of this window.
function Click-FileRow([int]$index, [switch]$Right) {
  $grid = Get-ChangesGrid; $count = $grid.GetCurrentPattern([Windows.Automation.GridPattern]::Pattern).Current.RowCount
  $box = Read-Uia $grid BoundingRectangle
  $head = Read-Uia (Find-Uia $grid $Desc (Both (Is $CT::HeaderItem) (Cond $AE::NameProperty 'Status')) "the list's Status header" -First) BoundingRectangle
  $high = @(Find-Uia $grid $Desc (Is $CT::DataItem) 'the changes' { -not (Read-Uia $_ IsOffscreen) } | ForEach-Object { (Read-Uia $_ BoundingRectangle).Height } | Where-Object { $_ -gt 10 }) | Select-Object -First 1
  if (-not $high) { $high = $head.Height }
  $sp = $grid.GetCurrentPattern($ScrollP); $first = 0
  if ($sp.Current.VerticallyScrollable) {
    $view = [math]::Round($sp.Current.VerticalViewSize * $count / 100); $top = [math]::Max(0, [math]::Min($index - 1, $count - $view))
    $sp.SetScrollPercent(-1, 100.0 * $top / ($count - $view)); Start-Sleep -Milliseconds 500
    $first = [math]::Round($sp.Current.VerticalScrollPercent / 100 * ($count - $view))
  }
  $x = [int]($head.X + $head.Width / 2); $y = [int]($head.Bottom + ($index - $first + 0.5) * $high)
  if ($index -lt $first) { return $false }
  Assert-Front $p
  # in a long list the scroll position can be a row out: the topmost conflicted file within two rows of the reckoned place
  foreach ($off in -2..2) {
    $at = [int]($y + $off * $high); if ($at -le $head.Bottom -or $at -ge $box.Bottom - 4) { continue }
    for ($e = Get-UiaAt $x $at; $e -and (NameOf $e) -notlike '*VersionControl.Status*StatusItem'; ) { $e = Get-UiaParent $e }
    if (-not $e -or (NameOf $e) -notlike '*FileConflict*' -or [BoxInput]::RootAt($x, $at) -ne [BoxInput]::RootOf($p.MainWindowHandle)) { continue }
    [BoxInput]::Click($x, $at, [bool]$Right); Start-Sleep -Milliseconds 500; return $true
  }
  $false
}
# the conflicted files, all in one selection: a click on the first, then Shift+Down over the rest. Whichever were caught
# become the new version, which is right for every one of them; the next round takes any that were missed.
function Resolve-Files {
  $k = @(Get-Kinds); $at = @(0..($k.Count - 1) | Where-Object { $k[$_] -like '*FileConflict*' }); if (-not $at.Count) { return 0 }
  $run = 1; while ($at -contains ($at[0] + $run)) { $run++ }
  foreach ($n in @($run, 1 | Select-Object -Unique)) {
    if (-not (Click-FileRow $at[0])) { continue }
    if ($n -gt 1) { Assert-Front $p; [Windows.Forms.SendKeys]::SendWait("+({DOWN $($n - 1)})"); Start-Sleep -Milliseconds 700 }
    if (-not (Click-FileRow $at[0] -Right)) { continue }
    $until = (Get-Date).AddSeconds(5)
    do { $i = Get-MenuItems 'Resolve conflict using New' | Select-Object -First 1; if (-not $i) { Start-Sleep -Milliseconds 400 } } until ($i -or (Get-Date) -gt $until)
    if ($i) { Press $i 'resolve files from New'; Confirm-Replace $n; return $n }
    [Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 500
  }
  0
}
# answers Studio Pro's "This will replace ... are you sure", as often as it comes; then waits for it to be done
function Confirm-Replace([int]$most) {
  # its own Progress window stays up for as long as many documents take, and the next question can come after it
  $until = (Get-Date).AddSeconds(300); $q = 0
  do {
    $w = Wait-Dialog $p { (NameOf $_) -in 'Warning', 'Error' } 3
    if ($w) {
      $msg = Get-Message $w
      if ($msg -notmatch '^This will replace (Local|New) version') { throw "Studio Pro asks, left open: $msg" }
      if (++$q -gt $most) { throw "Studio Pro asks more often than there are documents, left open: $msg" }
      Press (Find-Button $w 'Yes') 'Yes'
    }
    $left = @(Get-Dialogs $p | ForEach-Object { NameOf $_ })
  } while (($w -or $left -contains 'Progress' -or $left -contains '' -or $left -contains 'Warning') -and (Get-Date) -lt $until)
  if ($left.Count) { throw "Studio Pro shows '$($left -join ', ')': close it and Studio Pro, open the app again, and run update again; the update stays open" }
}
# exactly these rows selected, no more and no less
function Test-Selected($rows) {
  $want = @($rows | ForEach-Object { Get-UiaId $_.El } | Sort-Object)
  $have = @((Get-ChangesGrid).GetCurrentPattern([Windows.Automation.SelectionPattern]::Pattern).Current.GetSelection() | ForEach-Object { Get-UiaId $_ } | Sort-Object)
  ($want -join ' ') -eq ($have -join ' ')
}
function Select-Rows($rows) {
  $s = [Windows.Automation.SelectionItemPattern]::Pattern
  $rows[0].El.GetCurrentPattern($s).Select()
  foreach ($r in @($rows | Select-Object -Skip 1)) { $r.El.GetCurrentPattern($s).AddToSelection() }
  Start-Sleep -Milliseconds 400; Test-Selected $rows
}
# the row's place and words in one line: the list sorts itself again after each answer, so a row can move under a click
function Get-RowMark($row) {
  $b = Read-Uia $row.El BoundingRectangle
  "$([int]$b.X),$([int]$b.Y) $((@(Find-Uia $row.El $Desc (Is $CT::Text) 'a change''s cells' | ForEach-Object { NameOf $_ } | Where-Object { $_ }) | Select-Object -First 2) -join '|')"
}
# opens the row's menu and returns the item, or $null when the row moved or the item isn't there. The menu is trusted only
# when the row is where it was, with the same words, from before the click until after the menu opened: a menu on another
# row would answer for the wrong document.
function Open-RowMenu($row, [string]$item) {
  $mark = Get-RowMark $row; Start-Sleep -Milliseconds 700
  if ((Get-RowMark $row) -ne $mark -or $mark -notlike "* $($row.Status)|$($row.Name)" -or -not (Test-ClickPoint $p $row.El)) { return $null }
  Click-At $p $row.El -Right; $until = (Get-Date).AddSeconds(5)
  do { Start-Sleep -Milliseconds 400; $i = Get-MenuItems $item | Select-Object -First 1 } until ($i -or (Get-Date) -gt $until)
  if ($i -and (Get-RowMark $row) -eq $mark) { return $i }
  [Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 500
  $null
}

Assert-Front $p
if ($Do -notin 'close', 'state') {
  $open = @(Get-Dialogs $p | ForEach-Object { NameOf $_ }); if ($open.Count) { throw "Studio Pro has a window open: $($open -join ', '). Close it first" }
}
if ($Do -in 'resolve', 'roles', 'commit', 'cancel' -and -not (Test-UpdateOpen)) { throw 'no module update is open in this Studio Pro' }

switch ($Do) {
  'state' {
    "update open: $(if (Test-UpdateOpen) { 'yes' } else { 'no' })"
    $w = @(Get-Dialogs $p | ForEach-Object { $n = NameOf $_; if ($n) { $n } else { 'a window with no title' } }); if ($w.Count) { "window open: $($w -join ', ')" }
  }

  'start' {
    if (Test-UpdateOpen) { throw 'a module update is already open in this Studio Pro' }
    $m = Find-TopMenu $main 'App'; if (-not $m) { throw 'App menu not found' }
    $m.GetCurrentPattern($Expand).Expand(); Start-Sleep -Milliseconds 700
    $t = Find-Uia $m $Desc (Is $CT::MenuItem) 'App > Tools' -First { (NameOf $_) -eq 'Tools' }
    if (-not $t) { [Windows.Forms.SendKeys]::SendWait('{ESC}{ESC}'); throw 'App > Tools not found' }
    $t.GetCurrentPattern($Expand).Expand(); Start-Sleep -Milliseconds 700
    $o = Find-Uia $t $Desc (Is $CT::MenuItem) 'Module Overview' -First { (NameOf $_) -eq 'Module Overview' }
    if (-not $o) { [Windows.Forms.SendKeys]::SendWait('{ESC}{ESC}{ESC}'); throw 'App > Tools > Module Overview not found (Studio Pro 11.16 or newer has it)' }
    Press $o 'Module Overview'
    $until = (Get-Date).AddSeconds(30)
    do {
      Start-Sleep -Milliseconds 700
      $grid = Find-Uia $main $Desc (Both (Is $CT::DataGrid) (Cond $AE::NameProperty 'Module overview')) 'the module overview' -First
      $cell = if ($grid) { Find-Uia $grid $Desc (Is $CT::DataItem) "$Module in the module overview" -First { (Read-Uia $_ AutomationId) -like "*-$Module-name" } }
    } until ($cell -or (Get-Date) -gt $until)
    if (-not $cell) { throw "$Module isn't in the module overview" }
    try { $cell.GetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView(); Start-Sleep -Milliseconds 400 } catch {}
    Click-At $p $cell; Start-Sleep -Milliseconds 700
    $u = Find-Uia $main $Desc (Both (Is $CT::Button) (Cond $AE::NameProperty 'Update')) "the overview's Update" -First
    if (-not $u -or -not (Read-Uia $u IsEnabled)) { throw "Update isn't available for $Module" }
    Click-At $p $u; $until = (Get-Date).AddSeconds(5)
    do { Start-Sleep -Milliseconds 400; $f = Get-MenuItems 'From file*' | Select-Object -First 1 } until ($f -or (Get-Date) -gt $until)
    if (-not $f) { [Windows.Forms.SendKeys]::SendWait('{ESC}'); throw "no Update > From file for $Module" }
    Click-At $p $f
    $d = Wait-Dialog $p { (NameOf $_) -like 'Update from file*' -or (NameOf $_) -in 'Error', 'Warning', 'Information' } 20
    if (-not $d) { throw "the 'Update from file' window didn't open" }
    if ((NameOf $d) -notlike 'Update from file*') { $why = Get-Message $d; $okb = Find-Button $d 'OK'; if ($okb) { Press $okb }; throw "Studio Pro: $why" }
    $e = @(Find-Uia $d $Desc (Is $CT::Edit) 'the two package boxes')
    $a = $e | Where-Object { (Read-Uia $_ AutomationId) -like 'Originalversion*' }; $b = $e | Where-Object { (Read-Uia $_ AutomationId) -eq 'Newversion' }
    if (-not $a -or -not $b) { Press (Find-Button $d 'Cancel'); throw "the 'Update from file' window doesn't have the two boxes expected" }
    try { Set-Text $a $Original; Set-Text $b $New } catch { Press (Find-Button $d 'Cancel'); throw }
    Press (Find-In $d 'OK' $CT::Button) 'OK'; 'packages given'
    Wait-Quiet {
      param($n, $t)
      if ($n -eq 'Warning' -and $t -match 'package ID') { 'Continue' } elseif ($n -eq 'Match results') { 'OK' }
    } '^(Module Update|Update from file|Progress)'
    $until = (Get-Date).AddSeconds(30); while (-not (Test-UpdateOpen) -and (Get-Date) -lt $until) { Start-Sleep -Seconds 1 }
    if (-not (Test-UpdateOpen)) { throw "the update ended without Studio Pro's update bar: look at Studio Pro" }
    Get-BarText
  }

  'resolve' {
    # All of one kind and side in one answer: every answer makes Studio Pro refresh the list, and on 11.17.0 a refresh while
    # UI Automation is reading can leave rows unreadable or raise an "Oops!" of its own (SPB-191).
    $keep = @(Read-List $KeepFile | ForEach-Object { $_ -replace '/', '\' }); $done = @{}; $why = ''; $files = 0
    for ($round = 0; $round -lt 8; $round++) {
      # the bar's word comes a few seconds after the last answer
      for ($s = 0; $s -lt $(if ($round) { 8 } else { 1 }); $s++) { $bar = Get-BarText; if ($bar -match '^Update complete') { break }; if ($round) { Start-Sleep -Milliseconds 700 } }
      if ($bar -match '^Update complete') { break }
      Open-Changes; Sort-ByStatus
      $n = Resolve-Files; if ($n) { $files += $n; "resolved: $n files -> New"; continue }   # first, while the list is fresh
      $rows = @(Get-Conflicts)
      if (-not $rows.Count) { $why = 'no conflict in the Changes list'; Start-Sleep -Seconds 2; continue }
      foreach ($r in $rows) { $r | Add-Member Side $(if ($keep -contains ($r.Name -replace '/', '\')) { 'Local' } else { 'New' }) }
      $set = @(($rows | Group-Object Side | Select-Object -First 1).Group); $side = $set[0].Side
      $again = @($set | Where-Object { $done[$_.Name] }); if ($again.Count) { throw "'$($again[0].Name)' is still conflicted after it was resolved" }
      if (-not (Select-Rows $set)) { $why = "couldn't select the conflicts"; continue }
      $set[0].El.GetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView(); Start-Sleep -Milliseconds 500
      $item = Open-RowMenu $set[0] "Resolve conflict using*$side"
      if (-not $item) { $why = "the menu of $($set[0].Name) didn't open on it"; continue }
      if (-not (Test-Selected $set)) { $why = 'the right-click changed the selection'; [Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 500; continue }
      Press $item "resolve from $side"
      Confirm-Replace $set.Count
      foreach ($r in $set) { $done[$r.Name] = $side; "resolved: $($r.Name) -> $side" }
    }
    # Studio Pro's own word that none is left, whatever the list showed
    $until = (Get-Date).AddSeconds(30)
    do { Start-Sleep -Milliseconds 800; $bar = Get-BarText } until ($bar -match '^Update complete' -or (Get-Date) -gt $until)
    if ($bar -notmatch '^Update complete') { throw "$($done.Count) documents and $files files resolved, but Studio Pro says: $bar$(if ($why) { " ($why)" })" }
    "conflicts resolved: $($done.Count) documents, $files files"
    foreach ($k in $keep) { if (-not $done[$k]) { "kept without a conflict: $k" } }
  }
  'roles' {
    # each line: role name, a tab, its description before the update (which tells the old one from the new)
    $misses = 0; $old = @{}; foreach ($l in Read-List $OldRolesFile) { $x = $l -split "`t", 2; $old[$x[0]] = "$($x[1])" }
    $held = @{}; foreach ($l in Read-List $UserRolesFile) { $x = $l -split "`t", 2; $held[$x[0]] = [int]$x[1] }
    Open-Changes
    for ($item = $null; -not $item; ) {
      $row = Find-Change { param($r) $r.Name -eq 'Security' -and $r.Status -ne 'Conflicted' }
      if (-not $row) { throw "no Security in the Changes list ($($script:Unread) rows couldn't be read): close Studio Pro, open the app again, and run update again; the update stays open" }
      $item = Open-RowMenu $row 'Go to*'
      if (-not $item -and ++$misses -ge 5) { throw "couldn't open the menu of Security in the Changes list" }
    }
    Press $item 'Go to'
    $d = Wait-Dialog $p { (NameOf $_) -like "Security of Module*" } 4
    if (-not $d) {
      # on 11.17.0 that shows the document's changes in the pane; its own Go to, on the first changed role, opens the window
      $g2 = Find-Uia $main $Desc (Both (Is $CT::Button) (Cond $AE::NameProperty 'Go to')) "the changes' Go to" -First { Read-Uia $_ IsEnabled }
      if ($g2) { Press $g2 'Go to'; $d = Wait-Dialog $p { (NameOf $_) -like "Security of Module*" } 10 }
    }
    if (-not $d) { throw "the module's Security window didn't open" }
    try {
      if ((NameOf $d) -notlike "*'$Module'*") { throw "that Security window is another module's: $(NameOf $d)" }
      function Get-Roles { @(Find-Uia (Find-In $d 'ModulerolesGridControl') $Desc (Is $CT::DataItem) 'the module roles') | ForEach-Object { $t = @(Find-Uia $_ $Desc (Is $CT::Text) 'a role' | ForEach-Object { NameOf $_ }); [pscustomobject]@{ El = $_; Name = $t[0]; Doc = "$($t[1])" } } }
      function Select-Role([string]$name) { (@(Get-Roles | Where-Object { $_.Name -eq $name })[0]).El.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep -Milliseconds 400 }
      function Rename-Role([string]$name, [string]$to) {
        Select-Role $name; Press (Find-In $d 'Edit' $CT::Button) 'Edit'
        $e = Wait-Dialog $p { (NameOf $_) -eq 'Edit Module Role' } 10; if (-not $e) { throw "the role '$name' didn't open" }
        try { Set-Text (Find-Uia $e $Desc (Both (Is $CT::Edit) (Cond $AE::AutomationIdProperty 'Name')) "the role's name" -First) $to; Press (Find-In $e 'OK' $CT::Button) 'OK' }
        catch { try { Press (Find-In $e 'Cancel' $CT::Button) } catch {}; throw }
        Start-Sleep -Milliseconds 1200
        $o = @(Get-Dialogs $p | ForEach-Object { NameOf $_ } | Where-Object { $_ -notlike 'Security of Module*' }); if ($o.Count) { throw "Studio Pro asks something about renaming '$name', left open: $($o -join ', ')" }
      }
      # deletes the role if nothing uses it, or exactly $but do; $false, and nothing changed, if something else does
      function Remove-Unused([string]$name, [int]$but = 0) {
        Select-Role $name; Press (Find-In $d 'Delete' $CT::Button) 'Delete'; Start-Sleep -Milliseconds 900
        $w = Wait-Dialog $p { (NameOf $_) -in 'Warning', 'Error' } 2; if (-not $w) { return $true }
        $msg = Get-Message $w; if ($msg -notmatch "^The module role '.+' is still used") { throw "Studio Pro asks, left open: $msg" }
        $script:uses += " [$msg]"; $times = if ($msg -match 'still used (one|\d+) time') { if ($Matches[1] -eq 'one') { 1 } else { [int]$Matches[1] } } else { 0 }
        $script:used[$name] = $times
        if ($but -and $times -eq $but) { $null = Press (Find-Button $w 'Delete') 'delete the role'; Start-Sleep -Milliseconds 900; return $true }
        $null = Press (Find-Button $w 'Cancel') 'Cancel'; Start-Sleep -Milliseconds 900; $false
      }
      for ($i = 0; $i -lt 50; $i++) {
        $g = Get-Roles | Group-Object Name | Where-Object { $_.Count -gt 1 } | Select-Object -First 1
        if (-not $g) { break }
        if (-not $old.ContainsKey($g.Name)) { throw "the role '$($g.Name)' is there twice but wasn't there before" }
        # Studio Pro counts a use by name, so with two of one name each is "still used N times", and deleting either takes the
        # role off every page, microflow and entity (WorkflowCommons, SPB-192). Renaming one of them parts the two: every use
        # goes with one, the other is deleted without a question, and the name is put back.
        $n = $g.Count; $aside = "$($g.Name)MxOther"; if (@(Get-Roles | Where-Object { $_.Name -eq $aside }).Count) { throw "there is already a role '$aside'" }
        $script:uses = ''; $script:used = @{}; Rename-Role $g.Name $aside
        # Or the two share them: the module's own uses with one, the app's user roles with the other (Administration). Then the
        # one that only the user roles hold can go, since they get the role back by its name.
        $h = [int]$held[$g.Name]
        $kept = if (Remove-Unused $g.Name) { $aside } elseif (Remove-Unused $aside) { $g.Name }
          elseif ($h -and $script:used[$aside] -eq $h -and $script:used[$g.Name] -ne $h -and (Remove-Unused $aside $h)) { $g.Name }
          elseif ($h -and $script:used[$g.Name] -eq $h -and $script:used[$aside] -ne $h -and (Remove-Unused $g.Name $h)) { $aside } else { throw "both copies of the role '$($g.Name)' are still used, so none was deleted:$script:uses" }
        if ($kept -eq $aside) { Rename-Role $aside $g.Name }
        $names = @(Get-Roles | ForEach-Object { $_.Name })
        if (@($names | Where-Object { $_ -eq $g.Name }).Count -ne $n - 1 -or $names -contains $aside) { throw "deleting the doubled '$($g.Name)' didn't take" }
        "deleted the doubled role: $($g.Name)"
      }
      Press (Find-In $d 'OK' $CT::Button) 'OK'
    } catch {
      # nothing half-done: the window is cancelled, unless it is behind a question that is left open
      try { if (-not (Get-Dialogs $p | Where-Object { (NameOf $_) -in 'Warning', 'Error' })) { Press (Find-In $d 'Cancel' $CT::Button) } } catch {}
      throw
    }
    Start-Sleep -Seconds 2
  }

  'cancel' {
    Press (Get-BarButton 'Cancelupdate') 'Cancel update'
    $w = Wait-Dialog $p { (NameOf $_) -eq 'Warning' } 10
    if (-not $w) { throw "Cancel update didn't ask to confirm: look at Studio Pro" }
    $msg = Get-Message $w; if ($msg -notmatch 'abort updating') { throw "Studio Pro asks, left open: $msg" }
    Press (Find-Button $w 'Yes') 'Yes'
    Wait-Quiet { } '.' 120
    $until = (Get-Date).AddSeconds(30); while ((Test-UpdateOpen) -and (Get-Date) -lt $until) { Start-Sleep -Seconds 1 }
    if (Test-UpdateOpen) { throw 'the update is still open' }
    'the update is cancelled'
  }

  'commit' {
    $msg = [IO.File]::ReadAllText($MessageFile, [Text.Encoding]::UTF8).Trim(); if (-not $msg) { throw 'no commit message' }
    Press (Get-BarButton 'Commit') "the update bar's Commit"
    # a Sign In box can't be answered here; cancelling it still lets a local commit through (seen on 11.17.0)
    $until = (Get-Date).AddSeconds(90); $c = $null
    do {
      Start-Sleep -Milliseconds 800; $ds = @(Get-Dialogs $p)
      $s = $ds | Where-Object { (NameOf $_) -eq 'Sign In' } | Select-Object -First 1
      if ($s) { Press (Find-In $s 'Cancel' $CT::Button) 'Cancel on Sign In'; 'cancelled a version-control sign-in box'; Start-Sleep -Seconds 1; continue }
      $c = $ds | Where-Object { (NameOf $_) -in 'Commit', 'Error', 'Warning', 'Information' } | Select-Object -First 1
    } until ($c -or (Get-Date) -gt $until)
    if (-not $c) { throw 'no Commit window within 90 s' }
    if ((NameOf $c) -ne 'Commit') { $why = Get-Message $c; $no = Find-Button $c 'No'; if (-not $no) { $no = Find-Button $c 'OK' }; if ($no) { Press $no }; throw "Studio Pro: $why" }
    try {
      Set-CommitMessage $c $msg
      $cp = Find-In $c 'CommitandPush' $CT::Button; if (-not $cp) { throw 'the Commit window has no Commit and Push button to find the arrow by' }
      $r = Read-Uia $cp BoundingRectangle
      $arrow = Find-Uia $c $Desc (Is $CT::Button) 'the arrow beside Commit and Push' -First { $q = Read-Uia $_ BoundingRectangle; -not (Read-Uia $_ Name) -and $q -and [Math]::Abs($q.Y - $r.Y) -lt 6 -and $q.X -ge $r.Right - 3 -and $q.X -lt $r.Right + 12 }
      if (-not $arrow) { throw 'no arrow beside Commit and Push' }
      Click-At $p $arrow; $until = (Get-Date).AddSeconds(5)
      do { Start-Sleep -Milliseconds 400; $l = Get-MenuItems 'Commit locally' | Select-Object -First 1 } until ($l -or (Get-Date) -gt $until)
      if (-not $l) { [Windows.Forms.SendKeys]::SendWait('{ESC}'); throw "no 'Commit locally' beside Commit and Push" }
    } catch { throw (Close-CommitUnpressed $p $c "$($_.Exception.Message)") }
    Press $l 'Commit locally'
    Wait-Quiet { param($n, $t) if ($n -eq 'Sign In') { 'Cancel' } } '^(Commit|Committing|Prepare commit|Progress)$' 180
    $until = (Get-Date).AddSeconds(20); while ((Test-UpdateOpen) -and (Get-Date) -lt $until) { Start-Sleep -Seconds 1 }
    if (Test-UpdateOpen) { throw 'the update bar is still there after the commit: look at Studio Pro' }
    'committed locally; nothing was pushed'
  }

  'close' {
    $null = $p.CloseMainWindow()
    if (-not $p.WaitForExit(60000)) { throw "Studio Pro didn't close: $((Get-Dialogs $p | ForEach-Object { "$(NameOf $_): $(Get-Message $_)" }) -join '; ')" }
    'closed'
  }
}
} catch { "FAILED: $($_.Exception.Message)"; exit 1 }
'OK'; exit 0
} finally { Exit-UiInputLock }
