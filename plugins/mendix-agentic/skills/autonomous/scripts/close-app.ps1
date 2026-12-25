# Closes the Studio Pro that holds the workspace's app (config.ps1), the polite way (CloseMainWindow, asked again every 15 s),
# waits up to 2 minutes for it to exit, then up to 10 s for its .mpr.lock to go. Does nothing if the app isn't open.
# Finds the Studio Pro by the app's .mpr.lock, never by "the first studiopro", because another app may be open beside it.
# Studio Pro asks "Do you want to save the changes to <document>?" on the way when a document has unsaved changes, or was
# changed through the model service while open in a tab (SPB-301): answered Save, never Discard, and the documents are named.
# Only a question that came after this asked it to close; one that was open before is a person's, and is left.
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
. (Join-Path $PSScriptRoot 'ui.ps1')   # its functions only; it takes the lock this script already has. Closing asks the real main window through it (SPB-302)
$SaveAsk = 'Do you want to save the changes to *'
# the save question open now: $null when there is none, or when Studio Pro doesn't answer UI Automation in time (then it isn't
# looked for again: the close goes on as if it weren't there, and the end names what is open)
function Get-SaveQuestion {
  if ($script:blind -or $p.HasExited) { return }
  $UiaHungWaitSec = $UiaTimeoutSec
  try { foreach ($d in @(Get-Dialogs $p)) { $m = "$(Get-Message $d)" -replace '\s+', ' '; if ($m -like $SaveAsk) { return [pscustomobject]@{ Window = $d; Text = $m.Trim() } } } }
  catch { if (Test-UiaTimeout $_) { $script:blind = $true } }   # anything else: Studio Pro is closing, or not ready yet
}
$script:blind = $false; $kept = @(); $p.Refresh()
$theirs = [bool](Get-SaveQuestion)
$deadline = (Get-Date).AddMinutes(2); $asked = [datetime]::MinValue
do {
  if (((Get-Date) - $asked).TotalSeconds -ge 15) { $p.Refresh(); $null = $p.CloseMainWindow(); $asked = Get-Date }
  Start-Sleep -Seconds 2
  if (-not $theirs -and ($q = Get-SaveQuestion)) {
    try { Press (Find-Button $q.Window 'Save') 'the question''s Save'; $kept += ($q.Text -replace '^Do you want to save the changes to (.+?)\?.*$', '$1') } catch {}   # still open: seen again on the next round
  }
} until ($p.HasExited -or (Get-Date) -gt $deadline)
if (-not $p.HasExited) {
  # usually a message box left open, which blocks closing (Pull's "already up to date"); name it
  # through the bounded helpers (uia.ps1: functions only, SPB-118), one try each: a Studio Pro that won't close may not
  # answer UI Automation either, and this is only to name what is open; and at most about one UI Automation timeout's
  # wait (75 s) each for one Windows says isn't responding (SPB-228)
  # message boxes are either top-level windows of the process or windows inside the main one (one seen in testing was the latter)
  $p.Refresh()
  $open = @()
  try {
    $top = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" { (Read-Uia $_ NativeWindowHandle) -ne [int]$p.MainWindowHandle } -tries 1 -hungWaitSec $UiaTimeoutSec)
    # the main window may already be gone while the process shuts down
    $inner = @(); try { if ($p.MainWindowHandle -ne 0) { $inner = @(Find-Uia ($AE::FromHandle($p.MainWindowHandle)) $Kids (Cond $AE::ControlTypeProperty $CT::Window) "the dialogs in Studio Pro's main window" -tries 1 -hungWaitSec $UiaTimeoutSec) } } catch { if (Test-UiaTimeout $_) { throw } }
    $open = @(($top + $inner) | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -and $_ -ne 'Notification Stack' })
  } catch { if (-not (Test-UiaTimeout $_)) { throw }; $open = @("(not named: Studio Pro didn't answer UI Automation)") }
  throw "Studio Pro pid $($p.Id) didn't exit within 2 minutes$(if ($kept) { "; it asked about $(($kept | Select-Object -Unique) -join ', ') and was answered Save" })$(if ($open) { "; open windows: $($open -join ', ')" })"
}
# Studio Pro deletes the .mpr.lock as it exits; give it 10 s. A lock left behind names a process that has exited,
# so it holds nothing (open-app.ps1 and the gates check the lock's process, not the file), but say so.
$until = (Get-Date).AddSeconds(10)
while ((Test-Path -LiteralPath $lock) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 500 }
"closed: $App (studiopro pid $($p.Id)); lock present: $(Test-Path -LiteralPath $lock)$(if (Test-Path -LiteralPath $lock) { ' (left by the exited process)' })$(if ($kept) { "; saved on closing, since Studio Pro took it for unsaved: $(($kept | Select-Object -Unique) -join ', ')" })"
} finally { Exit-UiInputLock }   # release the input lock however the script ends
