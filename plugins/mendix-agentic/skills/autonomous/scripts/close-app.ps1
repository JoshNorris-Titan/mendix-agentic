# Closes the Studio Pro that holds the workspace's app (config.ps1), the polite way (CloseMainWindow, asked again every 15 s),
# waits up to 2 minutes for it to exit, then up to 10 s for its .mpr.lock to go. Does nothing if the app isn't open.
# Finds the Studio Pro by the app's .mpr.lock, never by "the first studiopro", because another app may be open beside it.
# Usage: powershell -File close-app.ps1 [-App <app>]   (run from the workspace)
param([string]$App)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'input-lock.ps1')
Assert-UiInputLock   # before launching or closing Studio Pro: refuses while another agent holds the input lock
try {   # the whole script holds the input lock; the finally at the end releases it
. (Join-Path $PSScriptRoot 'config.ps1'); $cfg = Get-AutoConfig; if (-not $App) { $App = $cfg.app }
$a = $cfg.apps.$App
if (-not $a) { throw "This workspace's app is '$($cfg.app)', not '$App'" }
$lock = "$($a.mpr).lock"
$id = try { (Get-Content -LiteralPath $lock -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
$p = if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'studiopro' } }
if (-not $p) { "not open: $App"; exit 0 }
try { . (Join-Path $PSScriptRoot 'main-window.ps1') } catch {}   # asks the real main window, not a mouse hint; without it, .NET's
$deadline = (Get-Date).AddMinutes(2); $asked = [datetime]::MinValue
do {
  if (((Get-Date) - $asked).TotalSeconds -ge 15) { $p.Refresh(); $null = $p.CloseMainWindow(); $asked = Get-Date }
  Start-Sleep -Seconds 2
} until ($p.HasExited -or (Get-Date) -gt $deadline)
if (-not $p.HasExited) {
  # usually a message box left open, which blocks closing (Pull's "already up to date"); name it
  # through the bounded helpers (uia.ps1: functions only, SPB-118), one try each: a Studio Pro that won't close may not
  # answer UI Automation either, and this is only to name what is open; and at most about one UI Automation timeout's
  # wait (75 s) each for one Windows says isn't responding (SPB-228)
  . (Join-Path $PSScriptRoot 'uia.ps1')
  # message boxes are either top-level windows of the process or windows inside the main one (one seen in testing was the latter)
  $p.Refresh()
  $open = @()
  try {
    $top = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" { (Read-Uia $_ NativeWindowHandle) -ne [int]$p.MainWindowHandle } -tries 1 -hungWaitSec $UiaTimeoutSec)
    # the main window may already be gone while the process shuts down
    $inner = @(); try { if ($p.MainWindowHandle -ne 0) { $inner = @(Find-Uia ($AE::FromHandle($p.MainWindowHandle)) $Kids (Cond $AE::ControlTypeProperty $CT::Window) "the dialogs in Studio Pro's main window" -tries 1 -hungWaitSec $UiaTimeoutSec) } } catch { if (Test-UiaTimeout $_) { throw } }
    $open = @(($top + $inner) | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -and $_ -ne 'Notification Stack' })
  } catch { if (-not (Test-UiaTimeout $_)) { throw }; $open = @("(not named: Studio Pro didn't answer UI Automation)") }
  throw "Studio Pro pid $($p.Id) didn't exit within 2 minutes$(if ($open) { "; open windows: $($open -join ', ')" })"
}
# Studio Pro deletes the .mpr.lock as it exits; give it 10 s. A lock left behind names a process that has exited,
# so it holds nothing (open-app.ps1 and the gates check the lock's process, not the file), but say so.
$until = (Get-Date).AddSeconds(10)
while ((Test-Path -LiteralPath $lock) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 500 }
"closed: $App (studiopro pid $($p.Id)); lock present: $(Test-Path -LiteralPath $lock)$(if (Test-Path -LiteralPath $lock) { ' (left by the exited process)' })"
} finally { Exit-UiInputLock }   # release the input lock however the script ends
