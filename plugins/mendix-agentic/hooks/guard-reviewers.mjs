// PreToolUse on Write / Edit / NotebookEdit and Studio Pro 11.17's lisp_run_script: the review agents (model-reviewer,
// plan-critic, adjudicator) are read-only. On 11.17 every model read is a script, so the reviewer has the script tool;
// a script with any write command in it (lib/lisp.mjs) is refused here, reads pass. Giving an agent project memory hands it file-writing tools, so
// this hook limits them to their own .claude/agent-memory/ folder. The main session and any
// other agent are not affected.
// From inside a Mendix checkout (SPB-218): a session whose project folder is the checkout, or any folder under it (the
// nearest folder up from it that holds an .mpr), has its memory folder inside the app, so the note is refused unless
// the project keeps .claude in its checkout (keepInCheckout).
// Known limits (review of SPB-218; no real project is shaped like these, so the code doesn't handle them):
//   - the checkout's own .claude/mendix-project.json is trusted without checking its checkout folder, so a stray copy
//     there that lists .claude in keepInCheckout allows the write;
//   - some keepInCheckout projects are refused, because paths are matched as plain text with no realpath: an 8.3 short
//     name against a long absolute path, a junction to the checkout, a nested checkout such as apps/main (only the
//     settings in the checkout itself and in the folder just above it are read), and a keepInCheckout that names only
//     a folder below .claude/agent-memory (only ".claude" and ".claude/agent-memory" count).
import fs from "node:fs";
import path from "node:path";
import { readEvent, reply, projectDir } from "./lib.mjs";
import { readSettings, keptInCheckout } from "../lib/settings.mjs";
import { readScript, unknownCommands } from "../lib/lisp.mjs";

const READ_ONLY = /(^|:)(model-reviewer|plan-critic|adjudicator)$/;

const event = readEvent();
if (!event || !event.agent_type || !READ_ONLY.test(String(event.agent_type))) process.exit(0);

const input = event.tool_input || {};
if (/lisp_run_script$/.test(String(event.tool_name || ""))) {
  const script = String(input.script ?? "");
  if (readScript(script).writes) {
    // a command that isn't one of 11.17's reads counts as a write (SPB-234): say which, and what lists instead
    const unknown = unknownCommands(script);
    const why = unknown.length ? ` ${unknown.join(", ")} ${unknown.length > 1 ? "are not read commands" : "is not a read command"} on Studio Pro 11.17, so the script counts as a write. List documents with (find-document Type Module) or (list-folder Module "Folder"), and modules with the list_modules tool.` : "";
    reply({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `BLOCKED: ${event.agent_type} is read-only. Its scripts may only find, list, read, describe and check errors (no create, update, delete-document or create-module).${why} Report the finding instead.`,
      },
    });
  }
  process.exit(0);
}
const target = input.file_path || input.notebook_path || "";
const memory = path.resolve(projectDir(event), ".claude", "agent-memory") + path.sep;
const resolved = target ? path.resolve(projectDir(event), target) : "";

if (!resolved || !resolved.toLowerCase().startsWith(memory.toLowerCase())) {
  reply({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: `BLOCKED: ${event.agent_type} is read-only. It may write only to its memory folder (.claude/agent-memory/). Report the finding instead.`,
    },
  });
  process.exit(0);
}

// SPB-218: a session run from the Mendix checkout, or a folder under it, has its memory folder inside the app, where a
// commit would carry it. The checkout is the nearest folder up from the project folder (itself included) that holds an
// .mpr. Refused, unless the project keeps .claude in its checkout on purpose (keepInCheckout, in the checkout's own
// settings or the workspace's beside it).
const root = path.resolve(projectDir(event));
const holdsMpr = (dir) => { try { return fs.readdirSync(dir).some((n) => /\.mpr$/i.test(n)); } catch { return false; } };
let checkout = null;
for (let dir = root; ; dir = path.dirname(dir)) {
  if (holdsMpr(dir)) { checkout = dir; break; }
  if (path.dirname(dir) === dir) break;
}
if (checkout) {
  const same = (a, b) => a && b && path.resolve(a).toLowerCase() === b.toLowerCase();
  const own = readSettings(checkout);
  const parent = readSettings(path.dirname(checkout));
  const kept = [own, same(parent?.checkoutDir, checkout) ? parent : null].some((s) => s && !s.error && (keptInCheckout(s, ".claude") || keptInCheckout(s, ".claude/agent-memory")));
  if (!kept) {
    reply({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `BLOCKED: this session runs from the Mendix checkout (${checkout} holds the .mpr${checkout === root ? "" : `; the session's folder ${root} is inside it`}), so ${event.agent_type}'s memory folder would be inside the app and could be committed with it. Skip the memory note and report the finding instead; run sessions from the workspace folder.`,
      },
    });
  }
}
process.exit(0);
