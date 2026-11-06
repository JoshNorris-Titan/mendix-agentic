// SPB-151 live-2: logs each hook event Claude Code sends (one JSON line) with the suite's ledger pending keys and the
// checkpoints.log line count at that moment. Says nothing, refuses nothing.
import fs from "node:fs";
import path from "node:path";
const event = JSON.parse(fs.readFileSync(0, "utf8") || "{}");
const dir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const st = path.join(dir, ".claude", "state");
let pending = null, cps = 0;
try { pending = Object.keys(JSON.parse(fs.readFileSync(path.join(st, "ledger.json"), "utf8")).pending || {}); } catch {}
try { cps = fs.readFileSync(path.join(st, "checkpoints.log"), "utf8").trim().split("\n").filter(Boolean).length; } catch {}
const keep = { at: new Date().toISOString(), hook_event_name: event.hook_event_name, tool_name: event.tool_name, tool_use_id: event.tool_use_id,
  command: event.tool_input && event.tool_input.command, run_in_background: event.tool_input && event.tool_input.run_in_background,
  input: event.tool_name && event.tool_name.startsWith("mcp__") ? event.tool_input : undefined,
  response: event.tool_response, error: event.error, stop_hook_active: event.stop_hook_active, ledgerPending: pending, checkpoints: cps };
fs.appendFileSync(process.env.SPB151_EVENTS, JSON.stringify(keep) + "\n");
process.exit(0);
