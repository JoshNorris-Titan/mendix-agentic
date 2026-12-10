# The launch steps every Studio Pro launch in the suite shares: Josh's own (open-studio-pro.ps1) and a hands-off
# run's (autonomous/scripts/open-app.ps1). Dot-source it; each caller brings its own settings (launch.mjs).
# All apps on one Studio Pro version share a single MCP port setting, so the port is set just before launching, and
# only when no Studio Pro of that version is open.
$script:autoScripts = Join-Path $PSScriptRoot '..\..\autonomous\scripts'

# The studiopro process named in the app's .mpr.lock, or $null when the app isn't open.
function Get-LockHolder([string]$Mpr) {
  $id = try { (Get-Content -LiteralPath "$Mpr.lock" -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
  if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'studiopro' } }
}

# The Studio Pro version in an install path (...\Mendix\11.12.6\modeler\studiopro.exe), or $null.
function Get-PathVersion([string]$ExePath) {
  if ($ExePath -match '\\(\d+\.\d+\.\d+)[^\\]*\\modeler\\') { $Matches[1] } else { $null }
}

# Why this app can't be launched now, as a list (empty when it can): the app already open (in this version, or in
# another, which must close without saving), a Studio Pro of the same version open (they share one port setting), or
# one whose version can't be read.
# -SideBySide (launch.mjs's sideBySide, a version in SIDE_BY_SIDE_VERSIONS): two Studio Pros of this version are proven
# to run side by side, each on its own port (SPB-049, 11.17.0), so another one open is no reason to refuse; the launch
# is serialised by Enter-VersionLaunch instead. Every other refusal stays.
function Get-OpenProblems([string]$Version, [string]$Mpr, [string]$Name, [bool]$SideBySide = $false) {
  $out = @()
  $all = @(Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'")
  $held = Get-LockHolder $Mpr
  if ($held) {
    $p = $all | Where-Object { $_.ProcessId -eq $held.Id } | Select-Object -First 1
    $v = if ($p) { Get-PathVersion $p.ExecutablePath } else { $null }
    if ($v -and $v -ne $Version) {
      $out += "$Name is open in Studio Pro $v (pid $($held.Id)), not $Version. Close it there WITHOUT saving: saving would convert the model to $v."
    } else { $out += "$Name is already open (studiopro pid $($held.Id))." }
  }
  # an elevated Studio Pro hides its path from an unelevated script; its version can't be told, so don't guess
  $unknown = @($all | Where-Object { -not $_.ExecutablePath })
  if ($unknown) { $out += "A Studio Pro whose version can't be read is open (pid $($unknown.ProcessId -join ', '); elevated?). Close it first." }
  $same = @($all | Where-Object { $_.ExecutablePath -like "*\$Version\*" -and (-not $held -or $_.ProcessId -ne $held.Id) })
  if ($same -and -not $SideBySide) { $out += "A Studio Pro $Version is already open (pid $($same.ProcessId -join ', ')). Close it first: they share one MCP port setting." }
  $out
}

# The other Studio Pros of a version and the MCP ports each serves now: @{ <pid> = @(<port>, ...) } (mcp-ports.mjs,
# from Windows' HTTP listener table). A side-by-side launch reads it before and after, so one that moved is caught.
function Get-VersionMcpPorts([string]$Version, [int]$Except = 0) {
  $pids = @(Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'" | Where-Object { $_.ExecutablePath -like "*\$Version\*" -and $_.ProcessId -ne $Except } | ForEach-Object { $_.ProcessId })
  $out = @{}
  if (-not $pids.Count) { return $out }
  $json = node --no-warnings (Join-Path $PSScriptRoot 'mcp-ports.mjs')
  $all = try { "$json" | ConvertFrom-Json } catch { $null }
  foreach ($id in $pids) { $out[[int]$id] = @(if ($all -and $all."$id") { $all."$id" }) }
  $out
}

# What changed for the other Studio Pros of the version across a launch: one line per Studio Pro that served on a port
# before and doesn't now (closed in the meantime is fine). Empty when every one still serves where it did.
function Compare-VersionMcpPorts([hashtable]$Before, [hashtable]$After) {
  foreach ($id in $Before.Keys) {
    $was = @($Before[$id]); if (-not $was.Count) { continue }
    if (-not (Get-Process -Id $id -ErrorAction SilentlyContinue)) { continue }
    $now = @($After[$id])
    $lost = @($was | Where-Object { $now -notcontains $_ })
    if ($lost.Count) { "Studio Pro pid $id served MCP on port $($lost -join ', ') before this launch and doesn't now (serves: $(if ($now.Count) { $now -join ', ' } else { 'none' })). Its session's .mcp.json no longer reaches it: check that Studio Pro's Preferences > AI > MCP Server, or reopen it." }
  }
}

# The per-version launch lock (SPB-049): every launch of one Studio Pro version holds it from the port write until its
# new Studio Pro answers on that port, so two launches on one version run one after the other and never both write the
# port at once. An open file with no sharing, in %LOCALAPPDATA%\Mendix\launch-<version>.lock: Windows releases it when
# the holder exits, however it ends, so a crashed launch never leaves it stuck. A second launch waits (up to
# $WaitSeconds, then refuses) rather than refusing at once. Returns the handle for Exit-VersionLaunch.
function Enter-VersionLaunch([string]$Version, [int]$WaitSeconds = 600) {
  $dir = Join-Path $env:LOCALAPPDATA 'Mendix'
  New-Item -ItemType Directory -Force $dir | Out-Null
  $file = Join-Path $dir "launch-$($Version -replace '[^\w.-]', '_').lock"
  $until = (Get-Date).AddSeconds($WaitSeconds); $said = $false
  while ($true) {
    try {
      $fs = [IO.File]::Open($file, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
      $bytes = [Text.Encoding]::ASCII.GetBytes("{`"pid`":$PID,`"at`":`"$((Get-Date).ToUniversalTime().ToString('o'))`"}")
      $fs.SetLength(0); $fs.Write($bytes, 0, $bytes.Length); $fs.Flush()
      return $fs
    } catch [IO.IOException] {
      if ((Get-Date) -gt $until) { throw "Another launch of Studio Pro $Version held its launch lock ($file) for over $WaitSeconds s; not launching. Try again once it has finished." }
      if (-not $said) { Write-Host "waiting: another launch of Studio Pro $Version is setting its port and starting ($file); this one starts after it"; $said = $true }
      Start-Sleep -Seconds 2
    }
  }
}

function Exit-VersionLaunch($Handle) { if ($Handle) { try { $Handle.Dispose() } catch {} } }

# On a side-by-side version, the port guard (hold-mcp-port.mjs) runs in the background from the port write until the new
# Studio Pro listens on its port, putting the port back whenever another open Studio Pro of the version writes its row
# over it (SPB-049: one that had just started did, 22 s after the next launch's write, and the new one came up on the
# wrong port). It stops by itself once the port listens, or after 10 minutes. Returns @{ proc; out } for Stop-PortGuard.
function Start-PortGuard([string]$Version, [int]$Port) {
  $out = Join-Path $env:TEMP "hold-mcp-port-$($Version -replace '[^\w.-]', '_')-$Port-$PID.txt"
  $guard = Join-Path $PSScriptRoot 'hold-mcp-port.mjs'
  $proc = Start-Process node -ArgumentList @('--no-warnings', "`"$guard`"", $Version, $Port, 600) -WindowStyle Hidden -PassThru -RedirectStandardOutput $out
  @{ proc = $proc; out = $out }
}

# Waits up to 10 s for the guard to have stopped by itself and returns what it printed (each put-back is a line).
function Stop-PortGuard($Guard) {
  if (-not $Guard) { return }
  try { $null = $Guard.proc.WaitForExit(10000) } catch {}
  @(Get-Content -LiteralPath $Guard.out -ErrorAction SilentlyContinue)
  Remove-Item -LiteralPath $Guard.out -ErrorAction SilentlyContinue
}

# Whether the port's MCP server is the given Studio Pro's own (the listener table names the process), so a launch proves
# its port serves this app and not another Studio Pro of the version. $null when the table can't be read.
function Test-PortServedBy([int]$Port, [int]$ProcessId) {
  $json = node --no-warnings (Join-Path $PSScriptRoot 'mcp-ports.mjs')
  $all = try { "$json" | ConvertFrom-Json } catch { $null }
  if ($null -eq $all) { return $null }
  @($all."$ProcessId") -contains $Port
}

# Backs up %LOCALAPPDATA%\Mendix\Settings.sqlite and sets the version's MCP port (set-mcp-port.mjs). Returns its line.
function Set-VersionPort([string]$Version, [int]$Port) {
  $set = node --no-warnings (Join-Path $script:autoScripts 'set-mcp-port.mjs') $Version $Port
  if ($LASTEXITCODE -ne 0) { throw "Setting the MCP port failed: $set" }
  "port: $set"
}

# Studio Pro's internal model service (model.mjs) for an app: a new token for every launch, kept in
# %LOCALAPPDATA%\mendix-agentic\<app>.model-token, a file only this Windows user can read, and the start-up switches
# that turn the service on at 127.0.0.1:<port>. The token is also on Studio Pro's command line, which any process of
# this user can see, so it keeps out other users and the network, not this user's own programs. Prints one line;
# returns the switches to add. Josh's own launch and a hands-off run's both use it.
function Get-ModelServiceArgs([string]$App, [int]$Port) {
  $token = [guid]::NewGuid().ToString()
  $dir = Join-Path $env:LOCALAPPDATA 'mendix-agentic'
  New-Item -ItemType Directory -Force $dir | Out-Null
  $tokenFile = Join-Path $dir "$App.model-token"
  Set-Content -LiteralPath $tokenFile -Value "$Port $token" -NoNewline -Encoding ascii
  # a native command doesn't throw on failure, so check: an unprotected token file is a reason to stop
  icacls $tokenFile /inheritance:r /grant:r "$($env:USERNAME):F" | Out-Null
  if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $tokenFile -Force; throw "Couldn't restrict $tokenFile to $($env:USERNAME) (icacls exit $LASTEXITCODE); not launching" }
  Write-Host "model service: 127.0.0.1:$Port, token in $tokenFile"
  @("--web-server-port=$Port", '--web-server-host=127.0.0.1', "--web-server-access-token=$token")
}

# Starts Studio Pro on the app and waits until its .mpr.lock is rewritten after the launch and names a live studiopro.
# The started process can hand over to another, so the lock is trusted, not the PID Start-Process returns; a lock
# left from an earlier session doesn't count. Returns the owning process.
function Start-AppInStudioPro([string]$StudioPro, [string[]]$ArgList, [string]$Mpr, [string]$Name) {
  $lock = "$Mpr.lock"
  $launched = Get-Date
  Start-Process $StudioPro -ArgumentList (@($ArgList) + "`"$Mpr`"") | Out-Null
  $deadline = (Get-Date).AddMinutes(5); $owner = $null
  do {
    Start-Sleep -Seconds 3
    $fresh = (Test-Path -LiteralPath $lock) -and ((Get-Item -LiteralPath $lock -Force).LastWriteTime -ge $launched.AddSeconds(-2))
    if ($fresh) { $owner = Get-LockHolder $Mpr }
  } until ($owner -or (Get-Date) -gt $deadline)
  if (-not $owner) { throw "Timed out: $Name's .mpr.lock wasn't rewritten by a running Studio Pro after the launch" }
  $owner
}

# What to do when Studio Pro is open but its MCP server doesn't answer: the server can start and then be disposed
# a few seconds later while Preferences still shows the port, and only Studio Pro's log shows it.
function Get-McpFix([string]$Version, [int]$Port) {
  $log = Join-Path $env:LOCALAPPDATA "Mendix\log\$Version\log.txt"
  @(
    "Look at Studio Pro's log, $log, for the last 'MCP server started' line and an 'error accepting connection ... disposed object' after it:",
    "  Get-Content `"$log`" -Tail 80 | Select-String 'MCP|McpDedicated'",
    "If the server was disposed, or never started: in that Studio Pro, Preferences > AI > MCP Server, switch it off and on again (port $Port), and watch for a fresh 'MCP server started' line; or close Studio Pro and launch again."
  )
}

# Waits until the MCP port answers with the app open (mcp-ping.mjs). Returns @{ ok; line }.
function Wait-AppMcp([int]$Port, [int]$Minutes = 4) {
  $deadline = (Get-Date).AddMinutes($Minutes)
  do { Start-Sleep -Seconds 5; $ping = node (Join-Path $script:autoScripts 'mcp-ping.mjs') $Port; $ok = $LASTEXITCODE -eq 0 } until ($ok -or (Get-Date) -gt $deadline)
  @{ ok = $ok; line = "mcp: $ping" }
}
