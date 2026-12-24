# read only: Studio Pro's open windows (names, buttons, short texts) each time they change; while a rebase is open also what the main window says about it
param([string]$Mpr,[string]$Out,[string]$Stop)
. 'C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ab28e56778f2a3352/plugins/mendix-agentic/skills/autonomous/scripts/uia.ps1'
$UiaHungWaitSec = 0; $last=''; $git = Join-Path (Split-Path $Mpr) '.git'; $n = 0; $bar = ''
while (-not (Test-Path -LiteralPath $Stop)) {
  try {
    $id = (Get-Content -LiteralPath "$Mpr.lock" -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId
    $top = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $id) 'windows' -tries 1)
    $level = $top; $all = @($top)
    1..3 | % { $level = @(foreach ($w in $level) { Find-Uia $w $Kids (Cond $AE::ControlTypeProperty $CT::Window) 'dialogs' -tries 1 }); $all += $level }
    $t = @(foreach ($w in $all) { $n0 = Read-Uia $w Name; if ($n0 -like 'Throwaway*' -or $n0 -like '*Main line*') { 'MAIN' } else {
      $b = @(Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'buttons' -tries 1 | % { "$(Read-Uia $_ Name)$(if(-not (Read-Uia $_ IsEnabled)){'(off)'})" }) -join ','
      $x = @(Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'texts' -tries 1 | Select -First 14 | % { Read-Uia $_ Name } | select -Unique) -join ' / '
      if ($n0 -eq 'Notification Stack') { if ($x -match 'optimiz') { '[optimizing note]' } } else { "[$n0] buttons: $b texts: $(if($x.Length -gt 500){$x.Substring(0,500)}else{$x})" } } }) -join "`n    "
    $open = Test-Path (Join-Path $git 'rebase-merge')
    if ($open) { if ($n++ % 5 -eq 0) { $m = $top | ? { (Read-Uia $_ Name) -like '*Throwaway*' } | select -First 1
      if ($m) { $bar = @(Find-Uia $m $Desc $Any 'main' -tries 1 { (Read-Uia $_ Name) -match 'rebas|abort|conflict|resolv|continue' } | % { "$((Read-Uia $_ ControlType).ProgrammaticName -replace 'ControlType.','')='$(Read-Uia $_ Name)'$(if(-not (Read-Uia $_ IsEnabled)){'(off)'})" } | select -Unique -First 20) -join '; ' } } } else { $bar = ''; $n = 0 }
    $t += "`n    rebase open: $open; index.lock: $(Test-Path (Join-Path $git 'index.lock'))$(if($bar){"; main: $bar"})"
  } catch { $t = "(can't read: $($_.Exception.Message))" }
  if ($t -ne $last) { "$(Get-Date -Format HH:mm:ss.f)  $t" | Out-File -LiteralPath $Out -Append -Encoding utf8; $last = $t }
  Start-Sleep -Milliseconds 400
}
