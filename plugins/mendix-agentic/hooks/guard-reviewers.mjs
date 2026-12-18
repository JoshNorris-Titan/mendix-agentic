// PreToolUse on Write / Edit / NotebookEdit and Studio Pro 11.17's lisp_run_script: the review agents (model-reviewer,
// plan-critic, adjudicator) are read-only. On 11.17 every model read is a script, so the reviewer has the script tool;
// a script with any write command in it (lib/lisp.mjs) is refused here, reads pass. Giving an agent project memory hands it file-writing tools, so
// this hook limits them to their own .claude/agent-memory/ folder. The main session and any
// other agent are not affected.
import fs from "node:fs";
import path from "node:path";
import { readEvent, reply, projectDir } from "./lib.mjs";
import { readSettings, keptInCheckout } from "../lib/settings.mjs";
import { readScript } from "../lib/lisp.mjs";

const READ_ONLY = /(^|:)(model-reviewer|plan-critic|adjudicator)$/;

const event = readEvent();
if (!event || !event.agent_type || !READ_ONLY.test(String(event.agent_type))) process.exit(0);

const input = event.tool_input || {};
if (/lisp_run_script$/.test(String(event.tool_name || ""))) {
  if (readScript(String(input.script ?? "")).writes) {
    reply({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `BLOCKED: ${event.agent_type} is read-only. Its scripts may only find, list, read, describe and check errors (no create, update, delete-document or create-module). Report the finding instead.`,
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

// SPB-218: a session run from the Mendix checkout (its folder holds the .mpr) has its memory folder inside the app,
// where a commit would carry it. Refused, unless the project keeps .claude in its checkout on purpose (keepInCheckout,
// in the checkout's own settings or the workspace's beside it).
const root = path.resolve(projectDir(event));
let isCheckout = false;
try { isCheckout = fs.readdirSync(root).some((n) => /\.mpr$/i.test(n)); } catch {}
if (isCheckout) {
  const same = (a, b) => a && b && path.resolve(a).toLowerCase() === b.toLowerCase();
  const own = readSettings(root);
  const parent = readSettings(path.dirname(root));
  const kept = [own, same(parent?.checkoutDir, root) ? parent : null].some((s) => s && !s.error && (keptInCheckout(s, ".claude") || keptInCheckout(s, ".claude/agent-memory")));
  if (!kept) {
    reply({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `BLOCKED: this session runs from the Mendix checkout (${root} holds the .mpr), so ${event.agent_type}'s memory folder would be inside the app and could be committed with it. Skip the memory note and report the finding instead; run sessions from the workspace folder.`,
      },
    });
  }
}
process.exit(0);
