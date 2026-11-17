# Opens a workspace's checkout in Studio Pro on its own MCP port, from its .claude/mendix-project.json (launch.mjs).
# Josh's own launch: no "autonomous" block needed, and it adds no arguments, never a hands-off run's.
# Steps: read the settings and refuse on a model saved by another Studio Pro version, a taken port or too little free
# memory; warn on the wrong branch; refuse if the app is already open (in another version: close it without saving),
# if a Studio Pro of the same version is open, or one whose version can't be read; back up Settings.sqlite and set
# the version's port; launch; confirm through the app's .mpr.lock; wait for the MCP server with the app open.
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
"  free RAM:   $(if ($null -ne $p.freeRamGB) { '{0:N1} GB (needs {1} GB)' -f $p.freeRamGB, $p.minFreeRamGB } else { '?' })"
foreach ($w in @($p.warn)) { if ($w) { "  WARN  $w" } }

$refuse = @($p.refuse | Where-Object { $_ })
if ($p.mpr) { $refuse = @(Get-OpenProblems $p.version $p.mpr $name) + $refuse }
if ($refuse.Count) {
  foreach ($r in $refuse) { "  REFUSE  $r" }
  if ($dry) { "WhatIf: would not launch ($($refuse.Count) reason(s) above)."; exit 1 }
  throw "Not launching $name ($($refuse.Count) reason(s) above)."
}
if ($code -ne 0) { throw "launch.mjs exited $code without saying why: $json" }

if ($dry) {
  "WhatIf: would back up $env:LOCALAPPDATA\Mendix\Settings.sqlite to $env:LOCALAPPDATA\Mendix\settings-backups\ and set Studio Pro $($p.version)'s MCP port to $($p.port)"
  $cmd = (@("`"$($p.studioPro)`"") + @($p.args) + @("`"$($p.mpr)`"")) -join ' '
  "WhatIf: would start $cmd"
  "WhatIf: would wait up to 5 min for $name's .mpr.lock to name the new studiopro, then up to 4 min for MCP on port $($p.port) with the app open"
  "WhatIf: then the session loads the mendix tools with ToolSearch (no /mcp needed)"
  exit 0
}

Set-VersionPort $p.version $p.port
$owner = Start-AppInStudioPro $p.studioPro @($p.args) $p.mpr $name
"lock: $name is held by studiopro pid $($owner.Id)"
$mcp = Wait-AppMcp $p.port
$mcp.line
if (-not $mcp.ok) {
  "Studio Pro is open but its MCP server on $($p.port) didn't answer with the app open."
  Get-McpFix $p.version $p.port
  exit 1
}
"Open. A session started before this connects when it searches for the mendix tools (ToolSearch `"mendix`"); if none come back, search again 30 s later; only if still none, reconnect it with /mcp."
