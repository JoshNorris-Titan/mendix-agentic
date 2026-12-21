# Brookfield commit LOCALLY through Studio Pro: Commit window, message, split arrow > 'Commit locally'. Never push.
$Message = 'Import app template and modules; widgets and design properties updated; Main.Home_Web home page'
$Mpr = 'C:\Users\Josh\code\JoshNorris-Titan\Brookfield\main\App.mpr'
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic-sb\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
function Close-All($p) {
  for ($i = 0; $i -lt 10; $i++) {
    $w = @(Get-Dialogs $p | Where-Object { $_.Current.Name -in 'Sign In', 'Commit', 'Prepare commit', 'Error', 'Warning' })
    if (-not $w) { return }
    foreach ($d in $w) { $c = Find-In $d 'Cancel' $CT::Button; if (-not $c) { $c = Find-Button $d 'No' }; if (-not $c) { $c = Find-In $d 'OK' $CT::Button }
      try { if ($c) { Press $c } else { $d.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern).Close() } } catch {} }
    Start-Sleep -Seconds 3
  }
}
try {
  $p = Get-MprStudioPro $Mpr
  Invoke-Menu $p 'Version Control' 'Commit*'
  $dlg = Wait-Dialog $p { (Read-Uia $_ Name) -in 'Commit', 'Error', 'Sign In', 'Warning' } 120
  if (-not $dlg -or (Read-Uia $dlg Name) -ne 'Commit') { "STOP: $(if ($dlg) { "$(Read-Uia $dlg Name): $(Get-Message $dlg)" } else { 'no window' })"; Close-All $p; exit 4 }
  $edit = $dlg.FindFirst($Desc, (Cond $AE::AutomationIdProperty 'Message'))
  Set-Text $edit $Message; Start-Sleep -Milliseconds 500
  "message set: '$(try { $edit.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value } catch { '?' })'"
  $btns = @($dlg.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)))
  $cp = $btns | Where-Object { $_.Current.AutomationId -eq 'CommitandPush' } | Select-Object -First 1
  $u = $btns | Where-Object { -not $_.Current.AutomationId -and -not $_.Current.Name } | Select-Object -First 1
  $ur = $u.Current.BoundingRectangle; $cr = $cp.Current.BoundingRectangle
  if (-not $u -or [Math]::Abs($ur.X - ($cr.X + $cr.Width)) -gt 2 -or $ur.Y -ne $cr.Y) { "STOP: split arrow not found next to CommitandPush"; Close-All $p; exit 6 }
  $u.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); Start-Sleep -Seconds 2
  $mi = @($AE::RootElement.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)) | Where-Object { $_.Current.ProcessId -eq $p.Id -and -not $_.Current.IsOffscreen -and $_.Current.Name -eq 'Commit locally' }) | Select-Object -First 1
  if (-not $mi -or $mi.Current.Name -match 'Push') { "STOP: no 'Commit locally' item"; Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait('{ESC}'); Close-All $p; exit 5 }
  "choosing '$($mi.Current.Name)'"
  Invoke-Uia $mi 'Commit locally'
  $until = (Get-Date).AddMinutes(4)
  do {
    Start-Sleep -Seconds 2
    $bad = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -in 'Error', 'Warning', 'Sign In' } | Select-Object -First 1
    if ($bad) { "STOP: Studio Pro showed '$(Read-Uia $bad Name)': $(Get-Message $bad)"; Close-All $p; exit 7 }
    $open = @(Get-Dialogs $p | Where-Object { $_.Current.Name -in 'Commit', 'Committing' })
  } until (-not $open -or (Get-Date) -gt $until)
  if ($open) { "STOP: commit window still open after 4 min: $(($open | ForEach-Object { $_.Current.Name }) -join ',')"; $b2 = @($open[0].FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button))) | ForEach-Object { "'$($_.Current.Name)' id='$($_.Current.AutomationId)'" }; "buttons: $($b2 -join ' | ')"; exit 8 }
  "committed locally through Studio Pro; dialogs now: $((Get-Dialogs $p | ForEach-Object { $_.Current.Name }) -join ', ')"
  exit 0
} finally { Exit-UiInputLock }
