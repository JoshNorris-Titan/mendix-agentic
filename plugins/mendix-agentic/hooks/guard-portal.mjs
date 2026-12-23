// PreToolUse guard for Bash and PowerShell: a planned Mendix Portal change (portal.mjs run <code>, SPB-265).
//   * Josh is asked in Claude Code's own permission box, which shows the change as it was planned, when it changes
//     Production or the whole company, destroys data or changes people's access. The box comes up in every permission
//     mode, also where the project allows all shell commands, and Claude can't answer it (tried on Claude Code 2.1.356:
//     default, acceptEdits, auto and bypassPermissions). Where nobody can answer (claude -p), it is refused.
//   * Any other planned change runs without the box in a session Josh is in; in one started by a program it asks too.
//   * Refused: in a hands-off run (MENDIX_AUTONOMOUS_RUN), from a subagent, for another workspace than the session's,
//     as part of a longer command, and for a plan that is unknown, used, edited or over two hours old.
//   * It gives the pass lib/portal.mjs needs, so a command this guard doesn't recognise changes nothing. Every other
//     shell command of the session takes back a pass still waiting, so a declined box leaves none behind.
import path from "node:path";
import os from "node:os";
import { projectDir, readEvent, reply } from "./lib.mjs";
import { findWorkspace } from "../lib/settings.mjs";
import { clearPass, givePass, readPlan, samePlace } from "../lib/portal.mjs";

const event = readEvent();
if (!event) process.exit(0);
const cmd = String(event.tool_input?.command ?? "");
const answer = (permissionDecision, permissionDecisionReason) => {
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason } });
  process.exit(0);
};
const base = event.cwd || projectDir(event);
const session = findWorkspace(process.env.CLAUDE_PROJECT_DIR || base);
const sub = !!(event.agent_id || event.agent_type);

const RUNS = /\bportal\.mjs["']?\s+["']?run\b/i;
if (!RUNS.test(cmd) || !/\bnode(?:\.exe)?\b/i.test(cmd)) {
  if (!sub && session) clearPass(session);
  process.exit(0);
}
const deny = (m) => { if (session) clearPass(session); answer("deny", `BLOCKED: ${m}`); };
if (process.env.MENDIX_AUTONOMOUS_RUN) deny("a hands-off run only looks at the Mendix Portal; it never changes it.");
if (sub) deny("a subagent doesn't change anything in the Mendix Portal; the main session does.");
const m = cmd.match(/^\s*(?:(?:cd|Set-Location)\s+("[^"$`]+"|'[^']+'|[^\s;&|"'$`]+)\s*(?:&&|;)\s*)?(?:&\s*)?node(?:\.exe)?\s+(?:"[^"$`]*\bportal\.mjs"|'[^']*\bportal\.mjs'|[^\s"'$`;&|]*\bportal\.mjs)\s+run\s+([0-9a-f]{12})\s*$/i);
if (!m) deny("a Portal change runs as its own command, with nothing else in it: node \"<portal.mjs>\" run <code>.");
let at = base;
if (m[1]) at = path.resolve(base, m[1].replace(/^["']|["']$/g, "").replace(/^\/([a-z])(?=\/|$)/i, "$1:").replace(/^~(?=[\\/]|$)/, os.homedir()));
const ws = findWorkspace(at);
if (!ws) deny("this isn't run in a suite project.");
if (session && samePlace(session) !== samePlace(ws)) deny(`this session is in ${session}; it doesn't change another project's app.`);

let plan;
try { plan = readPlan(ws, m[2].toLowerCase()); } catch (e) { deny(e.message); }
const code = m[2].toLowerCase();
clearPass(ws);
const attended = /^(?!sdk)./i.test(process.env.CLAUDE_CODE_ENTRYPOINT || "") && event.permission_mode !== "dontAsk";
givePass(ws, code);
if (!plan.why && attended) process.exit(0);
answer("ask", [`Mendix Portal: ${plan.title}`, `Where: ${plan.where}`, ...plan.says.map((s) => `- ${s}`),
  plan.why ? `Your yes is needed because ${plan.why}.` : "Asked because this session wasn't started by you at the keyboard."].join("\n"));
