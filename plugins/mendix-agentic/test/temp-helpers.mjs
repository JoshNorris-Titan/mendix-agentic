// Shared by the test files that make a temp folder, start child processes, or need a process that isn't there.
// Not a test file itself. Lets two test runs on one machine, and a busy machine, clean up without failing a test
// (SPB-238, SPB-239, SPB-241).
import fs from "node:fs";

// Removes a test's temp folder. Under load a file in it can still be held open for a moment (EPERM/EBUSY), so it
// retries, and a folder that still won't go is left in %TEMP% with a line on stderr rather than failing the test.
export function removeTemp(dir) {
  if (!dir) return;
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
  catch (e) { console.error(`left ${dir} in place: ${e.code || e.message}`); }
}

// A process number nothing has. The number of a process that has just ended isn't one: Windows gives it to a new process at
// once when it can, and on a busy machine the "dead" one was then alive (SPB-311). Windows' numbers never get this high.
export const DEAD_PID = 2147483644;

// Stops a child a test started, if it is still running, and waits (up to capMs) for it to exit, so a file it holds
// open (Settings.sqlite, a lock file) is let go before removeTemp runs. Safe on a child that has already exited, or none.
export async function stopChild(child, capMs = 5000) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill();
  await Promise.race([exited, new Promise((r) => setTimeout(r, capMs))]);
}
