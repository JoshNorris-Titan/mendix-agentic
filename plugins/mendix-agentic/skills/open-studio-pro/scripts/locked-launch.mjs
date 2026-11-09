// Runs open-studio-pro.ps1 while holding the machine-wide input lock (Global\agentic-input, shared with studio-agentic;
// autonomous/scripts/input-lock.ps1), for the launches nobody is at the keyboard for (SPB-256): open-on-start's
// session-start --launch, and revive's reopen. Josh's own /open-studio-pro runs open-studio-pro.ps1 directly and does
// not take the lock (SPB-255: he is the one at the keyboard).
//
// One PowerShell process takes the lock (Assert-UiInputLock: now or a refusal, never a wait), runs the launcher in
// the same thread with `&`, and releases the lock in a finally however the launch ends: done, refused by its checks
// (its exit code is passed on), or thrown. While another agent holds the lock it prints LOCK_HELD_LINE and exits
// LOCK_HELD_EXIT before the launcher starts, so nothing is opened or focused.
//
// No path is written into the PowerShell text (review round 1): PowerShell also takes U+2018-U+201B as single quotes,
// so a workspace named like "Josh’s App" could end a quoted string and inject code. The input-lock script, the
// launcher, the workspace and a test lock name reach the script as environment variables, read as plain values.
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const INPUT_LOCK = path.join(HERE, "..", "..", "autonomous", "scripts", "input-lock.ps1");
export const LOCK_HELD_EXIT = 3;
export const LOCK_ERROR_EXIT = 4;
export const LOCK_HELD_LINE = "Not opening Studio Pro: another agent is using the mouse and keyboard on this machine (input lock held). Nothing was started.";
// A test mutex name, the only kind the lockName option takes (never the real lock's, never anything else).
export const TEST_LOCK_NAME = /^Global\\agentic-input-test-[A-Za-z0-9-]{1,64}$/;
const ENV = { lock: "MENDIX_LOCKED_LAUNCH_INPUT_LOCK", launcher: "MENDIX_LOCKED_LAUNCH_LAUNCHER", workspace: "MENDIX_LOCKED_LAUNCH_WORKSPACE", name: "MENDIX_LOCKED_LAUNCH_TEST_LOCK" };

// The PowerShell text: fixed, whatever the paths are. withTestLock: read a test lock name from the environment.
export function lockedLaunchScript({ withTestLock = false } = {}) {
  return [
    "$ErrorActionPreference = 'Stop'",
    `. $env:${ENV.lock}`,
    withTestLock ? `$script:InputLockName = $env:${ENV.name}` : "",
    `try { Assert-UiInputLock } catch { if ($_.Exception.Message -like 'refused: another agent*') { '${LOCK_HELD_LINE}'; exit ${LOCK_HELD_EXIT} }; "Not opening Studio Pro: the input lock could not be taken: $($_.Exception.Message)"; exit ${LOCK_ERROR_EXIT} }`,
    "try {",
    `  & $env:${ENV.launcher} -Workspace $env:${ENV.workspace}`,
    "  if (-not $?) { if ($LASTEXITCODE) { exit $LASTEXITCODE } else { exit 1 } }",
    "  exit 0",
    "} finally { Exit-UiInputLock }",
  ].filter(Boolean).join("\n");
}

// What to spawn: powershell.exe's arguments and the environment variables to add to the child's environment.
// lockName is for the tests only and must be a test mutex name.
export function lockedLaunch(launcher, workspace, { lockName = null } = {}) {
  if (lockName != null && !TEST_LOCK_NAME.test(lockName)) throw new Error(`not a test lock name: ${lockName}`);
  const env = { [ENV.lock]: INPUT_LOCK, [ENV.launcher]: String(launcher), [ENV.workspace]: String(workspace) };
  if (lockName) env[ENV.name] = lockName;
  const args = Array.of("-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand",
    Buffer.from(lockedLaunchScript({ withTestLock: !!lockName }), "utf16le").toString("base64"));
  return { args, env };
}
