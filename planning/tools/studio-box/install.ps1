# Installs the studio boxes' 11.12.6 opener: copies open-1112.ps1 from this folder to %USERPROFILE%\open-1112.ps1, the
# file the "Open Studio Pro (Titan Time)" and "(throwaway)" tasks run (a different one already there is kept beside it as
# open-1112.ps1.before-<time>.bak), and gives both tasks a time limit the launch's worst case fits in. Running it again
# changes nothing. It opens and closes no Studio Pro and doesn't run the tasks. Re-run it to update the opener.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File <checkout>\planning\tools\studio-box\install.ps1
#   -Target <file> another file to write (the tests); -Tasks the tasks to set; -TimeLimit their limit (PT1H)
# The limit: the launcher's worst case is about 40 minutes (the opener's own wait for the launch lock, 10 minutes, then the
# launcher's: checks, its 10-minute wait, 5 for the app's lock, 4 for MCP, the listener-table reads), so an hour.
param([string]$Target = (Join-Path $env:USERPROFILE 'open-1112.ps1'), [string[]]$Tasks = @('Open Studio Pro (Titan Time)', 'Open Studio Pro (throwaway)'), [string]$TimeLimit = 'PT1H')
$ErrorActionPreference = 'Stop'
# a relative -Target is relative to PowerShell's location, not the process's
$Target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Target)
$source = Join-Path $PSScriptRoot 'open-1112.ps1'
$text = [IO.File]::ReadAllText($source)
$had = if (Test-Path -LiteralPath $Target) { [IO.File]::ReadAllText($Target) } else { $null }
$failed = $false
if ($had -ceq $text) { "already installed: $Target is $source" }
else {
  if ($null -ne $had) {
    $backup = "$Target.before-$(Get-Date -f 'yyyyMMdd-HHmmss-fff').bak"
    Copy-Item -LiteralPath $Target -Destination $backup
    "backed up: $backup"
  }
  Copy-Item -LiteralPath $source -Destination $Target -Force
  "installed: $Target (from $source)"
}
foreach ($name in $Tasks) {
  $t = try { Get-ScheduledTask -TaskName $name -ErrorAction Stop } catch { $null }
  if (-not $t) { "NOTE no task '$name' on this machine; nothing set"; continue }
  $was = "$($t.Settings.ExecutionTimeLimit)"
  if ($was -eq $TimeLimit) { "task '$name': time limit already $TimeLimit"; continue }
  try {
    $t.Settings.ExecutionTimeLimit = $TimeLimit
    $null = Set-ScheduledTask -InputObject $t -ErrorAction Stop
    "task '$name': time limit $was -> $TimeLimit"
  } catch { $failed = $true; "FAILED task '$name': its time limit is still $was ($($_.Exception.Message)). Set it in Task Scheduler: Settings, 'Stop the task if it runs longer than', 1 hour" }
}
if ($failed) { exit 1 }
