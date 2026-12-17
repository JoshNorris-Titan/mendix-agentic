# The studio boxes' 11.12.6 opener, behind the tasks "Open Studio Pro (Titan Time)" (at sign-in) and "Open Studio Pro
# (throwaway)". install.ps1 copies this file to %USERPROFILE%\open-1112.ps1, where the tasks run it; re-run the installer
# to update it. It uses the suite as released, never this repository's checkout: the mendix-agentic plugin Claude Code
# installed for the app's workspace (installed_plugins.json), else the version the workspace's mendix-project.json
# "suite" names, else the newest one installed, from %USERPROFILE%\.claude and every config folder in
# %USERPROFILE%\.claude-accounts\accounts.json. It says which one it used.
# Through that suite's own launcher (open-studio-pro.ps1 -Workspace, the launch Josh makes himself) it runs the suite's
# checks, takes 11.12.6's launch lock and port guard, and opens beside any other Studio Pro. It never closes one
# (SPB-144); a release with SPB-120 also removes a stale .mpr.lock a crash left.
# Before that, under the version's launch lock, it switches 11.12.6's MCP server on if it is off (the old opener did).
# Usage: open-1112.ps1 [-App tt|throwaway]   exit 0: open (or already open); 1: not opened, and the output says why.
#   -Workspace another workspace (the tests); -RetrySeconds the pause between process-list tries (5).
param([ValidateSet('tt', 'throwaway')][string]$App = 'tt', [string]$Workspace, [int]$RetrySeconds = 5)
$ErrorActionPreference = 'Stop'
# at sign-in a task's PATH may lack Node.js, which every launcher step needs
$env:PATH = "C:\Program Files\nodejs;$env:PATH"
"$(Get-Date -f s) open-1112 $App"
function Stop-Open([string]$Why) { "not opening ${App}: $Why"; "$(Get-Date -f s) open-1112 ${App}: NOT opened"; exit 1 }

# ---- the app
if (-not $Workspace) { $Workspace = @{ tt = 'C:\Users\Josh\Mendix\Titan Time'; throwaway = (Join-Path $env:USERPROFILE 'Mendix\spb-throwaway') }[$App] }
$projectFile = Join-Path $Workspace '.claude\mendix-project.json'
$project = try { Get-Content -LiteralPath $projectFile -Raw | ConvertFrom-Json } catch { Stop-Open "$projectFile can't be read ($($_.Exception.Message))" }
if (-not $project.mpr -or -not $project.studioProVersion) { Stop-Open "$projectFile names no mpr or studioProVersion" }
$checkout = if ($project.checkout) { Join-Path $Workspace $project.checkout } else { $Workspace }
$mpr = [IO.Path]::GetFullPath((Join-Path $checkout $project.mpr))
$version = "$($project.studioProVersion)"

# ---- the suite, as released
function ConvertTo-VersionKey([string]$v) { try { [version]$v } catch { [version]'0.0' } }
function Find-Suite {
  $dirs = @(Join-Path $env:USERPROFILE '.claude')
  $accounts = Join-Path $env:USERPROFILE '.claude-accounts\accounts.json'
  try { $dirs += @((Get-Content -LiteralPath $accounts -Raw | ConvertFrom-Json).accounts | ForEach-Object { $_.configDir } | Where-Object { $_ }) } catch {}
  $dirs = @($dirs | Select-Object -Unique)
  $has = { param($p) $p -and (Test-Path -LiteralPath (Join-Path $p 'skills\open-studio-pro\scripts\open-studio-pro.ps1')) }
  $ws = $Workspace.TrimEnd('\').ToLowerInvariant()
  foreach ($d in $dirs) {
    $list = try { Get-Content -LiteralPath (Join-Path $d 'plugins\installed_plugins.json') -Raw | ConvertFrom-Json } catch { $null }
    foreach ($e in @($list.plugins.'mendix-agentic@mendix-agentic')) {
      if ($e -and "$($e.projectPath)".TrimEnd('\').ToLowerInvariant() -eq $ws -and (& $has $e.installPath)) { return @{ path = $e.installPath; version = $e.version; why = "installed for $Workspace ($d)" } }
    }
  }
  $all = @(foreach ($d in $dirs) {
    $cache = Join-Path $d 'plugins\cache\mendix-agentic\mendix-agentic'
    if (Test-Path -LiteralPath $cache) { Get-ChildItem -LiteralPath $cache -Directory | Where-Object { & $has $_.FullName } | ForEach-Object { @{ path = $_.FullName; version = $_.Name } } }
  })
  $named = @($all | Where-Object { $_.version -eq "$($project.suite)" } | Select-Object -First 1)
  if ($named) { return @{ path = $named[0].path; version = $named[0].version; why = "the version $projectFile names" } }
  $newest = @($all | Sort-Object { ConvertTo-VersionKey $_.version } -Descending | Select-Object -First 1)
  if ($newest) { return @{ path = $newest[0].path; version = $newest[0].version; why = "the newest installed$(if ($project.suite) { "; $($project.suite), the version $projectFile names, isn't installed" })" } }
  $null
}
$suite = Find-Suite
if (-not $suite) { Stop-Open "no installed mendix-agentic plugin found under $env:USERPROFILE\.claude (or the config folders in .claude-accounts\accounts.json); open the workspace in Claude Code once so it installs" }
"suite: mendix-agentic $($suite.version) at $($suite.path) ($($suite.why))"
$core = Join-Path $suite.path 'skills\open-studio-pro\scripts'
. (Join-Path $core 'launch-core.ps1')

# ---- already open, or opening
# Windows' process list, asked again for about 30 s before giving up: at sign-in WMI can answer late
function Get-StudioPros {
  for ($i = 1; ; $i++) {
    try { return @(Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'" -ErrorAction Stop) }
    catch { if ($i -ge 7) { Stop-Open "Windows' process list couldn't be read ($i tries): $($_.Exception.Message)" }; Start-Sleep -Seconds $RetrySeconds }
  }
}
# a command line names this app by its file name (full, relative or 8.3 short path), or names no .mpr at all (Studio Pro
# opened from the Start menu, the app chosen inside it), as revive.mjs's namesMpr/namesNoMpr
$leaves = @([IO.Path]::GetFileName($mpr))
try { $short = (New-Object -ComObject Scripting.FileSystemObject).GetFile($mpr).ShortName; if ($short) { $leaves += $short } } catch {}
function Test-NamesThisApp([string]$Cmd) { foreach ($l in $leaves) { if ($Cmd -match ('(?i)(^|[\\/"\s])' + [regex]::Escape($l) + '("|\s|$)')) { return $true } }; $false }
function Test-NamesNoApp([string]$Cmd) { $Cmd -notmatch '(?i)\.mpr\b' }
$procs = Get-StudioPros
$held = Get-LockHolder $mpr
if ($held) {
  $cmd = "$(@($procs | Where-Object { $_.ProcessId -eq $held.Id })[0].CommandLine)"
  if ((Get-PathVersion $held.Path) -eq $version -and $cmd -and ((Test-NamesThisApp $cmd) -or (Test-NamesNoApp $cmd))) { "already open (studiopro pid $($held.Id))"; "$(Get-Date -f s) open-1112 ${App}: open"; exit 0 }
  # a Studio Pro of another version, or one started on another app (its pid may have been the lock's): the launcher decides
  "the lock names studiopro pid $($held.Id), which isn't $App's own Studio Pro $version; the suite's launcher decides"
} else {
  # one started on this app that hasn't written its lock yet, or is stopped on a message: a second one would fight it
  $started = @($procs | Where-Object { Test-NamesThisApp "$($_.CommandLine)" })
  if ($started) { Stop-Open "Studio Pro pid $($started.ProcessId -join ', ') was started on it and doesn't hold its lock (still loading, or stopped on a message). Look at that one first" }
}

# ---- the MCP server switched on (one setting per version), under the version's launch lock
$on = @'
const { DatabaseSync } = require('node:sqlite'); const fs = require('fs'); const path = require('path');
const v = process.argv[1]; const q = String.fromCharCode(34);
const file = path.join(process.env.LOCALAPPDATA, 'Mendix', 'Settings.sqlite');
if (!fs.existsSync(file)) { console.log('WARN no ' + file + '; MCP not checked'); process.exit(0); }
const db = new DatabaseSync(file);
const row = db.prepare('select Settings from ModelerSettings where Version = ?').get(v);
if (!row) { console.log('WARN no settings row for Studio Pro ' + v + '; MCP not checked'); process.exit(0); }
const off = q + 'EnableMcpServer' + q + ':false', on = q + 'EnableMcpServer' + q + ':true';
if (row.Settings.split(on).length === 2) { console.log('MCP server: already on for Studio Pro ' + v); process.exit(0); }
if (row.Settings.split(off).length !== 2) { console.log('WARN Studio Pro ' + v + ' settings have no single EnableMcpServer; left as they are'); process.exit(0); }
const dir = path.join(process.env.LOCALAPPDATA, 'Mendix', 'settings-backups'); fs.mkdirSync(dir, { recursive: true });
const backup = path.join(dir, 'Settings.sqlite.' + new Date().toISOString().replace(/[:.]/g, '-') + '.bak'); fs.copyFileSync(file, backup);
const s = row.Settings.replace(off, on); JSON.parse(s);
db.prepare('update ModelerSettings set Settings = ? where Version = ?').run(s, v);
console.log('MCP server: switched ON for Studio Pro ' + v + ' (it was off; backup ' + backup + ')');
'@
$launch = Enter-VersionLaunch $version 600
try { $said = & node --no-warnings -e $on $version 2>&1 | ForEach-Object { "$_" }; $said; if ($LASTEXITCODE) { "WARN the MCP switch couldn't be checked (exit $LASTEXITCODE)" } }
finally { Exit-VersionLaunch $launch }

# ---- the suite's launcher, in its own process so everything it says, errors included, is in this output and the log
$ErrorActionPreference = 'Continue'
& powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $core 'open-studio-pro.ps1') -Workspace $Workspace 2>&1 | ForEach-Object { "$_" }
$code = $LASTEXITCODE
"$(Get-Date -f s) open-1112 ${App}: $(if ($code) { "NOT opened as asked (exit $code, reasons above)" } else { 'open' })"
exit $(if ($code) { 1 } else { 0 })
