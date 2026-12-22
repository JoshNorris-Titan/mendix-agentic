# Windows' firewall question ("Do you want to allow public and private networks to access this app?") keeps the front, so
# the suite can't drive Studio Pro while it is open (SPB-273). What is known about it: windows-prompt-core.ps1.
#   -Action check    "clear", or the BLOCKED-BY-PROMPT line and exit 1; then a note naming installed Java or Node programs
#                    Windows would still ask about. Presses and changes nothing.
#   -Action allow    presses Allow on the question on show, only when it is for a java, javaw or node under Program Files
#                    (Josh's decision, SPB-273), and proves it: the question is gone and the program's rules say Allow.
#                    Anything else is refused and left for Josh. One question a call.
#   -Action rules    lists every installed Java and Node program and what Windows does about it, and the command that stops
#                    the question for those it would ask about. Changes nothing.
#   -Action set-up -Programs '<path>;<path>'   makes an inbound Allow rule (private and domain networks) for each named
#                    program. Run it only after Josh approved that exact list; needs an administrator PowerShell. A program
#                    that is already blocked is left as it is: Windows doesn't ask about it.
# Exit 0 done or clear; 1 a question is open, refused or failed (one line says which).
param([Parameter(Mandatory)][ValidateSet('check', 'allow', 'rules', 'set-up')][string]$Action, [string]$Programs = '')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'windows-prompt-core.ps1')
function Fail([string]$msg) { [Console]::Out.WriteLine("FAILED: $msg"); exit 1 }
function Get-SetUpCommand($list) { "powershell -NoProfile -File `"$script:PromptCommand`" -Action set-up -Programs '$($list -join ';')'" }

if ($Action -eq 'check') {
  $q = Get-WindowsPrompt
  if ($q) { Get-PromptLine $q } else { 'clear: no Windows question is open' }
  try {
    $ask = @(Get-ProgramsThatAsk)
    if ($ask.Count) { "note: Windows will ask about $($ask.Count) installed Java or Node program(s) the first time each listens for connections: $($ask -join '; '). To stop that, show Josh the list from -Action rules" }
  } catch { "note: the firewall's rules couldn't be read: $($_.Exception.Message)" }
  exit [int][bool]$q
}

if ($Action -eq 'allow') {
  . (Join-Path $PSScriptRoot 'input-lock.ps1')
  try { Assert-UiInputLock } catch { Fail $_.Exception.Message }
  try {
    [WinPrompt]::SetProcessDPIAware() | Out-Null   # physical pixels, before the window's place is read
    $q = Get-WindowsPrompt
    if (-not $q) { 'clear: no Windows question is open'; exit 0 }
    if (-not (Test-PromptAllowed $q.Program)) { Fail (Get-PromptLine $q (Save-PromptShot)) }
    # Allow is the left of the two buttons along the bottom (seen at 100%: 41 px above the edge, 27% across)
    $x = [int]($q.Left + ($q.Right - $q.Left) * 0.27); $y = [int]($q.Bottom - 41 * $q.Dpi / 96)
    # the same question must still be the one on show, and be what a click there would reach
    $now = [WinPrompt]::Find()
    if (-not $now -or $now[0] -ne $q.Handle -or [WinPrompt]::RootAt($x, $y) -ne $q.Handle) { Fail 'the question changed or something is over it; nothing was pressed. Run this again' }
    [WinPrompt]::Click($x, $y)
    $until = (Get-Date).AddSeconds(8)
    do { Start-Sleep -Milliseconds 300; $now = [WinPrompt]::Find(); $gone = -not $now -or $now[0] -ne $q.Handle } until ($gone -or (Get-Date) -gt $until)
    if (-not $gone) { Fail "pressed where Allow should be, but the question is still open. Don't press again: Josh has to answer it. Screenshot: $(Save-PromptShot)" }
    do { $state = Get-ProgramState $q.Program @(Get-ProgramRules); if ($state -eq 'allowed') { break }; Start-Sleep -Milliseconds 300 } until ((Get-Date) -gt $until)
    if ($state -ne 'allowed') { Fail "the question about $($q.Program) closed, but Windows' rule for it says '$state', not allowed. Tell Josh" }
    "allowed: $($q.Program) (inbound, the networks Windows offered). The question is closed$(if ($now) { '; another one is open now, run -Action check' })"
    exit 0
  } finally { Exit-UiInputLock }
}

if ($Action -eq 'rules') {
  $rules = @(Get-ProgramRules); $list = @(Get-AppPrograms); $ask = @()
  foreach ($p in $list) { $s = Get-ProgramState $p $rules; if ($s -eq 'asks') { $ask += $p }; '{0,-8} {1}' -f $s, $p }
  if (-not $list.Count) { 'no Java or Node is installed under Program Files' }
  if (@(Get-NetConnectionProfile -ErrorAction SilentlyContinue | Where-Object { "$($_.NetworkCategory)" -eq 'Public' }).Count) { "note: this machine is on a network set as public; these rules cover private and domain networks, so Windows can still ask there" }
  if ($ask.Count) { "To stop the question for the $($ask.Count) marked asks, once Josh approves this exact list, in an administrator PowerShell:"; Get-SetUpCommand $ask }
  else { 'Windows has no question left to ask about these programs' }
  exit 0
}

# set-up
$want = @($Programs -split ';' | ForEach-Object { $_.Trim() } | Where-Object { $_ } | Sort-Object -Unique)
if (-not $want.Count) { Fail 'name the programs Josh approved: -Programs ''<path>;<path>'' (from -Action rules)' }
$known = @(Get-AppPrograms)
foreach ($p in $want) { if ($p -notin $known) { Fail "$p isn't one of the installed Java or Node programs -Action rules lists; nothing was changed" } }
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Fail 'this needs an administrator PowerShell; nothing was changed' }
$rules = @(Get-ProgramRules); $bad = @()
foreach ($p in $want) {
  $s = Get-ProgramState $p $rules
  if ($s -ne 'asks') { "unchanged ($s): $p"; continue }
  try {
    New-NetFirewallRule -Name "mendix-agentic $p" -DisplayName "mendix-agentic: $(Split-Path -Leaf $p)" -Description 'Lets the apps Studio Pro runs start without a firewall question (SPB-273)' `
      -Direction Inbound -Action Allow -Profile Private, Domain -Program $p | Out-Null
  } catch { $bad += "$p ($($_.Exception.Message))"; continue }
  if ((Get-ProgramState $p @(Get-ProgramRules)) -eq 'allowed') { "allowed: $p" } else { $bad += "$p (the rule was made, but doesn't read back as allowed)" }
}
if ($bad.Count) { Fail "not set up: $($bad -join '; ')" }
exit 0
