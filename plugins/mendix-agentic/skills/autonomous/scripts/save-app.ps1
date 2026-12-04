can # Saves the Studio Pro that has this .mpr open (Ctrl+S), so the suite never asks Josh to save. On a Studio Pro version
# whose connection writes don't save themselves, the after-write note hands the agent this command after every write.
# Finds Studio Pro by the .mpr.lock, never "the first studiopro". Refuses while a dialog is open (it would take the key)
# and confirms the save by the .mpr's modified time moving; tries twice, then reports. Exit 0 saved, 2 not confirmed.
# -StateDir (the workspace's .claude/state): records the attempt in save-attempt.json, saved or not, so the after-write
# note stops repeating for the writes it covered; an unconfirmed save is reported, never handed to Josh.
# Usage: powershell -NoProfile -File save-app.ps1 -Mpr <full path to the .mpr> [-StateDir <workspace>/.claude/state]
param([Parameter(Mandatory = $true)][string]$Mpr, [string]$StateDir)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'ui.ps1')
try {   # ui.ps1 took the input lock as it loaded; the finally at the end releases it
Add-Type -AssemblyName System.Windows.Forms
$p = Get-MprStudioPro $Mpr
$before = (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc
$attempt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$saved = $false
foreach ($try in 1, 2) {
  $open = @(Get-Dialogs $p | ForEach-Object { $_.Current.Name })
  if ($open.Count) { throw "Studio Pro has a dialog open ($($open -join ', ')); close it, then save again" }
  Assert-Front $p
  [Windows.Forms.SendKeys]::SendWait('^s')
  $until = (Get-Date).AddSeconds(15)
  do { Start-Sleep -Milliseconds 500; $now = (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc } until ($now -gt $before -or (Get-Date) -gt $until)
  if ($now -gt $before) { $saved = $true; break }
}
if ($StateDir) { try { @{ at = $attempt; saved = $saved } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $StateDir 'save-attempt.json') -Encoding utf8 } catch {} }
if ($saved) { "saved: $Mpr (studiopro pid $($p.Id)) at $($now.ToLocalTime().ToString('HH:mm:ss'))" }
else { "not confirmed: $Mpr didn't change after two Ctrl+S (nothing was unsaved, or the save didn't go through). Name it in your report as not confirmed and carry on; don't ask Josh to save"; exit 2 }   # exit runs the finally
} finally { Exit-UiInputLock }   # release the input lock however the script ends
