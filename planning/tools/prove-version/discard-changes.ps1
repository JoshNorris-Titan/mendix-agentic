# SPB-256: answers what can stop a version's own test app from closing, so prove-version can put it back from git:
#   "Do you want to save the changes to ...?"                       Discard; Studio Pro closes (exit 0)
#   "The following documents contain unsaved changes ... continue?" Cancel, the commit it was asked for goes no further (exit 3)
#   "The commit has been made, but updating the app has failed ..." OK, its only button (exit 3)
#   "Crash Report", which Studio Pro sometimes shows with no crash in its log (SPB-255; SPB-261 on 11.17.1)  closed by its own
#                                                                  close button; nothing is typed in it or sent (exit 3)
# Exit 3: answered, Studio Pro is still open, so close it again. Any other window is left alone, and is a failure (exit 1).
#   powershell -File discard-changes.ps1 -Mpr <...\throwaway-<version>\Throwaway.mpr>
param([Parameter(Mandatory)][string]$Mpr)
$ErrorActionPreference = 'Stop'
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+(-[bc])?\\Throwaway\.mpr$') { [Console]::Error.WriteLine("REFUSED: $Mpr isn't a version's test app"); exit 2 }
. (Join-Path $PSScriptRoot '..\..\..\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1')
try {
  $p = Get-MprStudioPro $Mpr
  $open = @(Get-Dialogs $p)
  $report = $open | Where-Object { (Read-Uia $_ Name) -eq 'Crash Report' } | Select-Object -First 1
  if ($report) {
    # its window is closed; none of its buttons is pressed, since one of them sends the report
    $report.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern).Close()
    foreach ($i in 1..10) {
      Start-Sleep -Seconds 1
      # Studio Pro may end with the box; a look that fails says nothing, so it looks again
      $left = try { if ($p.HasExited) { 0 } else { @(Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Crash Report' }).Count } } catch { $null }
      if ($left -eq 0) { 'closed the Crash Report box, unsent'; exit 3 }
    }
    'NOT answered: the Crash Report box was asked to close and still shows, or the windows could not be read'; exit 1
  }
  if ($open.Count -ne 1) { "NOT answered: $($open.Count) windows are open"; exit 1 }
  $text = Get-Message $open[0]
  $other = if ($text -like 'The following documents contain unsaved changes.*') { 'Cancel' } elseif ($text -like 'The commit has been made, but updating the app has failed.*') { 'OK' }
  if ($other) { Press (Find-Button $open[0] $other) $other; Start-Sleep -Seconds 2; "answered '$other' to: $text"; exit 3 }
  if ($text -notlike 'Do you want to save the changes to *') { "NOT answered: it says '$text'"; exit 1 }
  Press (Find-Button $open[0] 'Discard') 'Discard'
  if (-not $p.WaitForExit(120000)) { "NOT closed: Studio Pro pid $($p.Id) is still running 2 minutes after Discard"; exit 1 }
  "discarded and closed: Studio Pro pid $($p.Id)"
} finally { Exit-UiInputLock }
