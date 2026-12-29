// Runs open-studio-pro.ps1 while holding the machine-wide input lock (Global\agentic-input, shared with studio-agentic;
// autonomous/scripts/input-lock.ps1), for the launches nobody is at the keyboard for: open-on-start's
// session-start --launch, and revive's close-and-reopen. Josh's own /open-studio-pro runs open-studio-pro.ps1 directly
// and does not take the lock (he is the one at the keyboard).
//
// One PowerShell process takes the lock (Assert-UiInputLock: now or a refusal, never a wait), optionally closes a
// Studio Pro first (closePid, closeStep: ask it to close, answer its save question Save, force-stop it if it doesn't answer;
// revive, review round 2, so another agent can't take the lock between the close and the reopen), runs the launcher in
// the same thread with `&`, and releases
// the lock in a finally however it ends. Exit codes: LOCK_HELD_EXIT (3) only when another agent holds the lock, before
// anything is closed or started; LOCK_ERROR_EXIT (4) when the lock couldn't be taken for another reason;
// STILL_RUNNING_EXIT (5) when the Studio Pro to close is still open: it outlived the force-stop, it answers and stays open, or
// the close was polite (nothing is launched); otherwise the
// launcher's own code, with 3, 4 and 5 turned into 1 so they can't be mistaken for the above (review round 2).
// The close step prints its outcome on lines of their own (closeStep). A polite close (polite: true;
// revive --no-force, the starter's final pass, SPB-097) never force-stops: a Studio Pro still open after the wait (a save
// prompt, or someone still in it) prints NOT-CLOSED and exits STILL_RUNNING_EXIT with nothing stopped or launched.
//
// No path is written into the PowerShell text (review round 1): PowerShell also takes U+2018-U+201B as single quotes,
// so a workspace named like "Josh’s App" could end a quoted string and inject code. The input-lock script, the
// launcher, the workspace, the pid and a test lock name reach the script as environment variables, read as values.
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const INPUT_LOCK = path.join(HERE, "..", "..", "autonomous", "scripts", "input-lock.ps1");
export const LOCK_HELD_EXIT = 3;
export const LOCK_ERROR_EXIT = 4;
export const STILL_RUNNING_EXIT = 5;
export const LOCK_HELD_LINE = "Not opening Studio Pro: another agent is using the mouse and keyboard on this machine (input lock held). Nothing was started.";
// A test mutex name, the only kind the lockName option takes (never the real lock's, never anything else).
export const TEST_LOCK_NAME = /^Global\\agentic-input-test-[A-Za-z0-9-]{1,64}$/;
const E = "MENDIX_LOCKED_LAUNCH_";
// Set for the launcher so it waits for the version's launch lock only briefly while it holds the input lock
// (launch-core.ps1 Get-LaunchWaitSeconds; review of SPB-049).
export const UNDER_INPUT_LOCK_ENV = "MENDIX_LAUNCH_UNDER_INPUT_LOCK";

// The close's own times, in seconds: how long a Studio Pro that answers has to close, and how long one must have been silent to be
// taken for hung (wait; polite: --no-force's wait); the limit of asking, answering and saving, counted from the start of the
// PowerShell that does it (max); the wait after a force-stop (kill). limit: what closeStudioPro gives the whole step; max, the last
// round of asking Windows (10), the last question before a force-stop (5) and kill are 275.
export const CLOSE_S = { wait: 60, polite: 20, max: 240, kill: 20, limit: 300 };
// The close, for both ways revive closes (closeScript, and lockedLaunchScript below): the PowerShell lines that ask one Studio
// Pro to close and answer its save question Save (close-save.ps1, shared with close-app.ps1; SPB-303). A forced stop happens only
// when Studio Pro doesn't answer, measured then: its main window took no message for the whole wait, or, once a question was
// answered Save, still none for that long when max is up. One that answers is left open whatever it does; the only other one stopped is alive
// with the windows it had gone, since nothing in it can be answered (one whose windows were never found, or in another Windows session, is left). id, seconds, max, started (the start time it had when it was
// picked) and dir (the folder of the UI scripts) are PowerShell expressions. It prints, a line each, ANSWERED-SAVE <document> as each
// happens, CRASH-REPORT when its box was closed on the way, DEBUGGER-BOX when that one was, EXIT-CODE <code> when it closed with another code than 0, then one of CLOSED, NOT-CLOSED (polite; DEBUGGER-OPEN before it when that box is what is open), HELD <windows>, STILL-UP <what was seen>, OTHER-SESSION <why>, NOT-IT <why>, NO-HELPERS <why>, or FORCING <why> and FORCED or
// STILL-RUNNING (closeSaid puts them in words); any but CLOSED and FORCED ends the script with STILL_RUNNING_EXIT.
export function closeStep({ id, seconds, dir, max = String(CLOSE_S.max), started = "''", polite = false }) {
  return [
    `  $id = ${id}`,
    // without them a save question wouldn't be seen, so nothing is closed then
    `  try { $d = ${dir}; . (Join-Path $d 'ui.ps1'); . (Join-Path $d 'close-save.ps1') } catch { "NO-HELPERS $($_.Exception.Message)" -replace '\\s+', ' '; exit ${STILL_RUNNING_EXIT} }`,
    "  $alive = { $p -and -not $p.HasExited }",
    "  $p = Get-Process -Id $id -ErrorAction SilentlyContinue; $r = $null",
    "  if ($p) {",
    `    $other = Get-OtherSession $p; if ($other) { "OTHER-SESSION $other"; exit ${STILL_RUNNING_EXIT} }`,
    `    $not = Get-NotThisProcess $p ${started}; if ($not) { "NOT-IT $not"; exit ${STILL_RUNNING_EXIT} }`,
    `    Close-AnsweringSave $p -Seconds ${seconds} -MaxSeconds ${max} -Since (Get-Process -Id $PID).StartTime${polite ? " -AskOnly" : ""} | ForEach-Object { if ($_ -is [string]) { "ANSWERED-SAVE $_" } else { $r = $_ } }`,
    "  }",
    ...(polite ? [`  if (& $alive) { if ($r.DebuggerOpen) { 'DEBUGGER-OPEN' }; if ($script:CloseStuck) { 'NOT-CLOSED'; Exit-LeftOpen ${STILL_RUNNING_EXIT} }; 'NOT-CLOSED'; exit ${STILL_RUNNING_EXIT} }`] : []),
    "  if ($r.Reports) { 'CRASH-REPORT' }; if ($r.Debugger) { 'DEBUGGER-BOX' }",
    `  if ((& $alive) -and $r.Outcome -notin 'Silent', 'NoWindow') { if ($r.Holding) { "HELD $($r.Holding -join ', ')" } else { "STILL-UP $($r.Seen)" }; Exit-LeftOpen ${STILL_RUNNING_EXIT}; exit ${STILL_RUNNING_EXIT} }`,
    "  if (& $alive) {",
    "    \"FORCING $($r.Outcome)\"",
    "    $null = & taskkill.exe /PID $id /T /F 2>&1",
    `    for ($i = 0; $i -lt ${CLOSE_S.kill} -and (& $alive); $i += 2) { Start-Sleep -Seconds 2 }`,
    `    if (& $alive) { 'STILL-RUNNING'; Exit-LeftOpen ${STILL_RUNNING_EXIT}; exit ${STILL_RUNNING_EXIT} }`,
    "    'FORCED'",
    "  } else { if ($r.Code) { \"EXIT-CODE $($r.Code)\" }; 'CLOSED' }",
  ];
}

// a polite close that didn't close: nothing was force-stopped or reopened, and it is handed to Josh
export const notClosed = (pid) => `studiopro pid ${pid} didn't close when asked (a save prompt, or someone still working in it); nothing was force-stopped or reopened. Hand it to Josh: answer Studio Pro's save prompt (Discard closes it; with no prompt showing, close it by hand), then run this again`;
const LEFT = "nothing was force-stopped or reopened, so nothing in it is lost";
// One line of the close step in words, or null for any other line.
export function closeSaid(line, pid) {
  const [, word, rest] = line.match(/^([A-Z-]+)(?: (.*))?$/) ?? [];
  switch (word) {
    case "CLOSED": return `closed: studiopro pid ${pid}`;
    case "ANSWERED-SAVE": return `studiopro pid ${pid} asked whether to save ${rest}; answered Save`;
    case "CRASH-REPORT": return `studiopro pid ${pid} showed its Crash Report box; closed it, unsent`;
    case "DEBUGGER-BOX": return `studiopro pid ${pid} showed an error box about its debugger; closed it`;
    case "DEBUGGER-OPEN": return `studiopro pid ${pid} shows an error box about its debugger, which holds it open and which nothing here presses: press Close on it there`;
    case "NOT-CLOSED": return notClosed(pid);
    case "HELD": return `studiopro pid ${pid} didn't close: it answers, but a window holds it open (${rest}) that isn't answered here; ${LEFT}. Hand it to Josh: answer that window in Studio Pro and close it, then run this again`;
    case "STILL-UP": return `studiopro pid ${pid} didn't close: ${rest}; ${LEFT}. Hand it to Josh: look at that Studio Pro, wait for it or close it by hand, then run this again`;
    case "OTHER-SESSION": return `studiopro pid ${pid} wasn't closed: ${rest}`;
    case "EXIT-CODE": return `studiopro pid ${pid} ended with exit code ${rest}, so whether everything in it was saved isn't certain`;
    case "NOT-IT": return `not closing the Studio Pro that had the app: ${rest}; nothing was closed or reopened. Run this again`;
    case "NO-HELPERS": return `not closing studiopro pid ${pid}: its windows couldn't be looked at, so a question about unsaved changes would be missed (${rest})`;
    case "FORCING": return `studiopro pid ${pid} ${rest === "NoWindow" ? "is still running but has no window left, so nothing in it can be answered" : "doesn't answer and didn't close when asked"}; force-stopped it and its children; any unsaved edit in it is lost`;
    case "FORCED": return `force-stopped: studiopro pid ${pid}`;
    case "STILL-RUNNING": return `studiopro pid ${pid} is still running after the force-stop`;
    default: return null;
  }
}

// The PowerShell text: fixed, whatever the paths are. withTestLock: read a test lock name from the environment.
// withClose: close the Studio Pro named by the environment's pid first.
export function lockedLaunchScript({ withTestLock = false, withClose = false, polite = false } = {}) {
  return [
    "$ErrorActionPreference = 'Stop'",
    `. $env:${E}INPUT_LOCK`,
    withTestLock ? `$script:InputLockName = $env:${E}TEST_LOCK` : "",
    `try { Assert-UiInputLock } catch { if ($_.Exception.Message -like 'refused: another agent*') { '${LOCK_HELD_LINE}'; exit ${LOCK_HELD_EXIT} }; "Not opening Studio Pro: the input lock could not be taken: $($_.Exception.Message)"; exit ${LOCK_ERROR_EXIT} }`,
    "try {",
    ...(withClose ? closeStep({ id: `[int]$env:${E}CLOSE_PID`, seconds: `([int]$env:${E}CLOSE_WAIT)`, max: `([int]$env:${E}CLOSE_MAX)`, started: `$env:${E}CLOSE_STARTED`, dir: `(Split-Path -Parent $env:${E}INPUT_LOCK)`, polite }) : []),
    `  & $env:${E}LAUNCHER -Workspace $env:${E}WORKSPACE`,
    "  if (-not $?) { $c = if ($LASTEXITCODE) { $LASTEXITCODE } else { 1 }; if ($c -ge 3 -and $c -le 5) { $c = 1 }; exit $c }",
    "  exit 0",
    "} finally { Exit-UiInputLock }",
  ].filter(Boolean).join("\n");
}

// What to spawn: powershell.exe's arguments and the environment variables to add to the child's environment.
// lockName is for the tests only and must be a test mutex name. closePid: a Studio Pro to close first; started: its
// start time when it was picked (studioPros). waitSeconds and maxSeconds: CLOSE_S, shorter in the tests.
export function lockedLaunch(launcher, workspace, { lockName = null, closePid = null, started = null, polite = false, waitSeconds = polite ? CLOSE_S.polite : CLOSE_S.wait, maxSeconds = CLOSE_S.max } = {}) {
  if (lockName != null && !TEST_LOCK_NAME.test(lockName)) throw new Error(`not a test lock name: ${lockName}`);
  if (closePid != null && !(Number.isInteger(closePid) && closePid > 0)) throw new Error(`not a process id: ${closePid}`);
  const env = { [`${E}INPUT_LOCK`]: INPUT_LOCK, [`${E}LAUNCHER`]: String(launcher), [`${E}WORKSPACE`]: String(workspace), [UNDER_INPUT_LOCK_ENV]: "1" };
  if (lockName) env[`${E}TEST_LOCK`] = lockName;
  if (closePid) { env[`${E}CLOSE_PID`] = String(closePid); env[`${E}CLOSE_WAIT`] = String(waitSeconds); env[`${E}CLOSE_MAX`] = String(maxSeconds); env[`${E}CLOSE_STARTED`] = String(started ?? ""); }
  const args = Array.of("-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand",
    Buffer.from(lockedLaunchScript({ withTestLock: !!lockName, withClose: !!closePid, polite: !!polite }), "utf16le").toString("base64"));
  return { args, env };
}
