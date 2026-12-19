# Looks for Studio Pro's version-control sign-in box (its "Sign In" window, "Please enter the username and password for
# the version control server") in the Studio Pro that has the .mpr open, for lib/sign-in-box.mjs (SPB-074).
# READ-ONLY: it reads window names and texts through UI Automation and nothing else. It never clicks, types, focuses,
# moves, closes or brings anything forward, so it needs no input lock and can run while another agent drives the
# machine. Only a person answers the box.
# Prints one JSON line and exits 0 when it could look:
#   { "ok": true, "pid": <studiopro pid>, "signIn": true|false, "match": "name"|"text"|null, "windows": [<names>] }
# and { "ok": false, "error": "<why>" } (exit 0 too) when it couldn't (Studio Pro not open on the .mpr, UI Automation
# failed, Studio Pro not responding). -Tree adds "tree": the sign-in box's elements (type, name, automation id), for
# evidence.
# Studio Pro not responding (SPB-224): against a window whose UI thread is blocked, UI Automation gives EMPTY answers
# rather than an error (SPB-118's review probe: "signIn": false and no windows after 46 s, with the box showing). So
# before and after the look it asks Windows (user32 IsHungAppWindow: no UI Automation, no message sent to the window)
# whether any of Studio Pro's visible windows is not responding, and answers ok:false if one is. Windows counts a
# window as not responding once its thread has not taken messages for 5 s, so a block that ends within the look and
# either starts inside it or started less than about 5 s before it can still read as no box, if UI Automation gave an
# empty answer meanwhile (a gap of a few seconds, not closed; the managed client usually waits out such a short block
# and answers right). A Studio Pro that exits during the look is ok:false too, never "absent".
# Usage: powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File sign-in-box.ps1 -Mpr <full .mpr path> [-Tree]
# -ProcessName: the program that must hold the lock, Studio Pro; only the tests change it, for a stand-in window.
param([Parameter(Mandatory = $true)][string]$Mpr, [switch]$Tree, [string]$ProcessName = 'studiopro')
$ErrorActionPreference = 'Stop'
function Out-Result($o) { $o | ConvertTo-Json -Compress -Depth 5; exit 0 }
try {
  # the bounded UI Automation helpers (Find-Uia, Read-Uia; SPB-118). uia.ps1 defines functions only: no input lock, no
  # pattern, nothing driven. One try a search: sign-in-box.mjs gives the whole look 30 s, less than one timed-out search.
  . (Join-Path $PSScriptRoot '..\skills\autonomous\scripts\uia.ps1')
  # a search that finds Studio Pro not responding gives up at once (SPB-228): Find-Uia would otherwise wait up to 300 s
  # for it, past the 30 s sign-in-box.mjs gives the look; a give-up is reported below as not responding, as here
  $UiaHungWaitSec = 0
  $id = try { (Get-Content -LiteralPath "$Mpr.lock" -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
  $p = if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq $ProcessName } }
  if (-not $p) { Out-Result ([ordered]@{ ok = $false; error = "Studio Pro isn't open on $Mpr (no running $ProcessName in its lock file)" }) }
  # Windows' own "not responding" for the process's visible top-level windows (SPB-224): read from the window list,
  # never through the window itself (uia.ps1's UiaHung, which Find-Uia also checks before and after each search, SPB-228)
  function Assert-Responding($when) {
    $n = [UiaHung]::Count($p.Id)
    if ($n) { Out-Result ([ordered]@{ ok = $false; hung = $true; error = "Studio Pro (pid $($p.Id)) isn't responding $when ($n of its windows not responding in Windows): it may be busy, so UI Automation can't tell whether the sign-in box is showing" }) }
  }
  Assert-Responding 'before the look'
  # Studio Pro's dialogs: its other top-level windows, and the windows inside its main one (as ui.ps1's Get-Dialogs)
  $wins = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" { (Read-Uia $_ NativeWindowHandle) -ne [int]$p.MainWindowHandle } -tries 1)
  $main = $null
  if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
    $main = $AE::FromHandle($p.MainWindowHandle)
    $wins += @(Find-Uia $main $Kids (Cond $AE::ControlTypeProperty $CT::Window) "the dialogs in Studio Pro's main window" -tries 1)
  }
  $wins = @($wins | Where-Object { (Read-Uia $_ Name) -ne 'Notification Stack' })
  # and the windows inside those (SPB-242: on 11.12.2 the box opened inside the Rebase window); a dialog that closed
  # since it was listed is skipped
  $wins += @(foreach ($w in @($wins)) {
    try { Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::Window) "the windows inside a Studio Pro dialog" { ($n = Read-Uia $_ Name) -and $n -ne 'Notification Stack' } -tries 1 }
    catch { if (-not (Test-UiaGone $_)) { throw } }
  })
  $box = $null; $match = $null
  # by its title, the main window too: Windows may call an unowned box the process's main window
  $titled = @($wins) + @(if ($main) { $main })
  foreach ($w in $titled) {
    if ((Read-Uia $w Name) -eq 'Sign In') { $box = $w; $match = 'name'; break }
  }
  if (-not $box) {
    # a box with another title but Studio Pro's own words (seen on 11.15, SPB-069); dialogs only, never the main window
    foreach ($w in $wins) {
      $t = @(Find-Uia $w $Desc $Any "the texts of Studio Pro's windows" { (Read-Uia $_ Name) -like '*username and password*version control*' } -tries 1)
      if ($t.Count) { $box = $w; $match = 'text'; break }
    }
  }
  # a look made while it was blocked comes back empty, not failed: ask again now
  Assert-Responding 'after the look'
  # gone meanwhile: its windows went with it, so the look found none (SPB-224 review)
  $p.Refresh(); if ($p.HasExited) { Out-Result ([ordered]@{ ok = $false; error = "Studio Pro (pid $($p.Id)) exited during the look" }) }
  $out = [ordered]@{ ok = $true; pid = $p.Id; signIn = [bool]$box; match = $match; windows = @($wins | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ }) }
  if ($Tree -and $box) {
    $out.tree = @(@($box) + @(Find-Uia $box $Desc $Any 'the sign-in box''s elements' -tries 1) | ForEach-Object {
      $t = Read-Uia $_ ControlType
      [ordered]@{ type = $(if ($t) { $t.ProgrammaticName }); name = (Read-Uia $_ Name); id = (Read-Uia $_ AutomationId) } })
  }
  Out-Result $out
} catch {
  # Find-Uia found Studio Pro not responding during the look (SPB-228): the same answer as Assert-Responding's
  $g = if (Get-Command Test-UiaGaveUp -ErrorAction SilentlyContinue) { Test-UiaGaveUp $_ }
  if ($g -and $g.Hung) { Out-Result ([ordered]@{ ok = $false; hung = $true; error = "Studio Pro (pid $($p.Id)) isn't responding during the look (Windows said so while it was being searched): it may be busy, so UI Automation can't tell whether the sign-in box is showing" }) }
  Out-Result ([ordered]@{ ok = $false; error = "UI Automation failed: $($_.Exception.Message)" })
}
