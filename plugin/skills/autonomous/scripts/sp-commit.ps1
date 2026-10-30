# Commits and pushes through Studio Pro's own Version Control > Commit, so the commit carries Studio Pro's metadata note
# like a developer's. Called by commit.mjs --via studio-pro after its checks; not meant to be run on its own.
# Studio Pro must be open on the branch to commit to. Fails on any error box, or when the window doesn't close.
# Usage: powershell -File sp-commit.ps1 [-App <app>] -Message "<message>"
param([string]$App, [Parameter(Mandatory)][string]$Message)
. (Join-Path $PSScriptRoot 'ui.ps1')
$p = Get-AppStudioPro $App
Invoke-Menu $p 'Version Control' 'Commit*'
# Commit first shows "Prepare commit" while it fetches (SPB-064), which can end in an error box instead
$dlg = Wait-Dialog $p { $_.Current.Name -in 'Commit', 'Error' } 90
if (-not $dlg) { throw 'No Commit window within 90 s' }
if ($dlg.Current.Name -eq 'Error') { throw "Studio Pro: $(Get-Message $dlg)" }
$changes = ($dlg.FindAll($Desc, $Any) | Where-Object { $_.Current.Name -match '^Changes (in model|on disk) \(\d+\)$' } | ForEach-Object { $_.Current.Name }) -join ', '
"commit window: $changes"
Set-Text (Find-In $dlg 'Message' $CT::Edit) $Message
Press (Find-In $dlg 'CommitandPush' $CT::Button)
# done when the Commit window is gone and no error box came up
$until = (Get-Date).AddMinutes(3)
do {
  Start-Sleep -Seconds 2
  $err = Get-Dialogs $p | Where-Object { $_.Current.Name -eq 'Error' } | Select-Object -First 1
  if ($err) { throw "Studio Pro: $(Get-Message $err)" }
  $open = Get-Dialogs $p | Where-Object { $_.Current.Name -in 'Commit', 'Committing', 'Pushing' }
} until (-not $open -or (Get-Date) -gt $until)
if ($open) { throw "Studio Pro's commit didn't finish within 3 minutes ($($open.Current.Name -join ', ') still open)" }
'committed and pushed through Studio Pro'
