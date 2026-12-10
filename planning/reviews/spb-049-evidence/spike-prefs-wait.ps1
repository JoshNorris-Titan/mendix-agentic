# SPB-049 guard proof: open Preferences in B, wait until the watched file says the other launch wrote its port, press OK.
param([string]$Mpr, [string]$Watch, [string]$Pattern = 'port: \{')
$suite = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a4df77283c50ba0cd\plugins\mendix-agentic\skills'
. "$suite\autonomous\scripts\ui.ps1"
try {
  $p = Get-MprStudioPro $Mpr
  Invoke-Menu $p 'Edit' '*Preferences*'
  $d = Wait-Dialog $p { $_.Current.Name -like '*Preferences*' } 30
  if (-not $d) { throw "Preferences didn't open" }
  "$([DateTime]::UtcNow.ToString('HH:mm:ss.fff')) Preferences open in pid $($p.Id); waiting for the other launch's port write"
  $until = (Get-Date).AddMinutes(5)
  do { Start-Sleep -Milliseconds 200; $t = Get-Content $Watch -Raw -ErrorAction SilentlyContinue } until ($t -match $Pattern -or (Get-Date) -gt $until)
  Start-Sleep -Seconds 2
  Press (Find-In $d 'OK' $CT::Button)
  "$([DateTime]::UtcNow.ToString('HH:mm:ss.fff')) pressed OK (nothing changed)"
} finally { Exit-UiInputLock }
