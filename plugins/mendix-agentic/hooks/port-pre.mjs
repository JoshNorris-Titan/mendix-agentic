// PreToolUse on Bash / PowerShell, for the mirror's port only (SPB-151). One process per shell call instead of two:
// shell-gate.mjs ends it at once unless the command may run `npm run port … --apply`. For a port it runs
// before-write.mjs (the restore point) and then model-preflight.mjs (the first-write checks) with the same event,
// and answers with the preflight's answer. Both leave at once if the command turns out to hold no applying port.
// A preflight that fails to answer asks Josh, never lets the write through unchecked.
import { hookEvent } from "./shell-gate.mjs";

const event = hookEvent();
const { spawnSync } = await import("node:child_process");
const { default: path } = await import("node:path");
const { fileURLToPath } = await import("node:url");
const here = path.dirname(fileURLToPath(import.meta.url));
const input = JSON.stringify(event);
const run = (name, timeout) => spawnSync(process.execPath, [path.join(here, name)], { input, encoding: "utf8", timeout, env: process.env });

const before = run("before-write.mjs", 55000);
if (before.stderr) process.stderr.write(before.stderr);
const pf = run("model-preflight.mjs", 85000);
if (pf.stderr) process.stderr.write(pf.stderr);
const out = (pf.stdout || "").trim();
let ok = pf.status === 0;
if (ok && out) { try { JSON.parse(out); } catch { ok = false; } }
if (ok) {
  if (out) process.stdout.write(out);
} else {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: `The suite's pre-write check of this port did not answer (${pf.error ? pf.error.message : `exit ${pf.status}`}), so this write is unchecked. Write anyway?` } }));
}
process.exit(0);
