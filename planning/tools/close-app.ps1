# Closes one app from apps.json in Studio Pro, the way a person would (CloseMainWindow, never a forced stop), and only that
# app's own Studio Pro (SPB-199): the suite's close-app.ps1 closes only a workspace's autonomous app, so the throwaway and
# the proof copies had no close route.
# Steps: find the Studio Pro the app's .mpr.lock names; refuse unless that process is a running Studio Pro whose command
# line names this app's .mpr by its full path (one started on another app, another apps.json app named by the lock, one
# whose command line can't be read or names no .mpr: all refused, nothing closed); ask its main window to close; wait up
# to -WaitSeconds for it to exit, then up to 10 s for its .mpr.lock to go. If another window of that Studio Pro shows
# (a "save changes?" prompt, a message box), it is left open, the window is named, and the script ends with exit 1.
# Usage: powershell -File planning\tools\close-app.ps1 -App <any key in apps.json> [-WhatIf] [-Config <apps.json>] [-WaitSeconds 120]
#   exit 0: closed, or wasn't open; 1: not closed, and the one line on stderr (open-app: style) or the output says why.
#   -WhatIf checks everything and says what it would close; it closes nothing.
[CmdletBinding(SupportsShouldProcess = $true)]
param([Parameter(Mandatory)][string]$App, [string]$Config, [int]$WaitSeconds = 120)
$ErrorActionPreference = 'Stop'
$dry = [bool]$WhatIfPreference; $WhatIfPreference = $false
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $Config) { $Config = Join-Path $here 'apps.json' }
function Stop-CloseApp([string]$Message) { [Console]::Error.WriteLine("close-app: $Message"); exit 1 }
$cfg = try { Get-Content -LiteralPath $Config -Raw | ConvertFrom-Json } catch { Stop-CloseApp "$Config can't be read ($($_.Exception.Message))" }
$names = @($cfg.apps.PSObject.Properties.Name)
if ($names -notcontains $App) { Stop-CloseApp "no app '$App' in $Config (known: $($names -join ', '))" }

# "~/" is this Windows user's own folder, as in open-app.ps1 (SPB-100)
function Resolve-AppMpr([string]$Key) {
  $p = $cfg.apps.$Key.mpr
  if (-not ($p -is [string] -and $p.Trim())) { return $null }
  if ($p -match '^~([\\/]|$)') {
    if ($env:USERPROFILE -notmatch '^([A-Za-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)') { return $null }
    $rest = $p.Substring(1).TrimStart('\', '/'); $p = if ($rest) { Join-Path $env:USERPROFILE $rest } else { $env:USERPROFILE }
  }
  [IO.Path]::GetFullPath(($p -replace '/', '\'))
}
$mpr = Resolve-AppMpr $App
if (-not $mpr) { Stop-CloseApp "$App in $Config has no `"mpr`" that resolves to a full path; fix $Config" }
$lock = "$mpr.lock"

# The .mpr paths on a command line, quoted with " or ', or bare (open-1112.ps1 Get-MprPaths), as full paths where they are
function Get-MprPaths([string]$Cmd) {
  foreach ($m in [regex]::Matches($Cmd, '(?i)"([^"]*?\.mpr)\\?"|''([^'']*?\.mpr)''|(?:^|[\s=])([^\s"'']+?\.mpr)(?=\s|$)')) {
    foreach ($g in 1..3) { if ($m.Groups[$g].Success) { $m.Groups[$g].Value -replace '^file:///', '' -replace '/', '\' } }
  }
}
function Test-SamePath([string]$A, [string]$B) {
  if (-not ($A -match '^([A-Za-z]:\\|\\\\)' -and $B -match '^([A-Za-z]:\\|\\\\)')) { return $false }
  [string]::Equals([IO.Path]::GetFullPath($A).TrimEnd('\'), [IO.Path]::GetFullPath($B).TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase)
}
# the apps.json app whose .mpr this path is, or $null
function Get-AppForMpr([string]$Path) {
  foreach ($k in $names) { $m = Resolve-AppMpr $k; if ($m -and (Test-SamePath $m $Path)) { return $k } }
  $null
}

$procs = @(Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'")
$id = $null
$lockText = try { Get-Content -LiteralPath $lock -Raw -ErrorAction Stop } catch [System.Management.Automation.ItemNotFoundException] { $null } catch { Stop-CloseApp "$lock can't be read ($($_.Exception.Message)); not closing anything" }
if ($null -ne $lockText) {
  $id = try { ($lockText | ConvertFrom-Json -ErrorAction Stop).ProcessId } catch { $null }
  if (-not (($id -is [int] -or $id -is [long]) -and $id -gt 0)) { Stop-CloseApp "$lock names no process; not closing anything. Look at which Studio Pro has $App open" }
}
$p = if ($id) { @($procs | Where-Object { $_.ProcessId -eq $id })[0] }
if (-not $p) {
  # no Studio Pro holds the lock; one started on the app may still be loading it, or stopped on a message about it
  $started = @($procs | Where-Object { $_.CommandLine -and @(Get-MprPaths "$($_.CommandLine)" | Where-Object { Test-SamePath $_ $mpr }).Count })
  if ($started) { Stop-CloseApp "Studio Pro pid $($started.ProcessId -join ', ') was started on $App but doesn't hold its lock (still loading, or stopped on a message); not closing it. Look at that window" }
  $why = if ($id) { " ($lock names pid $id, which isn't a running Studio Pro; the file is left as it is)" } else { '' }
  "not open: $App$why"; exit 0
}
# the lock names a running Studio Pro: close it only when its command line shows it was started on this app
if (-not $p.CommandLine) { Stop-CloseApp "$lock names Studio Pro pid $id, whose command line can't be read (elevated, or another user's?), so it can't be shown to be $App's; not closing it" }
$paths = @(Get-MprPaths "$($p.CommandLine)")
if (-not @($paths | Where-Object { Test-SamePath $_ $mpr }).Count) {
  $other = @($paths | ForEach-Object { Get-AppForMpr $_ } | Where-Object { $_ })
  if ($other.Count) { Stop-CloseApp "$lock names Studio Pro pid $id, which is $($other[0])'s Studio Pro ($($paths[0])), not $App's; not closing it" }
  if ($paths.Count) { Stop-CloseApp "$lock names Studio Pro pid $id, which was started on $($paths[0]), not $App's $mpr; not closing it" }
  Stop-CloseApp "$lock names Studio Pro pid $id, whose command line names no .mpr by its full path, so it can't be shown to be $App's; not closing it. Close it in Studio Pro if it is"
}
if ($dry) { "WhatIf: would close $App's Studio Pro pid $id (its lock and command line name $mpr), asking its window to close; nothing closed"; exit 0 }

$proc = try { Get-Process -Id $id -ErrorAction Stop } catch { "not open: $App (Studio Pro pid $id exited)"; exit 0 }
# the pid was checked through Windows' process list; the process opened here must be that same one, not a later program
# given the number after it exited (review of SPB-199): their start times agree
$started = try { $proc.StartTime } catch { $null }
if (-not $started -or -not $p.CreationDate -or [math]::Abs(($started - $p.CreationDate).TotalSeconds) -gt 1) { Stop-CloseApp "Studio Pro pid $id can't be shown to be the process that was checked (started $started, listed as started $($p.CreationDate)); not closing it" }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
. (Join-Path $PSScriptRoot '..\..\plugins\mendix-agentic\skills\autonomous\scripts\main-window.ps1')   # never a mouse hint (SPB-302)
$AE = [Windows.Automation.AutomationElement]
# The windows of the process other than its main window: a "save changes?" prompt, a message box (the suite's close-app.ps1)
function Get-OtherWindows {
  try {
    $proc.Refresh()
    $kids = [Windows.Automation.TreeScope]::Children
    $top = @($AE::RootElement.FindAll($kids, (New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty, [int]$id))) | Where-Object { $_.Current.NativeWindowHandle -ne $proc.MainWindowHandle })
    $inner = @(); if ($proc.MainWindowHandle -ne 0) { $inner = @($AE::FromHandle($proc.MainWindowHandle).FindAll($kids, (New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [Windows.Automation.ControlType]::Window)))) }
    @(($top + $inner) | Where-Object { $_.Current.Name -and $_.Current.Name -ne 'Notification Stack' } | ForEach-Object { $_.Current.Name })
  } catch { @() }
}
$title = $proc.MainWindowTitle
"closing: $App, Studio Pro pid $id [$title]"
$before = @(Get-OtherWindows)
if ($before.Count) { "NOT closed: Studio Pro pid $id already shows another window ($($before -join ', ')); answer it in Studio Pro first"; exit 1 }
if (-not $proc.CloseMainWindow()) { "NOT closed: Studio Pro pid $id has no main window to ask (still starting?)"; exit 1 }
$deadline = (Get-Date).AddSeconds($WaitSeconds)
do {
  Start-Sleep -Seconds 2
  $proc.Refresh()
  if ($proc.HasExited) { break }
  $open = @(Get-OtherWindows)
  # a prompt is Josh's to answer: never click it, never force the process
  if ($open.Count) { "NOT closed: Studio Pro pid $id is asking: $($open -join ', '). Left open; answer it in Studio Pro (Cancel keeps it open)"; exit 1 }
} until ((Get-Date) -gt $deadline)
if (-not $proc.HasExited) { "NOT closed: Studio Pro pid $id didn't exit within $WaitSeconds s and shows no other window; left open"; exit 1 }
# Studio Pro deletes the .mpr.lock as it exits; give it 10 s
$until = (Get-Date).AddSeconds(10)
while ((Test-Path -LiteralPath $lock) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 500 }
"closed: $App (Studio Pro pid $id); lock present: $(Test-Path -LiteralPath $lock)"
