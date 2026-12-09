// PreToolUse on Write / Edit / NotebookEdit and Studio Pro 11.17's lisp_run_script: the review agents (model-reviewer,
// plan-critic, adjudicator) are read-only. On 11.17 every model read is a script, so the reviewer has the script tool;
// a script with any write command in it (lib/lisp.mjs) is refused here, reads pass. Giving an agent project memory hands it file-writing tools, so
// this hook limits them to their own .claude/agent-memory/ folder. The main session and any
// other agent are not affected.
import path from "node:path";
import { readEvent, reply, projectDir } from "./lib.mjs";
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
}
process.exit(0);
