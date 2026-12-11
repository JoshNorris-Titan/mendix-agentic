# SPB-093: close the 11.12.6 Studio Pro holding one copy (found by its .mpr.lock, never "the first studiopro"), under the input lock.
param([Parameter(Mandatory)][string]$Workspace)
$wt = (Resolve-Path "$PSScriptRoot\..\..\..\..").Path
. "$wt\plugins\mendix-agentic\skills\autonomous\scripts\input-lock.ps1"
$mpr = "$Workspace\SPB Throwaway.mpr"
Assert-UiInputLock
try {
  $id = (Get-Content -LiteralPath "$mpr.lock" -Raw | ConvertFrom-Json).ProcessId
  $p = Get-Process -Id $id -ErrorAction Stop
  if ($p.ProcessName -ne 'studiopro' -or $p.Path -notlike '*\11.12.6\*') { throw "pid $id isn't an 11.12.6 Studio Pro" }
  "$([DateTime]::UtcNow.ToString('o')) closing studiopro pid $id ($Workspace)"
  $asked = [datetime]::MinValue
  for ($i = 0; $i -lt 60 -and -not $p.HasExited; $i++) {
    if (((Get-Date) - $asked).TotalSeconds -ge 15) { $p.Refresh(); $null = $p.CloseMainWindow(); $asked = Get-Date }
    Start-Sleep -Seconds 2; $p.Refresh()
  }
  Start-Sleep -Seconds 3
  if ($p.HasExited) { "closed: pid $id; lock present: $(Test-Path -LiteralPath "$mpr.lock")" } else { "STILL OPEN after 120 s: pid $id (a dialog?)" }
} finally { Exit-UiInputLock }
