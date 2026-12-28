# While a commit or push goes over Studio Pro's connection, cancels the version-control "Sign In" box it brings up, so the
# step isn't held until the connection gives up (30 s) (SPB-306). For lib/decline-sign-in.mjs, which starts it before
# the look for a box that is there already, lets it go (-Go) once that look found none, just before the step, and ends it just after:
# a box a person has open before that is never touched.
# Only Cancel is ever pressed, through UI Automation (no mouse, no key), and nothing is entered. It only looks until a box shows,
# and takes the input lock then; when another agent holds the lock it tries again each second.
# Runs only while the file -While exists, for -Seconds at most, and while Studio Pro is open: looked at again right before each press.
# Writes "<While>.up" once it is ready, and how many boxes it cancelled to "<While>.n".
# -Go: a file to wait for (120 s at most) before the first look, so that the slow start of PowerShell is over when the step begins.
# Usage: powershell -NoProfile -File decline-sign-in.ps1 -Mpr <full .mpr path> -While <file> [-Go <file>] [-Seconds 60]
# -ProcessName and -LockName are for the tests only.
param([Parameter(Mandatory)][string]$Mpr, [Parameter(Mandatory)][string]$While, [string]$Go = '', [int]$Seconds = 60, [string]$ProcessName = 'studiopro', [string]$LockName = '')
$ErrorActionPreference = 'Stop'
$until = (Get-Date).AddSeconds($(if ($Go) { 120 } else { $Seconds }))
. (Join-Path $PSScriptRoot '..\skills\autonomous\scripts\uia.ps1')
. (Join-Path $PSScriptRoot '..\skills\autonomous\scripts\input-lock.ps1')
. (Join-Path $PSScriptRoot '..\skills\autonomous\scripts\close-save.ps1')   # the list of its windows only
if ($LockName -like '*test*') { $script:InputLockName = $LockName }
$UiaHungWaitSec = 0   # a busy Studio Pro is looked at again, not waited for
$id = try { (Get-Content -LiteralPath "$Mpr.lock" -Raw | ConvertFrom-Json).ProcessId } catch { $null }
$p = if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq $ProcessName } }
if (-not $p) { [Console]::Error.WriteLine("Studio Pro isn't open on $Mpr"); exit 1 }
function Test-Over { -not (Test-Path -LiteralPath $While) -or (Get-Date) -ge $until -or $p.HasExited }
# The box's handle, also of one opened inside another of its windows (SPB-242); 0 when there is none. From Windows' own list: asking
# UI Automation for a busy Studio Pro's windows took so long that a box stayed 18 s (11.17.0). Only the box itself is asked about.
function Find-SignInBox { [long](@([CloseWindows]::Of($p.Id) | Where-Object { $_.Title -eq 'Sign In' } | ForEach-Object { $_.Handle }) | Select-Object -First 1) }
if (Test-Over) { exit 0 }
[IO.File]::WriteAllText("$While.up", '')
if ($Go) {
  while (-not (Test-Over) -and -not (Test-Path -LiteralPath $Go)) { Start-Sleep -Milliseconds 200 }
  if (Test-Over) { exit 0 }
  $until = (Get-Date).AddSeconds($Seconds)
}
while (-not (Test-Over)) {
  if (Find-SignInBox) { try { Assert-UiInputLock; break } catch { } }
  Start-Sleep -Milliseconds 300
}
if (Test-Over) { Exit-UiInputLock; exit 0 }
try {
  $n = 0; $last = 0
  while (-not (Test-Over)) {
    $h = Find-SignInBox
    if ($h) {
      try {
        $c = Find-Uia $AE::FromHandle([IntPtr]$h) $Desc (New-Object Windows.Automation.AndCondition((Cond $AE::ControlTypeProperty $CT::Button), (Cond $AE::NameProperty 'Cancel'))) 'its Cancel' -First -tries 1
        if (Test-Over) { break }   # the search can take long on a busy Studio Pro
        if ($c) { Invoke-Uia $c 'Cancel'; if ($h -ne $last) { $n++; $last = $h }; [IO.File]::WriteAllText("$While.n", "$n") }
      } catch { }   # gone, or busy: looked at again
    }
    Start-Sleep -Milliseconds 300
  }
} finally { Exit-UiInputLock }
