# The studio boxes' 11.12.6 opener, behind the tasks "Open Studio Pro (Titan Time)" (at sign-in) and "Open Studio Pro
# (throwaway)". It opens the app through the suite's own launcher, so it runs the suite's checks, takes 11.12.6's launch
# lock and port guard, removes a stale .mpr.lock a crash left (SPB-120), and opens beside any other Studio Pro. It never
# closes one (SPB-144).
#   tt         open-studio-pro.ps1 on the Titan Time workspace, as Josh opens it himself (no automation mode)
#   throwaway  planning\tools\open-app.ps1 -App throwaway
# The tasks run %USERPROFILE%\open-1112.ps1, a one-line script install.ps1 writes that calls this file in the checkout
# of this repository, so a pull updates it and no plugin version's folder is named anywhere.
# Usage: open-1112.ps1 [-App tt|throwaway]   exit 0: open (or already open); 1: not opened, and the output says why.
param([ValidateSet('tt', 'throwaway')][string]$App = 'tt', [string]$Config)
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
$core = Join-Path $repo 'plugins\mendix-agentic\skills\open-studio-pro\scripts'
# at sign-in a task's PATH may lack Node.js, which every launcher step needs
$env:PATH = "C:\Program Files\nodejs;$env:PATH"
"$(Get-Date -f s) open-1112 $App"
try {
  if (-not $Config) { $Config = Join-Path $PSScriptRoot 'open-1112.json' }
  $cfg = Get-Content -LiteralPath $Config -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
  $a = $cfg.apps.$App
  $mpr = "$($a.mpr)" -replace '^~(?=[\\/])', $env:USERPROFILE.Replace('$', '$$')
  . (Join-Path $core 'launch-core.ps1')
  # already open in this version is what the task wants; open in another version is the launcher's refusal to explain
  $held = Get-LockHolder $mpr
  if ($held -and (Get-PathVersion $held.Path) -eq $cfg.version) { "already open (studiopro pid $($held.Id))"; exit 0 }
  # one started on this app that hasn't written its lock yet, or is stopped on a message: a second one would fight it
  $want = $mpr.Replace('/', '\')
  $started = @(Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'" -ErrorAction Stop |
    Where-Object { "$($_.CommandLine)".Replace('/', '\').IndexOf($want, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
  if (-not $held -and $started) { "not opening ${App}: Studio Pro pid $($started.ProcessId -join ', ') was started on it and doesn't hold its lock (still loading, or stopped on a message). Look at that one first"; exit 1 }
} catch { "not opening ${App}: $($_.Exception.Message)"; exit 1 }

$run = if ($a.workspace) { @((Join-Path $core 'open-studio-pro.ps1'), '-Workspace', $a.workspace) }
  else { @((Join-Path $repo 'planning\tools\open-app.ps1'), '-App', $a.openApp) }
# its own process, so that everything it says, errors included, is in this script's output and the task's log
& powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File @run 2>&1 | ForEach-Object { "$_" }
$code = $LASTEXITCODE
"$(Get-Date -f s) open-1112 ${App}: $(if ($code) { "NOT opened as asked (exit $code, reasons above)" } else { 'open' })"
exit $(if ($code) { 1 } else { 0 })
