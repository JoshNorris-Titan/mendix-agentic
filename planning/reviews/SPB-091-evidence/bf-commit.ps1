# Brookfield: Version Control > Commit through Studio Pro, COMMIT ONLY (never CommitandPush). Modelled on the suite's
# sp-commit.ps1. -Mode dump: open the dialog, list its controls, cancel. -Mode commit: press the commit-only button.
param([ValidateSet('dump','commit')][string]$Mode = 'dump', [string]$Message = 'Import app template and modules', [string]$CommitButton = '')
$Mpr = 'C:\Users\Josh\code\JoshNorris-Titan\Brookfield\main\App.mpr'
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic-sb\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
function Close-All($p) {
  for ($i = 0; $i -lt 10; $i++) {
    $w = @(Get-Dialogs $p | Where-Object { $_.Current.Name -in 'Sign In', 'Commit', 'Prepare commit', 'Error', 'Warning' })
    if (-not $w) { return }
    foreach ($d in $w) {
      $c = Find-In $d 'Cancel' $CT::Button; if (-not $c) { $c = Find-Button $d 'No' }; if (-not $c) { $c = Find-In $d 'OK' $CT::Button }
      try { if ($c) { Press $c } else { $d.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern).Close() } } catch {}
    }
    Start-Sleep -Seconds 3
  }
}
try {
  $p = Get-MprStudioPro $Mpr
  Invoke-Menu $p 'Version Control' 'Commit*'
  $dlg = Wait-Dialog $p { (Read-Uia $_ Name) -in 'Commit', 'Error', 'Sign In', 'Warning' } 120
  if (-not $dlg) { "STOP: no Commit window within 120 s; open: $((Get-Dialogs $p | ForEach-Object { $_.Current.Name }) -join ', ')"; Close-All $p; exit 3 }
  $n = Read-Uia $dlg Name
  if ($n -ne 'Commit') { "STOP: Studio Pro showed '$n': $(Get-Message $dlg)"; Close-All $p; exit 4 }
  $changes = ($dlg.FindAll($Desc, $Any) | Where-Object { $_.Current.Name -match '^Changes (in model|on disk) \(\d+\)$' } | ForEach-Object { $_.Current.Name }) -join ', '
  "commit window: $changes"
  if ($Mode -eq 'dump') {
    foreach ($e in $dlg.FindAll($Desc, $Any)) {
      $t = $e.Current.ControlType.ProgrammaticName
      if ($t -in 'ControlType.Button','ControlType.Edit','ControlType.CheckBox','ControlType.SplitButton','ControlType.MenuItem','ControlType.ComboBox') { "$t name='$($e.Current.Name)' id='$($e.Current.AutomationId)' enabled=$($e.Current.IsEnabled)" }
    }
    Close-All $p
    "dump done, dialog cancelled; open now: $((Get-Dialogs $p | ForEach-Object { $_.Current.Name }) -join ', ')"
    exit 0
  }
  if (-not $CommitButton -or $CommitButton -match 'Push') { "STOP: no commit-only button given"; Close-All $p; exit 5 }
  Set-Text (Find-In $dlg 'Message' $CT::Edit) $Message
  $b = Find-In $dlg $CommitButton $CT::Button
  if (-not $b) { "STOP: button '$CommitButton' not found"; Close-All $p; exit 6 }
  # never push: check the button actually found, by both its name and its id, not just the string passed in
  $bn = "$(Read-Uia $b Name)"; $bid = "$(Read-Uia $b AutomationId)"
  if ($bn -match 'Push' -or $bid -match 'Push' -or $bid -eq '') { "STOP: found button name='$bn' id='$bid' could push (or has no id)"; Close-All $p; exit 9 }
  "pressing '$(Read-Uia $b Name)' id='$(Read-Uia $b AutomationId)'"
  Press $b
  $until = (Get-Date).AddMinutes(4)
  do {
    Start-Sleep -Seconds 2
    $bad = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -in 'Error', 'Warning', 'Sign In' } | Select-Object -First 1
    if ($bad) { "STOP: Studio Pro showed '$(Read-Uia $bad Name)': $(Get-Message $bad)"; Close-All $p; exit 7 }
    $open = @(Get-Dialogs $p | Where-Object { $_.Current.Name -in 'Commit', 'Committing' })
  } until (-not $open -or (Get-Date) -gt $until)
  if ($open) { "STOP: commit window still open after 4 min"; exit 8 }
  "committed (commit only) through Studio Pro"
  exit 0
} finally { Exit-UiInputLock }
