# Starts or stops the workspace's app (config.ps1) through Studio Pro's Run menu (Run Locally / Stop), then proves it:
# start waits for the app's URL to answer 200; stop waits until Studio Pro's Run > Stop is greyed out again and the
# port is closed. Fails with a plain message, exit 1, when that doesn't happen in time or when Studio Pro opens any
# named window other than its run progress and notifications. One is answered: the question about unsaved documents a
# start can bring up, with Save and continue (run-question.ps1), unless a Question was open before the start.
# Its error box about the debugger, which can come up as the app stops, is closed and said, and the wait goes on
# (debugger-box.ps1, SPB-325); a stop that fails over any other window says whether the app still listens.
# Stop is decided by Run > Stop being enabled, not by the port: an app that is still starting isn't listening yet.
# The app must already be open (open-app.ps1). The Run menu items are found by name.
# Time: the wait ends within -TimeoutSec plus about one UI Automation timeout (75 s on 11.17), the most one round of
# checks can wait on a Studio Pro that doesn't answer (SPB-095), and longer when that question comes up: each search for it
# waits 75 s at most; reading the Run settings and pressing the menu come before.
# Usage: powershell -File run-app.ps1 [-App <app>] -Action start|stop [-TimeoutSec 300] [-Port 8080]
param([string]$App, [Parameter(Mandatory)][ValidateSet('start', 'stop')][string]$Action,
      [int]$TimeoutSec = 300, [int]$Port = 0)
$ErrorActionPreference = 'Stop'
$recording = $false
$pressed = ''   # what this run has already pressed, for a later failure's message (Front)
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $here 'run-app-ui.ps1')
. (Join-Path $here 'debugger-box.ps1')
try {   # the whole script holds the input lock; the finally at the end releases it
. (Join-Path $PSScriptRoot 'config.ps1'); $cfg = Get-AutoConfig; if (-not $App) { $App = $cfg.app }
$a = $cfg.apps.$App
if (-not $a) { throw "This workspace's app is '$($cfg.app)', not '$App'" }
# written past the pipeline: Test-StopEnabled is called inside conditions, which swallow a function's output, so every
# failure in it used to end the script without a word (SPB-273)
function Fail([string]$msg) {
  [Console]::Out.WriteLine("FAILED: $msg")
  # Stop was pressed and the app is gone, though it couldn't be confirmed: its address mustn't be used by a later step
  if ($pressed -and -not (& $listening)) { $null = Clear-AppUrl }
  exit 1
}

# start-record.mjs before|after: true when it worked, else its warning, if it gives one, is shown and the start goes on
function Write-StartRecord([string]$step) {
  $ErrorActionPreference = 'Continue'
  $said = & node --no-warnings (Join-Path $PSScriptRoot 'start-record.mjs') $step 2>&1 | ForEach-Object { "$_" }
  if ($LASTEXITCODE -eq 0) { if ($said) { [Console]::Out.WriteLine("$said") }; return $true }   # a note about old copies
  if ($env:MENDIX_AUTONOMOUS_RUN) { [Console]::Out.WriteLine("$said") }; $false
}

# the Studio Pro that holds this app's lock
$holder = try { (Get-Content -LiteralPath "$($a.mpr).lock" -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
$sp = if ($holder) { Get-Process -Id $holder -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'studiopro' } }
if (-not $sp) { Fail "$App isn't open in Studio Pro; open it with open-app.ps1 first" }

# the port comes from the app's run configuration unless given
if (-not $Port) {
  # MENDIX_MX when set, else the install folder's (config.mjs, lib/mx-path.mjs)
  if ($cfg.mxMissing) { Fail "couldn't read the run configuration: mx can't run: $($cfg.mxMissing); pass -Port" }
  $mx = $cfg.mx
  $dump = Join-Path $env:TEMP "run-app-$App-settings-$PID.json"
  Remove-Item -LiteralPath $dump -ErrorAction SilentlyContinue
  $ErrorActionPreference = 'Continue'  # mx writes progress to stderr, which 5.1 would turn into an error
  & $mx dump-mpr --unit-type 'Settings$ProjectSettings' --output-file $dump $a.mpr 2>&1 | Out-Null
  $mxExit = $LASTEXITCODE; $ErrorActionPreference = 'Stop'
  if ($mxExit -ne 0 -or -not (Test-Path -LiteralPath $dump)) { Fail "couldn't read the run configuration (mx dump-mpr exit $mxExit); pass -Port" }
  $ports = @([regex]::Matches((Get-Content -LiteralPath $dump -Raw), '"runtimePortNumber":(\d+)') | ForEach-Object { [int]$_.Groups[1].Value } | Sort-Object -Unique)
  Remove-Item -LiteralPath $dump -ErrorAction SilentlyContinue
  if (-not $ports.Count) { Fail "the run configuration names no port; pass -Port" }
} else { $ports = @($Port) }
# an app with several run configurations on different ports (Titan Time: 8080 and 8081) runs on whichever is
# active, which the model doesn't say: watch them all. Another app may hold one of them, so a port counts as this app's
# only when the process listening on it runs from this checkout (the runtime's command line names its deployment folder).
# with its trailing slash, so a sibling checkout whose folder name starts the same (main, main-2) doesn't count
$checkoutDir = (Split-Path -Parent $a.mpr).Replace('\', '/').ToLower().TrimEnd('/') + '/'
function Get-AppPorts {
  @(Get-NetTCPConnection -LocalPort $ports -State Listen -ErrorAction SilentlyContinue | Where-Object {
      $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$($_.OwningProcess)" -ErrorAction SilentlyContinue).CommandLine
      $cmd -and $cmd.Replace('\', '/').ToLower().Contains($checkoutDir) } | ForEach-Object { $_.LocalPort } | Sort-Object -Unique)
}
$listening = { [bool](Get-AppPorts) }
# <workspace>\.claude\state\app-url: where the app last answered, for role-screens, demos and the unit tests (as
# app-run.mjs writes it). Written when a start is proven; removed before a start and on a confirmed stop, so a later
# step never goes to a port nothing is on (SPB-076 review).
$appUrlFile = Join-Path $cfg.workspace '.claude\state\app-url'
function Clear-AppUrl { try { Remove-Item -LiteralPath $appUrlFile -Force -ErrorAction Stop } catch [Management.Automation.ItemNotFoundException] { } catch { "warn: couldn't remove .claude\state\app-url: $($_.Exception.Message)" } }
$where = if ($ports.Count -eq 1) { "http://localhost:$($ports[0])/" } else { "any of ports $($ports -join ', ')" }
$expected = @('Run Project', 'Notification Stack', 'Progress')  # the run progress windows and toasts
# Studio Pro's own windows, top-level and inside its main window (where 11.12.2 puts "The app cannot be deployed ...
# contains errors"); unnamed ones are menus and popups, not dialogs
# (SPB-095: through Find-Uia, with the filter inside it and its properties read with Read-Uia, so a Studio Pro that doesn't
# answer gives a TimeoutException, not a dialog silently taken for unnamed; $tries 1 = no retry, as the wait loop uses)
$isDialog = { (Read-Uia $_ ControlType) -eq $CT::Window -and (Read-Uia $_ NativeWindowHandle) -ne $sp.MainWindowHandle -and
              ($dlgName = Read-Uia $_ Name) -and $dlgName -notin $expected }
# one try also waits at most about one UI Automation timeout for a Studio Pro Windows says isn't responding (SPB-228)
$others = { param([int]$tries = $UiaTries)
  $hw = if ($tries -eq 1) { $UiaTimeoutSec } else { $UiaHungWaitSec }
  @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $sp.Id) "Studio Pro's windows" $isDialog -tries $tries -hungWaitSec $hw) +
    @(Find-Uia $AE::FromHandle($sp.MainWindowHandle) $Kids (Cond $AE::ControlTypeProperty $CT::Window) "the dialogs in Studio Pro's main window" $isDialog -tries $tries -hungWaitSec $hw) }
# Studio Pro's error box about its debugger among $w, closed: what was done, or nothing when it isn't there
function Clear-DebuggerBox($w) {
  $box = @($w | Where-Object { Test-DebuggerBox $_ }); if (-not $box.Count) { return }
  if (Close-DebuggerBox $box) { "note: Studio Pro showed an error box about its debugger (it couldn't talk to it); closed it" } else { $DebuggerBoxStays }
}
# For a stop another window got in the way of: whether the app stopped, by its port alone, which is given 30 s to close. An app that
# was still starting ($wasUp false) had no port open yet, so its closed port says nothing
function Get-StopState {
  for ($i = 0; $i -lt 30 -and (& $listening); $i++) { Start-Sleep -Seconds 1 }
  if (& $listening) { "The app hasn't stopped: it still listens on port $((Get-AppPorts) -join ', ')" }
  elseif (-not $wasUp) { "Whether the app stopped isn't known: it wasn't listening on $where yet when Stop was pressed (it was still starting), and isn't now; -Action stop again, once that window is closed, says" }
  else { "The app itself no longer listens on $where, so it has stopped as far as its port tells; -Action stop again, once that window is closed, says for certain" }
}
# whether Run > Stop is enabled, read without pressing anything (it's enabled while the app runs or starts)
# The Run menu only lists its items while Studio Pro is in front (seen in testing: "Run > Stop not found" and "Run > Run Locally
# not found" both went away once it was brought forward), so every look at the menu brings it to the front first.
function Front { try { Assert-Front $sp } catch { Fail "couldn't bring Studio Pro to the front: $($_.Exception.Message)$pressed" } }
# A query Studio Pro doesn't answer ends in FAILED: with Find-Uia's message ($tries per query; the wait loop passes 1).
# After a timeout the menu isn't collapsed (that would wait out another timeout) and nothing more is asked of it.
function Test-StopEnabled([int]$tries = $UiaTries) {
  $hw = if ($tries -eq 1) { $UiaTimeoutSec } else { $UiaHungWaitSec }   # as $others (SPB-228)
  Front
  $main = $AE::FromHandle($sp.MainWindowHandle)
  $m = try { Find-TopMenu $main 'Run' $tries $hw } catch { if (Test-UiaTimeout $_) { Fail $_.Exception.Message }; throw }
  if (-not $m) { Fail "Run menu not found" }
  $pat = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern)
  try { $pat.Expand() } catch { if (Test-UiaTimeout $_) { Fail "Studio Pro didn't answer UI Automation while opening the Run menu (0x80131505)." }; throw }
  $timedOut = $false
  try {
    $until = (Get-Date).AddSeconds(5)
    $isStop = Both (Cond $AE::NameProperty 'Stop') (Cond $AE::ControlTypeProperty $CT::MenuItem)
    do { Start-Sleep -Milliseconds 400
         $i = try { Find-Uia $m $Desc $isStop 'Run > Stop' -First -tries $tries -hungWaitSec $hw } catch { if (Test-UiaTimeout $_) { $timedOut = $true; Fail $_.Exception.Message }; throw }
    } until ($i -or (Get-Date) -gt $until)
    if (-not $i -and "$(try { Read-Uia $m ([Windows.Automation.ExpandCollapsePattern]::ExpandCollapseStateProperty) 'whether the Run menu opened' } catch { if (Test-UiaTimeout $_) { $timedOut = $true; Fail $_.Exception.Message }; throw })" -eq 'Collapsed') { Fail "the Run menu didn't open, so Stop couldn't be looked for" }
    if (-not $i) { Fail "Run > Stop not found" }
    try { Read-Uia $i IsEnabled 'whether Run > Stop is enabled' } catch { if (Test-UiaTimeout $_) { $timedOut = $true; Fail $_.Exception.Message }; throw }
  } finally { if (-not $timedOut) { Close-Menu $pat } }
}

# Studio Pro's question about unsaved documents, answered by a script of its own that takes the input lock, so this one
# gives it up meanwhile. What it says is printed before the lock is taken again, which can fail. An answered question, or
# one that has gone by then, returns nothing and the wait goes on; else the failure to report.
function Get-UnsavedFailure {
  Exit-UiInputLock; $ErrorActionPreference = 'Continue'
  $said = "$(& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'run-question.ps1') -Mpr $a.mpr 2>&1)"
  $code = $LASTEXITCODE; $ErrorActionPreference = 'Stop'
  if ($code -eq 0 -and $said -notlike 'ASKED:*') {
    if ($said) { [Console]::Out.WriteLine($said) }
    try { Assert-UiInputLock } catch { return "Studio Pro's question about unsaved documents is out of the way and the app may be starting, but this script can't go on watching it: $($_.Exception.Message)" }
    return
  }
  try { Assert-UiInputLock } catch {}
  if ($said) { $said } else { "couldn't look at Studio Pro's question about unsaved documents (exit $code)" }
}

try {   # its finally notes what a start did, however it ends
if ($Action -eq 'start') {
  if (& $listening) { Fail "this app is already listening on port $((Get-AppPorts) -join ', '); stop it first" }
  if (Test-StopEnabled) { Fail "the app is already running or starting (Run > Stop is enabled); stop it first" }
  Clear-AppUrl
  # a Java Windows hasn't been told about brings its question up as the app starts; said before, not found after (SPB-273)
  $ask = try { @(Get-ProgramsThatAsk | Where-Object { $_ -like '*\java*.exe' }) } catch { @() }
  if ($ask.Count) { "note: Windows may ask about Java as the app starts (no firewall rule yet for $($ask -join '; ')); windows-prompt.ps1 -Action rules lists them for Josh" }
  # one that is open already belongs to another step (a commit, a pull): answered below, it would send that step on
  $first = try { @(& $others | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -eq 'Question' }) } catch { if (Test-UiaTimeout $_) { Fail $_.Exception.Message }; throw }
  if ($first.Count) { Fail "Studio Pro already asks a question, from another step (a commit, a pull, a document being closed). Nothing was pressed and the app wasn't started: answer it in Studio Pro first" }
  Front
  # what this start does to the generated action files is noted, so that a hands-off run's commit can leave those out, and one
  # in a session Josh drives doesn't stop the next ticket or merge (start-record.mjs, SPB-299, SPB-307); the finally below notes the rest
  $recording = Write-StartRecord 'before'
  try { Open-Menu $sp.Id 'Run' 'Run Locally' } catch { Fail "couldn't press Run > Run Locally: $($_.Exception.Message)" }
} else {
  if (-not (Test-StopEnabled)) {
    if (& $listening) { Fail "Run > Stop is greyed out but a runtime from this checkout is listening on port $((Get-AppPorts) -join ', '); it isn't this Studio Pro's" }
    # left by an earlier stop, it would hold Studio Pro open when that is closed
    try { Clear-DebuggerBox (& $others 1) } catch { if (-not (Test-UiaTimeout $_)) { throw } }
    Clear-AppUrl
    "already stopped: Run > Stop is greyed out and this app isn't listening on $where"; exit 0
  }
  Front; $wasUp = & $listening
  try { Open-Menu $sp.Id 'Run' 'Stop' } catch { Fail "couldn't press Run > Stop: $($_.Exception.Message)" }
  $pressed = " Run > Stop had already been pressed, so the app may be down: once Studio Pro can come to the front, -Action stop again says whether it is."
}

$t0 = Get-Date; $uiaMissed = 0
while (((Get-Date) - $t0).TotalSeconds -lt $TimeoutSec) {
  Start-Sleep -Seconds 3
  # The dialog check gets one try (no retry), and a timed-out one is skipped for this round, not fatal: the app answering
  # (start) or Run > Stop greying out (stop) is the proof, and on 11.17 a start once failed here though the app had
  # started (SPB-095). The end message says so if the app never gets there. A round that met a timeout asks Studio Pro
  # nothing more, so a round costs at most one UI Automation timeout and the run ends within -TimeoutSec plus about that.
  $missedNow = $false
  $w = try { & $others 1 } catch { if (-not (Test-UiaTimeout $_)) { throw }; $uiaMissed++; $missedNow = $true; $null }
  if ($w) {
    $did = Clear-DebuggerBox $w
    if ($did -and $did -ne $DebuggerBoxStays) { $did; continue }   # any other window is seen in the next round
    $shot = Join-Path $env:TEMP "run-app-$App-$(Get-Date -Format HHmmss).png"; Save-Shot $shot
    $unread = '(Studio Pro did not answer when this was read)'
    $text = try { (@($w | ForEach-Object { Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'the texts of a dialog' -tries 1 -hungWaitSec $UiaTimeoutSec } | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ }) | Select-Object -Unique) -join ' | ' } catch { if (-not (Test-UiaTimeout $_)) { throw }; $unread }
    $names = if ($text -eq $unread) { $unread } else { try { ($w | ForEach-Object { Read-Uia $_ Name }) -join "', '" } catch { if (-not (Test-UiaTimeout $_)) { throw }; $unread } }
    if ($Action -eq 'start' -and $text -like '*contain unsaved changes*') { $no = Get-UnsavedFailure; if ($no) { Fail $no }; continue }
    Fail "Studio Pro opened '$names' instead. It says: $text.$(if ($did) { " $did." })$(if ($Action -eq 'stop') { " $(Get-StopState)." }) Screenshot: $shot"
  }
  if ($Action -eq 'start') {
    foreach ($appPort in Get-AppPorts) {
      $url = "http://localhost:$appPort/"
      $code = try { (Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 3).StatusCode } catch { $null }
      if ($code -eq 200) {
        # where the app answered: a run configuration on another port than 8080 was otherwise looked for on 8080 (SPB-076)
        try { New-Item -ItemType Directory -Force (Split-Path -Parent $appUrlFile) | Out-Null
              [IO.File]::WriteAllText($appUrlFile, "$url`n") } catch { "warn: couldn't write .claude\state\app-url: $($_.Exception.Message)" }
        "started: $url answered 200 after $([int]((Get-Date) - $t0).TotalSeconds) s"
        # the app starting is when Windows asks about its Java; left open, the question stops the next step (SPB-273)
        $q = try { Get-WindowsPrompt } catch { $null }; if ($q) { "note: the app is running, so don't start it again. A Windows question is open on the screen$(if ($q.Program) { " about $($q.Program)" }) and would stop the next step in Studio Pro. $(Get-PromptNext $q)" }
        exit 0
      }
    }
  } elseif (-not $missedNow -and ((Get-Date) - $t0).TotalSeconds -lt $TimeoutSec -and -not (& $listening) -and -not (Test-StopEnabled 1)) { Clear-AppUrl; "stopped: Run > Stop greyed out and this app no longer listening on $where after $([int]((Get-Date) - $t0).TotalSeconds) s"; exit 0 }
}
$missed = if ($uiaMissed) { " Studio Pro didn't answer UI Automation for $uiaMissed of the checks for its dialogs (SPB-095); look for an open dialog." } else { '' }
if ($Action -eq 'start') { Fail "the app didn't answer on $where within $TimeoutSec s (listening: $(& $listening)). It may still be starting: run -Action stop.$missed" }
if (& $listening) { Fail "the app was still running after $TimeoutSec s (listening: True).$missed" }
# the port has closed, but Stop isn't confirmed: either Studio Pro never answered the look at Run > Stop, or it was
# still enabled (Studio Pro still stopping the runtime)
$closed = if ($wasUp) { "this app's port closed" } else { "whether the app stopped isn't known: it wasn't listening on $where yet when Stop was pressed (it was still starting), and isn't now" }
if ($uiaMissed) { Fail "$closed, but Studio Pro never answered UI Automation to confirm Run > Stop is greyed out within $TimeoutSec s.$missed" }
Fail "$closed, but Run > Stop was still enabled after $TimeoutSec s"
} finally { if ($recording) { $null = Write-StartRecord 'after' } }
} finally { Exit-UiInputLock }   # release the input lock however the script ends
