// Josh's typed yes to a planned Mendix Portal change (lib/portal-yes.mjs, SPB-279).
//   UserPromptSubmit: notes the yes. Never blocks a message.
//   PreToolUse on the tools that can send a message to a session (a timer, another session): Claude Code gives those to the
//     hook above like one Josh typed, so one that carries the words of a yes is refused.
import { readEvent, reply } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
if (event.hook_event_name === "PreToolUse") {
  if (/\byes\s+[0-9a-f]{6}/i.test(JSON.stringify(event.tool_input ?? {}).replace(/\\[nrt]/g, " "))) reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny",
    permissionDecisionReason: "BLOCKED: this holds the words of a yes to a Mendix Portal change. Only Josh types those, himself. Leave them out." } });
  process.exit(0);
}
if (event.agent_id || !/yes/i.test(event.prompt ?? "")) process.exit(0);
const { said } = await import("../lib/portal-yes.mjs");
const s = said(event.session_id, event.prompt);
if (s) reply({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: s.code
  ? `Josh's yes to the Mendix Portal change ${s.code} is noted. It covers that change only: run it again now, exactly as before.`
  : `No Mendix Portal change shown in this session starts with ${s.word}, so this yes counts for nothing. Tell Josh, and show him the change again.` } });
