# The workspace's autonomous settings for the PowerShell scripts, from config.mjs (`node config.mjs apps`). Dot-source
# it, then $cfg = Get-AutoConfig: studioPro, mx (MENDIX_MX when set, else the install folder's mx.exe), mxMissing (why
# that mx can't run, or null), version, workspace, app, proven, loadPlugin, runConfiguration, apps.<app> (mpr, port,
# args, modelPort).
function Get-AutoConfig {
  $ErrorActionPreference = 'Continue'
  $json = & node --no-warnings (Join-Path $PSScriptRoot 'config.mjs') apps 2>&1 | ForEach-Object { "$_" }
  if ($LASTEXITCODE -ne 0 -or -not $json) { throw "The autonomous mode's settings couldn't be read: $json" }
  "$json" | ConvertFrom-Json
}
