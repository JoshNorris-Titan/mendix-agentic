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

# Windows' process list for a WMI filter (Win32_Process), asked again a few times before giving up: at sign-in WMI can
# answer late (review of SPB-120). Throws when it never answers, so a caller refuses rather than seeing no processes.
$script:ProcessQueryTries = 7
$script:ProcessQueryPauseSeconds = 5
function Get-ProcessList([string]$Filter = "Name='studiopro.exe'") {
  for ($i = 1; ; $i++) {
    try { return @(Get-CimInstance Win32_Process -Filter $Filter -ErrorAction Stop) }
    catch {
      if ($i -ge $script:ProcessQueryTries) { throw "Windows' process list couldn't be read ($Filter; $i tries over about $(($i - 1) * $script:ProcessQueryPauseSeconds) s): $($_.Exception.Message)" }
      Start-Sleep -Seconds $script:ProcessQueryPauseSeconds
    }
  }
}

# Whether a Studio Pro's command line names this app's .mpr: by its file name (and its 8.3 short name), after a path
# separator, a double or single quote, a space or '=', and before a quote (or a quote after a backslash), a space or the
# end, so a full, relative or short path to it, quoted either way, all count (reviews of SPB-120). Another app
# with the same file name counts too: that only makes a lock look less stale, never more.
function Test-CommandLineNamesApp([string]$CommandLine, [string]$Mpr) {
  $leaves = @([IO.Path]::GetFileName($Mpr))
  try { $short = (New-Object -ComObject Scripting.FileSystemObject).GetFile($Mpr).ShortName; if ($short) { $leaves += $short } } catch {}
  foreach ($l in $leaves) { if ($CommandLine -match ('(?i)(^|[\\/"''\s=])' + [regex]::Escape($l) + '(\\?["'']|\s|$)')) { return $true } }
  $false
}

# A lock file's text, '' when it is empty (Get-Content gives nothing for an empty file). Throws when it can't be read.
function Read-LockText([string]$Path) { $t = Get-Content -LiteralPath $Path -Raw -ErrorAction Stop; if ($null -eq $t) { '' } else { [string]$t } }

# What the app's .mpr.lock says now (SPB-120): @{ state; pid; text; why }, where state is
#   none     there is no lock file;
#   live     its process is a running studiopro (any user's, elevated or not);
#   stale    it names a process that isn't running, or one that isn't Studio Pro (Windows gave the number to another
#            program after a crash), or it is empty or all zero bytes (what a power loss leaves), and no running Studio
#            Pro of any version names this app's .mpr on its command line (Test-CommandLineNamesApp). Studio Pro 11.12.6 asks such a process
#            whether it has exited, and one it may not open (a Windows service's) stops the app with "Oops! Access is denied";
#   unknown  it can't be told: the file can't be read or names no process (but isn't empty), Windows' process list can't be read, or a
#            running Studio Pro may have the app although the lock names another process. Never treated as stale.
# The process is looked up by name only, which Windows gives for every process; nothing is asked of the process itself,
# which is what an elevated one or another user's refuses. Two sources must agree that it isn't Studio Pro.
function Get-LockState([string]$Mpr) {
  $lock = "$Mpr.lock"
  $s = @{ state = 'none'; pid = $null; text = $null; why = '' }
  $unknown = { param($why) $s.state = 'unknown'; $s.why = $why; $s }
  try { $s.text = Read-LockText $lock }
  catch [System.Management.Automation.ItemNotFoundException] { return $s }
  catch { return (& $unknown "$lock can't be read ($($_.Exception.Message))") }
  $empty = -not $s.text.Trim([char[]]@(" ", "`t", "`r", "`n", [char]0, [char]0xFEFF))
  $names = @()
  if ($empty) { $what = "$lock is empty (what a power loss leaves)" }
  else {
    $id = try { ($s.text | ConvertFrom-Json -ErrorAction Stop).ProcessId } catch { $null }
    if (-not (($id -is [int] -or $id -is [long]) -and $id -gt 0)) { return (& $unknown "$lock names no process") }
    $s.pid = $id
    try { $names += @(Get-ProcessList "ProcessId=$id" | Where-Object { $_.ProcessId -eq $id } | ForEach-Object { "$($_.Name)" }) }
    catch { return (& $unknown "$lock names pid $id, and $($_.Exception.Message)") }
    try { $names += @(Get-Process -Id $id -ErrorAction Stop | ForEach-Object { "$($_.ProcessName)" }) }
    catch { if ($_.FullyQualifiedErrorId -notlike 'NoProcessFoundForGivenId*') { return (& $unknown "$lock names pid $id, which can't be looked up ($($_.Exception.Message))") } }
    $names = @($names | ForEach-Object { $_ -replace '\.exe$', '' })
    if ($names -contains 'studiopro') { $s.state = 'live'; $s.why = "$lock names a running Studio Pro (pid $id)"; return $s }
    if ($names -contains '') { return (& $unknown "$lock names pid $id, whose name can't be read") }
    $what = "$lock names pid $id, which $(if ($names.Count) { "is now $($names[0]), not Studio Pro" } else { "isn't running" })"
  }
  # a Studio Pro that has this app open some other way, or is stopped on a message about it, keeps the lock where it is
  try { $open = @(Get-ProcessList) }
  catch { return (& $unknown "$what, and the running Studio Pros can't be listed: $($_.Exception.Message)") }
  foreach ($p in $open) {
    if (-not $p.CommandLine) { return (& $unknown "$what, but Studio Pro pid $($p.ProcessId) doesn't show which app it was started on (elevated, or another user's?)") }
    if (Test-CommandLineNamesApp "$($p.CommandLine)" $Mpr) { return (& $unknown "$what, but Studio Pro pid $($p.ProcessId) was started on this app (or one with the same file name). Close that one first") }
  }
  $s.state = 'stale'
  $s.why = $what
  $s
}

# Removes the app's .mpr.lock when it is stale, saying so (Write-Host: Start-AppInStudioPro's output is its answer), just
# before a launch and inside the version's launch lock. Does nothing without a lock file; throws on a live one, on one it
# can't tell about, on one that changed while it was looked at, and when the file can't be removed.
function Remove-StaleLock([string]$Mpr, [string]$Name) {
  $s = Get-LockState $Mpr
  if ($s.state -eq 'none') { return }
  if ($s.state -ne 'stale') { throw "Not launching ${Name}: $($s.why)." }
  $now = try { Read-LockText "$Mpr.lock" } catch { $null }
  if ($now -cne $s.text) { throw "Not launching ${Name}: $Mpr.lock changed while it was being checked; something else is opening or closing the app." }
  try { Remove-Item -LiteralPath "$Mpr.lock" -Force -ErrorAction Stop }
  catch { throw "Not launching ${Name}: its stale lock couldn't be removed ($($s.why); $($_.Exception.Message))." }
  Write-Host "stale lock: removed $($s.why) (left by a Studio Pro that didn't close cleanly)"
}

# The Studio Pro version in an install path (...\Mendix\11.12.6\modeler\studiopro.exe), or $null.
function Get-PathVersion([string]$ExePath) {
  if ($ExePath -match '\\(\d+\.\d+\.\d+)[^\\]*\\modeler\\') { $Matches[1] } else { $null }
}

# Why an app name can't name its model-service token file, as one line, or $null when it can: the rule model.mjs's
# reader keeps (lib/model-token.mjs APP_NAME): ASCII letters, digits, "-", "_", "." and spaces, starting and ending with
# a letter, digit, "-" or "_", and no ".." (review of SPB-090: the writers and the reader now agree), and no Windows
# device name (CON, PRN, AUX, NUL, COM0-9, LPT0-9, any case, alone or before a dot, spaces between too: RESERVED_NAME, SPB-122).
function Get-ModelAppNameProblem([string]$App) {
  if ($App -cmatch '^[A-Za-z0-9_-](?:[A-Za-z0-9 _.-]*[A-Za-z0-9_-])?$' -and -not $App.Contains('..') -and $App -notmatch '^(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9]) *(?:\.|$)') { return $null }
  "autonomous.app '$App' can't name a model-service token: use letters, digits, '-', '_', '.' and spaces only (no '/', '\', ':' or '..'), and not a Windows device name such as CON, NUL or COM1, as in 'titan-time'."
}

# Why this app can't be launched now, as a list (empty when it can): the app already open (in this version, or in
# another, which must close without saving), a Studio Pro of the same version open (they share one port setting), or
# one whose version can't be read.
# -SideBySide (launch.mjs's sideBySide, a version in SIDE_BY_SIDE_VERSIONS): two Studio Pros of this version are proven
# to run side by side, each on its own port (SPB-049, 11.17.0; SPB-093, 11.15.0 and 11.12.6), so another one open is no reason to refuse; the launch
# is serialised by Enter-VersionLaunch instead. Every other refusal stays.
# -ModelApp (the launch's model-service app, when it starts that service): side by side, another checkout of the same
# app can be open in another Studio Pro of the version, and both use %LOCALAPPDATA%\mendix-agentic\<app>.model-token:
# this launch would overwrite the token the open one serves, and model.mjs would then write into whichever Studio Pro
# the token file names (review of SPB-049). So it refuses while a running Studio Pro was started with that file's token.
function Get-OpenProblems([string]$Version, [string]$Mpr, [string]$Name, [bool]$SideBySide = $false, [string]$ModelApp = '') {
  $out = @()
  # the token's file is named after the app, by the same rule its reader keeps (lib/model-token.mjs APP_NAME)
  if ($ModelApp) { $bad = Get-ModelAppNameProblem $ModelApp; if ($bad) { $out += $bad } }
  $all = @(Get-ProcessList)
  $held = Get-LockHolder $Mpr
  if ($held) {
    $p = $all | Where-Object { $_.ProcessId -eq $held.Id } | Select-Object -First 1
    $v = if ($p) { Get-PathVersion $p.ExecutablePath } else { $null }
    if ($v -and $v -ne $Version) {
      $out += "$Name is open in Studio Pro $v (pid $($held.Id)), not $Version. Close it there WITHOUT saving: saving would convert the model to $v."
    } else { $out += "$Name is already open (studiopro pid $($held.Id))." }
  }
  # no Studio Pro holds the app, but its lock can't be shown to be stale: don't guess (a stale one is removed by the launch)
  if (-not $held) {
    $lockState = Get-LockState $Mpr
    if (@('live', 'unknown') -contains $lockState.state) { $out += "$Name may be open: $($lockState.why). If no Studio Pro has it open, delete that file and launch again." }
  }
  # an elevated Studio Pro hides its path from an unelevated script; its version can't be told, so don't guess. Say why
  # and what fixes it (SPB-206: an agent session that runs elevated started one before 2.36.0, and the sign-in opener refused)
  $unknown = @($all | Where-Object { -not $_.ExecutablePath })
  if ($unknown) { $out += "A Studio Pro whose version can't be read is open (pid $($unknown.ProcessId -join ', ')): it runs elevated (started from an elevated session, such as an agent's or 'Run as administrator') or as another user, so this launch can't see which version or app it is. Close it first (in its own window, or from the session that opened it), or run this launch from an elevated PowerShell, which can see it." }
  $same = @($all | Where-Object { $_.ExecutablePath -like "*\$Version\*" -and (-not $held -or $_.ProcessId -ne $held.Id) })
  if ($same -and -not $SideBySide) { $out += "A Studio Pro $Version is already open (pid $($same.ProcessId -join ', ')). Close it first: they share one MCP port setting." }
  if ($SideBySide -and $ModelApp) {
    $tokenFile = Join-Path $env:LOCALAPPDATA "mendix-agentic\$ModelApp.model-token"
    $token = try { @((Get-Content -LiteralPath $tokenFile -Raw -ErrorAction Stop).Trim() -split '\s+')[1] } catch { $null }
    if ($token) {
      $using = @($all | Where-Object { $_.CommandLine -and "$($_.CommandLine)".Contains("--web-server-access-token=$token") -and (-not $held -or $_.ProcessId -ne $held.Id) })
      if ($using) { $out += "Studio Pro pid $($using.ProcessId -join ', ') serves $ModelApp's model service (another checkout of the app?). Both would use $tokenFile, so this launch would take that service's token and model.mjs would write into the wrong one. Close that Studio Pro first." }
    }
  }
  $out
}

# Windows' HTTP listener table as mcp-ports.mjs reads it: an object of <pid> = @(<port>, ...), or $null when it can't be
# read or lists no MCP port at all (not "nothing serves": the caller always has a Studio Pro that answered, so an empty
# table means a bad read; review of SPB-049).
function Get-McpPortTable {
  $json = node --no-warnings (Join-Path $PSScriptRoot 'mcp-ports.mjs')
  $all = try { "$json" | ConvertFrom-Json } catch { $null }
  if ($null -eq $all -or -not @($all.PSObject.Properties).Count) { return $null }
  $all
}

# The other Studio Pros of a version and the MCP ports each serves now: @{ <pid> = @(<port>, ...) } (from the listener
# table). A side-by-side launch reads it before and after, so one that moved is caught. $null when the table can't be
# read (with another Studio Pro of the version open): then nothing can be compared, and the launcher says so.
function Get-VersionMcpPorts([string]$Version, [int]$Except = 0) {
  $pids = @(Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'" | Where-Object { $_.ExecutablePath -like "*\$Version\*" -and $_.ProcessId -ne $Except } | ForEach-Object { $_.ProcessId })
  $out = @{}
  if (-not $pids.Count) { return $out }
  $all = Get-McpPortTable
  if ($null -eq $all) { return $null }
  foreach ($id in $pids) { $out[[int]$id] = @(if ($all."$id") { $all."$id" }) }
  $out
}

# What changed for the other Studio Pros of the version across a launch: one line per Studio Pro that served on a port
# before and doesn't now (closed in the meantime is fine). Empty when every one still serves where it did.
function Compare-VersionMcpPorts([hashtable]$Before, [hashtable]$After) {
  if ($null -eq $Before -or $null -eq $After) { return }
  foreach ($id in $Before.Keys) {
    $was = @($Before[$id]); if (-not $was.Count) { continue }
    if (-not (Get-Process -Id $id -ErrorAction SilentlyContinue)) { continue }
    $now = @($After[$id])
    $lost = @($was | Where-Object { $now -notcontains $_ })
    if ($lost.Count) { "Studio Pro pid $id served MCP on port $($lost -join ', ') before this launch and doesn't now (serves: $(if ($now.Count) { $now -join ', ' } else { 'none' })). Its session's .mcp.json no longer reaches it: check that Studio Pro's Preferences > AI > MCP Server, or reopen it." }
  }
}

# The launch lock's file for a version (the version made safe for a file name).
function Get-VersionLaunchLockFile([string]$Version) {
  Join-Path (Join-Path $env:LOCALAPPDATA 'Mendix') "launch-$($Version -replace '[^\w.-]', '_').lock"
}

# The per-version launch lock (SPB-049): every launch of one Studio Pro version holds it from the port write until its
# new Studio Pro answers on that port, so two launches on one version run one after the other and never both write the
# port at once. An open file with no sharing, in %LOCALAPPDATA%\Mendix\launch-<version>.lock: Windows releases it when
# the holder exits, however it ends, so a crashed launch never leaves it stuck. A second launch waits (up to
# $WaitSeconds, then refuses) rather than refusing at once. Returns the handle for Exit-VersionLaunch.
function Enter-VersionLaunch([string]$Version, [int]$WaitSeconds = 600) {
  $file = Get-VersionLaunchLockFile $Version
  New-Item -ItemType Directory -Force (Split-Path -Parent $file) | Out-Null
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

# How long a launch waits for the version's launch lock: 30 minutes for Josh's own launch (a launch can hold it from the
# checks inside it to its last port check: its app lock wait at the longest, launch.lockWaitMinutes' 15, the MCP wait's 4,
# and the side-by-side listener reads, about 26 minutes, so a second launch outwaits it; review round 2 of SPB-227),
# 2 minutes for one that holds
# the machine-wide input lock (a hands-off run's open-app.ps1, or open-studio-pro.ps1 run by locked-launch.mjs, which
# sets MENDIX_LAUNCH_UNDER_INPUT_LOCK), so it never keeps every other agent off the mouse and keyboard for long, and
# revive's REOPEN_TIMEOUT_MS outlasts the whole launch (review of SPB-049).
# The variable is read once, here, and removed, so the Studio Pro this launch starts (and its children) doesn't
# inherit it (review of SPB-049).
$script:LaunchWaitSeconds = 1800
$script:LockedLaunchWaitSeconds = 120
$script:LaunchUnderInputLock = $env:MENDIX_LAUNCH_UNDER_INPUT_LOCK -eq '1'
Remove-Item Env:MENDIX_LAUNCH_UNDER_INPUT_LOCK -ErrorAction SilentlyContinue
function Get-LaunchWaitSeconds([switch]$UnderInputLock) {
  if ($UnderInputLock -or $script:LaunchUnderInputLock) { $script:LockedLaunchWaitSeconds } else { $script:LaunchWaitSeconds }
}

# On a side-by-side version, the port guard (hold-mcp-port.mjs) runs in the background from the port write until the new
# Studio Pro listens on its port, putting the port back whenever another open Studio Pro of the version writes its row
# over it (SPB-049: one that had just started did, 22 s after the next launch's write, and the new one came up on the
# wrong port). It stops by itself once the port listens, when this launcher's process is gone, or after the launch's own
# window ($script:PortGuardSeconds: the longest wait for the app's lock, launch.lockWaitMinutes' 15 min, and 4 min for
# MCP, plus the run configuration); the
# launchers also stop it in their finally (Stop-PortGuard), so a launch that fails or throws never leaves it rewriting
# the port over the next launch's. Returns @{ proc; out } for Stop-PortGuard.
$script:PortGuardSeconds = 1170
function Start-PortGuard([string]$Version, [int]$Port) {
  $out = Join-Path $env:TEMP "hold-mcp-port-$($Version -replace '[^\w.-]', '_')-$Port-$PID.txt"
  $guard = Join-Path $PSScriptRoot 'hold-mcp-port.mjs'
  $proc = Start-Process node -ArgumentList @('--no-warnings', "`"$guard`"", $Version, $Port, $script:PortGuardSeconds, $PID) -WindowStyle Hidden -PassThru -RedirectStandardOutput $out
  @{ proc = $proc; out = $out }
}

# Waits up to $WaitMs for the guard to have stopped by itself, stops it if it hasn't, and returns what it printed (each
# put-back is a line). Safe to call twice (the launchers call it after the MCP wait and again in their finally).
function Stop-PortGuard($Guard, [int]$WaitMs = 10000) {
  if (-not $Guard -or $Guard.done) { return }
  $Guard.done = $true
  try { if (-not $Guard.proc.WaitForExit($WaitMs)) { $Guard.proc.Kill(); $null = $Guard.proc.WaitForExit(5000) } } catch {}
  @(Get-Content -LiteralPath $Guard.out -ErrorAction SilentlyContinue)
  Remove-Item -LiteralPath $Guard.out -ErrorAction SilentlyContinue
}

# Whether the port's MCP server is the given Studio Pro's own (the listener table names the process), so a launch proves
# its port serves this app and not another Studio Pro of the version. $null when the table can't be read (or lists no
# MCP port at all, which after a port that answered is a bad read): the launchers refuse on that too, side by side.
# One slow or failed read isn't enough to refuse a good launch: it reads up to $script:PortTableTries times,
# $script:PortTableRetryPauseSeconds apart (each read up to 60 s, NETSH_SLOW_MS; about 3 minutes at most).
$script:PortTableTries = 3
$script:PortTableRetryPauseSeconds = 5
function Test-PortServedBy([int]$Port, [int]$ProcessId) {
  for ($i = 1; $i -le $script:PortTableTries; $i++) {
    $all = Get-McpPortTable
    if ($null -ne $all) { return (@($all."$ProcessId") -contains $Port) }
    if ($i -lt $script:PortTableTries) { Start-Sleep -Seconds $script:PortTableRetryPauseSeconds }
  }
  $null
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
  $bad = Get-ModelAppNameProblem $App
  if ($bad) { throw $bad }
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

# Whether this PowerShell runs elevated: with UAC on, only an elevated token is in the Administrators role.
function Test-Elevated {
  ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

# Whether this Windows user has a session on this machine (at the screen, or disconnected), which a task with
# -LogonType Interactive needs to run in, judged only by what query.exe says: $true when it lists a session of this
# user; $false when it says "No User exists for *" (no session on the machine at all, as from SSH only after a restart),
# or exits 0 listing only other users' sessions; $null when it can't be told (no query.exe, or any other failure).
# With another user at the screen and this user signed in nowhere, query.exe lists that user's session and exits 1
# without "No User exists", so this is $null (a known limit): the task is tried, never runs, and the start falls back
# after $script:UnelevatedStartSeconds (30 s) instead of at once. Its stderr never stops the caller, whose $ErrorActionPreference
# may be 'Stop' (in Windows PowerShell 5.1 a native program's stderr is then a terminating error; review of SPB-206).
function Test-UserSignedIn {
  $q = Join-Path $env:SystemRoot 'System32\query.exe'
  if (-not (Test-Path -LiteralPath $q)) { return $null }
  $ErrorActionPreference = 'Continue'
  $lines = try { @(& $q user 2>&1 | ForEach-Object { "$_" }) } catch { return $null }
  $code = $LASTEXITCODE
  $me = [regex]::Escape($env:USERNAME)
  if (@($lines | Where-Object { $_ -match "^[ >]$me\s" }).Count) { return $true }
  if (@($lines | Where-Object { $_ -match 'No User exists' }).Count) { return $false }
  if ($code -eq 0) { return $false }
  $null
}

# The processes of this program started at or after a time that may be this launch's: the same file (a path that can't
# be read counts), and a command line that carries these arguments (one that can't be read counts too: it can't be
# ruled out). A Studio Pro opened by hand, on another app, isn't one; one opened by hand on the same app with the same
# arguments, or a process the started one handed over to with other arguments, can't be told apart (review of SPB-206).
function Get-StartedSince([string]$FilePath, [datetime]$Since, [string]$Arguments) {
  $leaf = [IO.Path]::GetFileName($FilePath)
  $want = "$Arguments".Trim()
  @(Get-CimInstance Win32_Process -Filter "Name='$($leaf -replace "'", "''")'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CreationDate -ge $Since -and (-not $_.ExecutablePath -or [string]::Equals($_.ExecutablePath, $FilePath, [StringComparison]::OrdinalIgnoreCase)) } |
    Where-Object { -not $_.CommandLine -or -not $want -or "$($_.CommandLine)".Contains($want) })
}

# Removes the one-off start tasks a launcher left when it was killed before its own clean-up ran: "mendix-agentic start
# <pid> <id>" whose launcher pid no longer runs (a later process given that pid keeps it until it ends too).
function Remove-OrphanStartTasks {
  foreach ($t in @(Get-ScheduledTask -TaskName 'mendix-agentic start *' -ErrorAction SilentlyContinue)) {
    if ($t.TaskName -notmatch '^mendix-agentic start (\d+) [0-9a-f]+$') { continue }
    if ([int]$Matches[1] -eq $PID -or (Get-Process -Id ([int]$Matches[1]) -ErrorAction SilentlyContinue)) { continue }
    Unregister-ScheduledTask -TaskName $t.TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (-not (Get-ScheduledTask -TaskName $t.TaskName -ErrorAction SilentlyContinue)) { Write-Host "removed a start task a killed launcher left: $($t.TaskName)" }
  }
}

# Starts a program at normal level from an elevated session (SPB-206). A Studio Pro started from an elevated session runs
# elevated too, and a normal-level launcher (the studio boxes' sign-in opener, Josh's own) can't read its path, so it
# refuses while that one is open. Task Scheduler runs a one-off task as this user at the normal level, in this user's
# session (the same as the boxes' "Open Studio Pro" tasks), whose action is the program itself with its arguments: no
# PowerShell runs, so no PowerShell command line (which Windows PowerShell writes into its event log, readable by every
# signed-in user) ever carries the arguments, and Studio Pro's model-service token with them. The arguments are in the
# task's definition (readable by this user, administrators and SYSTEM) only until the program is running, then the task is
# removed; removing it doesn't stop the program, and the task has no time limit. A launcher killed before its clean-up
# leaves its task; the next start removes it (Remove-OrphanStartTasks). The program runs in -WorkingDirectory (the
# launcher's own folder, as Start-Process would) with this user's own environment, not the launcher's: a variable the
# launcher set isn't passed on. Task Scheduler expands %NAME% in a task's arguments, which Start-Process doesn't, so a
# start whose program, arguments or folder has a "%" doesn't take this route.
# Returns $true once the program runs (or ran and ended with 0). Returns $false, starting nothing, so the caller can
# start it as before: for a "%", when this user has no session to run it in, when the task can't be made or started,
# and when it hasn't run within $script:UnelevatedStartSeconds (the task is removed, which drops a run still waiting and
# doesn't stop one that has begun, then the program is looked for for $script:LateStartLookSeconds more). Throws when
# the program failed to start, or started late (it is named, and not started again).
$script:UnelevatedStartSeconds = 30
$script:LateStartLookSeconds = 8
function Start-Unelevated([string]$FilePath, [string]$Arguments, [string]$WorkingDirectory = (Get-Location).ProviderPath) {
  if ("$FilePath$Arguments$WorkingDirectory".Contains('%')) { Write-Host "WARN a '%' in the program, its arguments or its folder would be read by Task Scheduler as a variable, so the normal-level task isn't used"; return $false }
  if ((Test-UserSignedIn) -eq $false) { Write-Host "WARN $env:USERNAME has no session on this machine (signed in over SSH only?), so a normal-level task can't run"; return $false }
  Remove-OrphanStartTasks
  $name = "mendix-agentic start $PID $([guid]::NewGuid().ToString('N').Substring(0, 8))"
  $since = (Get-Date).AddSeconds(-1)
  $removed = $false
  try {
    try {
      $actionArgs = @{ Execute = $FilePath }
      if ($Arguments) { $actionArgs.Argument = $Arguments }
      if ($WorkingDirectory -and (Test-Path -LiteralPath $WorkingDirectory -PathType Container)) { $actionArgs.WorkingDirectory = $WorkingDirectory }
      $action = New-ScheduledTaskAction @actionArgs
      $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
      $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
      $null = Register-ScheduledTask -TaskName $name -Action $action -Principal $principal -Settings $settings -ErrorAction Stop
    } catch { Write-Host "WARN couldn't make a normal-level task to start $([IO.Path]::GetFileName($FilePath)) ($($_.Exception.Message))"; return $false }
    try { Start-ScheduledTask -TaskName $name -ErrorAction Stop }
    catch { Write-Host "WARN couldn't start the normal-level task ($($_.Exception.Message))"; return $false }
    # 267011 (0x41303) is "has not run yet"; 267009 (0x41301) is "running"
    $until = (Get-Date).AddSeconds($script:UnelevatedStartSeconds)
    while ($true) {
      $info = Get-ScheduledTaskInfo -TaskName $name -ErrorAction SilentlyContinue
      $state = "$((Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue).State)"
      if ($state -eq 'Running') { return $true }
      if ($info -and @(267011, 267009) -notcontains $info.LastTaskResult) {
        if ($info.LastTaskResult -eq 0) { return $true }
        throw "The normal-level task couldn't start $FilePath (result $($info.LastTaskResult)); not starting it another way"
      }
      if ((Get-Date) -gt $until) { break }
      Start-Sleep -Milliseconds 500
    }
    # Not run in time: remove the task, which drops a run still waiting and doesn't stop one that has just begun, then
    # look for the program a while longer; one that started after all is named, never started a second time
    Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue; $removed = $true
    $lookUntil = (Get-Date).AddSeconds($script:LateStartLookSeconds)
    do {
      Start-Sleep -Seconds 1
      $late = @(Get-StartedSince $FilePath $since $Arguments)
      if ($late.Count) { throw "The normal-level task started $FilePath late (pid $($late.ProcessId -join ', ')), after this launch had stopped waiting ($($script:UnelevatedStartSeconds) s): it runs outside this launch's checks; close it and launch again" }
    } until ((Get-Date) -gt $lookUntil)
    Write-Host "WARN the normal-level task didn't run within $($script:UnelevatedStartSeconds) s (state $state); it was removed and nothing started in the $($script:LateStartLookSeconds) s after"
    $false
  } finally { if (-not $removed) { Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue } }
}

# Starts Studio Pro with its arguments (one string, already quoted), at normal level when this session is elevated
# (SPB-206), so a normal-level launcher can still see it. If the normal-level start can't be made, it starts as before,
# elevated, and warns that until it closes a normal-level launcher refuses to open another beside it.
function Start-StudioProProcess([string]$StudioPro, [string]$Arguments) {
  if (Test-Elevated) {
    if (Start-Unelevated $StudioPro $Arguments) { Write-Host "started at normal level (this session is elevated; SPB-206)"; return }
    Write-Host "WARN starting Studio Pro elevated, as this session is: until it closes, a normal-level launcher (the studio boxes' sign-in opener, an unelevated shell) refuses to open another Studio Pro beside it"
  }
  if ($Arguments) { Start-Process $StudioPro -ArgumentList $Arguments | Out-Null } else { Start-Process $StudioPro | Out-Null }
}

# Starts Studio Pro on the app and waits until its .mpr.lock is rewritten after the launch and names a live studiopro.
# The started process can hand over to another, so the lock is trusted, not the PID Start-Process returns; a lock
# left from an earlier session doesn't count. Returns the owning process, with LockSeconds: how long after the launch
# the lock named it. A stale lock is removed first (SPB-120).
# -LockWaitMinutes: how long to wait, counted from the launch (launch.mjs lockWaitMinutes, the project's
# launch.lockWaitMinutes, default 10; SPB-227: 11.17.0 on studio-box-2 once took about 6 min 08 s to open an app, past the
# old fixed 5). A timeout says how long it waited and whether the Studio Pro this launch started is still running.
# -LockWaitMinutes not given, or $null, is the default; anything not a number above 0 and at most a day is refused before
# the start (review round 2 of SPB-227).
# Known limit: the wait ends early once no Studio Pro this launch started has run for $script:AppLockGoneGraceSeconds (30 s)
# in a row, so a handover from the started process to another with a longer gap reads as a crash: the launch fails while
# the new Studio Pro may still open the app; close it and launch again.
$script:AppLockWaitMinutes = 10
# The most a caller may ask for (a day; the project setting stops at 15), so a huge value is refused before the start
# instead of failing after it (review of SPB-226). And a Studio Pro of this launch that has stopped ends the wait early:
# once none has run for $script:AppLockGoneGraceSeconds in a row (the started process can hand over to another, so a
# short gap is allowed), the launch fails then, not at the end of the wait.
$script:AppLockWaitMaxMinutes = 1440
$script:AppLockGoneGraceSeconds = 30
# The ids of the Studio Pros this launch started: the same studiopro.exe and not running before. -Processes is the list
# (Get-Process studiopro), given so a test can hand in its own.
function Get-LaunchedStudioPros([string]$StudioPro, [int[]]$Before, $Processes) {
  $exe = [IO.Path]::GetFullPath($StudioPro)
  @(@($Processes) | Where-Object { $_ -and @($Before) -notcontains $_.Id -and [string]::Equals("$($_.Path)", $exe, [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { [int]$_.Id })
}
function Start-AppInStudioPro([string]$StudioPro, [string[]]$ArgList, [string]$Mpr, [string]$Name, $LockWaitMinutes = $null) {
  $given = $LockWaitMinutes
  if ($null -eq $given -or "$given" -eq '') { $LockWaitMinutes = [double]$script:AppLockWaitMinutes }
  else {
    $LockWaitMinutes = $null
    if ($given -is [string]) { $d = 0.0; if ([double]::TryParse($given.Trim(), [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$d)) { $LockWaitMinutes = $d } }
    elseif ($given -is [ValueType]) { $LockWaitMinutes = $given -as [double] }
  }
  if ($null -eq $LockWaitMinutes -or [double]::IsNaN($LockWaitMinutes) -or -not ($LockWaitMinutes -gt 0 -and $LockWaitMinutes -le $script:AppLockWaitMaxMinutes)) {
    throw "Not launching ${Name}: the wait for its .mpr.lock must be a number of minutes more than 0 and at most $($script:AppLockWaitMaxMinutes) (got $given)."
  }
  $lock = "$Mpr.lock"
  Remove-StaleLock $Mpr $Name
  $before = @(Get-Process studiopro -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  $launched = Get-Date
  Start-StudioProProcess $StudioPro ((@($ArgList) + "`"$Mpr`"") -join ' ')
  $deadline = $launched.AddMinutes($LockWaitMinutes); $owner = $null; $goneSince = $null; $gone = $false
  do {
    Start-Sleep -Seconds 3
    $fresh = (Test-Path -LiteralPath $lock) -and ((Get-Item -LiteralPath $lock -Force).LastWriteTime -ge $launched.AddSeconds(-2))
    if ($fresh) { $owner = Get-LockHolder $Mpr }
    if (-not $owner) {
      if (@(Get-LaunchedStudioPros $StudioPro $before (Get-Process studiopro -ErrorAction SilentlyContinue)).Count) { $goneSince = $null }
      elseif (-not $goneSince) { $goneSince = Get-Date }
      elseif (((Get-Date) - $goneSince).TotalSeconds -ge $script:AppLockGoneGraceSeconds) { $gone = $true }
    }
  } until ($owner -or $gone -or (Get-Date) -gt $deadline)
  $seconds = [int]((Get-Date) - $launched).TotalSeconds
  if (-not $owner) {
    $mine = @(Get-LaunchedStudioPros $StudioPro $before (Get-Process studiopro -ErrorAction SilentlyContinue))
    $still = if ($mine.Count) { "the Studio Pro this launch started (pid $($mine -join ', ')) is still running: it may still be opening the app; close it, or set a longer launch.lockWaitMinutes in .claude/mendix-project.json (up to 15), then launch again" }
      else { "no Studio Pro this launch started is running" }
    if ($gone) { throw "Studio Pro stopped $seconds s after the launch, before $Name's .mpr.lock named it: $still (it crashed or was closed; see its log)" }
    throw "Timed out after $seconds s (lock wait $LockWaitMinutes min): $Name's .mpr.lock wasn't rewritten by a running Studio Pro after the launch; $still"
  }
  $owner | Add-Member -NotePropertyName LockSeconds -NotePropertyValue $seconds -Force -PassThru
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
# SPB-306: Studio Pro's Crash Report box, which a second one opened beside another now and then shows with no crash behind it, closed
# unsent (close-save.ps1 Close-CrashReport): what was done, or what to do; nothing when there is none. Never fails an open.
function Close-OpenCrashReport([int]$Id) {
  try {
    $ui = Join-Path $PSScriptRoot '..\..\autonomous\scripts'; . (Join-Path $ui 'main-window.ps1'); . (Join-Path $ui 'close-save.ps1')
    Close-CrashReport (Get-Process -Id $Id -ErrorAction Stop)
  } catch { }
}
function Wait-AppMcp([int]$Port, [int]$Minutes = 4) {
  $deadline = (Get-Date).AddMinutes($Minutes)
  do { Start-Sleep -Seconds 5; $ping = node (Join-Path $script:autoScripts 'mcp-ping.mjs') $Port; $ok = $LASTEXITCODE -eq 0 } until ($ok -or (Get-Date) -gt $deadline)
  @{ ok = $ok; line = "mcp: $ping" }
}
