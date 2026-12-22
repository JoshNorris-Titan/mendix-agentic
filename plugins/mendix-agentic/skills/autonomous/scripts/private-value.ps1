# Sets a constant's PRIVATE value in a run configuration through Studio Pro's own App Settings window, the way a
# person would, so Studio Pro stores it itself (outside the model and git). There is no model or mx route for the
# value: the model service only makes the empty slot, and mx can only show or delete private values.
# The value is read from a file and never printed, logged or passed on a command line.
#   App Settings > Configurations > <Config> > Edit > Constants > New (or Edit if the constant has a value already)
#   > Select Constant (search) > Select > Private > Value > OK, OK, OK
# Checks first that the build is approved, like every model write. Studio Pro must be open on the app (open-app.ps1).
# Usage: powershell -File private-value.ps1 [-App <app>] -Constant UnitTesting.RemoteApiPassword -ValueFile <path> [-Config Default]
param([string]$App, [Parameter(Mandatory)][string]$Constant, [Parameter(Mandatory)][string]$ValueFile,
      [string]$Config = 'Default')
. (Join-Path $PSScriptRoot 'ui.ps1')
try {   # the whole script holds the input lock; the finally at the end releases it
. (Join-Path $PSScriptRoot 'config.ps1'); if (-not $App) { $App = (Get-AutoConfig).app }
$gate = & node (Join-Path $PSScriptRoot 'gate.mjs') developer --app $App
if ($LASTEXITCODE -ne 0) { throw "The build isn't approved: $gate" }
if (-not (Test-Path -LiteralPath $ValueFile)) { throw "No value file $ValueFile" }
$value = (Get-Content -LiteralPath $ValueFile -Raw -Encoding UTF8).Trim()
if (-not $value) { throw "The value file is empty" }
$short = $Constant.Split('.')[-1]
$p = Get-AppStudioPro $App
$main = $AE::FromHandle($p.MainWindowHandle)
# every search goes through Find-Uia, and the names in its filters are read with Read-Uia (SPB-118)
function Rows { @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) "the App Explorer's rows") }
function Tab($w, $text) {
  $t = Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::TabItem) "the '$text' tab" { @(Find-Uia $_ $Desc (Cond $AE::NameProperty $text) "the '$text' tab's text").Count -gt 0 } -First
  if (-not $t) { throw "no tab '$text'" }
  $t.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep -Milliseconds 800
}
function Nested($w, $name, [int]$seconds = 20) {
  $until = (Get-Date).AddSeconds($seconds)
  do {
    Start-Sleep -Milliseconds 400
    $n = Find-Uia $w $Desc (Both (Cond $AE::ControlTypeProperty $CT::Window) (Cond $AE::NameProperty $name)) "the '$name' window" -First
    if (-not $n) { $n = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq $name } | Select-Object -First 1 }
  } until ($n -or (Get-Date) -gt $until)
  if (-not $n) { throw "'$name' did not open" }
  $n
}
# never let the value reach an error message: set it and compare without echoing
function Set-Secret($el) {
  $v = $el.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern); $v.SetValue($value)
  if ($v.Current.Value -cne $value) { throw "the Value box didn't take the value (not shown)" }
}
# 11.17 gives the grids and boxes no automation ids: fall back to the window's one visible data grid / edit box
function Grid($w, $id) {
  $g = Find-Uia $w $Desc (Cond $AE::AutomationIdProperty $id) "the $id grid" -First; if ($g) { return $g }
  $gs = @(Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::DataGrid) "the grids of a window" { -not (Read-Uia $_ IsOffscreen) })
  if ($gs.Count -ne 1) { throw "expected one visible grid for $id, found $($gs.Count)" }; $gs[0]
}
function Box($w, $id) {
  $b = Find-In $w $id $CT::Edit; if ($b) { return $b }
  $bs = @(Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::Edit) "the boxes of a window" { (Read-Uia $_ IsEnabled) -and -not (Read-Uia $_ IsOffscreen) })
  if ($bs.Count -ne 1) { throw "expected one box for $id, found $($bs.Count)" }; $bs[0]
}
$d = $null
try {
  # open App Settings: the app node's own Settings row (expand the node only when collapsed)
  # 11.17 names a node row "Expand <label> <label>" / "Collapse <label> <label>"; earlier versions name it "<label>".
  # The explorer only exposes rows on screen, so scroll it to the top first: the app node is the first row.
  function Label($r) { $n = Read-Uia $r Name; if ($n -match "^(?:Expand|Collapse) (.+?) \1") { $Matches[1] } else { $n } }
  $first = Rows | Where-Object { (Label $_) -like "App '*" -or (Label $_) -eq 'Settings' } | Select-Object -First 1
  # else any explorer node row on screen (a module, folder or System: 11.17 names those "Expand/Collapse ..."), never a
  # row of another pane such as the Errors list, so the scroll below moves the explorer and nothing else
  if (-not $first) { $first = Rows | Where-Object { (Read-Uia $_ Name) -match '^(?:Expand|Collapse) ' -or (Label $_) -eq 'System' } | Select-Object -First 1 }
  $sc = $null
  for ($n = $first; $n -and -not $sc; $n = [Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($n)) {
    try { $c = $n.GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern); if ($c.Current.VerticallyScrollable) { $sc = $c } } catch {}
  }
  $appRow = $null
  for ($try = 0; $try -lt 5 -and -not $appRow; $try++) {
    if ($sc) { $sc.SetScrollPercent(-1, 0) }; Start-Sleep -Milliseconds 1000
    $appRow = Rows | Where-Object { (Label $_) -like "App '*" } | Select-Object -First 1
  }
  if (-not $appRow) { throw 'App node not found' }
  $under = { $rs = @(Rows); $ls = @($rs | ForEach-Object { Label $_ }); $ai = [array]::IndexOf($ls, ($ls | Where-Object { $_ -like "App '*" } | Select-Object -First 1)); $si = $ls.IndexOf('System'); if ($si -le $ai) { $si = [Math]::Min($rs.Count, $ai + 12) }; if ($ai -lt 0 -or $si -le $ai + 1) { return }; $rs[($ai + 1)..($si - 1)] | Where-Object { (Label $_) -eq 'Settings' } | Select-Object -First 1 }
  $settings = & $under
  if (-not $settings) {
    $ec = $null; try { $ec = $appRow.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern) } catch {}
    # its expand button pressed through UI Automation (no mouse; proven on 11.17, SPB-063), else a real click on it
    $btn = Find-Uia $appRow $Desc (Cond $AE::ControlTypeProperty $CT::Button) "the app node's expand button" -First
    # the button toggles: press it only on a node that is closed. 11.17 says so in the name ("Collapse ..." = open);
    # earlier versions don't, and there the old real click toggled the same way
    if ($ec) { $ec.Expand() }
    elseif ((Read-Uia $appRow Name "the app node's name") -notlike 'Collapse *') { $pressed = $false; try { Press $btn; $pressed = $true } catch {}; if (-not $pressed) { Click-At $p $btn } }
    Start-Sleep -Seconds 2; $settings = & $under
  }
  if (-not $settings) { throw "No Settings row under the app node" }
  # one checked point, then a real double-click: two separately checked clicks can fall outside the double-click time
  Assert-Front $p
  $pt = Test-ClickPoint $p $settings
  if (-not $pt) { throw "Something else is over the Settings row; not clicking" }
  [BoxInput]::Click($pt[0], $pt[1], $false); Start-Sleep -Milliseconds 80; [BoxInput]::Click($pt[0], $pt[1], $false)
  $d = Wait-Dialog $p { (Read-Uia $_ Name) -eq 'App Settings' } 30
  if (-not $d) { throw 'App Settings did not open' }
  Tab $d 'Configurations'
  $grid = Grid $d 'ConfigurationsGridControl'
  $row = Find-Uia $grid $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) "the configuration '$Config'" { @(Find-Uia $_ $Desc (Cond $AE::NameProperty $Config) "the configuration's name").Count -gt 0 } -First
  if (-not $row) { throw "no configuration '$Config'" }
  $row.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
  Press (Find-In $d 'Edit' $CT::Button)
  $e = Nested $d 'Edit Configuration'
  Tab $e 'Constants'
  $cgrid = Grid $e 'ConstantvaluesGridControl'
  $existing = Find-Uia $cgrid $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) "the constant '$Constant'" { @(Find-Uia $_ $Desc (Cond $AE::NameProperty $Constant) "the constant's name").Count -gt 0 } -First
  if ($existing) {
    $existing.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Press (Find-In $e 'Edit' $CT::Button)
    $v = Nested $d 'Edit Constant Value'
  } else {
    Press (Find-In $e 'New' $CT::Button)
    $s = Nested $d 'Select Constant'
    Set-Text (Box $s 'SearchBox') $short; Start-Sleep -Seconds 2
    # the search shows the constant under its module; take the item named after the constant inside that module
    $item = Find-Uia $s $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) "the constant '$short' in the picker" { (Read-Uia $_ Name) -eq $short } -First
    if (-not $item) { Press (Find-In $s 'Cancel' $CT::Button); throw "no constant '$short' in the picker" }
    $item.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep -Milliseconds 500
    Press (Find-In $s 'Select' $CT::Button)
    $v = Nested $d 'New Constant Value'
  }
  # 11.17 gives the value window's boxes no ids: they come in order Constant, Type, then the value box(es)
  $edits = { @(Find-Uia $v $Desc (Cond $AE::ControlTypeProperty $CT::Edit) "the value window's boxes") }
  $ided = @(& $edits | Where-Object { (Read-Uia $_ AutomationId) -in @('Constant', 'Type') }).Count -gt 0
  $valueBoxes = { $es = & $edits; if ($ided) { @($es | Where-Object { (Read-Uia $_ AutomationId) -notin @('Constant', 'Type') -and (Read-Uia $_ IsEnabled) }) } else { @($es | Select-Object -Skip 2 | Where-Object { (Read-Uia $_ IsEnabled) -and -not (Read-Uia $_ IsOffscreen) }) } }
  $cbox = if ($ided) { Find-In $v 'Constant' $CT::Edit } else { (& $edits)[0] }
  $shown = $cbox.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
  if ($shown -ne $Constant) { throw "the value window is for '$shown', not $Constant" }
  (Find-In $v 'Private' $CT::RadioButton).GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep -Milliseconds 400
  # with Private chosen, Value becomes an unnamed password box beside "Show private value"; a password box can't be
  # set or read back through UI Automation, so show the value first, which turns it into a plain edit box
  $show = Find-In $v 'Show private value' $CT::CheckBox
  if (-not $show) { throw "no 'Show private value' checkbox" }
  $tg = $show.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern)
  if ($tg.Current.ToggleState -ne 'On') { $tg.Toggle(); Start-Sleep -Milliseconds 600 }
  $box = @(& $valueBoxes)
  if ($box.Count -ne 1) { throw "expected one value box, found $($box.Count)" }
  Set-Secret $box[0]
  # hide it again at once, so the value is on screen only while it's typed and checked; then show it for a moment to
  # check the hidden box kept it (a show/hide control can refill from its old state), and hide it for good
  $tg.Toggle(); Start-Sleep -Milliseconds 400
  if ($tg.Current.ToggleState -ne 'Off') { throw "couldn't hide the value again" }
  $tg.Toggle(); Start-Sleep -Milliseconds 400
  $box = @(& $valueBoxes)
  $kept = $box.Count -eq 1 -and $box[0].GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value -ceq $value
  $tg.Toggle(); Start-Sleep -Milliseconds 400
  if (-not $kept) { throw "the value didn't survive hiding it (not shown)" }
  if ($tg.Current.ToggleState -ne 'Off') { throw "couldn't hide the value again" }
  Press (Find-In $v 'OK' $CT::Button); Start-Sleep -Seconds 1
  Press (Find-In $e 'OK' $CT::Button); Start-Sleep -Seconds 1
  Press (Find-In $d 'OK' $CT::Button); Start-Sleep -Seconds 2
  # Studio Pro may show a Progress window while it saves; give it time to close before calling anything left over
  $until = (Get-Date).AddSeconds(20)
  do { $left = @(Get-Dialogs $p); if ($left) { Start-Sleep -Milliseconds 500 } } until (-not $left -or (Get-Date) -gt $until)
  if ($left) { throw "after OK, still open: $(($left | ForEach-Object { "$(Read-Uia $_ Name): $(Get-Message $_)" }) -join '; ')" }
  "set the private value of $Constant in configuration $Config"
} catch {
  # leave nothing half-done: cancel whatever is still open, innermost first
  foreach ($w in @(Get-Dialogs $p)) { foreach ($c in @(Find-Uia $w $Desc (Cond $AE::NameProperty 'Cancel') "a dialog's Cancel button" { (Read-Uia $_ ControlType) -eq $CT::Button })) { try { Press $c; Start-Sleep -Milliseconds 500 } catch {} } }
  throw
} finally { $value = $null }
} finally { Exit-UiInputLock }   # release the input lock however the script ends
