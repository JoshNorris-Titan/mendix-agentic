# Presses Allow on the Windows firewall question on show, only when it is for a java.exe, javaw.exe or node.exe under
# Program Files (Josh's decision, SPB-273), and proves it: the question is gone and the rule Windows made for it says
# Allow. Any other question is refused and left for Josh. One question a run. What is known about these questions:
# windows-prompt-core.ps1. Exit 0 allowed, or no question open; 1 refused or failed, on one line that says which.
# Usage: powershell -NoProfile -File allow-windows-prompt.ps1
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'windows-prompt-core.ps1')
. (Join-Path $PSScriptRoot 'input-lock.ps1')
function Fail([string]$msg) { [Console]::Out.WriteLine("FAILED: $msg"); exit 1 }
# the rules Windows made for its own questions about a program that now say Allow, by name
function Get-QuestionAllows([string]$program) { @(Get-ProgramRules | Where-Object { $_.Rule -match '^(TCP|UDP) Query User\{' -and $_.Program -eq $program -and $_.Action -eq 'Allow' -and $_.Active } | ForEach-Object { $_.Rule }) }
# here, not in windows-prompt-core.ps1: only this script, which holds the input lock, can press anything
function Invoke-PromptClick([int]$x, [int]$y) {
  $u = Add-Type -PassThru -Namespace PromptMouse -Name U -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
'@
  $null = $u::SetCursorPos($x, $y); Start-Sleep -Milliseconds 80
  $u::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40; $u::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
}
try { Assert-UiInputLock } catch { Fail $_.Exception.Message }
try {
$null = [WinPrompt]::SetProcessDPIAware()   # physical pixels, before the window's place is read
$q = Get-WindowsPrompt
if (-not $q) { 'clear: no Windows question is open'; exit 0 }
if (-not (Test-PromptAllowed $q.Program)) { Fail (Get-PromptLine $q (Save-PromptShot) 'Nothing was pressed') }
# Allow is the left of the two buttons along the bottom (seen at 100%: 41 px above the edge, 27% across)
$x = [int]($q.Left + ($q.Right - $q.Left) * 0.27); $y = [int]($q.Bottom - 41 * $q.Dpi / 96)
# the same question must still be the one on show, and be what a click there would reach
$now = Find-PromptWindow
if (-not $now -or $now[0] -ne $q.Handle -or (Get-WindowAt $x $y) -ne $q.Handle) { Fail 'the question changed or something is over it; nothing was pressed. Run this again' }
$before = @(Get-QuestionAllows $q.Program)
Invoke-PromptClick $x $y
$until = (Get-Date).AddSeconds(8)
do { Start-Sleep -Milliseconds 300; $now = Find-PromptWindow; $gone = -not $now -or $now[0] -ne $q.Handle } until ($gone -or (Get-Date) -gt $until)
if (-not $gone) { Fail "pressed where Allow should be, but the question is still open. Don't press again: Josh has to answer it. Screenshot: $(Save-PromptShot)" }
# Windows writes the answer into the rules it made for this question: Allow turns them to Allow, Cancel leaves them Block.
# Only those count, and only one that didn't say Allow before the press: another rule of the program's proves nothing
do { $new = @(Get-QuestionAllows $q.Program | Where-Object { $_ -notin $before }); if ($new.Count) { break }; Start-Sleep -Milliseconds 300 } until ((Get-Date) -gt $until)
if (-not $new.Count) { Fail "the question about $($q.Program) closed, but the rule Windows made for it doesn't say Allow, so it may have been answered Cancel. Tell Josh" }
"allowed: $($q.Program) (inbound, the networks Windows offered). The question is closed$(if ($now) { '; another one is open now, run windows-prompt.ps1 -Action check' })"
exit 0
} finally { Exit-UiInputLock }
