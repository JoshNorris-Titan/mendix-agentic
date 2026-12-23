// PreToolUse guard for Bash and PowerShell: a planned Mendix Portal change (portal-access's portal.mjs run <code>, SPB-265).
//   * It writes a one-time key into the command, and lib/portal.mjs changes nothing without it. So only the very command
//     that went through here can make the change: when Josh declines, that command never starts and its key is never used.
//     A command this guard doesn't recognise (a variable for the path, part of a longer one, another tool) has no key. That
//     stops mistakes, not a program written to get round it (lib/portal.mjs, top).
//   * Josh is asked in Claude Code's own permission box, which shows the change as it was planned, when it changes
//     Production or the whole company, destroys data or changes people's access. The box comes up in every permission
//     mode, also where the project allows all shell commands, and Claude can't answer it (tried on Claude Code 2.1.356:
//     default, acceptEdits, auto and bypassPermissions). Where nobody can answer (claude -p), it is refused.
//   * Any other planned change runs without the box in a session Josh is in; in one started by a program it asks too.
//     (A hook's rewritten command is used with no decision too: tried the same way.)
//   * Refused: in a hands-off run (MENDIX_AUTONOMOUS_RUN), from a subagent, for another workspace than the session's,
//     with anything after the code, and for a plan that is unknown, used, edited or over two hours old.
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
if (!new RegExp(HEAD, "i").test(cmd)) process.exit(0);

const { findWorkspace } = await import("../lib/settings.mjs");
const { giveKey, readPlan, samePlace } = await import("../lib/portal.mjs");
const answer = (o) => { reply({ hookSpecificOutput: { hookEventName: "PreToolUse", ...o } }); process.exit(0); };
const deny = (m) => answer({ permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${m}` });
if (process.env.MENDIX_AUTONOMOUS_RUN) deny("a hands-off run only looks at the Mendix Portal; it never changes it.");
if (event.agent_id) deny("a subagent doesn't change anything in the Mendix Portal; the main session does.");
const m = cmd.match(new RegExp(HEAD + String.raw`\s+([0-9a-f]{12})\s*$`, "i"));
if (!m) deny("a Portal change runs as its own command, with nothing else in it: node \"<portal.mjs>\" run <code>.");
const base = event.cwd || projectDir(event);
let at = base;
if (m[1]) at = path.resolve(base, m[1].replace(/^["']|["']$/g, "").replace(/^\/([a-z])(?=\/|$)/i, "$1:").replace(/^~(?=[\\/]|$)/, os.homedir()));
const ws = findWorkspace(at), session = findWorkspace(process.env.CLAUDE_PROJECT_DIR || base);
if (!ws) deny("this isn't run in a suite project.");
if (session && samePlace(session) !== samePlace(ws)) deny(`this session is in ${session}; it doesn't change another project's app.`);

const code = m[2].toLowerCase();
let plan;
try { plan = readPlan(ws, code); } catch (e) { deny(e.message); }
const updatedInput = { ...event.tool_input, command: `${cmd.trimEnd()} ${giveKey(ws, code)}` };
const attended = /^(?!sdk)./i.test(process.env.CLAUDE_CODE_ENTRYPOINT || "") && event.permission_mode !== "dontAsk";
if (!plan.why && attended) answer({ updatedInput });
answer({ permissionDecision: "ask", updatedInput, permissionDecisionReason: [`Mendix Portal: ${plan.title}`, `Where: ${plan.where}`, ...plan.says.map((s) => `- ${s}`),
  plan.why ? `Your yes is needed because ${plan.why}.` : "Asked because this session wasn't started by you at the keyboard."].join("\n") });
