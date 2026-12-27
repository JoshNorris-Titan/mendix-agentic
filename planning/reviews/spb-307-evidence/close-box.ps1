# Presses Close on two known boxes of a version's test app (a failed Java compile, a debugger that didn't answer), nothing else.
param([Parameter(Mandatory)][string]$Mpr)
$ErrorActionPreference = 'Stop'
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+\\Throwaway\.mpr$') { 'REFUSED'; exit 2 }
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\spb-314-generated-files\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try {
  $p = Get-MprStudioPro $Mpr
  $w = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -in 'Warning', 'Error' } | Select-Object -First 1
  if (-not $w) { 'no box is open'; exit 0 }
  $text = Get-Message $w; if ($text -notlike '*Compilation of Java actions failed*' -and $text -notlike '*communicating with the debugger*') { "NOT answered: $text"; exit 1 }
  Press (Find-Button $w 'Close') 'Close'; Start-Sleep -Seconds 5; "closed: $text"; "still open: $((Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name }) -join ', ')"
} finally { Exit-UiInputLock }
