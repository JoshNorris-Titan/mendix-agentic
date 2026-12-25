# SPB-255: reads the Errors pane of the Studio Pro that holds one app's .mpr.lock: clicks its Errors tab, again while
# the pane doesn't show, and Check now (the suite's Click-At: input lock, front check, hit test), waits until the counts hold still with no check or Java sync running,
# and prints one JSON object: the counts, the rows shown, and whether it settled. Changes nothing in the app. For what the
# connection can't check on 11.12 to 11.14: App Settings, where a wrong Java path shows (CE6208, CE9803).
#   powershell -File planning\tools\read-errors-pane.ps1 -Mpr <full path> [-Shot <png>] [-WaitSeconds 180]
param([Parameter(Mandatory)][string]$Mpr, [string]$Shot, [int]$WaitSeconds = 180)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '..\..\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1')
if ($Shot -and (Test-Path -LiteralPath $Shot)) { Remove-Item -LiteralPath $Shot }   # an older run's picture must not pass for this one's
$out = [ordered]@{ settled = $false; checked = $false; errors = $null; counts = @(); rows = @(); busy = @(); shot = $null }
try {
  $p = Get-MprStudioPro $Mpr
  $w = $AE::FromHandle($p.MainWindowHandle)
  $until = (Get-Date).AddSeconds($WaitSeconds)
  # a bigger app answers on its connection before its panes are drawn
  do { $tab = Find-Uia $w $Desc (Both (Cond $AE::ControlTypeProperty $CT::TabItem) (Cond $AE::NameProperty 'Errors')) 'the Errors tab' -First; if (-not $tab) { Start-Sleep -Seconds 2 } } until ($tab -or (Get-Date) -gt $until)
  if (-not $tab) { throw "no Errors tab in the window after $WaitSeconds s" }
  Click-At $p $tab
  # ask for a check, so a count read before the first one has run can't pass for a result
  # The button can be missing just after the click (11.17.1, SPB-262): the pane still drawing, or another opened over it. So look
  # for 20 s, and click the tab again every 5 s of that (this second click hasn't been needed in a live run yet)
  $look = (Get-Date).AddSeconds(20); $again = (Get-Date).AddSeconds(5)
  do { $go = Find-Uia $w $Desc (Both (Cond $AE::ControlTypeProperty $CT::Button) (Cond $AE::NameProperty 'Check now')) 'Check now' -First; if (-not $go) { if ((Get-Date) -gt $again) { Click-At $p $tab; $again = (Get-Date).AddSeconds(5) }; Start-Sleep -Seconds 1 } } until ($go -or (Get-Date) -gt $look)
  if ($go) { Click-At $p $go; $out.checked = $true }
  $last = $null; $same = 0; $clicks = 1
  do {
    Start-Sleep -Seconds 3
    # Best Practice Recommender can open itself over the pane once its first look finishes: go back to Errors
    if (-not $out.counts.Count -and $last -ne $null -and $clicks -lt 5) { Click-At $p $tab; $clicks++; Start-Sleep -Seconds 1 }
    $out.counts = @(Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'the count buttons' { (Read-Uia $_ Name) -match '^\s*\d[\d.,]* (Error|Deprecation|Warning)s?\s*$' } | ForEach-Object { "$(Read-Uia $_ Name)".Trim() } | Where-Object { $_ })
    $out.busy = @(Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'the status texts' { (Read-Uia $_ Name) -match '^(Checking|Synchroni[sz]ing|Resolving|Downloading|Updating)\b' } | ForEach-Object { Read-Uia $_ Name })
    $now = $out.counts -join ','
    if ($now -and $now -eq $last -and -not $out.busy.Count) { $same++ } else { $same = 0 }
    $last = $now
  } until ($same -ge 4 -or (Get-Date) -gt $until)
  $out.settled = $same -ge 4
  $e = @($out.counts | Where-Object { $_ -match 'Error' })[0]; if ($e) { $out.errors = [int]($e -replace '\D') }
  $out.rows = @(Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'the rows' { (Read-Uia $_ Name) -like '*ProblemViewModel*' } | ForEach-Object {
    (@(Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::Text) "a row's cells" | ForEach-Object { (Read-Uia $_ Name) -replace '\s+', ' ' }) -join ' | ') })
  if ($Shot -and (Get-ForegroundPid) -eq $p.Id) { try {
    Add-Type -AssemblyName System.Drawing
    $r = Read-Uia $w BoundingRectangle
    $bmp = New-Object System.Drawing.Bitmap ([int]$r.Width), ([int]$r.Height); $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen([int]$r.X, [int]$r.Y, 0, 0, $bmp.Size); $bmp.Save($Shot, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose(); $out.shot = Split-Path -Leaf $Shot
  } catch { $out.shot = "not taken: $($_.Exception.Message)" } }
} finally { Exit-UiInputLock }
$out | ConvertTo-Json -Compress -Depth 4
