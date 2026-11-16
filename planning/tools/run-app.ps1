# Starts or stops an app from tools\apps.json through Studio Pro's Run menu (Run Locally / Stop), then proves it:
# start waits for the app's URL to answer 200; stop waits until Studio Pro's Run > Stop is greyed out again and the
# port is closed. Fails with a plain message, exit 1, when that doesn't happen in time or when Studio Pro opens any
# named window other than its run progress and notifications.
# Stop is decided by Run > Stop being enabled, not by the port: an app that is still starting isn't listening yet.
# The app must already be open (planning\tools\open-app.ps1). The Run menu items are found by name.
# Usage: powershell -File planning\tools\run-app.ps1 -App throwaway -Action start|stop [-TimeoutSec 300] [-Port 8080]
param([Parameter(Mandatory)][string]$App, [Parameter(Mandatory)][ValidateSet('start', 'stop')][string]$Action,
      [int]$TimeoutSec = 300, [int]$Port = 0)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $here 'ui-automation.ps1')
$cfg = Get-Content (Join-Path $here 'apps.json') -Raw | ConvertFrom-Json
$a = $cfg.apps.$App
if (-not $a) { throw "No app '$App' in apps.json" }
function Fail([string]$msg) { Write-Output "FAILED: $msg"; exit 1 }

# the Studio Pro that holds this app's lock
$holder = try { (Get-Content -LiteralPath "$($a.mpr).lock" -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
$sp = if ($holder) { Get-Process -Id $holder -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'studiopro' } }
if (-not $sp) { Fail "$App isn't open in Studio Pro; open it with planning\tools\open-app.ps1 first" }

# the port comes from the app's run configuration unless given
if (-not $Port) {
  $mx = Join-Path (Split-Path $cfg.studioPro) 'mx.exe'
  $dump = Join-Path $env:TEMP "run-app-$App-settings-$PID.json"
  Remove-Item -LiteralPath $dump -ErrorAction SilentlyContinue
  $ErrorActionPreference = 'Continue'  # mx writes progress to stderr, which 5.1 would turn into an error
  & $mx dump-mpr --unit-type 'Settings$ProjectSettings' --output-file $dump $a.mpr 2>&1 | Out-Null
  $mxExit = $LASTEXITCODE; $ErrorActionPreference = 'Stop'
  if ($mxExit -ne 0 -or -not (Test-Path -LiteralPath $dump)) { Fail "couldn't read the run configuration (mx dump-mpr exit $mxExit); pass -Port" }
  $ports = @([regex]::Matches((Get-Content -LiteralPath $dump -Raw), '"runtimePortNumber":(\d+)') | ForEach-Object { [int]$_.Groups[1].Value } | Sort-Object -Unique)
  Remove-Item -LiteralPath $dump -ErrorAction SilentlyContinue
  if ($ports.Count -ne 1) { Fail "the app has $($ports.Count) distinct run-configuration ports ($($ports -join ', ')); pass -Port" }
  $Port = $ports[0]
}
$url = "http://localhost:$Port/"
$listening = { [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) }
$expected = @('Run Project', 'Notification Stack')  # the run progress window and toasts
# Studio Pro's own top-level windows only; unnamed ones are menus and popups, not dialogs
$others = { @($AE::RootElement.FindAll($Kids, (Cond $AE::ProcessIdProperty $sp.Id)) | Where-Object {
      $_.Current.ControlType -eq $CT::Window -and $_.Current.NativeWindowHandle -ne $sp.MainWindowHandle -and $_.Current.Name -and $_.Current.Name -notin $expected }) }
# whether Run > Stop is enabled, read without pressing anything (it's enabled while the app runs or starts)
# The Run menu only lists its items while Studio Pro is in front (seen in testing: "Run > Stop not found" and "Run > Run Locally
# not found" both went away once it was brought forward), so every look at the menu brings it to the front first.
function Front { try { Assert-Front $sp } catch { Fail "couldn't bring Studio Pro to the front: $($_.Exception.Message)" } }
function Test-StopEnabled {
  Front
  $main = $AE::FromHandle($sp.MainWindowHandle)
  $m = $main.FindAll($Desc, (Cond $AE::NameProperty 'Run')) | Where-Object { $_.Current.ControlType -eq $CT::MenuItem } | Select-Object -First 1
  if (-not $m) { Fail "Run menu not found" }
  $pat = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern); $pat.Expand()
  try {
    $until = (Get-Date).AddSeconds(5)
    do { Start-Sleep -Milliseconds 400; $i = $m.FindAll($Desc, (Cond $AE::NameProperty 'Stop')) | Where-Object { $_.Current.ControlType -eq $CT::MenuItem } | Select-Object -First 1 } until ($i -or (Get-Date) -gt $until)
    if (-not $i) { Fail "Run > Stop not found" }
    $i.Current.IsEnabled
  } finally { $pat.Collapse() }
}

if ($Action -eq 'start') {
  if (& $listening) { Fail "something is already listening on port $Port; stop it first" }
  if (Test-StopEnabled) { Fail "the app is already running or starting (Run > Stop is enabled); stop it first" }
  Front
  try { Open-Menu $sp.Id 'Run' 'Run Locally' } catch { Fail "couldn't press Run > Run Locally: $($_.Exception.Message)" }
} else {
  if (-not (Test-StopEnabled)) {
    if (& $listening) { Fail "Run > Stop is greyed out but something is listening on port $Port; it isn't this Studio Pro's app" }
    "already stopped: Run > Stop is greyed out and nothing listens on port $Port"; exit 0
  }
  Front
  try { Open-Menu $sp.Id 'Run' 'Stop' } catch { Fail "couldn't press Run > Stop: $($_.Exception.Message)" }
}

$t0 = Get-Date
while (((Get-Date) - $t0).TotalSeconds -lt $TimeoutSec) {
  Start-Sleep -Seconds 3
  $w = & $others
  if ($w) {
    $shot = Join-Path $env:TEMP "run-app-$App-$(Get-Date -Format HHmmss).png"; Save-Shot $shot
    $text = ($w | ForEach-Object { $_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Text)) } | ForEach-Object { $_.Current.Name } | Where-Object { $_ } | Select-Object -Unique) -join ' | '
    Fail "Studio Pro opened '$(($w | ForEach-Object { $_.Current.Name }) -join "', '")' instead. It says: $text. Screenshot: $shot"
  }
  if ($Action -eq 'start') {
    $code = try { (Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 3).StatusCode } catch { $null }
    if ($code -eq 200) { "started: $url answered 200 after $([int]((Get-Date) - $t0).TotalSeconds) s"; exit 0 }
  } elseif (-not (& $listening) -and -not (Test-StopEnabled)) { "stopped: Run > Stop greyed out and port $Port closed after $([int]((Get-Date) - $t0).TotalSeconds) s"; exit 0 }
}
if ($Action -eq 'start') { Fail "the app didn't answer on $url within $TimeoutSec s (port listening: $(& $listening)). It may still be starting: run -Action stop" }
Fail "the app was still running after $TimeoutSec s (port listening: $(& $listening))"
