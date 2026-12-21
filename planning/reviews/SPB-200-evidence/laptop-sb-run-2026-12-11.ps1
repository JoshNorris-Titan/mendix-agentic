# Runs a PowerShell script in Josh's logged-on desktop session (needed for Studio Pro windows and UI Automation),
# from an SSH session, which has no desktop. Waits for it, prints its output, removes the task. Made by the
# studio-box autonomous session, 2026-12-11.
#   powershell -File sb-run.ps1 -Script <path.ps1> [-TimeoutMin 60]
param([Parameter(Mandatory)][string]$Script, [int]$TimeoutMin = 60)
$ErrorActionPreference = 'Stop'
$name = "sb-run-" + [guid]::NewGuid().ToString('N').Substring(0, 8)
$log = Join-Path $env:TEMP "$name.log"
$done = Join-Path $env:TEMP "$name.done"
$cmd = "& { & '$Script' *>&1 | Out-File -Encoding utf8 '$log'; `$LASTEXITCODE | Out-File -Encoding ascii '$done' }"
$a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command `"$cmd`""
$p = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$s = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes $TimeoutMin) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -Action $a -Principal $p -Settings $s | Out-Null
try {
  Start-ScheduledTask -TaskName $name
  $deadline = (Get-Date).AddMinutes($TimeoutMin + 1)
  while (-not (Test-Path $done) -and (Get-Date) -lt $deadline) { Start-Sleep 2 }
  if (Test-Path $log) { Get-Content $log }
  if (Test-Path $done) { $code = (Get-Content $done | Select-Object -First 1); "sb-run exit: $code" } else { "sb-run: timed out after $TimeoutMin min" }
} finally {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
  Remove-Item $log, $done -ErrorAction SilentlyContinue
}
