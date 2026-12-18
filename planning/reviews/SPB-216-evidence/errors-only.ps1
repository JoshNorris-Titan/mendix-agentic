# SPB-216: in the Studio Pro this session opened, hide warnings and deprecations in the Errors pane (their toggle buttons),
# read the rows left (the errors), screenshot the window, then show warnings and deprecations again.
param([Parameter(Mandatory)][int]$ProcessId, [string]$Shot)
$ErrorActionPreference = 'Stop'
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a53c657e635b7c601\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
$p = Get-Process -Id $ProcessId
if ($p.ProcessName -ne 'studiopro' -or $p.Path -notlike '*\11.17.0\*') { throw "pid $ProcessId isn't Studio Pro 11.17.0" }
$w = $AE::FromHandle($p.MainWindowHandle)
function Find-Toggle([string]$like) { @($w.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | Where-Object { $_.Current.Name -like $like })[0] }
function Read-Rows {
  $rows = @($w.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::DataItem)) | Where-Object { $_.Current.Name -like '*ProblemViewModel*' })
  "rows shown: $($rows.Count)"
  foreach ($r in $rows) {
    $cells = @($r.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Text)) | ForEach-Object { $_.Current.Name -replace '\s+', ' ' })
    "  ROW: $($cells -join ' | ')"
  }
}
try {
  $warn = Find-Toggle '* Warning*'; $dep = Find-Toggle '* Deprecation*'; $err = Find-Toggle '* Error*'
  "toggles: '$($err.Current.Name)', '$($dep.Current.Name)', '$($warn.Current.Name)'"
  Click-At $p $warn; Start-Sleep -Milliseconds 800; Click-At $p $dep; Start-Sleep -Seconds 2
  Read-Rows
  if ($Shot -and (Get-ForegroundPid) -eq $p.Id) {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $r = $w.Current.BoundingRectangle
    $bmp = New-Object System.Drawing.Bitmap ([int]$r.Width), ([int]$r.Height)
    $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen([int]$r.X, [int]$r.Y, 0, 0, $bmp.Size)
    $bmp.Save($Shot, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose(); "screenshot: $Shot"
  }
} finally {
  # show them again
  try { Click-At $p (Find-Toggle '* Warning*'); Start-Sleep -Milliseconds 800; Click-At $p (Find-Toggle '* Deprecation*'); 'warnings and deprecations shown again' } catch { "couldn't show them again: $($_.Exception.Message)" }
  if ($global:AgenticUiInputLock) { Exit-InputLock $global:AgenticUiInputLock }
}
