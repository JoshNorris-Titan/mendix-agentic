# Is Studio Pro asking about unsaved documents ("The following documents contain unsaved changes. Do you want to save these
# changes and continue?") instead of running the app? It does when a document open in a tab was changed and not saved, by
# a person or through the suite's model service, and starts nothing until it is answered (seen on 11.17.0). Answered Save
# and continue: a run needs them saved, and for a change made through the model service File > Save All stays greyed out
# (save-app.ps1 -ForCommit clears that by a commit's question, SPB-301; here the run's own is there to answer).
# A commit and a pull ask the same question, and Save and continue would send those on. So it is called twice: with -Look
# before the run is asked for, which presses nothing and names any question already open; and without it after, only when
# that look was made and clear. Before a commit the question is answered Cancel (ui.ps1 Get-QuestionRefusal). Any other
# Question is named and left. Called by app-run.mjs and run-app.ps1; -Utf8 is for a caller that reads UTF-8 (Node).
# Prints "SAVED: ..." (answered, the run goes on), "GONE: ..." (it closed, but not by this script as far as it knows), "ASKED: ..."
# (it is still open, and the run waits for a person), or nothing (no question). Exit 0 looked, 1 couldn't look.
# -Refuse commit|push: for a commit or push over the connection that got no answer (lib/vc-connection.mjs, SPB-301): the same
# question is answered Cancel, and "UNSAVED: ..." printed (ui.ps1 Get-QuestionRefusal).
# Usage: powershell -NoProfile -File run-question.ps1 -Mpr <full path to the .mpr> [-Look | -Refuse commit|push] [-Utf8]
param([Parameter(Mandatory = $true)][string]$Mpr, [switch]$Look, [ValidateSet('commit', 'push')][string]$Refuse, [switch]$Utf8)
$ErrorActionPreference = 'Stop'
if ($Utf8) { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false }
. (Join-Path $PSScriptRoot 'ui.ps1')
try {   # ui.ps1 took the input lock as it loaded, or refused; the finally at the end releases it
$UiaHungWaitSec = 75   # a search waits this long at most for a Studio Pro that isn't responding, not 300 s: its callers wait on it
function Get-RunQuestion($p) { Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Question' } | Select-Object -First 1 }
# its words, read again once when they come back empty (a window that is just opening)
function Get-RunQuestionText($q) {
  $m = "$(Get-Message $q)"
  if (-not $m.Trim()) { Start-Sleep -Seconds 1; $m = try { "$(Get-Message $q)" } catch { '' } }
  $m
}
function Answer-RunQuestion($p, [bool]$look = $false) {
  $q = Get-RunQuestion $p
  if (-not $q) { return }
  $raw = Get-RunQuestionText $q
  if (-not $raw.Trim() -and -not (Get-RunQuestion $p)) { return }   # it closed while it was read
  $m = ($raw -replace '_?Do not ask me again', ' ' -replace '\s+', ' ').Trim()
  if ($look) { return "ASKED: Studio Pro already asks a question, from another step (a commit, a pull, a document being closed): '$m'. Nothing was pressed and the app wasn't started: answer it in Studio Pro first" }
  if ($m -notlike '*contain unsaved changes*') { return "ASKED: Studio Pro asks a question instead of running the app: '$m'. It is still open in Studio Pro: answer it there first" }
  # the documents, one a line after the question, without the words of the tick box and the buttons
  $docs = if ($raw -match '(?s)continue\?(.*)$') { @($Matches[1] -replace '_?(Do not ask me again|Save and continue|Cancel)\b', ' ' -split '[\r\n]+' | ForEach-Object { ($_ -replace '\s+', ' ').Trim() } | Where-Object { $_ }) -join ', ' }
  if (-not $docs) { $docs = 'documents it didn''t name' }
  $why = try { Press (Find-Button $q 'Save and continue') 'the question''s Save and continue'; '' } catch { $_.Exception.Message }
  $until = (Get-Date).AddSeconds(15)
  while (($open = try { [bool](Get-RunQuestion $p) } catch { $true }) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 500 }
  if ($open) { return "ASKED: Studio Pro asks to save $docs before it runs the app, and its question is still open$(if ($why) { " (it couldn't be answered: $why)" } else { ' 15 s after Save and continue was pressed' }): press Save and continue there" }
  if ($why) { return "GONE: Studio Pro asked to save $docs before it ran the app. The question closed, but pressing Save and continue failed here ($why), so whether they were saved is unknown" }
  "SAVED: Studio Pro asked to save $docs before it ran the app; answered Save and continue"
}
$sp = Get-MprStudioPro $Mpr
$said = if ($Refuse) { if ($q = Get-RunQuestion $sp) { Get-QuestionRefusal $sp $q $Refuse } } else { Answer-RunQuestion $sp ([bool]$Look) }
if ($said) { [Console]::Out.WriteLine(($said -replace '\s+', ' ')) }
} catch { [Console]::Out.WriteLine("couldn't look for a question in Studio Pro: $("$($_.Exception.Message)" -replace '\s+', ' ')"); exit 1
} finally { Exit-UiInputLock }   # release the input lock however the script ends
