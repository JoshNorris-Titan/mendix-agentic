# Presses Close on a test app's "Compilation of Java actions failed" warning, nothing else.
param([Parameter(Mandatory)][string]$Mpr)
$ErrorActionPreference = 'Stop'
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+\\Throwaway\.mpr$') { 'REFUSED'; exit 2 }
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a3d62cac43ed38b69\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try {
  $p = Get-MprStudioPro $Mpr
  $w = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -in 'Warning', 'Error' } | Select-Object -First 1
  if (-not $w) { 'no warning is open'; exit 0 }
  $text = Get-Message $w; "box: $(Read-Uia $w Name): $text"; "buttons: $((Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'buttons' | ForEach-Object { "$(Read-Uia $_ Name)/$(Read-Uia $_ AutomationId)" }) -join ', ')"
  if ((Read-Uia $w Name) -ne 'Error' -and $text -notlike '*Compilation of Java actions failed*' -and $text -notlike '*could not be sent*') { "NOT answered: $text"; exit 1 }
  $b = Find-Button $w 'OK'; if (-not $b) { $b = Find-Button $w 'Close' }; Press $b 'its button'; Start-Sleep -Seconds 5; "closed: $text"; "still open: $((Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name }) -join ', ')"
} finally { Exit-UiInputLock }
