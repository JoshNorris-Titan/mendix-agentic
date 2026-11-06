// SPB-151 live proof: one `npm run port -- <Page> --apply` on the Titan Time proof copy, with the suite's hooks
// from this worktree fed the exact events Claude Code sends for a Bash call (PreToolUse, PostToolUse / Failure),
// then the Stop gate, then ped_check_errors over the connection and its PostToolUse, then the Stop gate again.
//
//   node live-proof.mjs <workspace> <tsx file> <label> [<instance>]   (the instance the server names; default the app name)
// Writes nothing but the workspace's .claude/state (the suite's ledger, checkpoints, preflight) and what the port writes.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [ws, tsx, label, instanceArg] = process.argv.slice(2);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOOKS = path.resolve(HERE, "..", "..", "..", "plugins", "mendix-agentic", "hooks");
const MCP_CALL = path.resolve(HERE, "..", "..", "tools", "mcp-call.mjs");
const project = JSON.parse(fs.readFileSync(path.join(ws, ".claude", "mendix-project.json"), "utf8"));
const env = { ...process.env, CLAUDE_PROJECT_DIR: ws };
const instance = instanceArg || project.name;
const out = [];
const log = (s) => { out.push(s); console.log(s); };

function hook(name, event) {
  const r = spawnSync("node", [path.join(HOOKS, name)], { input: JSON.stringify(event), encoding: "utf8", env });
  log(`--- ${name} (${event.hook_event_name}${event.tool_name ? ` ${event.tool_name}` : ""}) exit ${r.status}`);
  log(r.stdout ? JSON.stringify(JSON.parse(r.stdout), null, 2) : "(no output: nothing to say, nothing refused)");
  if (r.stderr) log(`stderr: ${r.stderr.trim()}`);
  return r.stdout ? JSON.parse(r.stdout) : null;
}

// The page by its bare name, so the hook has to qualify it from the mirror's pulled pages.
const command = `cd ui && npm run port -- Consultant_DeleteWeek --tsx "${tsx}" --apply --i-have-a-gate --instance "${instance}"`;
const id = `spb151-${label}-${Date.now()}`;
const pre = { hook_event_name: "PreToolUse", session_id: `spb151-${label}`, tool_use_id: id, tool_name: "Bash", tool_input: { command }, cwd: ws };
log(`# ${label}: ${new Date().toISOString()}`);
log(`command: ${command}`);
const before = hook("before-write.mjs", pre);
const pf = hook("model-preflight.mjs", pre);
const denied = pf && pf.hookSpecificOutput && pf.hookSpecificOutput.permissionDecision;
if (denied) {
  log(`preflight decided "${denied}": the command is not run.`);
} else {
  log("--- the command itself (run from the workspace, as Claude Code's Bash would)");
  const r = spawnSync(command.replace(/^cd ui && /, ""), { cwd: path.join(ws, "ui"), encoding: "utf8", shell: true, env });
  log(r.stdout.trim());
  if (r.stderr.trim()) log(`stderr: ${r.stderr.trim()}`);
  log(`exit ${r.status}`);
  hook("after-tool.mjs", { ...pre, hook_event_name: r.status === 0 ? "PostToolUse" : "PostToolUseFailure" });
}
log(`--- checkpoints.log (last line)`);
const cp = fs.readFileSync(path.join(ws, ".claude", "state", "checkpoints.log"), "utf8").trim().split("\n").pop();
log(cp);
const sha = (cp.match(/\t([0-9a-f]{40})\t/) || [])[1];
if (sha) {
  const t = spawnSync("git", ["-C", path.join(ws, project.checkout), "cat-file", "-t", sha], { encoding: "utf8" });
  log(`restore point ${sha} is a ${t.stdout.trim()} in the checkout`);
}
const stop1 = hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false, cwd: ws });

const page = "Main.Consultant_DeleteWeek";
const args = { documents: [{ documentType: "Pages$Page", documentName: page }] };
const chk = spawnSync("node", [MCP_CALL, String(project.mcpPort), "ped_check_errors", JSON.stringify(args)], { encoding: "utf8" });
log(`--- ped_check_errors ${JSON.stringify(args)} on ${project.mcpPort}: exit ${chk.status}`);
log(chk.stdout.trim());
hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_check_errors", tool_input: args, tool_response: [{ type: "text", text: chk.stdout }], cwd: ws });
const stop2 = hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false, cwd: ws });
log(`RESULT ${label}: restore point ${sha ? "taken" : "NOT taken"}; first stop ${stop1 && stop1.decision === "block" ? "BLOCKED" : "not blocked"}; after a clean check ${stop2 ? "still blocked" : "allowed"}${denied ? `; preflight ${denied}` : ""}`);
fs.writeFileSync(path.join(HERE, `live-${label}.txt`), out.join("\n") + "\n");
void before;
