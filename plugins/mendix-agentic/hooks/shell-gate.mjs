// The first thing the write hooks run (SPB-151). They also run on Bash and PowerShell, for the mirror's port
// (port-command.mjs), so they must cost next to nothing on every other shell call: this file imports only node:fs,
// reads the event, and ends the process unless the call is one the hook is for. The hook then imports what it needs.
//
// hookEvent() → the event, or exits: when it can't be read; when the tool is neither exactly Bash / PowerShell nor a
// mendix tool (hooks.json matchers are regular expressions, and an unanchored one would let BashOutput and the like
// through); or when a shell command can't be a port write (no `port` and `--apply` in its text, and no encoded
// PowerShell command that could hide one).
import fs from "node:fs";

export const isShell = (tool) => tool === "Bash" || tool === "PowerShell";
export const isMendix = (tool) => String(tool || "").startsWith("mcp__mendix__");

export function mayBePort(input) {
  const c = String((input && input.command) || "");
  return (/\bport\b/i.test(c) && /--apply\b/.test(c)) || /(^|\s)-e(c|n|nc\w*)?\s+["']?[A-Za-z0-9+/=]{16,}/i.test(c);
}

export function hookEvent() {
  let event = null;
  try { event = JSON.parse(fs.readFileSync(0, "utf8") || "{}"); } catch {}
  if (!event) process.exit(0);
  const tool = String(event.tool_name || "");
  if (!isShell(tool) && !isMendix(tool)) process.exit(0);
  if (isShell(tool) && !mayBePort(event.tool_input)) process.exit(0);
  return event;
}
