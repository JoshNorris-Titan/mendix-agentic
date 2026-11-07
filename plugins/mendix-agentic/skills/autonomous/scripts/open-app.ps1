# Opens the workspace's app (config.ps1) in Studio Pro with that app's MCP port. All apps on one Studio Pro version share a
# single MCP port setting, so this sets it just before launching, and only when no Studio Pro of that version is open.
# The steps are the ones Josh's own launch takes (open-studio-pro/scripts/launch-core.ps1), with a hands-off run's
# arguments (autonomous.studioProArgs) instead of his (launch.args): refuse on a model saved by another Studio Pro
# version, a taken port, too little free memory, the app already open, or a Studio Pro of the version open (or one
# whose version can't be read); back up Settings.sqlite and set the port (set-mcp-port.mjs) and, when the workspace
# names one, the run configuration (set-run-config.mjs); launch; wait until the app's .mpr.lock is rewritten after the
# launch and names a live studiopro process; wait until the MCP port answers with the app open (mcp-ping.mjs).
# Usage: powershell -File open-app.ps1 [-App <app>] [-ExtraArgs '--flag1 --flag2']   (run from the workspace)
param([string]$App, [string]$ExtraArgs = '')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'input-lock.ps1')
Assert-UiInputLock   # before launching or closing Studio Pro: refuses while another agent holds the input lock (SPB-255)
try {   # the whole script holds the input lock; the finally at the end releases it (SPB-255)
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
$refuse = @(Get-OpenProblems $cfg.version $a.mpr $App) + @($p.refuse | Where-Object { $_ })
if ($refuse.Count) { throw ($refuse -join ' ') }

Set-VersionPort $cfg.version $a.port
# a project with several run configurations names the one a run needs (autonomous.runConfiguration); Studio Pro's Run
# uses whichever is active for the app, so make it the active one while no Studio Pro of the version is open
if ($cfg.runConfiguration) {
  $rc = node --no-warnings (Join-Path $here 'set-run-config.mjs') $cfg.version $a.mpr $cfg.runConfiguration
  # exit 3: Studio Pro has never opened this app, so there's nothing to set yet (it says so); go on
  if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 3) { throw "Setting the run configuration failed: $rc" }
  "run configuration: $rc"
}

$extra = @($ExtraArgs -split '\s+' | Where-Object { $_ })
# An app with a modelPort in its autonomous settings gets Studio Pro's internal model service on 127.0.0.1 at that port, with a new
# token for every launch (SPB-062). model.mjs reads the token from %LOCALAPPDATA%\mendix-agentic\<app>.model-token,
# a file only this Windows user can read. The token is also on Studio Pro's command line, which any process of this
# user can see, so it keeps out other users and the network, not this user's own programs.
if ($a.modelPort) {
  $token = [guid]::NewGuid().ToString()
  $dir = Join-Path $env:LOCALAPPDATA 'mendix-agentic'
  New-Item -ItemType Directory -Force $dir | Out-Null
  $tokenFile = Join-Path $dir "$App.model-token"
  Set-Content -LiteralPath $tokenFile -Value "$($a.modelPort) $token" -NoNewline -Encoding ascii
  # a native command doesn't throw on failure, so check: an unprotected token file is a reason to stop
  icacls $tokenFile /inheritance:r /grant:r "$($env:USERNAME):F" | Out-Null
  if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $tokenFile -Force; throw "Couldn't restrict $tokenFile to $($env:USERNAME) (icacls exit $LASTEXITCODE); not launching" }
  $extra += @("--web-server-port=$($a.modelPort)", '--web-server-host=127.0.0.1', "--web-server-access-token=$token")
  "model service: 127.0.0.1:$($a.modelPort), token in $tokenFile"
}
$owner = Start-AppInStudioPro $cfg.studioPro (@($a.args) + $extra) $a.mpr $App
"lock: $App is held by studiopro pid $($owner.Id)"

$mcp = Wait-AppMcp $a.port
$mcp.line
if (-not $mcp.ok) { throw "Studio Pro is open but its MCP server on $($a.port) didn't answer with the app open. $((Get-McpFix $cfg.version $a.port) -join ' ')" }
} finally { Exit-UiInputLock }   # release the input lock however the script ends (SPB-255)
