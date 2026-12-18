# SPB-216: bring the Studio Pro this session opened (pid given) to the front, click its Errors tab (the suite's Click-At:
# input lock, front check, hit test), then read the rows under it, and save a screenshot of that window only.
param([Parameter(Mandatory)][int]$ProcessId, [string]$Shot)
$ErrorActionPreference = 'Stop'
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a53c657e635b7c601\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
$p = Get-Process -Id $ProcessId
if ($p.ProcessName -ne 'studiopro' -or $p.Path -notlike '*\11.17.0\*') { throw "pid $ProcessId isn't Studio Pro 11.17.0" }
$w = $AE::FromHandle($p.MainWindowHandle)
$tab = $w.FindFirst($Desc, (Both (Cond $AE::ControlTypeProperty $CT::TabItem) (Cond $AE::NameProperty 'Errors')))
try {
  Click-At $p $tab
  'clicked Errors tab'; Start-Sleep -Seconds 3
  if ($Shot) {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $r = $w.Current.BoundingRectangle
    if ((Get-ForegroundPid) -eq $p.Id) {
      $bmp = New-Object System.Drawing.Bitmap ([int]$r.Width), ([int]$r.Height)
      $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen([int]$r.X, [int]$r.Y, 0, 0, $bmp.Size)
      $bmp.Save($Shot, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose(); "screenshot: $Shot"
    } else { 'screenshot skipped: Studio Pro 11.17 not in front' }
  }
} finally { if ($global:AgenticUiInputLock) { Exit-InputLock $global:AgenticUiInputLock } }
$all = $w.FindAll($Desc, [Windows.Automation.Condition]::TrueCondition)
$seen = @{}
foreach ($e in $all) {
  $n = try { $e.Current.Name } catch { '' }; $ct = $e.Current.ControlType.ProgrammaticName -replace 'ControlType\.', ''
  if ($n -and $ct -in @('DataItem', 'Text', 'Custom', 'HeaderItem', 'ListItem', 'TreeItem', 'Button') -and -not $seen["$ct|$n"]) {
    $seen["$ct|$n"] = 1; "  [$ct] $($n -replace '\s+', ' ')"
  }
}
