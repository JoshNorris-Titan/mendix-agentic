// Runs open-studio-pro.ps1 while holding the machine-wide input lock (Global\agentic-input, shared with studio-agentic;
// autonomous/scripts/input-lock.ps1), for the launches nobody is at the keyboard for (SPB-256): open-on-start's
// session-start --launch, and revive's reopen. Josh's own /open-studio-pro runs open-studio-pro.ps1 directly and does
// not take the lock (SPB-255: he is the one at the keyboard).
//
// One PowerShell process takes the lock (Assert-UiInputLock: now or a refusal, never a wait), runs the launcher in
// the same thread with `&`, and releases the lock in a finally however the launch ends: done, refused by its checks
// (its exit code is passed on), or thrown. While another agent holds the lock it prints LOCK_HELD_LINE and exits
// LOCK_HELD_EXIT before the launcher starts, so nothing is opened or focused.
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const INPUT_LOCK = path.join(HERE, "..", "..", "autonomous", "scripts", "input-lock.ps1");
export const LOCK_HELD_EXIT = 3;
export const LOCK_ERROR_EXIT = 4;
export const LOCK_HELD_LINE = "Not opening Studio Pro: another agent is using the mouse and keyboard on this machine (input lock held). Nothing was started.";

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

// The PowerShell text. lockName is for the tests only (a test mutex, never the real one).
export function lockedLaunchScript(launcher, workspace, { lockName = null } = {}) {
  return [
    "$ErrorActionPreference = 'Stop'",
    `. ${q(INPUT_LOCK)}`,
    lockName ? `$script:InputLockName = ${q(lockName)}` : "",
    `try { Assert-UiInputLock } catch { if ($_.Exception.Message -like 'refused: another agent*') { ${q(LOCK_HELD_LINE)}; exit ${LOCK_HELD_EXIT} }; "Not opening Studio Pro: the input lock could not be taken: $($_.Exception.Message)"; exit ${LOCK_ERROR_EXIT} }`,
    "try {",
    `  & ${q(launcher)} -Workspace ${q(workspace)}`,
    "  if (-not $?) { if ($LASTEXITCODE) { exit $LASTEXITCODE } else { exit 1 } }",
    "  exit 0",
    "} finally { Exit-UiInputLock }",
  ].filter(Boolean).join("\n");
}

// The arguments for powershell.exe that run it.
export function lockedLaunchArgs(launcher, workspace, opts) {
  return Array.of("-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand",
    Buffer.from(lockedLaunchScript(launcher, workspace, opts), "utf16le").toString("base64"));
}
