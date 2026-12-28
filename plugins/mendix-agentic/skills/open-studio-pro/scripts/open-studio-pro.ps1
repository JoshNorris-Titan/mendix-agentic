# Opens a workspace's checkout in Studio Pro on its own MCP port, from its .claude/mendix-project.json (launch.mjs).
# Josh's own launch: no "autonomous" block needed, and it adds no arguments, never a hands-off run's. A project set up
# for the model service (autonomous.app and autonomous.modelPort) also gets that service, and only that: no automation
# mode, so Studio Pro behaves as it always does, and the session can run the scripts that write through the service.
# Steps: read the settings and refuse on a model saved by another Studio Pro version, a taken port or too little free
# memory; warn on the wrong branch; refuse if the app is already open (in another version: close it without saving),
# if a Studio Pro of the same version is open (except on a side-by-side version, launch.mjs SIDE_BY_SIDE_VERSIONS:
# SPB-049), or one whose version can't be read; take the version's launch lock (one launch at a time); back up
# Settings.sqlite and set the version's port; launch; confirm through the app's .mpr.lock; wait for the MCP server with
# the app open; prove the port is this Studio Pro's, and that the version's other Studio Pros still serve theirs.
# Usage: powershell -File open-studio-pro.ps1 [-Workspace <dir>] [-WhatIf]
#   -WhatIf runs every read-only check and prints what it would do; it writes and starts nothing.
[CmdletBinding(SupportsShouldProcess = $true)]
param([string]$Workspace)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'launch-core.ps1')
# a dry run stops before the first write itself; past here -WhatIf would only make the read-only cmdlets chatter
$dry = [bool]$WhatIfPreference; $WhatIfPreference = $false

$planArgs = @('--no-warnings', (Join-Path $PSScriptRoot 'launch.mjs'))
if ($Workspace) { $planArgs += @('--workspace', $Workspace) }
$json = & node @planArgs
$code = $LASTEXITCODE
$p = try { "$json" | ConvertFrom-Json } catch { $null }
if (-not $p) { throw "The launch settings couldn't be read: $json" }
if ($p.error) { throw $p.error }
$name = if ($p.name) { $p.name } else { Split-Path -Leaf $p.workspace }

"== $name"
"  checkout:   $($p.checkout) (branch $(if ($p.actualBranch) { $p.actualBranch } else { '?' }); the project's is $($p.branch))"
"  model:      $($p.mpr) (last saved by Studio Pro $(if ($p.savedBy) { $p.savedBy } else { '?' }))"
"  studio pro: $($p.studioPro)"
"  mcp port:   $($p.port)"
"  arguments:  $(if (@($p.args).Count) { $p.args -join ' ' } else { '(none)' })"
"  model svc:  $(if ($p.modelPort) { "127.0.0.1:$($p.modelPort) (a new token for $($p.modelApp) at launch)" } else { '(not set up: needs autonomous.app and autonomous.modelPort)' })"
"  free RAM:   $(if ($null -ne $p.freeRamGB) { '{0:N1} GB (needs {1} GB)' -f $p.freeRamGB, $p.minFreeRamGB } else { '?' })"
foreach ($w in @($p.warn)) { if ($w) { "  WARN  $w" } }

$refuse = @($p.refuse | Where-Object { $_ })
if ($p.mpr) { $refuse = @(Get-OpenProblems $p.version $p.mpr $name ([bool]$p.sideBySide) "$($p.modelApp)") + $refuse }
if ($refuse.Count) {
  foreach ($r in $refuse) { "  REFUSE  $r" }
  if ($dry) { "WhatIf: would not launch ($($refuse.Count) reason(s) above)."; exit 1 }
  throw "Not launching $name ($($refuse.Count) reason(s) above)."
}
if ($code -ne 0) { throw "launch.mjs exited $code without saying why: $json" }

if ($dry) {
  "WhatIf: would take Studio Pro $($p.version)'s launch lock ($(Get-VersionLaunchLockFile $p.version); waits up to $(Get-LaunchWaitSeconds) s while another launch of the version holds it) and run every check above again inside it$(if ($p.sideBySide) { "; side by side: another Studio Pro $($p.version) may stay open" })"
  "WhatIf: would back up $env:LOCALAPPDATA\Mendix\Settings.sqlite to $env:LOCALAPPDATA\Mendix\settings-backups\ and set Studio Pro $($p.version)'s MCP port to $($p.port)"
  if ($p.modelPort) { "WhatIf: would write a new model service token to $env:LOCALAPPDATA\mendix-agentic\$($p.modelApp).model-token and add --web-server-port=$($p.modelPort) --web-server-host=127.0.0.1 --web-server-access-token=<token>" }
  $lockState = Get-LockState $p.mpr
  if ($lockState.state -eq 'stale') { "WhatIf: would remove the app's stale lock: $($lockState.why)" }
  $cmd = (@("`"$($p.studioPro)`"") + @($p.args) + @("`"$($p.mpr)`"")) -join ' '
  "WhatIf: would start $cmd"
  "WhatIf: would wait up to $($p.lockWaitMinutes) min after the launch for $name's .mpr.lock to name the new studiopro, then up to 4 min for MCP on port $($p.port) with the app open"
  if ($p.sideBySide) { "WhatIf: side by side, would keep the port setting at $($p.port) until the new Studio Pro listens (hold-mcp-port.mjs), then prove port $($p.port) is the new Studio Pro's own and that the version's other Studio Pros still serve their ports" }
  "WhatIf: then the session loads the mendix tools with ToolSearch (no /mcp needed)"
  exit 0
}

# one launch of the version at a time, from the port write until the new Studio Pro answers on it (SPB-049); every check
# runs again inside it (launch.mjs's too: the port, memory), since a launch that held it may just have opened this app
# or taken the port
$launch = Enter-VersionLaunch $p.version (Get-LaunchWaitSeconds)
$guard = $null
try {
  $again = @(Get-OpenProblems $p.version $p.mpr $name ([bool]$p.sideBySide) "$($p.modelApp)")
  $recheck = try { "$(& node @planArgs)" | ConvertFrom-Json } catch { $null }
  if (-not $recheck -or $recheck.error) { $again += "the launch checks couldn't be read again inside the launch lock$(if ($recheck.error) { ": $($recheck.error)" })" }
  else { $again += @($recheck.refuse | Where-Object { $_ }) }
  if ($again.Count) { foreach ($r in $again) { "  REFUSE  $r" }; throw "Not launching $name ($($again.Count) reason(s) above)." }
  $others = Get-VersionMcpPorts $p.version
  Set-VersionPort $p.version $p.port
  # side by side, another open Studio Pro of the version may write its row over the port before this one reads it
  $guard = if ($p.sideBySide) { Start-PortGuard $p.version $p.port }
  $launchArgs = @($p.args)
  if ($p.modelPort) { $launchArgs += @(Get-ModelServiceArgs $p.modelApp $p.modelPort) }
  $owner = Start-AppInStudioPro $p.studioPro $launchArgs $p.mpr $name $p.lockWaitMinutes
  "lock: $name is held by studiopro pid $($owner.Id) ($($owner.LockSeconds) s after the launch)"
  $mcp = Wait-AppMcp $p.port
  $mcp.line
  foreach ($g in @(Stop-PortGuard $guard)) { if ($g -match 'put back') { "  $g" } }
  if (-not $mcp.ok) {
    "Studio Pro is open but its MCP server on $($p.port) didn't answer with the app open."
    Get-McpFix $p.version $p.port
    exit 1
  }
  # side by side, the port answers: prove it is this Studio Pro's own, and that every other one of the version still serves
  # where it did (the listener table can take ~25 s to read, so only where another of the version can be open)
  if ($p.sideBySide) {
    $mine = Test-PortServedBy $p.port $owner.Id
    if ($mine -eq $false) { "WRONG: port $($p.port) isn't served by the Studio Pro that opened $name (pid $($owner.Id)); don't write through it. Close that Studio Pro and launch again."; exit 1 }
    if ($null -eq $mine) { "UNPROVEN: Windows' listener table couldn't be read, so whether port $($p.port) is served by the Studio Pro that opened $name (pid $($owner.Id)) isn't known; don't write through it until which-app.mjs says PROVEN."; exit 1 }
  }
  $after = Get-VersionMcpPorts $p.version $owner.Id
  if ($null -eq $others -or $null -eq $after) { "  NOTE  Windows' listener table couldn't be read, so whether the version's other Studio Pros kept their ports wasn't checked" }
  foreach ($m in @(Compare-VersionMcpPorts $others $after)) { "  MOVED  $m" }
# the Crash Report box is dealt with however this ends, a connection that doesn't answer included (SPB-306)
} finally { if ($owner) { Close-OpenCrashReport $owner.Id }; $null = Stop-PortGuard $guard 0; Exit-VersionLaunch $launch }
"Open. A session started before this connects when it searches for the mendix tools (ToolSearch `"mendix`"); if none come back, search again 30 s later; only if still none, reconnect it with /mcp."
