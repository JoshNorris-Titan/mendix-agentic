// PreToolUse hook for the autonomous mode (skills/autonomous): refuses Gate 3 (build) work until Josh has approved the
// plan on the review page (skills/autonomous/scripts/approvals.mjs). Does nothing in a workspace that hasn't switched the
// mode on (no "autonomous" in .claude/mendix-project.json). The gate binds only a hands-off run's sessions, which
// kickoff.ps1 marks with MENDIX_AUTONOMOUS_RUN; a session Josh drives by hand keeps the project's own gates. Reads the
// hook's JSON on stdin; exit 2 with the reason on stderr blocks the tool call.
//   Gate 3 work: any tool on an MCP server whose name contains "mendix", except the read-only ones below. An unknown
//                tool on it counts as a write.
//   Always:      any tool call whose input carries an approval line (only the review page writes those), in a hand
//                session too
// Everything else passes. A command can still reach the app in ways this can't see (a script that writes there); it
// catches the ordinary route, so a slip is stopped. Registered in hooks.json for every tool. Before SPB-265 it also
// held edits to the mirror for a mirror approval; the mirror was retired on 2026-11-13.
import path from "node:path";
import { readSettings } from "../lib/settings.mjs";

// mode off: pass everything, before loading settings that a workspace without the mode doesn't have
const here = path.resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd());
const settings = readSettings(here);
if (!(settings && !settings.error && settings.autonomous)) process.exit(0);
// settings for this workspace, not one a MENDIX_WORKSPACE left in the environment names
process.env.MENDIX_WORKSPACE = here;
// a hand session never loads them, so settings that fail to load can't block Josh's own work
const run = !!process.env.MENDIX_AUTONOMOUS_RUN;
let checkGate, currentTicket;
if (run) {
  try { ({ checkGate, currentTicket } = await import("../skills/autonomous/scripts/approvals.mjs")); }
  catch (e) { block(`its settings didn't load (${e.message}); fix them before the run goes on`); }
}

const READS = new Set(["glob", "list_modules", "ped_check_errors", "ped_find_document", "ped_get_schema", "ped_list_folder",
  "ped_read_document", "pg_read_page", "read_file", "read_skill", "search_mendix_knowledge_base"]);
const APPROVAL = /\*\*plan\*\* approved \S+ on the review page/;

let input = "";
process.stdin.on("data", (c) => { input += c; });
process.stdin.on("end", () => {
  let call;
  try { call = JSON.parse(input); } catch { block("the approval hook couldn't read the tool call"); }
  if (APPROVAL.test(JSON.stringify(call.tool_input ?? {}))) block("approval lines are written only by the review page when Josh presses Approve");
  if (!run) process.exit(0);
  const gate = gateFor(call.tool_name ?? "");
  if (!gate) process.exit(0);
  const ticket = currentTicket();
  const r = checkGate(ticket, gate);
  if (r.ok) process.exit(0);
  block(`${r.reason}${ticket ? ` (ticket ${ticket})` : ""}. Josh approves on the review page; wait for that, don't work around it.`);
});

function gateFor(tool) {
  const m = tool.match(/^mcp__(.+?)__(.+)$/);
  if (m && /mendix/i.test(m[1])) return READS.has(m[2]) ? 0 : 3;
  return 0;
}

function block(reason) {
  process.stderr.write(`Blocked by the autonomous mode: ${reason}\n`);
  process.exit(2);
}
