// PreToolUse on Write / Edit / NotebookEdit and Studio Pro 11.17's lisp_run_script: the review agents (model-reviewer,
// plan-critic, adjudicator) are read-only. On 11.17 every model read is a script, so the reviewer has the script tool;
// a script with any write command in it (lib/lisp.mjs) is refused here, reads pass. Giving an agent project memory hands it file-writing tools, so
// this hook limits them to their own .claude/agent-memory/ folder. The main session and any
// other agent are not affected.
// From inside a Mendix checkout (SPB-218): a session whose project folder is the checkout, or any folder under it, has
// its memory folder inside the app, so the note is refused unless the project keeps .claude in its checkout
// (keepInCheckout). Which folder is the checkout, and the known limits, are lib/session-checkout.mjs's guardCheckout:
// the nearest folder up holding an .mpr (SPB-218) or the checkout a workspace's settings name (SPB-233), so it never
// refuses less than SPB-218 did. A workspace that is its own checkout (checkout ".") is refused too.
import path from "node:path";
import { readEvent, reply, projectDir } from "./lib.mjs";
import { guardCheckout } from "../lib/session-checkout.mjs";
import { readScript, writeReason } from "../lib/lisp.mjs";

const READ_ONLY = /(^|:)(model-reviewer|plan-critic|adjudicator)$/;

const event = readEvent();
if (!event || !event.agent_type || !READ_ONLY.test(String(event.agent_type))) process.exit(0);

const input = event.tool_input || {};
if (/lisp_run_script$/.test(String(event.tool_name || ""))) {
  const script = String(input.script ?? "");
  if (readScript(script).writes) {
    // why, when it isn't a known write: a comment, a form with no command, or a command 11.17 doesn't read (SPB-234)
    const reason = writeReason(script);
    const why = reason ? ` ${reason}` : "";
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
// commit would carry it. Refused, unless the project keeps .claude in its checkout on purpose (keepInCheckout). The check
// is lib/session-checkout.mjs, shared with session start's warning (SPB-233).
const found = guardCheckout(projectDir(event));
if (found) {
  const { root, checkout, inside, how, workspace } = found;
  const what = how === "settings" && workspace ? `${checkout} is the app's checkout, as ${workspace}'s settings name it` : `${checkout} holds an .mpr`;
  reply({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: `BLOCKED: this session runs from the Mendix checkout (${what}${inside ? `; the session's folder ${root} is inside it` : ""}), so ${event.agent_type}'s memory folder would be inside the app and could be committed with it. Skip the memory note and report the finding instead; run sessions from the workspace folder.`,
    },
  });
}
process.exit(0);
