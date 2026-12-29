# Closes the Studio Pro that holds the workspace's app (config.ps1), the polite way (its main window is asked, again every 15 s),
# waits up to 2 minutes for it to exit (up to 5 once it answered a question Save, while the save runs), then up to 10 s for its .mpr.lock to go. Does nothing if the app isn't open.
# Finds the Studio Pro by the app's .mpr.lock, never by "the first studiopro", because another app may be open beside it.
# Studio Pro asks "Do you want to save the changes to <document>?" on the way when a document has unsaved changes, or was
# changed through the model service while open in a tab (SPB-301): answered Save, never Discard, and the documents are named
# (close-save.ps1). Its Crash Report box is closed on the way, unsent (SPB-306), and so is its error box about the debugger (SPB-325). Only a question that came after this asked it to close; one that was open before is a person's, and is left.
# One that stays open is never stopped by force: exit 1, saying what was seen, its open windows and their text; one in another Windows
# session isn't asked at all. Every failure is one line on stderr, which run.mjs, commit.mjs and park.mjs pass on. It can take over 5 minutes.
# Usage: powershell -File close-app.ps1 [-App <app>]   (run from the workspace)
param([string]$App)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'input-lock.ps1')
try { Assert-UiInputLock } catch { [Console]::Error.WriteLine(($_.Exception.Message -replace '\s+', ' ')); exit 1 }   # before launching or closing Studio Pro: refuses while another agent holds the input lock
try {   # the whole script holds the input lock; the finally at the end releases it
. (Join-Path $PSScriptRoot 'config.ps1'); $cfg = Get-AutoConfig; if (-not $App) { $App = $cfg.app }
$a = $cfg.apps.$App
if (-not $a) { throw "This workspace's app is '$($cfg.app)', not '$App'" }
$lock = "$($a.mpr).lock"
$id = try { (Get-Content -LiteralPath $lock -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
$p = if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'studiopro' } }
if (-not $p) { "not open: $App"; exit 0 }
. (Join-Path $PSScriptRoot 'ui.ps1')   # its functions only; it takes the lock this script already has. Closing asks the real main window through it (SPB-302)
. (Join-Path $PSScriptRoot 'close-save.ps1')   # the asking and the answer, shared with revive.mjs and locked-launch.mjs (SPB-303)
$other = Get-OtherSession $p; if ($other) { throw "Studio Pro pid $($p.Id) wasn't closed: $other" }
$not = Get-NotThisProcess $p; if ($not) { throw "not closing Studio Pro: $not" }
$kept = @(); $r = $null; Close-AnsweringSave $p -Seconds 120 -MaxSeconds 300 | ForEach-Object { if ($_ -is [string]) { $kept += $_ } else { $r = $_ } }
if (-not $p.HasExited) {
  # usually a message box left open, which blocks closing (Pull's "already up to date"), or a save that failed: named with its text
  $why = "Studio Pro pid $($p.Id) didn't close$(if ($kept) { "; it asked about $($kept -join ', ') and was answered Save" }); $($r.Seen)$(if ($r.Holding -match '^Crash Report') { ". $CrashReportStays" })$(if ($r.Holding -match '^Error: "An error occurred while communicating with the debugger') { ". $DebuggerBoxStays" }). Nothing was stopped by force"
  [Console]::Error.WriteLine($why); Exit-LeftOpen 1; exit 1
}
# Studio Pro deletes the .mpr.lock as it exits; give it 10 s. A lock left behind names a process that has exited,
# so it holds nothing (open-app.ps1 and the gates check the lock's process, not the file), but say so.
$until = (Get-Date).AddSeconds(10)
while ((Test-Path -LiteralPath $lock) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 500 }
"closed: $App (studiopro pid $($p.Id)); lock present: $(Test-Path -LiteralPath $lock)$(if (Test-Path -LiteralPath $lock) { ' (left by the exited process)' })$(if ($kept) { "; saved on closing, since Studio Pro took it for unsaved: $($kept -join ', ')" })$(if ($r.Reports) { "; closed Studio Pro's Crash Report box first, unsent" })$(if ($r.Debugger) { "; closed Studio Pro's error box about its debugger first" })$(if ($r.Code) { "; it ended with exit code $($r.Code), so whether everything was saved isn't certain" })"
} catch {
  [Console]::Error.WriteLine(($_.Exception.Message -replace '\s+', ' ')); exit 1
} finally { Exit-UiInputLock }   # release the input lock however the script ends
