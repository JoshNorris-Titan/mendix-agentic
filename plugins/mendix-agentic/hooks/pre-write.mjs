// PreToolUse on Studio Pro write tools, and on Bash/PowerShell for the builder-scope part. One node process
// runs the three pre-write parts in turn, each isolated:
//
// 1. builder-scope.mjs  inside a model-builder, a write outside its brief (or a shell call around it) is refused;
//                       a refusal ends here, with nothing recorded.
// 2. before-write.mjs   the ledger entry and the restore point (never blocks).
// 3. model-preflight.mjs which app, is the checkout current, the page's before-record (may refuse).
//
// before-write failing is logged on stderr and the others go on. The other two are checks: when one fails or crashes the
// call is refused, with nothing written, and never put to Josh as a question (SPB-282).
import path from "node:path";
import { readEvent, projectDir, answer, isModelWrite, MCP_PREFIX, SCRIPTS } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const dir = projectDir(event);
const fail = (part, e) => process.stderr.write(`pre-write: ${part} failed (${String(e && e.message || e).split("\n")[0]})\n`);

// written out here too: model-preflight.mjs, which has its own (unchecked), may be what couldn't be loaded
const refuse = (what, e) => ({ decision: "deny", reason: `BLOCKED: ${what} (${String(e && e.message || e).split("\n")[0]}), so nothing was written or run. Try the same call once more. If it is refused again, run the workspace doctor and tell Josh what it says (a subagent stops and reports it to its parent): node "${path.join(SCRIPTS, "workspace-doctor.mjs")}"` });

try {
  const { scope } = await import("./builder-scope.mjs");
  const refused = scope(event);
  if (refused) {
    answer(dir, event, refused);
    process.exit(0);
  }
} catch (e) {
  fail("builder-scope", e);
  answer(dir, event, refuse("the suite's builder-scope check failed", e));
  process.exit(0);
}

const tool = String(event.tool_name || "");
if (tool === "Bash" || tool === "PowerShell") process.exit(0);
// Studio Pro 11.17: a script whose commands only read (find, read, describe, check-errors) is no write
if (tool === `${MCP_PREFIX}lisp_run_script` && !isModelWrite(tool, event.tool_input)) process.exit(0);

try {
  const { recordWrite } = await import("./before-write.mjs");
  recordWrite(event);
} catch (e) { fail("before-write", e); }

try {
  const { preflight, processStartedAt } = await import("./model-preflight.mjs");
  // the deadline counts from this process's start, so the time the parts above took comes off it (SPB-096)
  answer(dir, event, await preflight(event, { startedAt: processStartedAt() }));
} catch (e) {
  fail("model-preflight", e);
  answer(dir, event, refuse("the suite's pre-write check failed", e));
}
process.exit(0);
