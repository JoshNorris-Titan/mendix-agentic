# Opens the workspace's app (config.ps1) in Studio Pro with that app's MCP port. All apps on one Studio Pro version share a
# single MCP port setting, so this sets it just before launching, and only when no Studio Pro of that version is open.
# The steps are the ones Josh's own launch takes (open-studio-pro/scripts/launch-core.ps1), with a hands-off run's
# arguments (autonomous.studioProArgs) instead of his (none): refuse on a model saved by another Studio Pro
# version, a taken port, too little free memory, the app already open, or a Studio Pro of the version open (or one
# whose version can't be read; another one open is fine on a side-by-side version, launch.mjs SIDE_BY_SIDE_VERSIONS,
# SPB-049); take the version's launch lock; when the workspace names one, set the run configuration (set-run-config.mjs);
# back up Settings.sqlite and set the port (set-mcp-port.mjs), with the port guard side by side; launch; wait until the app's .mpr.lock is rewritten after the
# launch and names a live studiopro process; wait until the MCP port answers with the app open (mcp-ping.mjs).
# Usage: powershell -File open-app.ps1 [-App <app>] [-ExtraArgs '--flag1 --flag2']   (run from the workspace)
param([string]$App, [string]$ExtraArgs = '')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'input-lock.ps1')
Assert-UiInputLock   # before launching or closing Studio Pro: refuses while another agent holds the input lock
try {   # the whole script holds the input lock; the finally at the end releases it
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $PSScriptRoot 'config.ps1'); $cfg = Get-AutoConfig; if (-not $App) { $App = $cfg.app }
$a = $cfg.apps.$App
if (-not $a) { throw "This workspace's app is '$($cfg.app)', not '$App'" }
if (-not (Test-Path -LiteralPath $a.mpr)) { throw "$App's .mpr isn't at $($a.mpr); fix .claude/mendix-project.json" }

# the checks every launch shares (open-studio-pro/scripts): a model saved by another Studio Pro version, a taken
# port, too little free memory (launch.mjs); the app already open, a Studio Pro of the version open (launch-core.ps1)
. (Join-Path $here '..\..\open-studio-pro\scripts\launch-core.ps1')
$checks = node --no-warnings (Join-Path $here '..\..\open-studio-pro\scripts\launch.mjs') --workspace $cfg.workspace --hands-off
$p = try { "$checks" | ConvertFrom-Json } catch { throw "The launch checks couldn't be read: $checks" }
if ($p.error) { throw $p.error }
foreach ($w in @($p.warn)) { if ($w) { "warn: $w" } }
$modelApp = if ($a.modelPort) { $App } else { '' }
$refuse = @(Get-OpenProblems $cfg.version $a.mpr $App ([bool]$p.sideBySide) $modelApp) + @($p.refuse | Where-Object { $_ })
if ($refuse.Count) { throw ($refuse -join ' ') }

# one launch of the version at a time, from the port write until the new Studio Pro answers on it (SPB-049); every check
# runs again inside it (launch.mjs's too: the port, memory), since a launch that held it may just have opened this app or
# taken the port. This script holds the input lock, so it waits for the launch lock only briefly (Get-LaunchWaitSeconds).
$launch = Enter-VersionLaunch $cfg.version (Get-LaunchWaitSeconds -UnderInputLock)
$guard = $null
try {
$again = @(Get-OpenProblems $cfg.version $a.mpr $App ([bool]$p.sideBySide) $modelApp)
$recheck = try { "$(node --no-warnings (Join-Path $here '..\..\open-studio-pro\scripts\launch.mjs') --workspace $cfg.workspace --hands-off)" | ConvertFrom-Json } catch { $null }
if (-not $recheck -or $recheck.error) { $again += "the launch checks couldn't be read again inside the launch lock$(if ($recheck.error) { ": $($recheck.error)" })" }
else { $again += @($recheck.refuse | Where-Object { $_ }) }
if ($again.Count) { throw ($again -join ' ') }
# a project with several run configurations names the one a run needs (autonomous.runConfiguration); Studio Pro's Run
# uses whichever is active for the app, so make it the active one before the launch, inside the launch lock (on a
# side-by-side version another Studio Pro of it may be open: its whole-row write-back on close can undo this entry later,
# which only matters to the next launch, and that sets it again; SPB-049). Before the port write and the port guard,
# which writes the same row of Settings.sqlite (review of SPB-049).
if ($cfg.runConfiguration) {
  $rc = node --no-warnings (Join-Path $here 'set-run-config.mjs') $cfg.version $a.mpr $cfg.runConfiguration
  # exit 3: Studio Pro has never opened this app, so there's nothing to set yet (it says so); go on
  if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 3) { throw "Setting the run configuration failed: $rc" }
  "run configuration: $rc"
}
$others = Get-VersionMcpPorts $cfg.version
Set-VersionPort $cfg.version $a.port
# side by side, another open Studio Pro of the version may write its row over the port before this one reads it
$guard = if ($p.sideBySide) { Start-PortGuard $cfg.version $a.port }

$extra = @($ExtraArgs -split '\s+' | Where-Object { $_ })
# An app with a modelPort in its autonomous settings gets Studio Pro's internal model service on 127.0.0.1 at that port
# (launch-core.ps1 Get-ModelServiceArgs, which Josh's own launch uses too).
if ($a.modelPort) { $extra += @(Get-ModelServiceArgs $App $a.modelPort) }
$owner = Start-AppInStudioPro $cfg.studioPro (@($a.args) + $extra) $a.mpr $App $p.lockWaitMinutes
"lock: $App is held by studiopro pid $($owner.Id) ($($owner.LockSeconds) s after the launch)"

$mcp = Wait-AppMcp $a.port
$mcp.line
foreach ($g in @(Stop-PortGuard $guard)) { if ($g -match 'put back') { $g } }
if (-not $mcp.ok) { throw "Studio Pro is open but its MCP server on $($a.port) didn't answer with the app open. $((Get-McpFix $cfg.version $a.port) -join ' ')" }
# side by side, the port answers: prove it is this Studio Pro's own, and that every other one of the version still serves
# where it did (the listener table can take ~25 s to read, so only where another of the version can be open)
if ($p.sideBySide) {
  $mine = Test-PortServedBy $a.port $owner.Id
  if ($mine -eq $false) { throw "Port $($a.port) isn't served by the Studio Pro that opened $App (pid $($owner.Id)); don't write through it" }
  if ($null -eq $mine) { throw "Windows' listener table couldn't be read, so whether port $($a.port) is served by the Studio Pro that opened $App (pid $($owner.Id)) isn't known; don't write through it" }
}
$after = Get-VersionMcpPorts $cfg.version $owner.Id
if ($null -eq $others -or $null -eq $after) { "note: Windows' listener table couldn't be read, so whether the version's other Studio Pros kept their ports wasn't checked" }
foreach ($m in @(Compare-VersionMcpPorts $others $after)) { "MOVED: $m" }
# the Crash Report box is dealt with however this ends, a connection that doesn't answer included (SPB-306)
} finally { if ($owner) { Close-OpenCrashReport $owner.Id }; $null = Stop-PortGuard $guard 0; Exit-VersionLaunch $launch }
} finally { Exit-UiInputLock }   # release the input lock however the script ends
