# SPB-256: answers Studio Pro's "save the changes to the following documents?" with Discard, on a version's own test app
# only (prove-version puts the app back from git straight after). Any other window is left alone, and is a failure.
#   powershell -File discard-changes.ps1 -Mpr <...\throwaway-<version>\Throwaway.mpr>
param([Parameter(Mandatory)][string]$Mpr)
$ErrorActionPreference = 'Stop'
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+(-b)?\\Throwaway\.mpr$') { [Console]::Error.WriteLine("REFUSED: $Mpr isn't a version's test app"); exit 2 }
. (Join-Path $PSScriptRoot '..\..\..\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1')
try {
  $p = Get-MprStudioPro $Mpr
  $open = @(Get-Dialogs $p)
  if ($open.Count -ne 1) { "NOT answered: $($open.Count) windows are open"; exit 1 }
  $text = Get-Message $open[0]
  if ($text -notlike 'Do you want to save the changes to the following documents*') { "NOT answered: it says '$text'"; exit 1 }
  Press (Find-Button $open[0] 'Discard') 'Discard'
  if (-not $p.WaitForExit(120000)) { "NOT closed: Studio Pro pid $($p.Id) is still running 2 minutes after Discard"; exit 1 }
  "discarded and closed: Studio Pro pid $($p.Id)"
} finally { Exit-UiInputLock }
