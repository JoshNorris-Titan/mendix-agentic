# Saves the Studio Pro that has this .mpr open, so the suite never asks Josh to save. On a Studio Pro version whose
# connection writes don't save themselves, the after-write note hands the agent this command after every write.
# It presses File > Save All through UI Automation (no key, no mouse), which saves every open document; Ctrl+S saves
# only the document in front. Where that menu route fails (the menu or item not found, or Save All greyed out), it
# falls back to bringing Studio Pro to the front and pressing Ctrl+S, and says so (SPB-063). Studio Pro may still come to
# the front either way: opening a menu through UI Automation activates it (seen on 11.17).
# Save All greyed out doesn't mean nothing is unsaved (SPB-301): a document open in a tab and changed through the model
# service is on disk, yet Studio Pro goes on taking it for unsaved, and asks about it before every commit and run. So then
# the commit's own question is raised and answered Save and continue, and the Commit window cancelled (ui.ps1
# Save-ByCommitQuestion); Ctrl+S only follows when that couldn't be found out. -ForCommit does it after a Save All that
# worked too, which saves only what the menu knows of: the refusal of a commit, pull or push gives the command with it.
# Finds Studio Pro by the .mpr.lock, never "the first studiopro". Refuses while a dialog is open (it would take the
# menu or the key) and confirms the save by the .mpr's modified time moving; tries twice, then reports.
# Exit 0 saved, 2 not confirmed (nothing was unsaved, or the save didn't go through: the text says which), 1 not attempted or refused. A session
# with no desktop (desktop-state.ps1) is a 1 that starts "NOT SAVED: DISCONNECTED" (or LOCKED, when the menu route failed and
# only the key was left), and isn't recorded as an attempt, so the after-write note goes on naming those writes.
# A Windows question that keeps the front (BLOCKED-BY-PROMPT, windows-prompt-core.ps1) is treated as LOCKED is.
# -StateDir (the workspace's .claude/state): records the attempt in save-attempt.json, saved or not (nothingToSave: Save All
# was greyed out and a commit asked about nothing, which lib/error-check.mjs takes as everything being on disk), so the after-write
# note stops repeating for the writes it covered; an unconfirmed save is reported, never handed to Josh.
# Usage: powershell -NoProfile -File save-app.ps1 -Mpr <full path to the .mpr> [-StateDir <workspace>/.claude/state] [-ForCommit]
param([Parameter(Mandatory = $true)][string]$Mpr, [string]$StateDir, [switch]$ForCommit)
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
function Ask-Commit { try { Save-ByCommitQuestion $p } catch { if (Test-NoDesktop $_) { Stop-NoDesktop $_.Exception.Message }; throw } }
$before = (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc
$attempt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$saved = $false; $menuFailed = $null; $route = $null; $asked = $null
foreach ($try in 1, 2) {
  $open = @(Get-Dialogs $p | ForEach-Object { (Read-Uia $_ Name) })
  if ($open.Count) { throw "Studio Pro has a dialog open ($($open -join ', ')); close it, then save again" }
  if (-not $menuFailed) {
    try { Invoke-Menu $p 'File' 'Save All*'; $route = 'File > Save All' } catch { if (Test-NoDesktop $_) { Stop-NoDesktop $_.Exception.Message }; $menuFailed = $_.Exception.Message }
  }
  # greyed out: what a commit asks settles it
  if ($menuFailed -like '* is disabled' -and -not $asked) {
    $asked = Ask-Commit
    if ($asked.State -eq 'saved') { break }
    if ($asked.State -eq 'clean') { break }
    if ($asked.Left) { break }   # a window of Studio Pro's may be open: no key goes to it
  }
  if ($menuFailed) {
    # close the File menu first if it was left open (Studio Pro may already be in front, so Assert-Front sends no Esc)
    # found as Invoke-Menu finds it (Find-TopMenu, SPB-118)
    $fm = Find-TopMenu ($AE::FromHandle($p.MainWindowHandle)) 'File'
    try { $ec = $fm.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern); if ($ec.Current.ExpandCollapseState -ne 'Collapsed') { $ec.Collapse(); Start-Sleep -Milliseconds 300 } } catch {}
    try { Assert-Front $p } catch {
      if (Test-NoDesktop $_) { Stop-NoDesktop "$($_.Exception.Message) (File > Save All didn't work either: $menuFailed)" }
      throw
    }
    [Windows.Forms.SendKeys]::SendWait('^s'); $route = "Ctrl+S (fallback: $menuFailed)"
  }
  $until = (Get-Date).AddSeconds(15)
  do { Start-Sleep -Milliseconds 500; $now = (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc } until ($now -gt $before -or (Get-Date) -gt $until)
  if ($now -gt $before) { $saved = $true; break }
}
if ($ForCommit -and -not $asked) { $asked = Ask-Commit }
if ($asked -and $asked.State -eq 'saved' -and -not $saved) { $saved = $true; $route = "Studio Pro's own question before a commit (Save and continue)" }
$now = (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc
$clean = $asked -and $asked.State -eq 'clean'; $left = if ($asked -and $asked.Left) { ". LOOK AT STUDIO PRO: $($asked.Left); close it with Cancel, never Commit" } else { '' }
if ($StateDir) { try { @{ at = $attempt; saved = $saved; nothingToSave = [bool](-not $saved -and $clean) } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $StateDir 'save-attempt.json') -Encoding utf8 } catch {} }
$named = if ($asked -and $asked.State -eq 'saved') { "; that question named $($asked.Docs), which Save All didn't save" } else { '' }
if ($saved -and $ForCommit -and $asked.State -eq 'unknown') { "not confirmed: saved by $route, but whether a commit still asks about unsaved documents couldn't be found out ($($asked.Why))$left"; exit 2 }
if ($saved) { "saved: $Mpr (studiopro pid $($p.Id)) at $($now.ToLocalTime().ToString('HH:mm:ss')) by $route$named$left" }
elseif ($clean) { "not confirmed: $Mpr wasn't saved because File > Save All is greyed out and nothing is unsaved (Studio Pro's commit, cancelled, asked about no document). Name it in your report as not confirmed and carry on; don't ask Josh to save$left"; exit 2 }
elseif ($asked -and $asked.Left) { "NOT SAVED: what a commit asks about unsaved documents couldn't be settled ($($asked.Why))$left. Something may still be unsaved$(if ($asked.Docs) { ": $($asked.Docs)" })"; exit 2 }
else { "not confirmed: $Mpr didn't change after two saves by $route$(if ($asked) { "; whether a document is unsaved couldn't be found out ($($asked.Why))" } else { ' (nothing was unsaved, or the save didn''t go through)' }). Name it in your report as not confirmed and carry on; don't ask Josh to save"; exit 2 }   # exit runs the finally
} finally { Exit-UiInputLock }   # release the input lock however the script ends
