// PreToolUse on the Studio Pro connection's execute_handler (Studio Pro 11.15 and later).
//
// 11.15 exposes extra handlers behind execute_handler, among them vc_commit and vc_push
// (commit and push the Mendix app through Studio Pro) and mendix_app (run, stop, status).
// No shell hook sees these, so this hook applies the suite's rules to them:
//   * vc_commit / vc_push: denied to Claude directly. The version-control skill's vc.mjs (and a hands-off run's
//     commit.mjs) call them themselves, after their own checks (lib/vc-connection.mjs); this is the only route.
//   * mendix_app run / stop: allowed when the workspace says so (allowRunApp: true in
//     .claude/mendix-project.json; Josh's choice, 2026-10-22), otherwise asks. status passes.
//   * Anything else (translation, knowledge base, Marketplace search/install) passes;
//     before-write takes a restore point before a Marketplace install.
// Fails closed: an execute_handler call this hook cannot read is denied.
import { readEvent, reply, loadProject, projectDir } from "./lib.mjs";

const out = (decision, reason) =>
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: decision, permissionDecisionReason: reason } });

const event = readEvent();
if (!event) {
  out("deny", "BLOCKED: could not read this execute_handler call; refusing rather than guessing.");
  process.exit(0);
}
const input = event.tool_input || {};
const name = String(input.name || "").toLowerCase();
const action = String((input.payload && input.payload.action) || "").toLowerCase();

if (!name) {
  out("deny", "BLOCKED: execute_handler call without a handler name.");
} else if (name === "vc_commit" || name === "vc_push" || /^vc_/.test(name)) {
  out("deny", `BLOCKED: '${name}' changes the Mendix app's version control. Commit, push and pull go through the version-control skill (vc.mjs), which runs its checks and then uses Studio Pro's own commit and push; don't call the handler directly.`);
} else if (name === "mendix_app" && action !== "status") {
  const project = loadProject(projectDir(event));
  if (!(project && project.allowRunApp === true)) {
    out("ask", `Claude is about to ${action || "control"} the Mendix app runtime through Studio Pro. Allow? (Set allowRunApp: true in .claude/mendix-project.json to stop asking.)`);
  }
}
process.exit(0);
