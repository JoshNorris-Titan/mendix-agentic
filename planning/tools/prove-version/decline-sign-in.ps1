# SPB-256: while it runs, declines Studio Pro's version-control "Sign In" box (Cancel, never filled in) in the Studio Pro
# that has this test app open. A test app's remote is a local folder, which needs no sign-in, but Studio Pro asks when this
# Windows user has none saved. For the steps that go through the connection, where no script of the suite is looking at
# windows. Presses through UI Automation: no mouse, no key, so no input lock. Ends when -Stop exists, or after 15 minutes.
# Prints one line for each box it declined.
param([Parameter(Mandatory)][string]$Mpr, [Parameter(Mandatory)][string]$Stop)
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+(-[bc])?\\Throwaway\.mpr$') { [Console]::Error.WriteLine("REFUSED: $Mpr isn't a version's test app"); exit 2 }
. (Join-Path $PSScriptRoot '..\..\..\plugins\mendix-agentic\skills\autonomous\scripts\uia.ps1')
$UiaHungWaitSec = 0
$id = (Get-Content -LiteralPath "$Mpr.lock" -Raw | ConvertFrom-Json).ProcessId
$p = Get-Process -Id $id | Where-Object ProcessName -eq 'studiopro'
if (-not $p) { [Console]::Error.WriteLine("Studio Pro isn't open on $Mpr"); exit 1 }
$until = (Get-Date).AddMinutes(15)
while (-not (Test-Path -LiteralPath $Stop) -and (Get-Date) -lt $until -and -not $p.HasExited) {
  try {
    $wins = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" -tries 1)
    $wins += @(foreach ($w in @($wins)) { Find-Uia $w $Kids (Cond $AE::ControlTypeProperty $CT::Window) 'its dialogs' -tries 1 })
    # and one opened inside another of its windows (SPB-242), such as Rebase
    $wins += @(foreach ($w in @($wins)) { if ([long](Read-Uia $w NativeWindowHandle) -ne [long]$p.MainWindowHandle) { Get-InnerWindows $w -tries 1 } })
    $box = $wins | Where-Object { (Read-Uia $_ Name) -eq 'Sign In' } | Select-Object -First 1
    if ($box) {
      $c = Find-Uia $box $Desc (New-Object Windows.Automation.AndCondition((Cond $AE::ControlTypeProperty $CT::Button), (Cond $AE::NameProperty 'Cancel'))) 'its Cancel' -First -tries 1
      if ($c) { Invoke-Uia $c 'Cancel'; 'declined a Sign In box' }
    }
  } catch { }   # gone, or busy: look again
  Start-Sleep -Milliseconds 700
}
