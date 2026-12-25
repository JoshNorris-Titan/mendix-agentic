// Runs open-studio-pro.ps1 while holding the machine-wide input lock (Global\agentic-input, shared with studio-agentic;
// autonomous/scripts/input-lock.ps1), for the launches nobody is at the keyboard for: open-on-start's
// session-start --launch, and revive's close-and-reopen. Josh's own /open-studio-pro runs open-studio-pro.ps1 directly
// and does not take the lock (he is the one at the keyboard).
//
// One PowerShell process takes the lock (Assert-UiInputLock: now or a refusal, never a wait), optionally closes a
// Studio Pro first (closePid: ask it to close, force-stop it after the wait; revive, review round 2, so another agent
// can't take the lock between the close and the reopen), runs the launcher in the same thread with `&`, and releases
// the lock in a finally however it ends. Exit codes: LOCK_HELD_EXIT (3) only when another agent holds the lock, before
// anything is closed or started; LOCK_ERROR_EXIT (4) when the lock couldn't be taken for another reason;
// STILL_RUNNING_EXIT (5) when the Studio Pro to close outlived the force-stop (nothing is launched); otherwise the
// launcher's own code, with 3, 4 and 5 turned into 1 so they can't be mistaken for the above (review round 2).
// The close step prints CLOSED, FORCING, FORCED or STILL-RUNNING on lines of their own. A polite close (polite: true;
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

// The PowerShell text: fixed, whatever the paths are. withTestLock: read a test lock name from the environment.
// withClose: close the Studio Pro named by the environment's pid first.
export function lockedLaunchScript({ withTestLock = false, withClose = false, polite = false } = {}) {
  return [
    "$ErrorActionPreference = 'Stop'",
    `. $env:${E}INPUT_LOCK`,
    withTestLock ? `$script:InputLockName = $env:${E}TEST_LOCK` : "",
    `try { Assert-UiInputLock } catch { if ($_.Exception.Message -like 'refused: another agent*') { '${LOCK_HELD_LINE}'; exit ${LOCK_HELD_EXIT} }; "Not opening Studio Pro: the input lock could not be taken: $($_.Exception.Message)"; exit ${LOCK_ERROR_EXIT} }`,
    "try {",
    ...(withClose ? [
      `  $id = [int]$env:${E}CLOSE_PID; $n = [int]$env:${E}CLOSE_TRIES`,
      `  try { . (Join-Path (Split-Path -Parent $env:${E}INPUT_LOCK) 'main-window.ps1') } catch {}`,   // the real main window, not a mouse hint (SPB-302)
      "  $alive = { [bool](Get-Process -Id $id -ErrorAction SilentlyContinue) }",
      "  $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if ($p) { $null = $p.CloseMainWindow() }",
      "  for ($i = 0; $i -lt $n -and (& $alive); $i++) { Start-Sleep -Seconds 2 }",
      ...(polite ? [`  if (& $alive) { 'NOT-CLOSED'; exit ${STILL_RUNNING_EXIT} }`] : []),
      "  if (& $alive) {",
      "    'FORCING'",
      "    $null = & taskkill.exe /PID $id /T /F 2>&1",
      "    for ($i = 0; $i -lt $n -and (& $alive); $i++) { Start-Sleep -Seconds 2 }",
      `    if (& $alive) { 'STILL-RUNNING'; exit ${STILL_RUNNING_EXIT} }`,
      "    'FORCED'",
      "  } else { 'CLOSED' }",
    ] : []),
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
