# SPB-095: a real UI Automation timeout from the 11.17 Studio Pro, made by suspending its process (read only, no input).
#  1. suspended throughout: Find-Uia gives up after its tries with the TimeoutException and the plain message, in bounded time
#  2. suspended, resumed after the first try timed out: Find-Uia's retry finds the Run menu
param([Parameter(Mandatory)][int]$ProcId, [Parameter(Mandatory)][string]$Lib, [int]$ResumeAfterSec = 30)
$ErrorActionPreference = 'Stop'
$susp = Join-Path $PSScriptRoot 'suspend.ps1'
. $Lib
function Stamp { Get-Date -Format HH:mm:ss.fff }
try {
  $p = Get-Process -Id $ProcId
  $main = $AE::FromHandle($p.MainWindowHandle)
  "$(Stamp) lib $Lib, Studio Pro $($p.Id) $($p.Path)"
  "-- scenario 1: suspended throughout, a raw FindAll (what the scripts did before) and then Find-Uia"
  & $susp -ProcId $ProcId -Do suspend
  $sw = [Diagnostics.Stopwatch]::StartNew()
  try { $null = $main.FindAll($Desc, (Cond $AE::NameProperty 'Run')); "$(Stamp) raw FindAll returned after $($sw.ElapsedMilliseconds) ms" }
  catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; "$(Stamp) raw FindAll threw after $($sw.ElapsedMilliseconds) ms: $($e.GetType().FullName) HResult 0x$('{0:X8}' -f $e.HResult): $($e.Message)" }
  $sw.Restart()
  try { $r = Find-TopMenu $main 'Run'; "$(Stamp) Find-TopMenu returned after $($sw.ElapsedMilliseconds) ms: $([bool]$r)" }
  catch { "$(Stamp) Find-TopMenu threw after $($sw.ElapsedMilliseconds) ms: $($_.Exception.GetType().FullName): $($_.Exception.Message) | Test-UiaTimeout: $(Test-UiaTimeout $_)" }
  & $susp -ProcId $ProcId -Do resume
  Start-Sleep -Seconds 5
  "-- scenario 2: suspended, resumed after $ResumeAfterSec s (after the first try timed out)"
  & $susp -ProcId $ProcId -Do suspend
  $resumer = Start-Process powershell -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $susp, '-ProcId', $ProcId, '-Do', 'resume', '-AfterSec', $ResumeAfterSec
  $sw.Restart()
  try { $r = Find-TopMenu $main 'Run'; "$(Stamp) Find-TopMenu returned after $($sw.ElapsedMilliseconds) ms: found '$($r.Current.Name)' $($r.Current.ControlType.ProgrammaticName)" }
  catch { "$(Stamp) Find-TopMenu threw after $($sw.ElapsedMilliseconds) ms: $($_.Exception.Message)" }
  $resumer.WaitForExit()
} finally {
  & $susp -ProcId $ProcId -Do resume   # never leave it suspended
  Exit-UiInputLock
}
