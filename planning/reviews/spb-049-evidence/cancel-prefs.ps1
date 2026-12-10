param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a4df77283c50ba0cd\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try {
  $p = Get-MprStudioPro $Mpr
  $d = Wait-Dialog $p { $_.Current.Name -like '*Preferences*' } 15
  if (-not $d) { 'no Preferences dialog'; return }
  Press (Find-In $d 'Cancel' $CT::Button)
  'pressed Cancel'
} finally { Exit-UiInputLock }
