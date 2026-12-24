// PreToolUse guard for Bash, PowerShell and Monitor (its `command`): a planned Mendix Portal change (portal-access's portal.mjs run <code>, SPB-265).
//   * It writes a one-time key into the command, and lib/portal.mjs changes nothing without it. So only the very command
//     that went through here can make the change: when Josh declines, that command never starts and its key is never used.
//     A command this guard doesn't recognise (a variable for the path, part of a longer one, another tool) has no key. That
//     stops mistakes, not a program written to get round it (lib/portal.mjs, top).
//   * A change to Production or the whole company, one that destroys data and one to people's access goes when Josh asked for it:
//     the command names his own words (run <code> --asked "<his words>"), and they must be in a message he sent in this session
//     (lib/portal-yes.mjs, SPB-298). One that can't be undone (plan.final) is shown to him first and waits for a plain yes.
//     Claude Code's permission box is not relied on: on 2.1.357 a restore this guard had answered "ask" for ran though he had
//     pressed nothing (SPB-279).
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
if (!mine) process.exit(0);   // most commands end here: nothing is loaded for them
const { agreed, asked, typedIn } = await import("../lib/portal-yes.mjs");
const { findWorkspace } = await import("../lib/settings.mjs");
const { giveKey, journal, readPlan, samePlace } = await import("../lib/portal.mjs");
const answer = (o) => { reply({ hookSpecificOutput: { hookEventName: "PreToolUse", ...o } }); process.exit(0); };
const deny = (m) => answer({ permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${m}` });
if (process.env.MENDIX_AUTONOMOUS_RUN) deny("a hands-off run only looks at the Mendix Portal; it never changes it.");
if (!typedIn()) deny("this session was started by a program, so Josh isn't in it. The Portal is changed from a session he writes in.");
if (event.agent_id) deny("a subagent doesn't change anything in the Mendix Portal; the main session does.");
if (event.tool_name === "Monitor") deny("Monitor stops its command at a time limit, which could cut a Portal change off half way. Nothing was sent. Run it with Bash, in the background if it is long.");
const m = cmd.match(new RegExp(HEAD + String.raw`\s+([0-9a-f]{12})(?:\s+--asked\s+("[^"$${Q}\r\n]+"|'[^'\r\n]+'))?\s*$`, "i"));
if (!m) deny("a Portal change runs as its own command, with nothing else in it: node \"<portal.mjs>\" run <code>, with --asked \"<Josh's own words>\" (no quotes, $ or backtick inside) where it needs them.");
const base = event.cwd || projectDir(event);
let at = base;
if (m[1]) at = path.resolve(base, m[1].replace(/^["']|["']$/g, "").replace(/^\/([a-z])(?=\/|$)/i, "$1:").replace(/^~(?=[\\/]|$)/, os.homedir()));
const code = m[2].toLowerCase(), found = findWorkspace(at), ws = found ?? at, session = findWorkspace(process.env.CLAUDE_PROJECT_DIR || base);
let plan, unread;
try { plan = readPlan(ws, code); } catch (e) { unread = e.message; }
if (!found && !plan?.creating) deny(unread ? `${unread} (And this folder isn't a suite project: only a new project is planned and made in one like it.)` : "this isn't run in a suite project.");
if (!plan?.creating && session && samePlace(session) !== samePlace(ws)) deny(`this session is in ${session}; it doesn't change another project's app.`);
if (unread) deny(unread);
const change = [`Mendix Portal: ${plan.title}`, `Where: ${plan.where}`, ...plan.says.map((s) => `- ${s}`)].join("\n"), words = m[3]?.slice(1, -1);
// not lib.mjs's reply(): waiting for Josh isn't a refusal to log
const wait = (reason, systemMessage) => { process.stdout.write(JSON.stringify({ ...(systemMessage ? { systemMessage } : {}), hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } })); process.exit(0); };
let said;
if (plan.why && plan.final) {
  const a = agreed(event, code), why = a.why ? `${a.why}\n` : "";
  if (a.lost) deny(a.why);
  if (!a.ok) wait(`WAITING FOR JOSH: nothing was sent. This can't be undone, so tell him what will be lost, ask for a yes in plain words, and end your turn. When he has said yes, run the same command again; if he asks or says something else, answer that first and run it again to ask anew.\n${why}${change}`,
    `${why}${change}\nThis can't be undone. Say yes to go ahead.`);
} else if (plan.why) {
  if (!words) wait(`NOT SENT: this goes only because Josh asked for it (${plan.why}). If he did, run it again with the words he asked with: run ${code} --asked "<a few of his own words, exactly>". If he didn't, or it isn't clear which package, backup or environment he means, ask him; a normal answer is enough, and those are then the words.\n${change}`);
  // the same message doesn't start the same thing twice; another build or backup on that environment is the same thing (going back is a deploy too)
  const once = [samePlace(ws), plan.action, plan.env?.trim().toLowerCase() ?? null, ["deploy", "backup-restore"].includes(plan.action) ? null : plan.args];
  const sent = (c) => { const log = journal(ws).filter((l) => l.code === c); return log.length ? !log.some((l) => ["stopped, nothing was sent", "refused by Mendix"].includes(l.result)) : null; };
  const a = asked(event, { words, once, code, planned: plan.at, began: sent });
  if (!a.ok) wait(`NOT SENT: ${a.why} Ask Josh in plain words if he wants this; his answer is enough. Never look for other words of his that merely fit.\n${change}`);
  said = a.text.length > 160 ? `${a.text.slice(0, 160)}...` : a.text;
}
const run = cmd.trimEnd().replace(/\s+--asked\s+("[^"]*"|'[^']*')$/, "");
process.stdout.write(JSON.stringify({ ...(said ? { systemMessage: `${change}\nGoing ahead because you said: "${said}"` } : {}), hookSpecificOutput: { hookEventName: "PreToolUse", updatedInput: { ...event.tool_input, command: `${run} ${giveKey(ws, code)}` } } }));
