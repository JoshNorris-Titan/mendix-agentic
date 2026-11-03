// PreToolUse on Write / Edit / NotebookEdit: the review agents (model-reviewer, plan-critic,
// adjudicator) are read-only. Giving an agent project memory hands it file-writing tools, so
// this hook limits them to their own .claude/agent-memory/ folder. The main session and any
// other agent are not affected.
import path from "node:path";
import { readEvent, reply, projectDir } from "./lib.mjs";

const READ_ONLY = /(^|:)(model-reviewer|plan-critic|adjudicator)$/;

const event = readEvent();
if (!event || !event.agent_type || !READ_ONLY.test(String(event.agent_type))) process.exit(0);

const input = event.tool_input || {};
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
