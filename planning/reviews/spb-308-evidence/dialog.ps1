# a test app's open window: its words, then its OK or Close pressed (never a Sign In box)
param([Parameter(Mandatory)][string]$Mpr)
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+\\Throwaway\.mpr$') { throw "not a test app: $Mpr" }
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\spb-308-version-questions\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try { $p = Get-MprStudioPro $Mpr; foreach ($d in Get-Dialogs $p) { "WINDOW $(Read-Uia $d Name)"; foreach ($x in $d.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition)) { $n = Read-Uia $x Name; if ($n) { "  $n" } }
  if ((Read-Uia $d Name) -notlike '*Sign*') { foreach ($b in 'OK', 'Close') { $f = Find-In $d $b $CT::Button; if ($f) { Press $f; "pressed $b"; break } } } } } finally { Exit-UiInputLock }
