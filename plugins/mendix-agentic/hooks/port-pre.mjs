// PreToolUse on Bash / PowerShell, for the mirror's port only (SPB-151). One process per shell call instead of two:
// shell-gate.mjs ends it at once unless the command may run `npm run port … --apply`. For a port it:
//   1. refuses the forms the error gate can't hold (port-command.mjs → portRefusal): a page given by a variable, a
//      loop or xargs; a port in the background; a port pointed at another workspace or checkout. Whatever the
//      preflight setting: these are about the gate, not about which app.
//   2. runs before-write.mjs (the restore point), then model-preflight.mjs (the first-write checks), with the same
//      event, and answers with the preflight's answer.
// It fails closed for a port only: an internal error, a child that times out or answers nonsense, ends in a deny
// when the command may be a port, and in nothing (the call goes ahead) otherwise. The children's time limits (30 s
// and 85 s) stay well under this hook's own (150 s in hooks.json).
import fs from "node:fs";

const deny = (reason) => {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } }));
  process.exit(0);
};

let raw = "";
try { raw = fs.readFileSync(0, "utf8"); } catch {}
// The fallback test when even shell-gate.mjs can't be loaded: the same text check it makes.
const looksLikePort = /\bport\b/i.test(raw) && /--apply\b/.test(raw);

try {
  const { isShell, mayBePort } = await import("./shell-gate.mjs");
  let event = null;
  try { event = JSON.parse(raw || "{}"); } catch {}
  if (!event || !isShell(String(event.tool_name || "")) || !mayBePort(event.tool_input)) process.exit(0);
  const { portWrites, portRefusal } = await import("./port-command.mjs");
  const ports = portWrites(event.tool_name, event.tool_input);
  if (!ports.length) process.exit(0);

  const { default: path } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const { projectDir, loadProject } = await import("./lib.mjs");
  const dir = projectDir(event);
  const project = loadProject(dir);
  if (project) {
    const why = portRefusal(ports, { workspaceDir: project.workspace || dir, checkoutDir: project.checkoutDir, mirrorDir: project.mirrorDir, cwd: event.cwd || dir, resolve: path.resolve });
    if (why) deny(why);
  }

  const { spawnSync } = await import("node:child_process");
  const here = path.dirname(fileURLToPath(import.meta.url));
  const run = (name, timeout) => spawnSync(process.execPath, [path.join(here, name)], { input: raw, encoding: "utf8", timeout, env: process.env });
  const before = run("before-write.mjs", 30000);
  if (before.stderr) process.stderr.write(before.stderr);
  if (before.error) deny(`The suite couldn't take the restore point before this port (${before.error.message}), so the write would have no way back. Retry; if it keeps failing, tell Josh.`);
  const pf = run("model-preflight.mjs", 85000);
  if (pf.stderr) process.stderr.write(pf.stderr);
  const out = (pf.stdout || "").trim();
  if (pf.error || pf.status !== 0) deny(`The suite's pre-write check of this port did not answer (${pf.error ? pf.error.message : `exit ${pf.status}`}), so the write is not allowed unchecked. Retry; if it keeps failing, tell Josh.`);
  if (out) {
    JSON.parse(out); // nonsense from the preflight is an error, handled below
    process.stdout.write(out);
  }
  process.exit(0);
} catch (e) {
  if (looksLikePort) deny(`The suite's check of this port failed (${String(e && e.message).split("\n")[0]}), so the write is not allowed unchecked. Retry; if it keeps failing, tell Josh.`);
  process.exit(0);
}
