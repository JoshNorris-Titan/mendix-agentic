# Commits and pushes through Studio Pro's own Version Control > Commit, so the commit carries Studio Pro's metadata note
# like a developer's. Called by commit.mjs --via studio-pro after its checks; not meant to be run on its own.
# Studio Pro must be open on the branch to commit to. Fails on any error box, or when the window doesn't close.
# -Unsent commits nothing: after a push over the connection that got no answer, it closes the box Studio Pro shows for a push
# that didn't go and prints what it said; without such a box it prints nothing and leaves everything as it is.
# With -Mpr it is vc.mjs's and hooks/after-vc.mjs's (SPB-305), for a workspace with no autonomous block.
# When no commit was made and none can be coming, the ignore lines Studio Pro added to .gitignore for its Commit window go again
# (ignore-lines.ps1); else they stay, and the failure says so.
# Usage: powershell -File sp-commit.ps1 [-App <app>] -Message "<message>" | [-App <app> | -Mpr <the .mpr>] -Unsent
param([string]$App, [Parameter(Mandatory, ParameterSetName = 'Commit')][string]$Message, [Parameter(Mandatory, ParameterSetName = 'Unsent')][switch]$Unsent, [Parameter(ParameterSetName = 'Unsent')][string]$Mpr)
if ([Console]::IsOutputRedirected) { try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch { } }   # read as UTF-8, so a document's name comes through whole
. (Join-Path $PSScriptRoot 'ui.ps1')
. (Join-Path $PSScriptRoot 'ignore-lines.ps1')
$ignoreBefore = $null
try {   # the whole script holds the input lock; the finally at the end releases it
$p = if ($Mpr) { Get-MprStudioPro $Mpr } else { Get-AppStudioPro $App }
# written straight to the error stream: PowerShell wraps a thrown message across lines and the caller reads the first
try { Assert-DesktopConnected $p; Assert-NoWindowsPrompt } catch { [Console]::Error.WriteLine("FAILED: $($_.Exception.Message)"); exit 1 }
# The commit is made, its push didn't go (SPB-299): 11.12.6 says so in a Warning after Commit and Push, 11.17.0 in an Error box
# for a push over the connection. The box is closed, or Studio Pro could be neither closed nor used for the push that
# commit.mjs, run again, makes. Any other box: $null, left as it is
function Get-NotSentRefusal($w) {
  $m = try { "$(Get-Message $w)" -replace '\s+', ' ' } catch { '' }
  if ($m -notlike '*changes*could not be sent to the remote repository*') { return $null }
  try { $b = Find-Button $w 'OK'; if (-not $b) { $b = Find-Button $w 'Close' }; Press $b 'the box''s button' } catch {}
  $openNow = { try { [bool](@(Get-Dialogs $p) | Where-Object { (Read-Uia $_ Name) -in 'Warning', 'Error' }) } catch { $true } }
  $until = (Get-Date).AddSeconds(15)
  while ((& $openNow) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 500 }
  $left = if (& $openNow) { '. Its box is still open in Studio Pro: close it there' } else { '' }
  "Studio Pro made the commit, but its push didn't go$left (it said: $m)"
}
if ($Unsent) {
  foreach ($d in @(Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -in 'Warning', 'Error' })) { if ($said = Get-NotSentRefusal $d) { $said } }
  exit 0
}
$ignoreBefore = try { Get-IgnoreBefore (& { . (Join-Path $PSScriptRoot 'config.ps1'); $c = Get-AutoConfig; $c.apps.$(if ($App) { $App } else { $c.app }).mpr }) } catch { $null }
try {
Invoke-Menu $p 'Version Control' 'Commit*'
# Commit first shows "Prepare commit" while it fetches, which can end in an error box instead
# or in Studio Pro asking for the version control server's username and password (11.12.2 with no saved sign-in for
# the remote, seen in testing): only a person can answer that, once, with "Keep me signed in"; cancel it and say so
function Stop-OnSignIn([switch]$Started) {
  $s = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Sign In' } | Select-Object -First 1
  if (-not $s) { return }
  # before the button: cancelled, it goes on to its Commit window (and may ask again); close them all, or Studio Pro
  # won't close later (ui.ps1 Close-AfterSignIn, shared with sp-merge.ps1: it waits until nothing more has opened,
  # SPB-150). After Commit and Push: only the box, never Studio Pro's Commit, Committing or Pushing windows mid-commit
  if ($Started) { throw (Get-SignInRefusal (Close-AfterSignIn $p -only 'Sign In') -Started) }
  $r = Close-AfterSignIn $p
  $still = if ($r.Why) { " $($r.Why): look at Studio Pro and deal with it there first." } else { '' }
  throw "Studio Pro asks to sign in to the version control server; sign in once in Studio Pro with 'Keep me signed in' (a run can't). If the commit was already made, only the push is missing: push from Studio Pro, don't commit again.$still"
}
# SPB-050: an app with errors gets a Warning first ("The project contains errors. Do you still want to commit?"), or
# after the button: answered No, never Yes, and the step fails naming why (ui.ps1 Get-CommitWarningRefusal)
# (names read with Read-Uia, SPB-095: a .Current getter that times out reads as $null in PowerShell 5.1)
$dlg = Wait-Dialog $p { (Read-Uia $_ Name) -in 'Commit', 'Error', 'Sign In', 'Warning', 'Question' } 90
if (-not $dlg) { throw 'No Commit window within 90 s' }
# From the window's arrival to the button press, every failure cancels the window first and says whether it closed,
# so it is never left open with Commit and Push waiting (SPB-200; ui.ps1 Close-CommitUnpressed): a UI Automation
# timeout reading the window too. The refusals that already dealt with their window (the Sign In box, an Error box,
# SPB-050's Warning answered No) go through as they are. The message box also when the ids are missing (11.12.6), the
# button by its id or its name, left in $script:CommitButton for the press.
function Get-CommitButton($dlg, [string]$Message) {
  $as = $null
  try {
    try { Stop-OnSignIn } catch { if (-not (Test-UiaTimeout $_)) { $as = "$($_.Exception.Message)" }; throw }
    $dlgName = Read-Uia $dlg Name 'the commit dialog''s name'
    if ($dlgName -eq 'Error') { $as = "Studio Pro: $(Get-Message $dlg)"; throw $as }
    if ($dlgName -eq 'Warning') { $as = Get-CommitWarningRefusal $p $dlg; throw $as }
    if ($dlgName -eq 'Question') { $as = "$(Get-QuestionRefusal $p $dlg). Nothing was committed: save the app (save-app.ps1 -ForCommit), then commit again"; throw $as }   # SPB-294
    $changes = (Find-Uia $dlg $Desc $Any "the Commit window's change counts" { (Read-Uia $_ Name) -match '^Changes (in model|on disk) \(\d+\)$' } | ForEach-Object { Read-Uia $_ Name }) -join ', '
    "commit window: $changes"
    Set-CommitMessage $dlg $Message
    $b = Find-In $dlg 'CommitandPush' $CT::Button; if (-not $b) { $b = Find-In $dlg 'Commit and Push' $CT::Button }
    if (-not $b) { throw 'no Commit and Push button in the Commit window' }
  } catch { if ($as) { throw $as }; throw (Close-CommitUnpressed $p $dlg "$($_.Exception.Message)") }
  $script:CommitButton = $b
}
# a press that fails (Studio Pro not answering) may still have been taken: never read as nothing done
function Press-CommitButton {
  try { Press $script:CommitButton 'Commit and Push' } catch {
    throw "pressing Commit and Push failed ($($_.Exception.Message)): the commit and push may still go through and Studio Pro's Commit window may be still open; read git log and look at Studio Pro before anything else"
  }
}
$script:CommitButton = $null
Get-CommitButton $dlg $Message
Press-CommitButton
# done when the Commit window is gone and no error box came up
$until = (Get-Date).AddMinutes(3)
do {
  Start-Sleep -Seconds 2
  $err = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Error' } | Select-Object -First 1
  if ($err) { throw "Studio Pro: $(Get-Message $err)" }
  $warn = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Warning' } | Select-Object -First 1
  if ($warn -and ($notSent = Get-NotSentRefusal $warn)) { throw $notSent }
  if ($warn) { throw (Get-CommitWarningRefusal $p $warn) }
  Stop-OnSignIn -Started
  $open = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -in 'Commit', 'Committing', 'Pushing' }
} until (-not $open -or (Get-Date) -gt $until)
if ($open) { throw "Studio Pro's commit didn't finish within 3 minutes ($(@($open | ForEach-Object { Read-Uia $_ Name }) -join ', ') still open)" }
'committed and pushed through Studio Pro'
} catch {
  $said = "$($_.Exception.Message)"
  $busy = { try { [bool](@(Get-Dialogs $p) | Where-Object { (Read-Uia $_ Name) -in 'Prepare commit', 'Commit', 'Committing', 'Pushing', 'Sign In', 'Question', 'Warning', 'Error' }) } catch { $true } }
  if (Restore-IgnoreBefore $ignoreBefore $said $busy) { if ($null -eq $ignoreBefore.Was) { throw "$said. Studio Pro made a .gitignore for its Commit window (there was none), and it was left there" }; throw "$said. Studio Pro added lines to .gitignore for its Commit window, and they were left there: it isn't certain that no commit is coming, or something else is in them" }
  throw
}
} finally { Exit-UiInputLock }   # release the input lock however the script ends
