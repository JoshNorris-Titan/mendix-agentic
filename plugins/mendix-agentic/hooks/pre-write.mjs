// PreToolUse on Studio Pro write tools, and on the shell tools (lib.mjs, SHELL_TOOLS) for the builder-scope part. One node process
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
import { readEvent, projectDir, answer, recordSent, isModelWrite, handlerWrites, unreadableSettings, MCP_PREFIX, SCRIPTS, SHELL_TOOLS } from "./lib.mjs";

const event = readEvent();
const fail = (part, e) => process.stderr.write(`pre-write: ${part} failed (${String(e && e.message || e).split("\n")[0]})\n`);

// written out here too: model-preflight.mjs, which has its own (unchecked), may be what couldn't be loaded
const refuse = (what, e) => ({ decision: "deny", reason: `BLOCKED: ${what} (${String(e && e.message || e).split("\n")[0]}), so nothing was written or run. Try the same call once more. If it is refused again, run the workspace doctor and tell Josh what it says (a subagent stops and reports it to its parent): node "${path.join(SCRIPTS, "workspace-doctor.mjs")}"` });

if (typeof event?.tool_name !== "string" || !event.tool_name) {
  answer(process.env.CLAUDE_PROJECT_DIR || process.cwd(), {}, refuse("the suite's pre-write check couldn't read which call this is", "the hook's event is damaged"));
  process.exit(0);
}
const dir = projectDir(event);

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
if (SHELL_TOOLS.has(tool)) process.exit(0);
// Studio Pro 11.17: a script whose commands only read (find, read, describe, check-errors) is no write
if (tool === `${MCP_PREFIX}lisp_run_script` && !isModelWrite(tool, event.tool_input)) process.exit(0);

// Settings that are there but can't be read: every part below would take this for a folder without the suite and check nothing.
// (An execute_handler call that changes nothing in the app passes: lib/handlers.mjs. The version isn't known here either.)
const broken = tool === `${MCP_PREFIX}execute_handler` && !handlerWrites(event.tool_input?.name) ? null : unreadableSettings(dir);
if (broken) {
  answer(dir, event, { decision: "deny", reason: `BLOCKED: this project's settings can't be read (${broken}), so which app this is and whether its checkout is current can't be checked. Nothing was written. Fix .claude/mendix-project.json, then send the write again (a subagent stops and reports it to its parent).` });
  process.exit(0);
}

let note = null; // a write that couldn't be recorded: Claude is told what it owes
try {
  const { recordWrite } = await import("./before-write.mjs");
  note = recordWrite(event);
} catch (e) { fail("before-write", e); }

try {
  const { preflight, processStartedAt } = await import("./model-preflight.mjs");
  // the deadline counts from this process's start, so the time the parts above took comes off it (SPB-096)
  const said = await preflight(event, { startedAt: processStartedAt() });
  if (said?.decision !== "deny") recordSent(dir, event.tool_use_id);
  answer(dir, event, note && said?.decision !== "deny" ? { ...said, context: [note, said?.context].filter(Boolean).join("\n") } : said);
} catch (e) {
  fail("model-preflight", e);
  answer(dir, event, refuse("the suite's pre-write check failed", e));
}
process.exit(0);
