# After a run was asked for and no build began: is Studio Pro asking about unsaved documents ("The following documents
# contain unsaved changes. Do you want to save these changes and continue?")? It does when a document open in a tab was
# changed and not saved, by a person or through the suite's model service, and starts nothing until it is answered (seen
# on 11.17.0). Answered Save and continue: a run needs them saved, and for a change made through the model service File > Save All
# stays greyed out, so save-app.ps1 can't save it (both seen there). Before a commit the same question is answered Cancel
# (ui.ps1 Get-QuestionRefusal). Any other Question is named and left. Called by app-run.mjs and run-app.ps1.
# Prints "SAVED: ..." (the run goes on), "ASKED: ..." (it can't: the question is still open), or nothing (no question).
# Exit 0 looked, 1 couldn't look.
# Usage: powershell -NoProfile -File run-question.ps1 -Mpr <full path to the .mpr>
param([Parameter(Mandatory = $true)][string]$Mpr)
$ErrorActionPreference = 'Stop'
function Get-RunQuestion($p) { Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Question' } | Select-Object -First 1 }
function Answer-RunQuestion($p) {
  $q = Get-RunQuestion $p
  if (-not $q) { return }
  $m = ("$(Get-Message $q)" -replace '_?Do not ask me again', ' ' -replace '\s+', ' ').Trim()
  if ($m -notlike '*contain unsaved changes*') { return "ASKED: Studio Pro asks a question instead of running the app: '$m'. It is still open in Studio Pro: answer it there first" }
  $why = try { Press (Find-Button $q 'Save and continue') 'the question''s Save and continue'; '' } catch { " ($($_.Exception.Message))" }
  $until = (Get-Date).AddSeconds(15)
  while (($open = try { [bool](Get-RunQuestion $p) } catch { $true }) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 500 }
  $docs = if ($m -match 'continue\?\s*(.+)$') { $Matches[1] } else { 'documents it didn''t name' }
  if ($open) { return "ASKED: Studio Pro asks to save $docs before it runs the app, and its question couldn't be answered$why. It is still open in Studio Pro: press Save and continue there" }
  "SAVED: Studio Pro asked to save $docs before it ran the app; answered Save and continue"
}
try {
  . (Join-Path $PSScriptRoot 'ui.ps1')   # takes the input lock, or refuses while another agent holds it
  $said = Answer-RunQuestion (Get-MprStudioPro $Mpr)
  if ($said) { [Console]::Out.WriteLine(($said -replace '\s+', ' ')) }
} catch { [Console]::Out.WriteLine("couldn't look for a question in Studio Pro: $("$($_.Exception.Message)" -replace '\s+', ' ')"); exit 1 }
finally { if (Get-Command Exit-UiInputLock -ErrorAction SilentlyContinue) { Exit-UiInputLock } }
exit 0
