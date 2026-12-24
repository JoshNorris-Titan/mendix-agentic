// Josh's typed yes to a planned Mendix Portal change, a git command that can throw away work, or model writes to a checkout
// not proven current (lib/portal-yes.mjs, SPB-279, SPB-281, SPB-282).
//   UserPromptSubmit: notes the yes with the message it came in (whether he typed it is checked when it is used, SPB-283), or takes back one he gave when anything else comes in. Never blocks a message. One in a
//     session a program started is not his (claude -p --resume can send into this very session).
//   PreToolUse on the tools that can send a message to a session (a timer, another session): Claude Code gives those to the
//     hook above like one Josh typed, so one that holds the words of a yes is refused. guard-portal.mjs does it for commands.
import { readEvent, reply } from "./lib.mjs";
import { holdsYes, said, typedIn } from "../lib/portal-yes.mjs";

const event = readEvent();
if (!event) process.exit(0);
if (event.hook_event_name === "PreToolUse") {
  if (holdsYes(event.tool_input)) reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny",
    permissionDecisionReason: "BLOCKED: this holds the words of a yes (to a Mendix Portal change, a git command or model writes). Only Josh types those, himself. Leave them out." } });
  process.exit(0);
}
if (event.agent_id || !typedIn()) process.exit(0);
const s = said(event.session_id, event.prompt, event);
const CHECKED = "Whether he typed it himself, and didn't accept a suggestion, is checked when it is used.";
if (s) reply({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: s.ended
  ? "Josh ended his yes to writing to a checkout that isn't proven current: model writes are refused again, a builder's too, until he types the words the next refusal shows. Stop writing."
  : s.damaged ? "The note of what was shown for this yes can't be read, so nothing is noted. Tell Josh, and run the command or the write again so it is shown again."
  : s.code && s.about
  ? `Josh's yes to ${s.about.what} is noted. ${CHECKED} ${s.about.then}`
  : s.code
  ? `Josh's yes to the Mendix Portal change ${s.code} is noted. ${CHECKED} It covers that change only: run it again now, exactly as before.`
  : !s.word ? "The words of a yes are in this message, but not as the whole message, so nothing is noted. If Josh meant yes, ask him to send only the words."
  : s.needs ? `These aren't the words the Mendix Portal change that was shown takes, so nothing is noted. Ask Josh to type exactly \`${s.needs}\` as his whole message, capitals included.`
  : `Nothing shown in this session has a code that starts with ${s.word}, so this yes counts for nothing. Tell Josh, and show him the change or the command again.` } });
