// SPB-151: logs every hook event Claude Code sends (one JSON line per event) to events.jsonl beside this file's
// copy in the scratch project, and, on PreToolUse, denies a Bash command that contains DENYBYHOOK. Used by
// run.mjs to see which events fire for a call a PreToolUse hook denies, a call the permission rules deny, and a
// Bash command that exits non-zero.
import fs from "node:fs";
import path from "node:path";

const event = JSON.parse(fs.readFileSync(0, "utf8") || "{}");
const dir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const keep = { hook_event_name: event.hook_event_name, tool_name: event.tool_name, tool_use_id: event.tool_use_id, command: event.tool_input && event.tool_input.command, response: event.tool_response, error: event.error, is_interrupt: event.is_interrupt };
fs.appendFileSync(path.join(dir, "events.jsonl"), JSON.stringify(keep) + "\n");
if (event.hook_event_name === "PreToolUse" && /DENYBYHOOK/.test(String(keep.command || ""))) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "denied by the test hook" } }));
}
process.exit(0);
