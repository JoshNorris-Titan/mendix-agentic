// The first thing the write hooks run (SPB-151): this file imports only node:fs, reads the event, and ends the
// process unless the call is a Studio Pro tool, before the hook imports what it needs. The write hooks ran on
// Bash and PowerShell too while the mirror's port wrote pages from a script; the mirror was retired with
// SPB-265 (2026-11-13), so they now run on mendix tools only.
//
// hookEvent() → the event, or exits: when it can't be read, or when the tool is not a mendix tool (hooks.json
// matchers are regular expressions, and an unanchored one would let other tools through).
import fs from "node:fs";

export const isMendix = (tool) => String(tool || "").startsWith("mcp__mendix__");

export function hookEvent() {
  let event = null;
  try { event = JSON.parse(fs.readFileSync(0, "utf8") || "{}"); } catch {}
  if (!event) process.exit(0);
  if (!isMendix(String(event.tool_name || ""))) process.exit(0);
  return event;
}
