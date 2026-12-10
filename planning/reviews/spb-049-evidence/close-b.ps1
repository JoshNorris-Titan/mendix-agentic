# SPB-049 spike: close the Studio Pro holding the second copy (B), the one this agent started, under the input lock.
param([string]$Mpr = 'C:\Users\Josh\Mendix\spb-049-proof-b\ameristar\App.mpr')
$suite = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a4df77283c50ba0cd\plugins\mendix-agentic\skills'
. "$suite\autonomous\scripts\input-lock.ps1"
Assert-UiInputLock
try {
  $id = (Get-Content -LiteralPath "$Mpr.lock" -Raw | ConvertFrom-Json).ProcessId
  $p = Get-Process -Id $id -ErrorAction Stop
  if ($p.ProcessName -ne 'studiopro' -or $p.Path -notlike '*\11.17.0\*') { throw "pid $id isn't an 11.17.0 Studio Pro" }
  "closing studiopro pid $id"
  $null = $p.CloseMainWindow()
  for ($i = 0; $i -lt 60 -and -not $p.HasExited; $i++) { Start-Sleep -Seconds 2; $p.Refresh() }
  if ($p.HasExited) { "closed: pid $id; lock present: $(Test-Path -LiteralPath "$Mpr.lock")" } else { "STILL OPEN after 120 s: pid $id (a dialog?)" }
} finally { Exit-UiInputLock }
