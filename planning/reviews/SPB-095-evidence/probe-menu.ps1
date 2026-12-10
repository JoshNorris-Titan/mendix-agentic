# SPB-095 probe: time the old whole-tree Run-menu search against Find-TopMenu on the 11.17 Studio Pro (read only, no input)
param([Parameter(Mandatory)][int]$ProcId, [Parameter(Mandatory)][string]$Lib)
$ErrorActionPreference = 'Stop'
. $Lib
try {
  $p = Get-Process -Id $ProcId
  "studio pro: $($p.Id) $($p.Path)"
  $main = $AE::FromHandle($p.MainWindowHandle)
  $bar = $main.FindFirst($Desc, (Cond $AE::ControlTypeProperty $CT::MenuBar))
  "menu bar: $(if ($bar) { "'$($bar.Current.Name)' id '$($bar.Current.AutomationId)'" } else { 'none' })"
  if ($bar) { "menu bar children: " + ((@($bar.FindAll($Kids, $Any)) | ForEach-Object { $_.Current.Name }) -join ', ') }
  foreach ($round in 1..3) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $old = $main.FindAll($Desc, (Cond $AE::NameProperty 'Run')) | Where-Object { $_.Current.ControlType -eq $CT::MenuItem } | Select-Object -First 1
    $tOld = $sw.ElapsedMilliseconds; $sw.Restart()
    $new = Find-TopMenu $main 'Run'
    $tNew = $sw.ElapsedMilliseconds
    "round ${round}: old whole-tree search $tOld ms (found: $([bool]$old)); Find-TopMenu $tNew ms (found: $([bool]$new)); same element: $(($old.GetRuntimeId() -join '.') -eq ($new.GetRuntimeId() -join '.'))"
  }
  $sw = [Diagnostics.Stopwatch]::StartNew(); $all = @($main.FindAll($Desc, $Any)).Count
  "whole tree under the main window: $all elements, $($sw.ElapsedMilliseconds) ms"
} finally { Exit-UiInputLock }
