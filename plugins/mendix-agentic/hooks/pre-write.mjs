// PreToolUse on Studio Pro write tools, and on Bash/PowerShell for the builder-scope part. One node process
// runs the three pre-write parts in turn, each isolated, so one that throws doesn't stop the others:
//
// 1. builder-scope.mjs  inside a model-builder, a write outside its brief (or a shell call around it) is refused;
//                       a refusal ends here, with nothing recorded.
// 2. before-write.mjs   the ledger entry and the restore point (never blocks).
// 3. model-preflight.mjs which app, is the checkout current, the page's before-record (may refuse or ask).
//
// A part that fails is logged on stderr and the others go on; the preflight turns its own failure into a
// question to Josh, as it did when it ran as its own hook.
import { readEvent, projectDir, answer, isModelWrite, MCP_PREFIX } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const dir = projectDir(event);
const fail = (part, e) => process.stderr.write(`pre-write: ${part} failed (${String(e && e.message || e).split("\n")[0]})\n`);

try {
  const { scope } = await import("./builder-scope.mjs");
  const refused = scope(event);
  if (refused) {
    answer(dir, event, refused);
    process.exit(0);
  }
} catch (e) {
  // As its own hook this part blocked on failure; here a crash asks rather than letting the write through unchecked.
  fail("builder-scope", e);
  answer(dir, event, { decision: "ask", reason: `The suite's builder-scope check failed (${String(e && e.message || e).split("\n")[0]}), so this call is unchecked against the builder's brief. Go ahead anyway?` });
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
  answer(dir, event, { decision: "ask", reason: `The suite's pre-write check failed (${String(e && e.message || e).split("\n")[0]}), so this write is unchecked. Write anyway?` });
}
process.exit(0);
