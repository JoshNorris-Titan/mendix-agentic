# While a commit or push goes over Studio Pro's connection, cancels the version-control "Sign In" box it brings up, so the
# step isn't held until the connection gives up (30 s) (SPB-306). For lib/decline-sign-in.mjs, which starts it just before the
# step, once no box was showing, and ends it just after: a box a person has open before that is never touched.
# Only Cancel is ever pressed, through UI Automation (no mouse, no key), and nothing is entered. It only looks until a box shows,
# and takes the input lock then; when another agent holds the lock it tries again each second.
# Ends when the file -Stop exists, after -Seconds, or when Studio Pro has gone. Writes "<Stop>.up" once it is ready, and
# how many boxes it cancelled to "<Stop>.n".
# -Go: a file to wait for (120 s at most) before the first look, so that the slow start of PowerShell is over when the step begins.
# Usage: powershell -NoProfile -File decline-sign-in.ps1 -Mpr <full .mpr path> -Stop <file> [-Go <file>] [-Seconds 60]
# -ProcessName and -LockName are for the tests only.
param([Parameter(Mandatory)][string]$Mpr, [Parameter(Mandatory)][string]$Stop, [string]$Go = '', [int]$Seconds = 60, [string]$ProcessName = 'studiopro', [string]$LockName = '')
$ErrorActionPreference = 'Stop'
$until = (Get-Date).AddSeconds($(if ($Go) { 120 } else { $Seconds }))
. (Join-Path $PSScriptRoot '..\skills\autonomous\scripts\uia.ps1')
. (Join-Path $PSScriptRoot '..\skills\autonomous\scripts\input-lock.ps1')
if ($LockName -like '*test*') { $script:InputLockName = $LockName }
$UiaHungWaitSec = 0   # a busy Studio Pro is looked at again, not waited for
$id = try { (Get-Content -LiteralPath "$Mpr.lock" -Raw | ConvertFrom-Json).ProcessId } catch { $null }
$p = if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq $ProcessName } }
if (-not $p) { [Console]::Error.WriteLine("Studio Pro isn't open on $Mpr"); exit 1 }
function Test-Over { (Test-Path -LiteralPath $Stop) -or (Get-Date) -ge $until -or $p.HasExited }
# the box, also one opened inside another of its windows (SPB-242); nothing when it can't be read just now
function Find-SignInBox {
  try {
    $wins = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" -tries 1)
    $wins += @(foreach ($w in @($wins)) { Find-Uia $w $Kids (Cond $AE::ControlTypeProperty $CT::Window) 'its dialogs' -tries 1 })
    $box = $wins | Where-Object { (Read-Uia $_ Name) -eq 'Sign In' } | Select-Object -First 1
    if (-not $box) { $box = @(foreach ($w in @($wins)) { if ([long](Read-Uia $w NativeWindowHandle) -ne [long]$p.MainWindowHandle) { Get-InnerWindows $w -tries 1 } }) | Where-Object { (Read-Uia $_ Name) -eq 'Sign In' } | Select-Object -First 1 }
    $box
  } catch { }
}
[IO.File]::WriteAllText("$Stop.up", '')
if ($Go) {
  while (-not (Test-Over) -and -not (Test-Path -LiteralPath $Go)) { Start-Sleep -Milliseconds 200 }
  if (Test-Over) { exit 0 }
  $until = (Get-Date).AddSeconds($Seconds)
}
while (-not (Test-Over)) {
  if (Find-SignInBox) { try { Assert-UiInputLock; break } catch { } }
  Start-Sleep -Milliseconds 700
}
if (Test-Over) { Exit-UiInputLock; exit 0 }
try {
  $n = 0; $last = 0
  while (-not (Test-Over)) {
    $box = Find-SignInBox
    if ($box) {
      try {
        $h = [long](Read-Uia $box NativeWindowHandle)
        $c = Find-Uia $box $Desc (New-Object Windows.Automation.AndCondition((Cond $AE::ControlTypeProperty $CT::Button), (Cond $AE::NameProperty 'Cancel'))) 'its Cancel' -First -tries 1
        if ($c) { Invoke-Uia $c 'Cancel'; if ($h -ne $last) { $n++; $last = $h }; [IO.File]::WriteAllText("$Stop.n", "$n") }
      } catch { }   # gone, or busy: looked at again
    }
    Start-Sleep -Milliseconds 700
  }
} finally { Exit-UiInputLock }
