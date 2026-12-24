# The studio boxes' 11.12.6 opener, behind the tasks "Open Studio Pro (Titan Time)" (at sign-in) and "Open Studio Pro
# (throwaway)". install.ps1 copies this file to %USERPROFILE%\open-1112.ps1, where the tasks run it; re-run the installer
# to update it. It uses the suite as released, never this repository's checkout: of the mendix-agentic plugins Claude
# Code installed for the app's workspace (installed_plugins.json, in every config folder), the newest complete one; else
# the version the workspace's mendix-project.json "suite" names; else the newest complete one installed. Config folders:
# %USERPROFILE%\.claude and every configDir in %USERPROFILE%\.claude-accounts\accounts.json. It says which one it used,
# and which folders it skipped.
# Through that suite's own launcher (open-studio-pro.ps1 -Workspace, the launch Josh makes himself, with no extra
# arguments, as the old opener started both apps) it runs the suite's checks, takes 11.12.6's launch lock and port guard,
# and opens beside any other Studio Pro. It never closes one (SPB-144); a release with SPB-120 also removes a stale
# .mpr.lock a crash left. Before that, under the version's launch lock, it switches the version's MCP server on if it is
# off (the old opener did); if that can't be checked it warns and goes on.
# Usage: open-1112.ps1 [-App tt|throwaway]   exit 0: open (or already open); 1: not opened, and the output says why.
#   -Workspace another workspace (the tests); -RetrySeconds the pause between process-list tries (5).
param([ValidateSet('tt', 'throwaway')][string]$App = 'tt', [string]$Workspace, [int]$RetrySeconds = 5)
$ErrorActionPreference = 'Stop'
# at sign-in a task's PATH may lack Node.js, which every launcher step needs
$env:PATH = "C:\Program Files\nodejs;$env:PATH"
"$(Get-Date -f s) open-1112 $App"
function Stop-Open([string]$Why) { "not opening ${App}: $Why"; "$(Get-Date -f s) open-1112 ${App}: NOT opened"; exit 1 }
# everything below in one try: an error nobody foresaw still ends in a line the task's log keeps, and exit 1
try {

# ---- the app: its .mpr as the suite finds it (lib/settings.mjs): "mpr", or else the first .mpr in the checkout
if (-not $Workspace) { $Workspace = @{ tt = 'C:\Users\Josh\Mendix\Titan Time'; throwaway = (Join-Path $env:USERPROFILE 'Mendix\spb-throwaway') }[$App] }
$projectFile = Join-Path $Workspace '.claude\mendix-project.json'
$project = try { Get-Content -LiteralPath $projectFile -Raw | ConvertFrom-Json } catch { Stop-Open "$projectFile can't be read ($($_.Exception.Message))" }
if (-not $project.studioProVersion) { Stop-Open "$projectFile names no studioProVersion" }
$checkout = if ($project.checkout) { Join-Path $Workspace $project.checkout } else { $Workspace }
$mprName = if ($project.mpr) { "$($project.mpr)" } else { @(Get-ChildItem -LiteralPath $checkout -Filter '*.mpr' -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -like '*.mpr' } | Sort-Object Name | ForEach-Object { $_.Name })[0] }
if (-not $mprName) { Stop-Open "$projectFile names no mpr and there is no .mpr in $checkout" }
$mpr = [IO.Path]::GetFullPath((Join-Path $checkout $mprName))
$version = "$($project.studioProVersion)"

# ---- the suite, as released
# with the starter installed too, Claude Code names the suite 3.5.0-<12 characters of its commit>: that is 3.5.0 (SPB-274, as the suite's plainVersion)
function Get-PlainVersion([string]$v) { $v -creplace '^(\d+\.\d+\.\d+)-[0-9a-f]{12}$', '$1' }
function ConvertTo-VersionKey([string]$v) { try { [version](Get-PlainVersion $v) } catch { [version]'0.0' } }
# what the opener and the launcher load from a suite folder: a folder missing any of them is half-written, and skipped
$needed = @('skills\open-studio-pro\scripts\launch-core.ps1', 'skills\open-studio-pro\scripts\open-studio-pro.ps1', 'skills\open-studio-pro\scripts\launch.mjs')
function Test-Complete([string]$p) { if (-not $p -or -not (Test-Path -LiteralPath $p)) { return $false }; foreach ($n in $needed) { if (-not (Test-Path -LiteralPath (Join-Path $p $n))) { return $false } }; $true }
function Find-Suite {
  $dirs = @(Join-Path $env:USERPROFILE '.claude')
  $accounts = Join-Path $env:USERPROFILE '.claude-accounts\accounts.json'
  try { $dirs += @((Get-Content -LiteralPath $accounts -Raw | ConvertFrom-Json).accounts | ForEach-Object { $_.configDir } | Where-Object { $_ }) } catch {}
  $dirs = @($dirs | Select-Object -Unique)
  $ws = $Workspace.TrimEnd('\').ToLowerInvariant()
  $mine = @(); $all = @()
  foreach ($d in $dirs) {
    $list = try { Get-Content -LiteralPath (Join-Path $d 'plugins\installed_plugins.json') -Raw | ConvertFrom-Json } catch { $null }
    foreach ($e in @($list.plugins.'mendix-agentic@mendix-agentic')) {
      if (-not $e -or "$($e.projectPath)".TrimEnd('\').ToLowerInvariant() -ne $ws) { continue }
      if (Test-Complete $e.installPath) { $mine += @{ path = $e.installPath; version = "$($e.version)"; why = "installed for $Workspace ($d)" } }
      elseif (Test-Path -LiteralPath "$($e.installPath)") { "skipped: $($e.installPath), installed for this workspace in $d, is missing part of the suite" }
      else { "skipped: $d installed $($e.version) for this workspace at $($e.installPath), which isn't there" }
    }
    $cache = Join-Path $d 'plugins\cache\mendix-agentic\mendix-agentic'
    if (Test-Path -LiteralPath $cache) {
      foreach ($c in @(Get-ChildItem -LiteralPath $cache -Directory)) {
        if (Test-Complete $c.FullName) { $all += @{ path = $c.FullName; version = $c.Name } } else { "skipped: $($c.FullName) is missing part of the suite" }
      }
    }
  }
  $newest = { param($list) @($list | Sort-Object { ConvertTo-VersionKey $_.version } -Descending)[0] }
  if ($mine.Count) { return (& $newest $mine) }
  $named = @($all | Where-Object { (Get-PlainVersion $_.version) -eq (Get-PlainVersion "$($project.suite)") })
  if ($named.Count) { $n = $named[0]; return @{ path = $n.path; version = $n.version; why = "the version $projectFile names" } }
  if ($all.Count) { $n = & $newest $all; return @{ path = $n.path; version = $n.version; why = "the newest installed$(if ($project.suite) { "; $($project.suite), the version $projectFile names, isn't installed" })" } }
}
$found = @(Find-Suite)
$found | Where-Object { $_ -is [string] }
$suite = @($found | Where-Object { $_ -is [hashtable] })[0]
if (-not $suite) { Stop-Open "no complete mendix-agentic plugin installed under $env:USERPROFILE\.claude (or the config folders in .claude-accounts\accounts.json); open the workspace in Claude Code once so it installs" }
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
# a command line names this app by its file name (full, relative or 8.3 short path, quoted either way)
$leaves = @([IO.Path]::GetFileName($mpr))
try { $short = (New-Object -ComObject Scripting.FileSystemObject).GetFile($mpr).ShortName; if ($short) { $leaves += $short } } catch {}
function Test-NamesThisApp([string]$Cmd) { foreach ($l in $leaves) { if ($Cmd -match ('(?i)(^|[\\/"''\s=])' + [regex]::Escape($l) + '(\\?["'']|\s|$)')) { return $true } }; $false }
# The .mpr paths on a command line: quoted with " or ', or bare.
function Get-MprPaths([string]$Cmd) {
  foreach ($m in [regex]::Matches($Cmd, '(?i)"([^"]*?\.mpr)\\?"|''([^'']*?\.mpr)''|(?:^|[\s=])([^\s"'']+?\.mpr)(?=\s|$)')) {
    foreach ($g in 1..3) { if ($m.Groups[$g].Success) { $m.Groups[$g].Value } }
  }
}
# 'this': a full path that is this app's .mpr; 'other': a full path to another .mpr; 'none': no .mpr at all (Studio Pro
# opened from the Start menu, the app chosen inside it); 'unsure': only a relative or 8.3 short path with this file name.
function Get-AppOnCommandLine([string]$Cmd) {
  $paths = @(Get-MprPaths $Cmd)
  if (-not $paths.Count) { return 'none' }
  $want = $mpr.TrimEnd('\')
  foreach ($p in $paths) {
    $full = $p -replace '^file:///', '' -replace '/', '\'
    if ([IO.Path]::IsPathRooted($full) -and $full -match '^([A-Za-z]:\\|\\\\)' -and $full -notmatch '~\d') {
      if ([string]::Equals([IO.Path]::GetFullPath($full).TrimEnd('\'), $want, [StringComparison]::OrdinalIgnoreCase)) { return 'this' }
    } elseif (Test-NamesThisApp "`"$full`"") { return 'unsure' }
  }
  'other'
}
$procs = Get-StudioPros
$held = Get-LockHolder $mpr
if ($held) {
  $cmd = "$(@($procs | Where-Object { $_.ProcessId -eq $held.Id })[0].CommandLine)"
  $on = if ($cmd) { Get-AppOnCommandLine $cmd } else { 'unsure' }
  if ((Get-PathVersion $held.Path) -eq $version -and @('this', 'none') -contains $on) { "already open (studiopro pid $($held.Id))"; "$(Get-Date -f s) open-1112 ${App}: open"; exit 0 }
  # another version's Studio Pro, one started on another app (its pid may have been the lock's), or one whose app can't
  # be told for sure: the launcher decides, and refuses what it can't explain
  "the lock names studiopro pid $($held.Id), which isn't shown to be ${App}'s own Studio Pro $version (its command line: $(if ($cmd) { $on } else { 'unreadable' })); the suite's launcher decides"
} else {
  # one started on this app that hasn't written its lock yet, or is stopped on a message: a second one would fight it
  $started = @($procs | Where-Object { Test-NamesThisApp "$($_.CommandLine)" })
  if ($started) { Stop-Open "Studio Pro pid $($started.ProcessId -join ', ') was started on it and doesn't hold its lock (still loading, or stopped on a message). Look at that one first" }
}

# ---- the MCP server switched on (one setting per version), under the version's launch lock; any failure only warns
$js = @'
try {
  const { DatabaseSync } = require('node:sqlite'); const fs = require('fs'); const path = require('path');
  const v = process.argv[1]; const q = String.fromCharCode(34);
  const file = path.join(process.env.LOCALAPPDATA, 'Mendix', 'Settings.sqlite');
  if (!fs.existsSync(file)) { console.log('WARN no ' + file + '; MCP not checked'); process.exit(0); }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 5000');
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
} catch (e) { console.log('ERROR ' + String(e && e.message || e).split('\n')[0]); process.exit(2); }
'@
$launch = Enter-VersionLaunch $version 600
try {
  # a native program's stderr is an error record in Windows PowerShell 5.1, which 'Stop' would turn into a throw:
  # judge node by its exit code and what it printed instead
  $ErrorActionPreference = 'Continue'
  $said = @(& node --no-warnings -e $js $version 2>&1 | ForEach-Object { "$_" } | Where-Object { $_.Trim() })
  $code = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'
  if ($code -eq 0) { $said } else { "WARN the MCP switch for Studio Pro $version couldn't be checked (node exit $code$(if ($said.Count) { ": $($said[0])" })); going on" }
} catch { $ErrorActionPreference = 'Stop'; "WARN the MCP switch for Studio Pro $version couldn't be checked ($($_.Exception.Message)); going on" }
finally { Exit-VersionLaunch $launch }

# ---- the suite's launcher, in its own process so everything it says, errors included, is in this output and the log
$ErrorActionPreference = 'Continue'
& powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $core 'open-studio-pro.ps1') -Workspace $Workspace 2>&1 | ForEach-Object { "$_" }
$code = $LASTEXITCODE
"$(Get-Date -f s) open-1112 ${App}: $(if ($code) { "NOT opened as asked (exit $code, reasons above)" } else { 'open' })"
exit $(if ($code) { 1 } else { 0 })

} catch { Stop-Open "$($_.Exception.Message)$(if ($_.InvocationInfo) { " ($($_.InvocationInfo.PositionMessage -split "`n" | Select-Object -First 1))" })" }
