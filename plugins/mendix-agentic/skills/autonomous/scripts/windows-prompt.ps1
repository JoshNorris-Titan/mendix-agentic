# Windows' firewall question ("Do you want to allow public and private networks to access this app?") keeps the front, so
# the suite can't drive Studio Pro while it is open (SPB-273). What is known about it: windows-prompt-core.ps1. This
# looks, lists and sets up; allow-windows-prompt.ps1 presses Allow.
#   -Action check    "clear", or the BLOCKED-BY-PROMPT line and exit 1; then a note naming installed Java or Node programs
#                    Windows would still ask about. Presses and changes nothing.
#   -Action rules    lists every installed Java and Node program and what Windows does about it, and the command that stops
#                    the question for those it would ask about. Changes nothing.
#   -Action set-up -Programs '<path>;<path>'   makes an inbound Allow rule (private and domain networks) for each named
#                    program. Run it only after Josh approved that exact list; needs an administrator PowerShell. A program
#                    that is already blocked is left as it is: Windows doesn't ask about it.
# Exit 0 done or clear; 1 a question is open (check), or refused or failed (one line says which).
param([Parameter(Mandatory)][ValidateSet('check', 'rules', 'set-up')][string]$Action, [string]$Programs = '')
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

if ($Action -eq 'rules') {
  $rules = @(Get-ProgramRules); $list = @(Get-AppPrograms); $ask = @(); $nets = @(Get-ActiveProfiles)
  # by private networks, which is what set-up covers
  foreach ($p in $list) { $s = Get-ProgramState $p $rules; if ($s -eq 'asks') { $ask += $p }; '{0,-8} {1}' -f $s, $p }
  if (-not $list.Count) { 'no Java or Node is installed under Program Files' }
  if ($nets -contains 'Public') { "note: this machine is on a network set as public; these rules cover private and domain networks, so Windows can still ask there" }
  if ($ask.Count) { "To stop the question for the $($ask.Count) marked asks, once Josh approves this exact list, in an administrator PowerShell:"; Get-SetUpCommand $ask }
  else { 'Windows has no question left to ask about these programs on private networks' }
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
