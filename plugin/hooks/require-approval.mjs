// PreToolUse hook for the autonomous mode (skills/autonomous): refuses Gate 3 and Gate 4 work until Josh has approved it
// on the review page (skills/autonomous/scripts/approvals.mjs). Does nothing in a workspace that hasn't switched the
// mode on (no "autonomous" in .claude/mendix-project.json). The gates bind only a hands-off run's sessions, which
// kickoff.ps1 marks with MENDIX_AUTONOMOUS_RUN; a session Josh drives by hand keeps the project's own gates. Reads the
// hook's JSON on stdin; exit 2 with the reason on stderr blocks the tool call.
//   Gate 3 work: editing anything under the mirror folder (cfg.mirrorDir: <workspace>/mirror/, or the project's own);
//                a Bash or PowerShell command that names that folder (other than to read it) or runs `npm run materialize`
//   Gate 4 work: any tool on an MCP server whose name contains "mendix", except the read-only ones below, or
//                `npm run port` (writes pages into the app). An unknown tool on it counts as a write.
//   Always:      any tool call whose input carries an approval line (only the review page writes those), in a hand
//                session too
// Everything else passes. A command can still reach the mirror or the app in ways this can't see (a script that
// writes there); it catches the ordinary routes, so a slip is stopped. Registered in hooks.json for every tool.
import fs from "node:fs";
import path from "node:path";

// mode off: pass everything, before loading settings that a workspace without the mode doesn't have
const projectFile = path.join(process.env.CLAUDE_PROJECT_DIR || process.cwd(), ".claude", "mendix-project.json");
let on = false;
try { on = !!JSON.parse(fs.readFileSync(projectFile, "utf8")).autonomous; } catch {}
if (!on) process.exit(0);
// settings for this workspace, not one a MENDIX_WORKSPACE left in the environment names
process.env.MENDIX_WORKSPACE = path.dirname(path.dirname(projectFile));
// a hand session never loads them, so settings that fail to load can't block Josh's own work
const run = !!process.env.MENDIX_AUTONOMOUS_RUN;
let cfg, checkGate, currentTicket;
if (run) {
  try { ({ cfg, checkGate, currentTicket } = await import("../skills/autonomous/scripts/approvals.mjs")); }
  catch (e) { block(`its settings didn't load (${e.message}); fix them before the run goes on`); }
}

const READS = new Set(["glob", "list_modules", "ped_check_errors", "ped_find_document", "ped_get_schema", "ped_list_folder",
  "ped_read_document", "pg_read_page", "read_file", "read_skill", "search_mendix_knowledge_base"]);
const FILE_EDITS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const SHELLS = new Set(["Bash", "PowerShell"]);
// a command that only reads: its first word is one of these
const READ_ONLY_CMD = /^\s*(cat|ls|dir|head|tail|grep|rg|find|wc|stat|diff|type|less|Get-Content|Get-ChildItem|Select-String|Test-Path|git\s+(-C\s+("[^"]*"|'[^']*'|\S+)\s+)?(status|diff|log|show|ls-files))\b/i;
const APPROVAL = /\*\*(plan|mirror)\*\* approved \S+ on the review page/;

let input = "";
process.stdin.on("data", (c) => { input += c; });
process.stdin.on("end", () => {
  let call;
  try { call = JSON.parse(input); } catch { block("the approval hook couldn't read the tool call"); }
  if (APPROVAL.test(JSON.stringify(call.tool_input ?? {}))) block("approval lines are written only by the review page when Josh presses Approve");
  if (!run) process.exit(0);
  const gate = gateFor(call.tool_name ?? "", call.tool_input ?? {});
  if (!gate) process.exit(0);
  const ticket = currentTicket();
  const r = checkGate(ticket, gate);
  if (r.ok) process.exit(0);
  block(`${r.reason}${ticket ? ` (ticket ${ticket})` : ""}. Josh approves on the review page; wait for that, don't work around it.`);
});

function gateFor(tool, args) {
  const m = tool.match(/^mcp__(.+?)__(.+)$/);
  if (m && /mendix/i.test(m[1])) return READS.has(m[2]) ? 0 : 4;
  if (FILE_EDITS.has(tool)) {
    const file = path.resolve(args.file_path ?? args.notebook_path ?? "");
    const mirror = path.resolve(cfg.mirrorDir) + path.sep;
    return file.toLowerCase().startsWith(mirror.toLowerCase()) ? 3 : 0;
  }
  if (SHELLS.has(tool)) {
    const cmd = String(args.command ?? "");
    if (/\bnpm\s+run\s+port\b/.test(cmd)) return 4;
    if (/\bnpm\s+run\s+materialize\b/.test(cmd)) return 3;
    // any command that names the mirror folder, unless it only reads (a chained or redirected command never counts
    // as only reading: `cat x; rm mirror/y`). The folder counts when named by its absolute path, or by its path from
    // the workspace as a word of its own (`ui`, `./ui/src`, `cd ui;`), not as a segment of some other path (`main/ui/`)
    const slashed = cmd.replace(/\\/g, "/").toLowerCase();
    const esc = (s) => s.replace(/\\/g, "/").toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rel = esc(path.relative(cfg.workspace, cfg.mirrorDir));
    const named = slashed.includes(cfg.mirrorDir.replace(/\\/g, "/").toLowerCase())
      || new RegExp(`(^|[\\s"'=(])(\\./)?${rel}(/|[\\s"';|&)]|$)`).test(slashed);
    if (named && !(READ_ONLY_CMD.test(cmd) && !/[;&|>`]|\$\(/.test(cmd))) return 3;
  }
  return 0;
}

function block(reason) {
  process.stderr.write(`Blocked by the autonomous mode: ${reason}\n`);
  process.exit(2);
}
