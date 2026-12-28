# Opens a module's settings from the App Explorer (11.18's web page) and says what is in the window; -Uncheck <name> takes
# that tick off and presses OK. Test app only.
param([Parameter(Mandatory)][string]$Mpr, [Parameter(Mandatory)][string]$DocId, [Parameter(Mandatory)][string]$Search, [string]$Uncheck, [string]$Shot)
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+\\Throwaway\.mpr$') { throw "not a test app: $Mpr" }
$scripts = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\spb-308-version-questions\plugins\mendix-agentic\skills\autonomous\scripts'
. (Join-Path $scripts 'ui.ps1')
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
try {
  $p = Get-MprStudioPro $Mpr; $main = $AE::FromHandle($p.MainWindowHandle)
  $show = { param($e) "$((Read-Uia $e ControlType).ProgrammaticName -replace 'ControlType.','') id='$(Read-Uia $e AutomationId)' '$(Read-Uia $e Name)' on=$(Read-Uia $e IsEnabled) toggle=$(Read-Uia $e ([Windows.Automation.TogglePattern]::ToggleStateProperty))" }
  $page = Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::Document) 'the App Explorer page' { (Read-Uia $_ ([Windows.Automation.ValuePattern]::ValueProperty)) -like '*/component/app-explorer/*' } -First
  if (-not $page) { throw 'no App Explorer page' }
  $box = Find-Uia $page $Desc (Cond $AE::ControlTypeProperty $CT::Edit) 'its search box' { (Read-Uia $_ Name) -like 'Search*' } -First
  $vp = $box.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern); $vp.SetValue($Search); Start-Sleep 4
  $rows = @(Find-Uia $page $Desc (Cond $AE::ControlTypeProperty $CT::TreeItem) 'its rows')
  "ROWS: $(($rows | ForEach-Object { "$(Get-RowLabel (Read-Uia $_ Name)) [$((Read-Uia $_ AutomationId) -replace '^.*-:\w+:-','')]" }) -join ' ; ')"
  $row = $rows | Where-Object { "$(Read-Uia $_ AutomationId)" -like "*$DocId" } | Select-Object -First 1
  if (-not $row) { throw "no row ends in $DocId" }
  try { $row.GetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView(); Start-Sleep -Milliseconds 500 } catch {}
  $had = @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ NativeWindowHandle })
  Click-At $p $row; Start-Sleep -Milliseconds 120; Click-At $p $row; Start-Sleep 5
  if ($Shot) { $b = [Windows.Forms.SystemInformation]::VirtualScreen; $bmp = New-Object Drawing.Bitmap $b.Width, $b.Height; $g = [Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size); $bmp.Save($Shot); $g.Dispose(); $bmp.Dispose() }
  $new = @(Get-Dialogs $p | Where-Object { $had -notcontains (Read-Uia $_ NativeWindowHandle) })
  "DIALOGS: $(($new | ForEach-Object { Read-Uia $_ Name }) -join ' ; ')"
  $where = if ($new.Count) { $new[0] } else { $main }
  $kinds = $CT::CheckBox, $CT::Button, $CT::RadioButton, $CT::TabItem, $CT::Text, $CT::Edit, $CT::Document
  $all = @(Find-Uia $where $Desc $Any 'what is in it' { (Read-Uia $_ ControlType) -in $kinds })
  if ($new.Count) { $all | ForEach-Object { "  $(& $show $_)" } } else { $all | Where-Object { (Read-Uia $_ ControlType) -in $CT::CheckBox, $CT::TabItem, $CT::Document } | ForEach-Object { "  $(& $show $_)" } }
  if ($Uncheck) {
    $c = $all | Where-Object { (Read-Uia $_ AutomationId) -eq ($Uncheck -replace ' ','') -and "$(Read-Uia $_ ([Windows.Automation.TogglePattern]::ToggleStateProperty))" -ne 'Indeterminate' } | Select-Object -First 1
    if (-not $c) { $no = Find-In $where 'Cancel' $CT::Button; if ($no) { Press $no }; throw "no tick box '$Uncheck'" }
    $t = $c.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern); if ("$($t.Current.ToggleState)" -eq 'On') { $t.Toggle(); Start-Sleep 1 }; "after: $(& $show $c)"
    foreach ($d in @(Get-Dialogs $p | Where-Object { $had -notcontains (Read-Uia $_ NativeWindowHandle) })) { "WINDOW $(Read-Uia $d Name): $(Get-Message $d)" }
    $ok = Find-In $where 'OK' $CT::Button; if ($ok) { Press $ok; 'pressed OK' }
    Start-Sleep 3; "DIALOGS after: $((Get-Dialogs $p | ForEach-Object { "$(Read-Uia $_ Name): $(Get-Message $_)" }) -join ' ; ')"
  } elseif ($new.Count) { $c = Find-In $new[0] 'Cancel' $CT::Button; if ($c) { Press $c; 'pressed Cancel' } }
  $vp.SetValue('')
} finally { Exit-UiInputLock }
