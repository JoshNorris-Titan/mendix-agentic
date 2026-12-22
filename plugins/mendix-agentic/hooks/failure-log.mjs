// PostToolUse / PostToolUseFailure on every Studio Pro connection call, reads included: notes one that failed, timed out,
// or answered normally with an error in its text, in the project's failure log (lib/failures.mjs, SPB-193). Registered
// async, so no call waits for it. Says nothing and never fails.
import { readEvent, projectDir } from "./lib.mjs";

try {
  const event = readEvent();
  if (event) {
    const { failuresIn, recordFailures } = await import("../lib/failures.mjs");
    recordFailures(projectDir(event), event, failuresIn(event), { waitMs: 3000 });
  }
} catch {}
process.exit(0);
