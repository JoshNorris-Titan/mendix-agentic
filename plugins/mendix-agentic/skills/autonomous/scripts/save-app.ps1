# Saves the Studio Pro that has this .mpr open, so the suite never asks Josh to save. On a Studio Pro version whose
# connection writes don't save themselves, the after-write note hands the agent this command after every write.
# It presses File > Save All through UI Automation (no key, no mouse), which saves every open document; Ctrl+S saves
# only the document in front. Where that menu route fails (the menu or item not found, or Save All greyed out), it
# falls back to bringing Studio Pro to the front and pressing Ctrl+S, and says so (SPB-063). Studio Pro may still come to
# the front either way: opening a menu through UI Automation activates it (seen on 11.17).
# Finds Studio Pro by the .mpr.lock, never "the first studiopro". Refuses while a dialog is open (it would take the
# menu or the key) and confirms the save by the .mpr's modified time moving; tries twice, then reports.
# Exit 0 saved, 2 not confirmed (nothing was unsaved, or the save didn't go through), 1 not attempted or refused. A session
# with no desktop (desktop-state.ps1) is a 1 that starts "NOT SAVED: DISCONNECTED" (or LOCKED, when the menu route failed and
# only the key was left), and isn't recorded as an attempt, so the after-write note goes on naming those writes.
# A Windows question that keeps the front (BLOCKED-BY-PROMPT, windows-prompt-core.ps1) is treated as LOCKED is.
# Locked with Save All greyed out is a 2: Studio Pro shows nothing to save.
# -StateDir (the workspace's .claude/state): records the attempt in save-attempt.json, saved or not (nothingToSave: Save All
# was greyed out, which lib/error-check.mjs takes as everything being on disk on 11.12.2), so the after-write
# note stops repeating for the writes it covered; an unconfirmed save is reported, never handed to Josh.
# Usage: powershell -NoProfile -File save-app.ps1 -Mpr <full path to the .mpr> [-StateDir <workspace>/.claude/state]
param([Parameter(Mandatory = $true)][string]$Mpr, [string]$StateDir)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'ui.ps1')
try {   # ui.ps1 took the input lock as it loaded; the finally at the end releases it
Add-Type -AssemblyName System.Windows.Forms
$p = Get-MprStudioPro $Mpr
# not "carry on": nothing was confirmed on disk, so whatever was unsaved is still only in Studio Pro's memory
function Stop-NoDesktop([string]$why) {
  [Console]::Error.WriteLine("NOT SAVED: $why. Until it is saved, any unsaved change is only in Studio Pro's memory: don't close Studio Pro or restart the machine, and don't build on files on disk as if they were current. Tell Josh"); exit 1
}
try { Assert-DesktopConnected $p } catch { Stop-NoDesktop $_.Exception.Message }
$before = (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc
$attempt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$saved = $false; $menuFailed = $null; $route = $null; $nothingToSave = $false
foreach ($try in 1, 2) {
  $open = @(Get-Dialogs $p | ForEach-Object { (Read-Uia $_ Name) })
  if ($open.Count) { throw "Studio Pro has a dialog open ($($open -join ', ')); close it, then save again" }
  if (-not $menuFailed) {
    # a greyed-out Save All falls back too, though on 11.12.2 it means nothing is unsaved: there it was greyed out with
    # nothing unsaved, enabled with only a connection write unsaved, and greyed out again after the save (SPB-077); the
    # fallback is kept because callers take exit 0 as a restore point
    try { Invoke-Menu $p 'File' 'Save All*'; $route = 'File > Save All' } catch { if (Test-NoDesktop $_) { Stop-NoDesktop $_.Exception.Message }; $menuFailed = $_.Exception.Message }
  }
  if ($menuFailed) {
    # close the File menu first if it was left open (Studio Pro may already be in front, so Assert-Front sends no Esc)
    # found as Invoke-Menu finds it (Find-TopMenu, SPB-118)
    $fm = Find-TopMenu ($AE::FromHandle($p.MainWindowHandle)) 'File'
    try { $ec = $fm.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern); if ($ec.Current.ExpandCollapseState -ne 'Collapsed') { $ec.Collapse(); Start-Sleep -Milliseconds 300 } } catch {}
    try { Assert-Front $p } catch {
      if ((Test-NoDesktop $_) -and $_.Exception.Message -match '^(LOCKED|BLOCKED-BY-PROMPT): ' -and $menuFailed -like '* is disabled') { $nothingToSave = $true; $noKey = if ($_.Exception.Message -like 'LOCKED: *') { 'the screen is locked' } else { 'a Windows question is open on the screen' }; break }
      if (Test-NoDesktop $_) { Stop-NoDesktop "$($_.Exception.Message) (File > Save All didn't work either: $menuFailed)" }
      throw
    }
    [Windows.Forms.SendKeys]::SendWait('^s'); $route = "Ctrl+S (fallback: $menuFailed)"
  }
  $until = (Get-Date).AddSeconds(15)
  do { Start-Sleep -Milliseconds 500; $now = (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc } until ($now -gt $before -or (Get-Date) -gt $until)
  if ($now -gt $before) { $saved = $true; break }
}
if ($StateDir) { try { @{ at = $attempt; saved = $saved; nothingToSave = [bool](-not $saved -and $menuFailed -like '* is disabled') } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $StateDir 'save-attempt.json') -Encoding utf8 } catch {} }
if ($saved) { "saved: $Mpr (studiopro pid $($p.Id)) at $($now.ToLocalTime().ToString('HH:mm:ss')) by $route" }
elseif ($nothingToSave) { "not confirmed: $Mpr wasn't saved because File > Save All is greyed out, so Studio Pro shows nothing unsaved ($noKey, so Ctrl+S wasn't tried as well). Name it in your report as not confirmed and carry on; don't ask Josh to save"; exit 2 }
else { "not confirmed: $Mpr didn't change after two saves by $route (nothing was unsaved, or the save didn't go through). Name it in your report as not confirmed and carry on; don't ask Josh to save"; exit 2 }   # exit runs the finally
} finally { Exit-UiInputLock }   # release the input lock however the script ends
