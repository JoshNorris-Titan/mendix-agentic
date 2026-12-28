# Saves the Studio Pro that has this .mpr open, so the suite never asks Josh to save. On a Studio Pro version whose
# connection writes don't save themselves, the after-write note hands the agent this command after every write.
# It presses File > Save All through UI Automation (no key, no mouse), which saves every open document; Ctrl+S saves
# only the document in front. Where that menu route fails (the menu or item not found, or Save All greyed out), it
# falls back to bringing Studio Pro to the front and pressing Ctrl+S, and says so (SPB-063). Studio Pro may still come to
# the front either way: opening a menu through UI Automation activates it (seen on 11.17).
# Save All greyed out means it has nothing it can save, not that Studio Pro counts nothing as unsaved (SPB-301): a document open
# in a tab and changed through the model service is on disk, yet Studio Pro asks about it before every commit, run and close.
# -ForCommit clears that, for just before a commit, pull or push: after one Save All it raises the commit's own question, answers
# it Save and continue, and cancels the commit (ui.ps1 Save-ByCommitQuestion). The ignore lines Studio Pro adds to .gitignore as
# that window opens are cut off again (Undo-IgnoreLines). It is over about
# 10 s after -Seconds (100, so within the 120 s of a Bash call; a large app may need more) as long as Studio Pro answers UI
# Automation, and it sends no key. Exit 0: saved, or a commit asks about nothing and Save All was greyed out or saved, with every
# window it opened closed; 2: anything else, with the reason and, after "LOOK AT STUDIO PRO:", any window left open; 1 as below.
# Finds Studio Pro by the .mpr.lock, never "the first studiopro". Refuses while a dialog is open (it would take the
# menu or the key) and confirms the save by the .mpr's modified time moving; tries twice, then reports.
# Exit 0 saved, 2 not confirmed (nothing was unsaved, or the save didn't go through), 1 not attempted or refused. A session
# with no desktop (desktop-state.ps1) is a 1 that starts "NOT SAVED: DISCONNECTED" (or LOCKED, when the menu route failed and
# only the key was left), and isn't recorded as an attempt, so the after-write note goes on naming those writes.
# A Windows question that keeps the front (BLOCKED-BY-PROMPT, windows-prompt-core.ps1) is treated as LOCKED is.
# Locked with Save All greyed out is a 2: Save All has nothing it can save. A plain save can't tell which document Studio Pro may
# still count as unsaved, says so, and gives the -ForCommit command, which can (SPB-315).
# -StateDir (the workspace's .claude/state): records the attempt in save-attempt.json, saved or not (nothingToSave: Save All
# was greyed out, which lib/error-check.mjs takes as everything being on disk on 11.12.2), so the after-write
# note stops repeating for the writes it covered; an unconfirmed save is reported, never handed to Josh.
# Usage: powershell -NoProfile -File save-app.ps1 -Mpr <full path to the .mpr> [-StateDir <workspace>/.claude/state] [-ForCommit [-Seconds 100]]
param([Parameter(Mandatory = $true)][string]$Mpr, [string]$StateDir, [switch]$ForCommit, [ValidateRange(80, 900)][int]$Seconds = 100)
$start = Get-Date
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'ui.ps1')
. (Join-Path $PSScriptRoot 'close-save.ps1')   # the list of its windows only
try {   # ui.ps1 took the input lock as it loaded; the finally at the end releases it
Add-Type -AssemblyName System.Windows.Forms
$p = Get-MprStudioPro $Mpr
# not "carry on": nothing was confirmed on disk, so whatever was unsaved is still only in Studio Pro's memory
function Stop-NoDesktop([string]$why) {
  [Console]::Error.WriteLine("NOT SAVED: $why. Until it is saved, any unsaved change is only in Studio Pro's memory: don't close Studio Pro or restart the machine, and don't build on files on disk as if they were current. Tell Josh"); exit 1
}
try { Assert-DesktopConnected $p } catch { Stop-NoDesktop $_.Exception.Message }
# SPB-306: open before this save, so it may hold what a person is typing: named and left, never closed here
if (@(Get-CloseWindows $p.Id | Where-Object { $_.Title -eq 'Crash Report' }).Count) { "Studio Pro's Crash Report box is open and was left as it is, since someone may be filling it in: once it isn't needed, close it there with the X in its corner, then save again" }
$before = (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc
$attempt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$saved = $pressed = $false; $menuFailed = $null; $route = $null; $nothingToSave = $false
function Save-Attempt([bool]$nothing) { if ($StateDir) { try { @{ at = $attempt; saved = $saved; nothingToSave = $nothing } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $StateDir 'save-attempt.json') -Encoding utf8 } catch {} } }
# Studio Pro adds the ignore lines it misses to the app's .gitignore as its Commit window opens. This commit is cancelled, so they
# are cut off again: only when the file is what it was plus nothing but such lines, and only when it ignored the app's lock and
# backup files before (else leaving them out would make those two part of the ticket). Seen on 11.12.2 to 11.18.0, and in the
# history of three apps; any other line leaves the file alone, and gate-result.mjs then names it.
$ignore = Join-Path (Split-Path -Parent $Mpr) '.gitignore'; $app = Split-Path -Leaf $Mpr
$theirs = "/$app.bak", "/$app.lock", '/maia/attachments/', '/*.launch', '/.classpath', '/.project', '/.svn/', '.DS_Store', '/modeler-merge-marker',
  '/project-settings.user.json', '/deployment/', '/packages/', '/releases/', '/.mendix-cache/', '/nativemobile/builds/', '/vendorlib/temp/', '/mprcontents/mprjournal*',
  '/javasource/*/proxies/', '/javasource/system/', 'modules/javasource/*/proxies/*', 'modules/javasource/system/*', '/**/node_modules/', '!/javascriptsource/**/node_modules/',
  'theme-cache/web/theme.compiled.css', 'theme-cache/web/theme.compiled.css.map'
function Undo-IgnoreLines([byte[]]$was) {
  $s = $null
  try {
    $s = New-Object IO.FileStream($ignore, 'Open', 'ReadWrite', 'Read'); if ($s.Length -le $was.Length) { return }
    $now = New-Object byte[] $s.Length; $at = 0; while ($at -lt $now.Length -and ($n = $s.Read($now, $at, $now.Length - $at))) { $at += $n }
    for ($i = 0; $i -lt $was.Length; $i++) { if ($now[$i] -ne $was[$i]) { return } }
    $utf8 = [Text.Encoding]::UTF8; $old = @($utf8.GetString($was) -split '\r?\n'); $added = $utf8.GetString($now, $was.Length, $now.Length - $was.Length)
    foreach ($x in 'lock', 'bak') { if (-not @($old | Where-Object { $_.Trim() -in "*.mpr.$x", "/*.mpr.$x", "$app.$x", "/$app.$x" }).Count) { return } }
    if ($old[-1] -and $added -notmatch '^\r?\n') { return }   # it went on in the last line
    $lines = @($added -split '\r?\n' | Where-Object { $_ }); if (-not $lines.Count -or @($lines | Where-Object { $_ -notin $theirs }).Count) { return }
    $s.SetLength($was.Length)
  } catch {} finally { if ($s) { $s.Dispose() } }   # read-only, hidden or held open: left as it is
}
if ($ForCommit) {
  $wasIgnore = $null; try { $wasIgnore = [IO.File]::ReadAllBytes($ignore) } catch {}   # not $x = try: that makes an empty file $null
  $UiaHungWaitSec = 10   # a search waits this long at most for a Studio Pro that isn't responding, not 300 s
  $open = @(Get-Dialogs $p | ForEach-Object { (Read-Uia $_ Name) })
  if ($open.Count) { throw "Studio Pro has a dialog open ($($open -join ', ')); close it, then save again" }
  try {
    try {
      Invoke-Menu $p 'File' 'Save All*'; $pressed = $true; $until = (Get-Date).AddSeconds(10)
      do { Start-Sleep -Milliseconds 500; $saved = (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc -gt $before } until ($saved -or (Get-Date) -gt $until)
      if (-not $saved) { $menuFailed = "it was pressed, but the app's .mpr didn't change within 10 s" }
    } catch { if (Test-NoDesktop $_) { throw }; $menuFailed = $_.Exception.Message }
    try { $asked = Save-ByCommitQuestion $p $Mpr $start.AddSeconds($Seconds) } finally { if ($null -ne $wasIgnore) { Undo-IgnoreLines $wasIgnore } }
    # a Save All that took longer than its 10 s
    if ($pressed -and -not $saved -and $asked.State -eq 'clean' -and (Get-Item -LiteralPath $Mpr).LastWriteTimeUtc -gt $before) { $saved = $true; $menuFailed = $null }
  } catch { if (Test-NoDesktop $_) { Stop-NoDesktop $_.Exception.Message }; throw }
  # greyed out, Save All had nothing it could save. Any other failure leaves open what it would have saved, whatever a commit asks
  $greyed = $menuFailed -like '* is disabled'; $failed = if ($menuFailed -and -not $greyed) { "File > Save All didn't save: $menuFailed" }
  $by = @(if ($saved) { 'File > Save All' }; if ($asked.State -eq 'saved') { $saved = $true; "Studio Pro's own question before a commit (Save and continue), which named $($asked.Docs)" }) -join ', then '
  Save-Attempt ($asked.State -eq 'clean' -and $greyed)
  $what = if ($asked.State -eq 'unknown') { "$(if ($by) { "saved by $by, but " })whether a commit still asks about unsaved documents couldn't be found out: $($asked.Why)" }
          elseif ($by) { "saved: $Mpr (studiopro pid $($p.Id)) by $by$(if ($asked.State -eq 'clean') { '; a commit asks about no document' })" }
          elseif ($failed) { "a commit asks about no document" }
          else { "nothing is unsaved: a commit asks about no document (it was cancelled), and File > Save All is greyed out, so it has nothing to save in $Mpr" }
  if ($asked.Note -and $asked.State -ne 'unknown') { $what = "$what. $($asked.Note)" }
  if ($failed) { $what = "$failed. $($what.Substring(0, 1).ToUpper())$($what.Substring(1))" }
  if ($asked.State -ne 'unknown' -and -not $asked.Left -and -not $failed) { $what; exit 0 }
  "not confirmed: $what$(if ($asked.Left) { ". LOOK AT STUDIO PRO: $($asked.Left); $(if ($asked.Left -like 'Studio Pro is *ing something*') { 'let it finish' } else { 'close it with Cancel, never Commit' })" })"; exit 2
}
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
$greyed = $menuFailed -like '* is disabled'
Save-Attempt (-not $saved -and $greyed)
# SPB-315: only the commit's own question names it, and a plain save doesn't raise that
$onDisk = "A change made through the connection or the model service is on disk already, but Studio Pro may still count an open document as unsaved and ask about it before a commit. Which one can't be told from here; this names it and clears it: powershell -NoProfile -File `"$PSCommandPath`" -Mpr `"$Mpr`" -ForCommit"
if ($saved) { "saved: $Mpr (studiopro pid $($p.Id)) at $($now.ToLocalTime().ToString('HH:mm:ss')) by $route" }
elseif ($nothingToSave) { "not confirmed: $Mpr wasn't saved because File > Save All is greyed out: it has nothing it can save ($noKey, so Ctrl+S wasn't tried as well). $onDisk. Name it in your report as not confirmed and carry on; don't ask Josh to save"; exit 2 }
else { "not confirmed: $Mpr didn't change after two saves by $route ($(if ($greyed) { "Save All has nothing it can save. $onDisk" } else { "nothing was unsaved, or the save didn't go through" })). Name it in your report as not confirmed and carry on; don't ask Josh to save"; exit 2 }   # exit runs the finally
} finally { Exit-UiInputLock }   # release the input lock however the script ends
