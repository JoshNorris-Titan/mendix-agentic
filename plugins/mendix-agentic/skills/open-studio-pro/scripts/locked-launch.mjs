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
// STILL_RUNNING_EXIT (5) when the Studio Pro to close is still open: it outlived the force-stop, a window holds it, or the
// close was polite (nothing is launched); otherwise the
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

// The close, for both ways revive closes (closeScript, and lockedLaunchScript below): the PowerShell lines that ask one Studio
// Pro to close and answer its save question Save (close-save.ps1, shared with close-app.ps1; SPB-303), and force-stop it only
// when it doesn't answer. id, seconds and dir (the folder of the UI scripts) are PowerShell expressions. A question answered Save gives
// the save up to 50 s more, 70 s in all, before any force-stop. A Studio Pro that still answers but is held open by a
// window (a question this doesn't answer, or a person's) isn't force-stopped: HELD names the window. It prints, a line each,
// ANSWERED-SAVE <documents>, then one of CLOSED, NOT-CLOSED (polite), HELD <windows>, NO-HELPERS <why>, or FORCING and FORCED or
// STILL-RUNNING (closeSaid puts them in words); any but CLOSED and FORCED ends the script with STILL_RUNNING_EXIT.
export function closeStep({ id, seconds, dir, polite = false }) {
  return [
    `  $id = ${id}`,
    // without them a save question wouldn't be seen, so nothing is closed then
    `  try { $d = ${dir}; . (Join-Path $d 'ui.ps1'); . (Join-Path $d 'close-save.ps1') } catch { "NO-HELPERS $($_.Exception.Message)" -replace '\\s+', ' '; exit ${STILL_RUNNING_EXIT} }`,
    // that very process, never a later one given its number
    "  $alive = { $p -and -not $p.HasExited }",
    "  $p = Get-Process -Id $id -ErrorAction SilentlyContinue; $r = $null",
    `  if ($p) { $r = Close-AnsweringSave $p -Seconds ${seconds} -SaveSeconds 50 -MaxSeconds 70 -Quick${polite ? " -AskOnly" : ""} }`,
    "  if ($r -and $r.Answered.Count) { \"ANSWERED-SAVE $($r.Answered -join ', ')\" }",
    ...(polite ? [`  if (& $alive) { 'NOT-CLOSED'; exit ${STILL_RUNNING_EXIT} }`] : []),
    `  if ($r -and $r.Held -and (& $alive)) { "HELD $($r.Open -join ', ')"; exit ${STILL_RUNNING_EXIT} }`,
    "  if (& $alive) {",
    "    'FORCING'",
    "    $null = & taskkill.exe /PID $id /T /F 2>&1",
    `    for ($i = 0; $i -lt ${seconds} -and (& $alive); $i += 2) { Start-Sleep -Seconds 2 }`,
    `    if (& $alive) { 'STILL-RUNNING'; exit ${STILL_RUNNING_EXIT} }`,
    "    'FORCED'",
    "  } else { 'CLOSED' }",
  ];
}

// a polite close that didn't close: nothing was force-stopped or reopened, and it is handed to Josh
export const notClosed = (pid) => `studiopro pid ${pid} didn't close when asked (a save prompt, or someone still working in it); nothing was force-stopped or reopened. Hand it to Josh: answer Studio Pro's save prompt (Discard closes it; with no prompt showing, close it by hand), then run this again`;
// One line of the close step in words, or null for any other line.
export function closeSaid(line, pid) {
  const [, word, rest] = line.match(/^([A-Z-]+)(?: (.*))?$/) ?? [];
  switch (word) {
    case "CLOSED": return `closed: studiopro pid ${pid}`;
    case "ANSWERED-SAVE": return `studiopro pid ${pid} asked whether to save ${rest}; answered Save`;
    case "NOT-CLOSED": return notClosed(pid);
    case "HELD": return `studiopro pid ${pid} didn't close: it answers, but a window holds it open (${rest || "no title"}) that isn't answered here; nothing was force-stopped or reopened, so nothing in it is lost. Hand it to Josh: answer it in Studio Pro, then run this again`;
    case "NO-HELPERS": return `not closing studiopro pid ${pid}: its windows couldn't be looked at, so a question about unsaved changes would be missed (${rest})`;
    case "FORCING": return `studiopro pid ${pid} didn't close when asked; force-stopped it and its children; any unsaved edit in it is lost`;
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
    ...(withClose ? closeStep({ id: `[int]$env:${E}CLOSE_PID`, seconds: `(2 * [int]$env:${E}CLOSE_TRIES)`, dir: `(Split-Path -Parent $env:${E}INPUT_LOCK)`, polite }) : []),
    `  & $env:${E}LAUNCHER -Workspace $env:${E}WORKSPACE`,
    "  if (-not $?) { $c = if ($LASTEXITCODE) { $LASTEXITCODE } else { 1 }; if ($c -ge 3 -and $c -le 5) { $c = 1 }; exit $c }",
    "  exit 0",
    "} finally { Exit-UiInputLock }",
  ].filter(Boolean).join("\n");
}

// What to spawn: powershell.exe's arguments and the environment variables to add to the child's environment.
// lockName is for the tests only and must be a test mutex name. closePid: a Studio Pro to close first (waitSeconds for
// the polite close, and again after the force-stop).
export function lockedLaunch(launcher, workspace, { lockName = null, closePid = null, waitSeconds = 20, polite = false } = {}) {
  if (lockName != null && !TEST_LOCK_NAME.test(lockName)) throw new Error(`not a test lock name: ${lockName}`);
  if (closePid != null && !(Number.isInteger(closePid) && closePid > 0)) throw new Error(`not a process id: ${closePid}`);
  const env = { [`${E}INPUT_LOCK`]: INPUT_LOCK, [`${E}LAUNCHER`]: String(launcher), [`${E}WORKSPACE`]: String(workspace), [UNDER_INPUT_LOCK_ENV]: "1" };
  if (lockName) env[`${E}TEST_LOCK`] = lockName;
  if (closePid) { env[`${E}CLOSE_PID`] = String(closePid); env[`${E}CLOSE_TRIES`] = String(Math.max(1, Math.round(waitSeconds / 2))); }
  const args = Array.of("-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand",
    Buffer.from(lockedLaunchScript({ withTestLock: !!lockName, withClose: !!closePid, polite: !!polite }), "utf16le").toString("base64"));
  return { args, env };
}
