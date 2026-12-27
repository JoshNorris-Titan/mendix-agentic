param([Parameter(Mandatory)][string]$Mpr)
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+\\Throwaway\.mpr$') { throw "not a test app: $Mpr" }
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\spb-308-version-questions\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try { $p = Get-MprStudioPro $Mpr; foreach ($d in Get-Dialogs $p) { if ((Read-Uia $d Name) -eq 'Module settings') { Press (Find-In $d 'Cancel' $CT::Button); 'cancelled' } } } finally { Exit-UiInputLock }
