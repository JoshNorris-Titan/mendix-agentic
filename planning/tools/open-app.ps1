# Opens one app from apps.json in Studio Pro with that app's MCP port. All apps on one Studio Pro version share a
# single MCP port setting, so this sets it just before launching, and only when no Studio Pro of that version is open,
# unless the version is proven to run two side by side (launch.mjs SIDE_BY_SIDE_VERSIONS, from the suite's version table; SPB-094).
# Steps: refuse on the suite's checks (launch-core.ps1 Get-OpenProblems: the app already open, a Studio Pro of the
# version open on a version that isn't side by side, one whose version can't be read); take the version's launch lock
# (Enter-VersionLaunch) and check again; remove a stale .mpr.lock, one a crash left (Remove-StaleLock, SPB-120); back up Settings.sqlite and set the port (set-mcp-port.mjs), with the port
# guard side by side; launch; wait until the app's .mpr.lock is rewritten after the launch and names a
# live studiopro process, clicking "Sign In Later" if Studio Pro's sign-in window shows (SPB-022); wait until the MCP port answers with the app open (mcp-ping.mjs);
# side by side, prove the port is the new Studio Pro's own and the version's others kept theirs; release the lock.
# Usage: powershell -File planning\tools\open-app.ps1 -App <any key in apps.json: throwaway, brookfield, starter, starter-rehearsal, proof, brookfield-proof, tt-proof, ameristar-proof> [-ExtraArgs '--flag1 --flag2'] [-LockWaitMinutes <n>] [-WhatIf] [-Config <apps.json>]
#   -LockWaitMinutes is how long to wait, from the launch, for the app's .mpr.lock (default 10, at most 15; SPB-226: 11.17.0 on
#   studio-box-2 took about 6 minutes to open spb-072-proof, past the old fixed 5).
#   -WhatIf runs the read-only checks and prints where each setting came from and what it would do; it writes and starts nothing.
#   -ProveSideBySide opens a throwaway-<version> test app beside another of its version though that isn't proven yet (SPB-256).
#   -Config reads another apps.json (open-app.test.mjs uses one); the default is the one next to this script.
#   An entry's "hosts" lists the machines that keep its copy (laptop, studio-box-1, studio-box-2; SPB-217); a missing
#   .mpr is reported with them and this machine's label from "machines" (computer name -> label), so a copy kept on
#   another machine says where it is.
# An entry with "workspace" (a real project's folder, e.g. brookfield) takes its model port, Studio Pro arguments and
# token name from that workspace's .claude/mendix-project.json (autonomous.modelPort, autonomous.studioProArgs,
# autonomous.app), so the project file and apps.json can't drift apart (SPB-044). apps.json's own values are the
# fallback for any the project file lacks, and the only source for proof copies, which name no "workspace".
# Known limits (SPB-044 review): an argument that already contains inner quotes or ends in a backslash isn't escaped,
# so use plain arguments; a studioProArgs given as a string is one argument, so give an array; a modelPort
# written as 8895.0 is taken differently from the suite's launch.mjs; and the
# model-port clash check compares with apps.json's MCP port, not the project's mcpPort.
[CmdletBinding(SupportsShouldProcess = $true)]
param([Parameter(Mandatory)][string]$App, [string]$ExtraArgs = '', [string]$Config, [switch]$ProveSideBySide, [string]$LockWaitMinutes = '')
$ErrorActionPreference = 'Stop'
# a dry run stops before the first write itself; past here -WhatIf would only make the read-only cmdlets chatter
$dry = [bool]$WhatIfPreference; $WhatIfPreference = $false
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $Config) { $Config = Join-Path $here 'apps.json' }
$cfg = Get-Content -LiteralPath $Config -Raw | ConvertFrom-Json
$a = $cfg.apps.$App
if (-not $a) { throw "No app '$App' in $Config (known: $(($cfg.apps.PSObject.Properties.Name) -join ', '))" }
# SPB-100: an "mpr" or "workspace" starting "~/" (or "~\") is in this Windows user's own folder, so one entry fits the
# laptop (C:\Users\Josh) and studio-box (C:\Users\josh52); apps.mjs expandHome reads it the same way for the prove scripts
# A setup problem this script can name ends it with one plain line on stderr and exit 1, not a PowerShell error record.
function Stop-OpenApp([string]$Message) { [Console]::Error.WriteLine("open-app: $Message"); exit 1 }
# an entry with no "mpr" (or one that isn't a path) has nothing to open (SPB-122: it used to stop on a PowerShell error, exit 0)
if (-not ($a.mpr -is [string] -and $a.mpr.Trim())) { Stop-OpenApp "$App in $Config has no `"mpr`"; give it the full path of the app's .mpr file" }
# the lock wait (lock-wait.ps1): its default is $script:LockWaitDefaultMinutes; 0 or less, more than 15 (the port guard's window), or not a number is refused
# here, before anything is written or started (review of SPB-226)
. (Join-Path $here 'lock-wait.ps1')
# taken as text, so a value that isn't a number is the same one-line refusal, not a binding error (review round 2)
if ($LockWaitMinutes -eq '') { $LockWaitMinutes = $script:LockWaitDefaultMinutes }
$badWait = Get-LockWaitProblem $LockWaitMinutes; if ($badWait) { Stop-OpenApp $badWait }
$LockWaitMinutes = [double]::Parse("$LockWaitMinutes", [Globalization.CultureInfo]::InvariantCulture)
$mprFromHome = $a.mpr -match '^~([\\/]|$)'
function Resolve-Home([string]$p) {
  if ($p -notmatch '^~([\\/]|$)') { return $p }
  # unset, empty or not a full path ("C:x" is relative to C:'s current folder, "\x" has no drive): name the variable
  # rather than guess at a home folder (review of SPB-100; apps.mjs homeDir keeps the same rule)
  if ($env:USERPROFILE -notmatch '^([A-Za-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)') {
    Stop-OpenApp "USERPROFILE isn't set to a full path ('$($env:USERPROFILE)'), so $App's '$p' in $Config can't be resolved; run from a normal Windows session, or set USERPROFILE"
  }
  $rest = $p.Substring(1).TrimStart('\', '/')
  if ($rest) { Join-Path $env:USERPROFILE $rest } else { $env:USERPROFILE }
}
$a.mpr = Resolve-Home $a.mpr
if ($a.workspace) { $a.workspace = Resolve-Home $a.workspace }
if (-not (Test-Path -LiteralPath $a.mpr -PathType Leaf)) {
  $why = if ($mprFromHome) { " ('~' is USERPROFILE, $($env:USERPROFILE): is that this machine's user folder?)" } else { '' }
  # SPB-217: "hosts" names the machines that keep this copy, so a copy that lives on another machine says so
  $hosts = @($a.hosts | Where-Object { $_ -is [string] -and $_.Trim() })
  if ($hosts.Count) {
    # this machine by the same label "hosts" uses (apps.json "machines": computer name -> label), else its computer name
    $thisPc = $env:COMPUTERNAME; $label = if ($cfg.machines -and $thisPc) { $cfg.machines.$thisPc } else { $null }
    if (-not $label) { $label = "$thisPc (not in apps.json's machines)" }
    $why += "; apps.json keeps $App on $($hosts -join ', '), and this is $label"
  }
  Stop-OpenApp "$App's .mpr isn't at $($a.mpr)$why; fix $Config"
}
# an app may name its own Studio Pro version and exe (tt-proof is 11.12.2, ameristar-proof 11.15.0); otherwise the top-level ones
$version = if ($a.version) { $a.version } else { $cfg.version }
$studioPro = if ($a.studioPro) { $a.studioPro } else { $cfg.studioPro }

# the model port, arguments and token name: the project file's when the entry names a workspace that has one
$modelPort = $a.modelPort; $appArgs = @($a.args | Where-Object { $_ }); $tokenApp = $App
$from = @{ modelPort = 'apps.json'; args = 'apps.json'; tokenApp = 'the apps.json key' }
if ($a.workspace) {
  $projectFile = Join-Path $a.workspace '.claude\mendix-project.json'
  if (Test-Path -LiteralPath $projectFile) {
    $bad = "$projectFile isn't valid JSON; fix it or remove 'workspace' from $App in $Config"
    $project = try { Get-Content -LiteralPath $projectFile -Raw | ConvertFrom-Json } catch { throw $bad }
    # an empty file parses to nothing and a top-level [] to an array: neither is a project's settings
    if ($null -eq $project -or $project -isnot [System.Management.Automation.PSCustomObject]) { throw $bad }
    $auto = $project.autonomous
    # the project's modelPort counts only as the suite's launcher takes it (launch.mjs): with autonomous.app set, a
    # whole number above 0, and not the MCP port. Anything else is warned about and apps.json's model port is used.
    # A project with no modelPort at all uses apps.json's too, and its token is still named after autonomous.app.
    if ($auto -and $null -ne $auto.modelPort) {
      $mp = $auto.modelPort
      $isPort = ($mp -is [int] -or $mp -is [long]) -and $mp -gt 0
      if (-not $auto.app) { "WARN  $projectFile has autonomous.modelPort but no autonomous.app; using apps.json's model port" }
      elseif (-not $isPort) { "WARN  $projectFile has autonomous.modelPort $(ConvertTo-Json $mp -Compress), not a port number; using apps.json's model port" }
      elseif ($mp -eq $a.port) { "WARN  $projectFile has autonomous.modelPort $mp, the same as the MCP port; using apps.json's model port" }
      else { $modelPort = $mp; $from.modelPort = $projectFile }
    }
    if ($auto -and $null -ne $auto.studioProArgs) { $appArgs = @($auto.studioProArgs | Where-Object { $_ }); $from.args = $projectFile }
    # a non-string autonomous.app (a number, a list) is refused, as apps.mjs tokenAppFor refuses it (review of SPB-090)
    if ($auto -and $null -ne $auto.app -and $auto.app -isnot [string]) { Stop-OpenApp "$projectFile has autonomous.app $(ConvertTo-Json $auto.app -Compress), not a name; give it a name such as 'titan-time'" }
    if ($auto -and $auto.app) { $tokenApp = $auto.app; $from.tokenApp = $projectFile }
    if ($project.mcpPort -and $project.mcpPort -ne $a.port) { "WARN  $projectFile has mcpPort $($project.mcpPort) but apps.json opens $App on $($a.port); fix whichever is wrong" }
  } else { "WARN  $App names workspace $($a.workspace), which has no .claude\mendix-project.json; using apps.json's values" }
}
# The suite's model.mjs reads %LOCALAPPDATA%\mendix-agentic\<autonomous.app>.model-token (tokenFileFor), where every
# launcher writes it. The plan's own scripts (copy-client.mjs, prove-*.mjs, probe-*.mjs) read that same file through
# apps.mjs planToken (SPB-090), so this no longer also writes %LOCALAPPDATA%\spb-box\<apps.json key>.model-token: nothing
# reads it now, and a second copy of a token is one more that can outlive its launch (why model.mjs has no fallback).
$tokenFile = Join-Path (Join-Path $env:LOCALAPPDATA 'mendix-agentic') "$tokenApp.model-token"
"settings: model port $(if ($modelPort) { $modelPort } else { '(none)' }) from $($from.modelPort); args '$($appArgs -join ' ')' from $($from.args); token name $tokenApp from $($from.tokenApp)"

# SPB-094: the open-app checks and the launch lock are the suite's own (launch-core.ps1), so this opener and the suite's
# launchers agree: the app already open, a Studio Pro whose version can't be read, the app's model-service token served
# by another open Studio Pro, and another Studio Pro of the version open, except on a version proven to run two side by
# side (launch.mjs SIDE_BY_SIDE_VERSIONS, from the suite's version table), where every launch holds the version's launch lock from the port
# write until its MCP answers instead, with the port guard.
# every step from here asks Node.js (launch.mjs, set-mcp-port.mjs, mcp-ping.mjs): say so in one line if it's missing
if (-not (Get-Command node -CommandType Application -ErrorAction SilentlyContinue)) {
  Stop-OpenApp "node isn't on PATH; open-app.ps1 needs Node.js for the suite's launch checks. Install it, or add its folder to PATH, and run this again"
}
$core = [IO.Path]::GetFullPath((Join-Path $here '..\..\plugins\mendix-agentic\skills\open-studio-pro\scripts'))
. (Join-Path $core 'launch-core.ps1')
$launchMjs = ([Uri](Join-Path $core 'launch.mjs')).AbsoluteUri
$sbs = node --no-warnings --input-type=module -e "const m = await import(process.argv[1]); console.log(m.sideBySide(process.argv[2]) ? 'yes' : 'no')" $launchMjs $version
if ($LASTEXITCODE -ne 0 -or @('yes', 'no') -notcontains "$sbs") { throw "Couldn't ask launch.mjs whether Studio Pro $version runs side by side: $sbs" }
$sideBySide = "$sbs" -eq 'yes'
# prove-version.mjs's own question is whether an unproven version runs side by side, so its test apps may try it
if ($ProveSideBySide) { if ($App -notlike 'throwaway-*') { Stop-OpenApp "-ProveSideBySide is for a throwaway-<version> test app, not $App" }; $sideBySide = $true }
# the token file is named after $tokenApp: the same name rule as its reader (launch-core.ps1 Get-ModelAppNameProblem)
if ($modelPort) { $bad = Get-ModelAppNameProblem $tokenApp; if ($bad) { Stop-OpenApp $bad } }
$modelApp = if ($modelPort) { $tokenApp } else { '' }
if ($ProveSideBySide) { "side by side: trying it on Studio Pro $version, whether or not it is proven (-ProveSideBySide); the launch holds the version's launch lock and the port guard" }
elseif ($sideBySide) { "side by side: Studio Pro $version is proven to run two at once (launch.mjs SIDE_BY_SIDE_VERSIONS), so another one open is no reason to refuse; the launch holds the version's launch lock and the port guard" }
else { "not side by side: Studio Pro $version refuses while another Studio Pro $version is open (they share one MCP port setting)" }

# The machine checks the suite's launchers make (launch.mjs machineProblems): the app's MCP port already listening (a
# Studio Pro started on a taken port serves nothing, side by side or not) and too little free memory, as a list.
# A -WhatIf run may give the free memory in SPB_OPEN_APP_FREE_RAM_GB (open-app.test.mjs, so a busy machine can't
# change its results); a real launch always reads it.
function Get-MachineProblems {
  $ram = if ($dry -and $env:SPB_OPEN_APP_FREE_RAM_GB) { $env:SPB_OPEN_APP_FREE_RAM_GB } else { '' }
  $js = "const m = await import(process.argv[1]); const os = await import('node:os'); const port = Number(process.argv[2]); " +
    "const free = process.argv[3] ? Number(process.argv[3]) : os.freemem() / 1024 ** 3; " +
    "console.log(JSON.stringify(m.machineProblems({ port, portHolder: m.portListener(port), freeRamGB: free, minFreeRamGB: m.MIN_FREE_RAM_GB })))"
  $got = node --no-warnings --input-type=module -e $js $launchMjs $a.port $ram
  if ($LASTEXITCODE -ne 0) { throw "Couldn't ask launch.mjs for the machine checks: $got" }
  @(($got | Out-String | ConvertFrom-Json) | Where-Object { $_ })
}

$refusals = @()
# open-app.test.mjs sets SPB_OPEN_APP_SKIP_PROCESS_CHECK=1 so a Studio Pro open on the machine can't change its
# results; it counts only in a -WhatIf run, so a real launch always checks
$skipProcs = $dry -and $env:SPB_OPEN_APP_SKIP_PROCESS_CHECK -eq '1'
if ($skipProcs) { "WhatIf: skipping the open Studio Pro and machine checks (SPB_OPEN_APP_SKIP_PROCESS_CHECK=1)" }
else { $refusals += @(Get-OpenProblems $version $a.mpr $App $sideBySide $modelApp) + @(Get-MachineProblems) }
if ($refusals.Count -and -not $dry) { throw ($refusals -join ' ') }
$lock = "$($a.mpr).lock"

# Windows PowerShell 5.1's Start-Process joins its arguments with spaces and quotes none, so an argument with
# whitespace in it (a path in studioProArgs, say) is quoted here; one already in quotes is left as it is
function Format-Arg([string]$s) { if ($s -match '\s' -and $s -notmatch '^".*"$') { "`"$s`"" } else { $s } }
$extra = @($ExtraArgs -split '\s+' | Where-Object { $_ })
if ($dry) {
  foreach ($r in $refusals) { "REFUSE  $r" }
  "WhatIf: would back up Settings.sqlite and set Studio Pro $version's MCP port to $($a.port)"
  if ($modelPort) {
    "WhatIf: would write a new model service token to $tokenFile"
    $extra += @("--web-server-port=$modelPort", '--web-server-host=127.0.0.1', '--web-server-access-token=<token>')
  }
  $lockState = Get-LockState $a.mpr
  if ($lockState.state -eq 'stale') { "WhatIf: would remove the app's stale lock: $($lockState.why)" }
  "WhatIf: would wait up to $LockWaitMinutes min after the launch for $App's .mpr.lock"
  $cmd = (@("`"$studioPro`"") + @(@($appArgs) + $extra | ForEach-Object { Format-Arg $_ }) + @("`"$($a.mpr)`"")) -join ' '
  "WhatIf: would start $cmd"
  if ($refusals.Count) { "WhatIf: would not launch ($($refusals.Count) reason(s) above)."; exit 1 }
  exit 0
}

# One launch of the version at a time, from the port write until the new Studio Pro answers on it: the same lock file the
# suite's launchers take (launch-core.ps1 Enter-VersionLaunch, %LOCALAPPDATA%\Mendix\launch-<version>.lock). The checks
# run again inside it, since a launch that held it may just have opened this app.
$launch = Enter-VersionLaunch $version (Get-LaunchWaitSeconds)
$guard = $null
try {
$again = @(Get-OpenProblems $version $a.mpr $App $sideBySide $modelApp) + @(Get-MachineProblems)
if ($again.Count) { throw ($again -join ' ') }
# a lock left by a crash stops Studio Pro with "Access is denied" (SPB-120): the suite's own check, before anything is written
Remove-StaleLock $a.mpr $App
$all = @(Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'")
# the version's other Studio Pros and their MCP ports now (side by side), to show afterwards that none lost its port
$others = Get-VersionMcpPorts $version
$set = node --no-warnings (Join-Path $here 'set-mcp-port.mjs') $version $a.port
if ($LASTEXITCODE -ne 0) { throw "Setting the MCP port failed: $set" }
"port: $set"
# side by side, another open Studio Pro of the version may write its row over the port before this one reads it
$guard = if ($sideBySide) { Start-PortGuard $version $a.port }

# An app with a model port gets Studio Pro's internal model service on 127.0.0.1 at that port, with a new token for
# every launch, in a file only this Windows user can read. The token is also on Studio Pro's command line, which any
# process of this user can see, so it keeps out other users and the network, not this user's own programs.
# A failure from here on (writing the file, starting Studio Pro, the lock or MCP wait timing out) removes the
# token file, so none is left behind for a launch that didn't work.
$tokenFiles = @()
function Remove-TokenFiles { foreach ($t in $tokenFiles) { Remove-Item -LiteralPath $t -Force -ErrorAction SilentlyContinue } }
if ($modelPort) {
  $token = [guid]::NewGuid().ToString()
  $tokenFiles = @($tokenFile)
  foreach ($f in $tokenFiles) {
    try {
      New-Item -ItemType Directory -Force (Split-Path -Parent $f) | Out-Null
      Set-Content -LiteralPath $f -Value "$modelPort $token" -NoNewline -Encoding ascii
    } catch { Remove-TokenFiles; throw "Couldn't write $f ($($_.Exception.Message)); not launching" }
    # a native command doesn't throw on failure, so check: an unprotected token file is a reason to stop
    icacls $f /inheritance:r /grant:r "$($env:USERNAME):F" | Out-Null
    if ($LASTEXITCODE -ne 0) { Remove-TokenFiles; throw "Couldn't restrict $f to $($env:USERNAME) (icacls exit $LASTEXITCODE); not launching" }
  }
  $extra += @("--web-server-port=$modelPort", '--web-server-host=127.0.0.1', "--web-server-access-token=$token")
  "model service: 127.0.0.1:$modelPort, token in $tokenFile"
}
$before = @($all.ProcessId)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
. (Join-Path $PSScriptRoot '..\..\plugins\mendix-agentic\skills\autonomous\scripts\main-window.ps1')   # never a mouse hint (SPB-302)
# SPB-022: Studio Pro may stop at its "Mendix Studio Pro - Sign In" window before opening the app. Click its
# "Sign In Later" button, but only in a studiopro process that started after this launch (never one that was already
# running) of this version, and only while waiting for the lock and MCP; if the window never shows, nothing changes.
function Skip-SignIn {
  # any failure (window closed or replaced mid-look) means "not clicked", never a stop
  try {
  # the title of that window itself: MainWindowTitle is .NET's window's, which can be the hint
  $w = $null
  foreach ($p in Get-Process studiopro -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*\$version\*" -and $before -notcontains $_.Id }) {
    $h = $p.MainWindowHandle; if ($h -eq [IntPtr]::Zero) { continue }
    $e = [System.Windows.Automation.AutomationElement]::FromHandle($h); if ($e.Current.Name -eq 'Mendix Studio Pro - Sign In') { $w = $e; break }
  }
  if (-not $w) { return $false }
  $c = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'Sign In Later')
  $b = $w.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $c)
  if (-not $b) { return $false }
  $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); "sign-in: clicked Sign In Later (studiopro pid $($p.Id))" | Out-Host; $true
  } catch { $false }
}
$launched = Get-Date
$signInDeadline = Get-SignInDeadline $launched $LockWaitMinutes; $signInDone = $false
# from an elevated session, Studio Pro starts at normal level, so the boxes' sign-in opener can still see it, unless
# the start fell back to elevated, which it warns about (SPB-206)
try { Start-StudioProProcess $studioPro ((@(@($appArgs) + $extra | ForEach-Object { Format-Arg $_ }) + "`"$($a.mpr)`"") -join ' ') }
catch { Remove-TokenFiles; throw "Couldn't start $studioPro ($($_.Exception.Message))" }
# the process that's started can hand over to another, so trust the lock file, not the PID Start-Process returned;
# a lock left from an earlier session doesn't count, only one written after this launch (lock-wait.ps1 Wait-FreshLock)
# a Studio Pro of this launch that stops before the lock ends the wait early (after a short grace, for a handover)
$waited = Wait-AppLock -App $App -Mpr $a.mpr -Version $version -Launched $launched -Minutes $LockWaitMinutes -Before $before `
  -Holder { param($m) Get-LockHolder $m } -OnPoll { if (-not $script:signInDone -and (Get-Date) -lt $signInDeadline) { $script:signInDone = Skip-SignIn } }
$owner = $waited.owner
if (-not $owner) { Remove-TokenFiles; throw $waited.message }
"lock: $App is held by studiopro pid $($owner.Id) ($($waited.seconds) s after the launch)"

$deadline = (Get-Date).AddMinutes($script:McpWaitMinutes)
do { Start-Sleep -Seconds 5; if (-not $signInDone -and (Get-Date) -lt $signInDeadline) { $signInDone = Skip-SignIn }; $ping = node (Join-Path $here 'mcp-ping.mjs') $a.port; $ok = $LASTEXITCODE -eq 0 } until ($ok -or (Get-Date) -gt $deadline)
"mcp: $ping"
foreach ($g in @(Stop-PortGuard $guard)) { if ($g -match 'put back') { $g } }
# told before anything below can stop: a port that was lost matters most when this open failed
$after = Get-VersionMcpPorts $version $owner.Id
if ($null -eq $others -or $null -eq $after) { "note: Windows' listener table couldn't be read, so whether the version's other Studio Pros kept their ports wasn't checked" }
foreach ($m in @(Compare-VersionMcpPorts $others $after)) { "MOVED: $m" }
Close-OpenCrashReport $owner.Id
if (-not $ok) { Remove-TokenFiles; throw "Studio Pro is open but its MCP server on $($a.port) didn't answer with the app open. $((Get-McpFix $version $a.port) -join ' ')" }
# side by side, the port answers: prove it is this Studio Pro's own, and that every other one of the version still serves
# where it did (as the suite's launchers do; the listener table can take ~25 s to read, so only where another can be open)
# a port this launch can't prove is its own fails the launch like any other failure here: the token file goes too
if ($sideBySide) {
  $mine = Test-PortServedBy $a.port $owner.Id
  if ($mine -eq $false) { Remove-TokenFiles; throw "Port $($a.port) isn't served by the Studio Pro that opened $App (pid $($owner.Id)); don't write through it" }
  if ($null -eq $mine) { Remove-TokenFiles; throw "Windows' listener table couldn't be read, so whether port $($a.port) is served by the Studio Pro that opened $App (pid $($owner.Id)) isn't known; don't write through it" }
}
} finally { $null = Stop-PortGuard $guard 0; Exit-VersionLaunch $launch }
