# Presses Close on a test app's "Compilation of Java actions failed" warning, nothing else.
param([Parameter(Mandatory)][string]$Mpr)
$ErrorActionPreference = 'Stop'
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+\\Throwaway\.mpr$') { 'REFUSED'; exit 2 }
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a3d62cac43ed38b69\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try {
  $p = Get-MprStudioPro $Mpr
  $w = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Warning' } | Select-Object -First 1
  if (-not $w) { 'no warning is open'; exit 0 }
  $text = Get-Message $w; if ($text -notlike '*Compilation of Java actions failed*') { "NOT answered: $text"; exit 1 }
  Press (Find-Button $w 'Close') 'Close'; Start-Sleep -Seconds 5; "closed: $text"; "still open: $((Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name }) -join ', ')"
} finally { Exit-UiInputLock }
