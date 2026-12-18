# Follow-up to the reviewer's probe 5: the early end lives in Wait-AppLock (it gives Wait-FreshLock -Alive), so run that
# with a real process that has exited (its id, under an 11.17.0 path) and a fresh lock naming it. Default grace (30 s), 2-min wait.
param([string]$LockWait)
. $LockWait
$root = Join-Path $env:TEMP ("spb226early-" + [guid]::NewGuid()); New-Item -ItemType Directory $root | Out-Null
$mpr = Join-Path $root 'App.mpr'; Set-Content $mpr ''
try {
  $short = Start-Process powershell -ArgumentList '-NoProfile','-Command','Start-Sleep 5' -PassThru -WindowStyle Hidden
  Set-Content "$mpr.lock" "{`"ProcessId`":$($short.Id)}"
  $procs = { Get-Process -Id $short.Id -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ Id = $_.Id; Path = 'C:\Program Files\Mendix\11.17.0\modeler\studiopro.exe' } } }.GetNewClosure()
  $holder = { param($m) $null }   # a lock naming a process that isn't a running Studio Pro never counts
  $t0 = Get-Date
  $r = Wait-AppLock -App 'probe' -Mpr $mpr -Version '11.17.0' -Launched $t0 -Minutes 2 -Holder $holder -Processes $procs
  "dies 5 s in, 2-min wait: ended after $([int]((Get-Date)-$t0).TotalSeconds) s; owner=[$($r.owner)]; message: $($r.message)"
} finally { Remove-Item -Recurse -Force $root }
