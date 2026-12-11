# SPB-077: reads whether File > Save All is enabled in the Studio Pro holding tt-proof, without pressing it.
$Mpr = 'C:\Users\Josh\Mendix\tt-proof\main\Titan Timee.mpr'
$S = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic-sb\plugins\mendix-agentic\skills\autonomous\scripts'
$PSScriptRoot2 = $S
. (Join-Path $S 'ui.ps1')
try {
  $p = Get-MprStudioPro $Mpr
  $main = $AE::FromHandle($p.MainWindowHandle)
  $m = Find-TopMenu $main 'File'
  if (-not $m) { "File menu not found"; exit 3 }
  $ec = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern)
  $ec.Expand(); Start-Sleep -Milliseconds 800
  $items = @(Find-Uia $m $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'File menu items')
  foreach ($i in $items) { "item: '$(Read-Uia $i Name)' enabled=$(Read-Uia $i IsEnabled)" }
  $sa = $items | Where-Object { (Read-Uia $_ Name) -like 'Save All*' } | Select-Object -First 1
  Close-Menu $ec
  "mpr time: $((Get-Item -LiteralPath $Mpr).LastWriteTime.ToString('HH:mm:ss.fff'))"
  if ($sa) { "SAVE ALL ENABLED: $(Read-Uia $sa IsEnabled)"; exit 0 } else { "Save All not found"; exit 4 }
} finally { Exit-UiInputLock }
