// PreToolUse guard for Bash, PowerShell and Monitor (its `command`): a planned Mendix Portal change (portal-access's portal.mjs run <code>, SPB-265).
//   * It writes a one-time key into the command, and lib/portal.mjs changes nothing without it. So only the very command
//     that went through here can make the change: when Josh declines, that command never starts and its key is never used.
//     A command this guard doesn't recognise (a variable for the path, part of a longer one, another tool) has no key. That
//     stops mistakes, not a program written to get round it (lib/portal.mjs, top).
//   * A change to Production or the whole company, one that destroys data and one to people's access waits for a yes Josh
//     types (lib/portal-yes.mjs, SPB-279). Until then it is refused, and the change as it was planned is shown to him with
//     the words to type. Claude Code's permission box is not relied on: on 2.1.357 a restore this guard had answered "ask"
//     for ran though he had pressed nothing.
//     Deleting a project takes other words than a yes: its exact name is in them (SPB-269).
//   * Any command that holds the words of a yes is refused, also with quotes or escapes inside a word: it could send them into this session (claude -p --resume).
//   * Any other planned change runs in a session Josh is in. (A hook's rewritten command is used with no decision: tried.)
//   * Refused: in a hands-off run (MENDIX_AUTONOMOUS_RUN), in a session a program started (claude -p), from a subagent, for another workspace than the session's,
//     (making a new project touches no app, so that may be planned in a folder that isn't a project yet), with anything after the code, and for a plan that is unknown, used, edited or over two hours old.
import path from "node:path";
import os from "node:os";
import { projectDir, readEvent, reply } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const cmd = String(event.tool_input?.command ?? "");
// read from the start of the command only, so one that merely mentions it (a commit message, a search) isn't this guard's
const Q = "`";
const SCRIPT = String.raw`portal-access[\\/]+scripts[\\/]+portal\.mjs`;
const HEAD = String.raw`^\s*(?:(?:cd|Set-Location)\s+("[^"$${Q}]+"|'[^']+'|[^\s;&|"'$${Q}]+)\s*(?:&&|;)\s*)?(?:&\s*)?node(?:\.exe)?\s+(?:"[^"$${Q}]*${SCRIPT}"|'[^']*${SCRIPT}'|[^\s"'$${Q};&|]*${SCRIPT})\s+run\b`;
const mine = new RegExp(HEAD, "i").test(cmd);
if (!mine && !/yes|delete/i.test(cmd.replace(/[\\`^]\r?\n|["'`^\\]/g, ""))) process.exit(0);   // most commands end here: nothing is loaded for them
const { holdsYes, shown, takeYes, typedIn, words } = await import("../lib/portal-yes.mjs");
if (!mine && !holdsYes(cmd)) process.exit(0);

const { findWorkspace } = await import("../lib/settings.mjs");
const { giveKey, readPlan, samePlace } = await import("../lib/portal.mjs");
const answer = (o) => { reply({ hookSpecificOutput: { hookEventName: "PreToolUse", ...o } }); process.exit(0); };
const deny = (m) => answer({ permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${m}` });
if (holdsYes(cmd)) deny("this command holds the words of a yes (to a Mendix Portal change, a git command or model writes). Only Josh types those, himself. Leave them out.");
if (process.env.MENDIX_AUTONOMOUS_RUN) deny("a hands-off run only looks at the Mendix Portal; it never changes it.");
if (!typedIn()) deny("this session was started by a program, so Josh can't say yes in it. He changes the Portal from a session he types in.");
if (event.agent_id) deny("a subagent doesn't change anything in the Mendix Portal; the main session does.");
if (event.tool_name === "Monitor") deny("Monitor stops its command at a time limit, which could cut a Portal change off half way. Nothing was sent. Run it with Bash, in the background if it is long.");
const m = cmd.match(new RegExp(HEAD + String.raw`\s+([0-9a-f]{12})\s*$`, "i"));
if (!m) deny("a Portal change runs as its own command, with nothing else in it: node \"<portal.mjs>\" run <code>.");
const base = event.cwd || projectDir(event);
let at = base;
if (m[1]) at = path.resolve(base, m[1].replace(/^["']|["']$/g, "").replace(/^\/([a-z])(?=\/|$)/i, "$1:").replace(/^~(?=[\\/]|$)/, os.homedir()));
const code = m[2].toLowerCase(), found = findWorkspace(at), ws = found ?? at, session = findWorkspace(process.env.CLAUDE_PROJECT_DIR || base);
let plan, unread;
try { plan = readPlan(ws, code); } catch (e) { unread = e.message; }
if (!found && !plan?.creating) deny(unread ? `${unread} (And this folder isn't a suite project: only a new project is planned and made in one like it.)` : "this isn't run in a suite project.");
if (!plan?.creating && session && samePlace(session) !== samePlace(ws)) deny(`this session is in ${session}; it doesn't change another project's app.`);
if (unread) deny(unread);
let odd = "";   // why a yes that came in doesn't count
if (plan.why && !takeYes(event.session_id, code, plan.typed, { transcript: event.transcript_path, refused: (m) => (odd = `${m}\n`) })) {
  if (!shown(event.session_id, code, plan.typed)) deny("Claude Code didn't say which session this is, so Josh's yes can't be tied to it.");
  const change = [`Mendix Portal: ${plan.title}`, `Where: ${plan.where}`, ...plan.says.map((s) => `- ${s}`), `Your yes is needed because ${plan.why}.`].join("\n");
  // not lib.mjs's reply(): waiting for a yes isn't a refusal to log
  process.stdout.write(JSON.stringify({ systemMessage: `${odd}${change}\nTo go ahead, type this yourself once Claude has stopped (a suggestion you accept doesn't count): ${words(code, plan.typed)}`, hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny",
    permissionDecisionReason: `WAITING FOR JOSH: nothing was sent. Show him this change and ask him to type exactly \`${words(code, plan.typed)}\` as his whole message, then end your turn. Run the same command again only after he has; any other answer isn't a yes. If he sent it while you were still working, it didn't count: ask him to send it once more.\n${odd}${change}` } }));
  process.exit(0);
}
answer({ updatedInput: { ...event.tool_input, command: `${cmd.trimEnd()} ${giveKey(ws, code)}` } });
