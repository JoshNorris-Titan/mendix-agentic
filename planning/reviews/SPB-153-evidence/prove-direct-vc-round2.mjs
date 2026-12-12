// SPB-153 live proof: on the SPB-072 proof copy (Ameristar Orion X on Studio Pro 11.17.0, MCP port 7800, its own local
// bare server), a model change, then the suite's real hooks around Studio Pro's real vc_commit and vc_push, as Claude
// Code runs them: guard-handlers.mjs before, the call, after-vc.mjs after. Then the server moves on (another clone
// pushes) and the guard has to deny the next commit.
// node prove-direct-vc.mjs <suite plugin dir> <proof workspace>
import { spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [plugin, ws] = process.argv.slice(2);
const { connect, resultText } = await import(pathToFileURL(path.join(plugin, "lib", "mcp-rpc.mjs")).href);
const checkout = path.join(ws, "ameristar");
const git = (...a) => execFileSync("git", ["-C", checkout, ...a], { encoding: "utf8" }).trim();
const log = (...a) => console.log(...a);
const hook = (file, event) => {
  const t = Date.now();
  const r = spawnSync("node", [path.join(plugin, "hooks", file)], { input: JSON.stringify(event), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: ws, MENDIX_AUTONOMOUS_RUN: "" } });
  log(`  ${file} (${Date.now() - t} ms, exit ${r.status}): ${r.stdout || "(no output)"}${r.stderr ? ` stderr: ${r.stderr.trim()}` : ""}`);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null;
};
const c = await connect(7800, { timeoutMs: 120000, client: "spb-153-proof" });
log(`connected: ${c.init.serverInfo.name} ${c.init.serverInfo.version}`);
const lisp = async (script) => { const r = resultText(await c.rpc("tools/call", { name: "lisp_run_script", arguments: { script } })); log(`  lisp: ${r.trim().slice(0, 300)}`); return r; };
const handler = async (name, payload) => {
  const t = Date.now();
  try {
    const res = await c.rpc("tools/call", { name: "execute_handler", arguments: { name, payload } });
    const text = resultText(res).trim();
    log(`  ${name} (${Date.now() - t} ms, isError ${!!res.isError}): ${text}`);
    return { res, text, failed: false };
  } catch (e) { log(`  ${name} FAILED (${Date.now() - t} ms): ${e.message}`); return { text: e.message, failed: true }; }
};
async function step(id, name, payload) {
  const pre = { hook_event_name: "PreToolUse", tool_name: "mcp__mendix__execute_handler", tool_use_id: id, tool_input: { name, payload } };
  const g = hook("guard-handlers.mjs", pre);
  if (g && g.permissionDecision === "deny") { log(`  -> denied, not sent`); return "denied"; }
  const r = await handler(name, payload);
  hook("after-vc.mjs", r.failed ? { ...pre, hook_event_name: "PostToolUseFailure", error: r.text } : { ...pre, hook_event_name: "PostToolUse", tool_response: r.res.content });
  return "sent";
}

log(`\n== 0. start: ${git("rev-parse", "--abbrev-ref", "HEAD")} at ${git("rev-parse", "--short", "HEAD")}, server ${git("ls-remote", "origin", "refs/heads/ticket/SPB-153-proof2").slice(0, 7)}`);
log(`\n== 1. a model change over the connection`);
await lisp(`(create Constants$Constant Main "" (Constant 'ZZ153_Proof2' 'String' 'direct commit proof'))`);
await lisp(`(check-errors :document Main.ZZ153_Proof2)`);
log(`\n== 2. vc_commit through the guard`);
await step("p1", "vc_commit", { message: "SPB-153: direct commit proof" });
log(`\n== 3. vc_push through the guard`);
await step("p2", "vc_push", {});
log(`  git: HEAD ${git("rev-parse", "--short", "HEAD")} "${git("log", "-1", "--format=%s")}"; server ${git("ls-remote", "origin", "refs/heads/ticket/SPB-153-proof2").slice(0, 7)}; note: ${git("notes", "--ref=mx_metadata", "show", "HEAD").length} chars`);
log(`\n== 4. vc_push with nothing to push`);
await step("p3", "vc_push", {});
log(`\n== 5. the server moves on (another clone pushes), then vc_commit`);
const other = fs.mkdtempSync(path.join(os.tmpdir(), "spb153-other-"));
execFileSync("git", ["clone", "-q", "-b", "ticket/SPB-153-proof2", path.join(ws, "ameristar-remote.git"), other]);
fs.writeFileSync(path.join(other, "spb153-other.txt"), "someone else's work\n");
execFileSync("git", ["-C", other, "add", "-A"]);
execFileSync("git", ["-C", other, "-c", "user.name=Other", "-c", "user.email=o@example.com", "commit", "-q", "-m", "SPB-153: someone else's commit"]);
execFileSync("git", ["-C", other, "push", "-q"]);
await step("p4", "vc_commit", { message: "SPB-153: should be refused" });
log(`  git: HEAD ${git("rev-parse", "--short", "HEAD")} "${git("log", "-1", "--format=%s")}"`);
fs.rmSync(other, { recursive: true, force: true });
process.exit(0);
