# Opens one app from apps.json in Studio Pro with that app's MCP port. All apps on one Studio Pro version share a
# single MCP port setting, so this sets it just before launching, and only when no Studio Pro of that version is open.
# Steps: refuse if a Studio Pro of the version is open (or one whose version can't be read); back up Settings.sqlite
# and set the port (set-mcp-port.mjs); launch; wait until the app's .mpr.lock is rewritten after the launch and names a
# live studiopro process, clicking "Sign In Later" if Studio Pro's sign-in window shows (SPB-022); wait until the MCP port answers with the app open (mcp-ping.mjs).
# Usage: powershell -File planning\tools\open-app.ps1 -App <any key in apps.json: throwaway, brookfield, starter, starter-rehearsal, proof, brookfield-proof, tt-proof, ameristar-proof> [-ExtraArgs '--flag1 --flag2']
param([Parameter(Mandatory)][string]$App, [string]$ExtraArgs = '')
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$cfg = Get-Content (Join-Path $here 'apps.json') -Raw | ConvertFrom-Json
$a = $cfg.apps.$App
if (-not $a) { throw "No app '$App' in apps.json (known: $(($cfg.apps.PSObject.Properties.Name) -join ', '))" }
if (-not (Test-Path -LiteralPath $a.mpr)) { throw "$App's .mpr isn't at $($a.mpr); fix apps.json" }
# an app may name its own Studio Pro version and exe (tt-proof is 11.12.2, ameristar-proof 11.15.0); otherwise the top-level ones
$version = if ($a.version) { $a.version } else { $cfg.version }
$studioPro = if ($a.studioPro) { $a.studioPro } else { $cfg.studioPro }

$all = @(Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'")
# an elevated Studio Pro hides its path from an unelevated script; its version can't be told, so don't guess
$unknown = @($all | Where-Object { -not $_.ExecutablePath })
if ($unknown) { throw "A Studio Pro whose version can't be read is open (pid $($unknown.ProcessId -join ', '); elevated?). Close it first." }
$open = @($all | Where-Object { $_.ExecutablePath -like "*\$version\*" })
if ($open) { throw "A Studio Pro $version is already open (pid $($open.ProcessId -join ', ')). Close it first: they share one MCP port setting." }
$lock = "$($a.mpr).lock"
function Get-LockHolder {
  $id = try { (Get-Content -LiteralPath $lock -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
  if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'studiopro' } }
}
$held = Get-LockHolder
if ($held) { throw "$App is already open (studiopro pid $($held.Id))" }

$set = node --no-warnings (Join-Path $here 'set-mcp-port.mjs') $version $a.port
if ($LASTEXITCODE -ne 0) { throw "Setting the MCP port failed: $set" }
"port: $set"

$extra = @($ExtraArgs -split '\s+' | Where-Object { $_ })
# An app with a modelPort in apps.json gets Studio Pro's internal model service on 127.0.0.1 at that port, with a new
# token for every launch. box/model.mjs reads the token from %LOCALAPPDATA%\spb-box\<app>.model-token,
# a file only this Windows user can read. The token is also on Studio Pro's command line, which any process of this
# user can see, so it keeps out other users and the network, not this user's own programs.
if ($a.modelPort) {
  $token = [guid]::NewGuid().ToString()
  $dir = Join-Path $env:LOCALAPPDATA 'spb-box'
  New-Item -ItemType Directory -Force $dir | Out-Null
  $tokenFile = Join-Path $dir "$App.model-token"
  Set-Content -LiteralPath $tokenFile -Value "$($a.modelPort) $token" -NoNewline -Encoding ascii
  # a native command doesn't throw on failure, so check: an unprotected token file is a reason to stop
  icacls $tokenFile /inheritance:r /grant:r "$($env:USERNAME):F" | Out-Null
  if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $tokenFile -Force; throw "Couldn't restrict $tokenFile to $($env:USERNAME) (icacls exit $LASTEXITCODE); not launching" }
  $extra += @("--web-server-port=$($a.modelPort)", '--web-server-host=127.0.0.1', "--web-server-access-token=$token")
  "model service: 127.0.0.1:$($a.modelPort), token in $tokenFile"
}
$before = @($all.ProcessId)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
# SPB-022: Studio Pro may stop at its "Mendix Studio Pro - Sign In" window before opening the app. Click its
# "Sign In Later" button, but only in a studiopro process that started after this launch (never one that was already
# running) of this version, and only while waiting for the lock and MCP; if the window never shows, nothing changes.
function Skip-SignIn {
  # any failure (window closed or replaced mid-look) means "not clicked", never a stop
  try {
  $p = Get-Process studiopro -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*\$version\*" } |
    Where-Object { $before -notcontains $_.Id -and $_.MainWindowTitle -eq 'Mendix Studio Pro - Sign In' } |
    Select-Object -First 1
  if (-not $p) { return $false }
  $w = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
  $c = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'Sign In Later')
  $b = $w.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $c)
  if (-not $b) { return $false }
  $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); "sign-in: clicked Sign In Later (studiopro pid $($p.Id))" | Out-Host; $true
  } catch { $false }
}
$launched = Get-Date
$signInDeadline = $launched.AddMinutes(9); $signInDone = $false
Start-Process $studioPro -ArgumentList (@($a.args) + $extra + "`"$($a.mpr)`"") | Out-Null
# the process that's started can hand over to another, so trust the lock file, not the PID Start-Process returned;
# a lock left from an earlier session doesn't count, only one written after this launch
$deadline = (Get-Date).AddMinutes(5); $owner = $null
do {
  Start-Sleep -Seconds 3
  if (-not $signInDone -and (Get-Date) -lt $signInDeadline) { $signInDone = Skip-SignIn }
  $fresh = (Test-Path -LiteralPath $lock) -and ((Get-Item -LiteralPath $lock -Force).LastWriteTime -ge $launched.AddSeconds(-2))
  if ($fresh) { $owner = Get-LockHolder }
} until ($owner -or (Get-Date) -gt $deadline)
if (-not $owner) { throw "Timed out: $App's .mpr.lock wasn't rewritten by a running Studio Pro after the launch" }
"lock: $App is held by studiopro pid $($owner.Id)"

$deadline = (Get-Date).AddMinutes(4)
do { Start-Sleep -Seconds 5; if (-not $signInDone -and (Get-Date) -lt $signInDeadline) { $signInDone = Skip-SignIn }; $ping = node (Join-Path $here 'mcp-ping.mjs') $a.port; $ok = $LASTEXITCODE -eq 0 } until ($ok -or (Get-Date) -gt $deadline)
"mcp: $ping"
if (-not $ok) { throw "Studio Pro is open but its MCP server on $($a.port) didn't answer with the app open" }
