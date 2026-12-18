# Commits and pushes through Studio Pro's own Version Control > Commit, so the commit carries Studio Pro's metadata note
# like a developer's. Called by commit.mjs --via studio-pro after its checks; not meant to be run on its own.
# Studio Pro must be open on the branch to commit to. Fails on any error box, or when the window doesn't close.
# Usage: powershell -File sp-commit.ps1 [-App <app>] -Message "<message>"
param([string]$App, [Parameter(Mandatory)][string]$Message)
. (Join-Path $PSScriptRoot 'ui.ps1')
try {   # the whole script holds the input lock; the finally at the end releases it
$p = Get-AppStudioPro $App
# written straight to the error stream: PowerShell wraps a thrown message across lines and the caller reads the first
try { Assert-DesktopConnected $p } catch { [Console]::Error.WriteLine("FAILED: $($_.Exception.Message)"); exit 1 }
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
$dlg = Wait-Dialog $p { (Read-Uia $_ Name) -in 'Commit', 'Error', 'Sign In', 'Warning' } 90
if (-not $dlg) { throw 'No Commit window within 90 s' }
Stop-OnSignIn
$dlgName = Read-Uia $dlg Name 'the commit dialog''s name'
if ($dlgName -eq 'Error') { throw "Studio Pro: $(Get-Message $dlg)" }
if ($dlgName -eq 'Warning') { throw (Get-CommitWarningRefusal $p $dlg) }
$changes = (Find-Uia $dlg $Desc $Any "the Commit window's change counts" { (Read-Uia $_ Name) -match '^Changes (in model|on disk) \(\d+\)$' } | ForEach-Object { Read-Uia $_ Name }) -join ', '
"commit window: $changes"
Set-Text (Find-In $dlg 'Message' $CT::Edit) $Message
Press (Find-In $dlg 'CommitandPush' $CT::Button)
# done when the Commit window is gone and no error box came up
$until = (Get-Date).AddMinutes(3)
do {
  Start-Sleep -Seconds 2
  $err = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Error' } | Select-Object -First 1
  if ($err) { throw "Studio Pro: $(Get-Message $err)" }
  $warn = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Warning' } | Select-Object -First 1
  if ($warn) { throw (Get-CommitWarningRefusal $p $warn) }
  Stop-OnSignIn -Started
  $open = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -in 'Commit', 'Committing', 'Pushing' }
} until (-not $open -or (Get-Date) -gt $until)
if ($open) { throw "Studio Pro's commit didn't finish within 3 minutes ($(@($open | ForEach-Object { Read-Uia $_ Name }) -join ', ') still open)" }
'committed and pushed through Studio Pro'
} finally { Exit-UiInputLock }   # release the input lock however the script ends
