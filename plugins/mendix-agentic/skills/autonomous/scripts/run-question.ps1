# After a run was asked for and no build began: is Studio Pro asking about unsaved documents ("The following documents
# contain unsaved changes. Do you want to save these changes and continue?")? It does when a document open in a tab was
# changed and not saved, by a person or by the suite's model service, and starts nothing until it is answered (seen on
# 11.17.0). Answered Cancel, as before a commit (ui.ps1 Get-QuestionRefusal), and what to do is printed. Any other Question is named and
# left. Without one it prints nothing and presses nothing. Called by app-run.mjs and run-app.ps1.
# Exit 0 looked (printed or not), 1 couldn't look.
# Usage: powershell -NoProfile -File run-question.ps1 -Mpr <full path to the .mpr>
param([Parameter(Mandatory = $true)][string]$Mpr)
$ErrorActionPreference = 'Stop'
try {
  . (Join-Path $PSScriptRoot 'ui.ps1')   # takes the input lock, or refuses while another agent holds it
  $p = Get-MprStudioPro $Mpr
  $q = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Question' } | Select-Object -First 1
  if ($q) {
    $said = Get-QuestionRefusal $p $q 'run'
    if ($said -like 'UNSAVED:*') { $said += ". Save the app (`"$(Join-Path $PSScriptRoot 'save-app.ps1')`" -Mpr `"$Mpr`"), then start it again" }
    [Console]::Out.WriteLine($said)
  }
} catch { [Console]::Out.WriteLine("couldn't look for a question in Studio Pro: $("$($_.Exception.Message)" -replace '\s+', ' ')"); exit 1 }
finally { if (Get-Command Exit-UiInputLock -ErrorAction SilentlyContinue) { Exit-UiInputLock } }
exit 0
