// PreToolUse on the Studio Pro connection's execute_handler (Studio Pro 11.15 and later).
//
// 11.15 exposes extra handlers behind execute_handler, among them vc_commit and vc_push
// (commit and push the Mendix app through Studio Pro) and mendix_app (run, stop, status).
// No shell hook sees these, so this hook applies the suite's rules to them:
//   * vc_commit / vc_push on a Studio Pro proven for it (lib/studio-pro-versions.mjs): Claude calls them itself (SPB-153), in the main session of a
//     session Josh drives, after lib/direct-vc.mjs's checks (vc.mjs's checks for a commit and a push); a refusal is a
//     deny with the reason. It notes HEAD for hooks/after-vc.mjs, which says afterwards what really happened.
//     Denied everywhere else: on a version not proven for it (version-control's vc.mjs is the route), in a hands-off run (its
//     commit.mjs), and to a subagent (version control is the main session's).
//   * Any other vc_* handler: denied; pull, combine and branch changes go through version-control (vc.mjs).
//   * mendix_app run / stop: allowed when the workspace says so (allowRunApp: true in
//     .claude/mendix-project.json; Josh's choice, 2026-10-22), otherwise refused, not asked (SPB-284). status passes. A hands-off run's
//     direct run is refused: run-app.ps1 and app-run.mjs record what the start rewrites (SPB-299).
//   * Anything else (translation, knowledge base, Marketplace search/install) passes here; one that changes the app, or
//     that lib/handlers.mjs doesn't know, gets the restore point, the which-app check and the error check from the
//     write hooks (pre-write.mjs, after-tool.mjs).
// Fails closed: an execute_handler call this hook cannot read is denied.
import fs from "node:fs";
import { connectionPort, readEvent, reply, loadProject, projectDir, stateDir } from "./lib.mjs";
import { beginDecline, endDecline, goDecline } from "../lib/decline-sign-in.mjs";
import { checkBefore, directRoute, errorsBefore, GUARD, lookAgain, noteFile, saveFirst, stepOf } from "../lib/direct-vc.mjs";
import { latestWords } from "../lib/vc-words.mjs";
import { listed, versionsWith } from "../lib/studio-pro-versions.mjs";

const out = (decision, reason, context) =>
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", ...(decision ? { permissionDecision: decision, permissionDecisionReason: reason } : {}), ...(context ? { additionalContext: context } : {}) } });

const event = readEvent();
if (!event) {
  out("deny", "BLOCKED: could not read this execute_handler call; refusing rather than guessing.");
  process.exit(0);
}
const started = Date.now();
const input = event.tool_input || {};
const name = String(input.name || "").trim().toLowerCase();
const action = String((input.payload && input.payload.action) || "").trim().toLowerCase();
// the action a hands-off run asks mendix_app for, also when its payload is sent as JSON text
const asked = () => { let p = input.payload; if (typeof p === "string") try { p = JSON.parse(p); } catch {} return String((p && p.action) || "").trim().toLowerCase(); };
const VIA_VC = "Commit, push and pull go through the version-control skill (vc.mjs), which runs its checks and then uses Studio Pro's own commit and push";

if (!name) {
  out("deny", "BLOCKED: execute_handler call without a handler name.");
} else if (stepOf(name)) {
  const dir = projectDir(event);
  const project = loadProject(dir);
  const step = stepOf(name);
  if (process.env.MENDIX_AUTONOMOUS_RUN) out("deny", `BLOCKED: a hands-off run commits and pushes through its commit.mjs, not '${name}'.`);
  else if (event.agent_id || event.agent_type) out("deny", "BLOCKED: a subagent doesn't commit or push; the main session does.");
  else if (!project) out("deny", `BLOCKED: '${name}' changes the Mendix app's version control, and this isn't a suite workspace (no readable .claude/mendix-project.json). ${VIA_VC}.`);
  else if (!directRoute(project)) out("deny", `BLOCKED: '${name}' is called directly only on a Studio Pro it is proven on (${listed(versionsWith("directCommit"))}); this project is on ${project.studioProVersion || "an unknown version"}. ${VIA_VC}; don't call the handler directly.`);
  else {
    const said = event.transcript_path ? (latestWords(event.transcript_path)?.text ?? null) : null;
    // a Sign In box this step brings up is cancelled until after-vc.mjs ends it: it would hold the step past the connection's 30 s
    // (SPB-306). Started before the checks, since it takes seconds to come up; it looks at nothing until they have passed, and never
    // when the look for a box that is there already failed. No hook says when the call itself starts: a permission prompt or a denial
    // ends it (end-decline.mjs). Known limit: after an interruption, and when another PreToolUse hook or a deny rule blocks this call
    // (they run beside this one, and nothing is told of it), it goes on for what is left of 40 s (the connection's own limit is 30 s)
    // and would cancel a box a person opens in that time.
    let r; const run = `${noteFile(dir, name)}.decline`;
    try { stateDir(dir); beginDecline(project.mprPath, run, { alone: true, waits: true, seconds: 40 }); } catch {}
    try { r = checkBefore({ handler: name, payload: input.payload || {}, project, said, until: started + GUARD.checks }); } catch (e) { r = { ok: false, reason: `the check before the ${step} failed (${String(e.message || e).split(/\r?\n/)[0]})` }; }
    // a document a suite script changed that Studio Pro takes for unsaved would hold the commit: cleared first, on its own time. The
    // helper for the Sign In box waits 120 s at most, so it is started again after that (SPB-328)
    let extra = 0;
    if (r.ok && step === "commit") {
      const from = Date.now();
      try { r = saveFirst(r, { project }); } catch (e) { r.notes.push(`the look for unsaved documents failed (${String(e.message || e).split(/\r?\n/)[0]})`); }
      if (r.ran) { extra = Date.now() - from; if (r.ok) try { beginDecline(project.mprPath, run, { alone: true, waits: true, seconds: 40 }); } catch {} }
    }
    // then, with what is left of the checks' time (GUARD): does the app have an error? (SPB-300). And last, since that can take a
    // minute, what is open now, a Sign In box that came up meanwhile being a person's and never the helper's to cancel, and whether
    // this app's own Studio Pro is the one on the port: a push over another's would push that app's work
    const port = connectionPort(dir) || project.mcpPort;
    if (r.ok && step === "commit") {
      let why; try { why = await errorsBefore({ root: dir, project, port, ms: Math.max(GUARD.errorsLeast, GUARD.checks + extra - (Date.now() - started)) }); } catch (e) { why = `the check for errors failed (${String(e.message || e).split(/\r?\n/)[0]})`; }
      if (why) r = { ok: false, reason: why };
    }
    if (r.ok) {
      try { r = lookAgain(r, { handler: name, project, port, until: started + GUARD.all + extra }); } catch (e) { r = { ok: false, reason: `the look before the ${step} failed (${String(e.message || e).split(/\r?\n/)[0]})` }; }
    }
    if (r.ok && r.looked) goDecline(run); else endDecline(run);
    if (!r.ok) out("deny", `BLOCKED: ${r.reason}. Nothing was sent to Studio Pro.`);
    else {
      // what HEAD was, for after-vc.mjs to tell a commit made from one that wasn't
      try { stateDir(dir); fs.writeFileSync(noteFile(dir, name), JSON.stringify({ toolUseId: event.tool_use_id ?? null, handler: name, head: r.head, branch: r.branch, windows: r.windows, at: new Date().toISOString() })); } catch {}
      out(null, null, `guard-handlers: the ${step} on ${r.branch} passed the suite's checks${r.notes.length ? ` (${r.notes.join("; ")})` : ""}.${step === "commit" ? " A commit doesn't push: call vc_push next." : ""} After Studio Pro answers, the suite checks git and says what happened; tell Josh that.`);
    }
  }
} else if (/^vc_/.test(name)) {
  out("deny", `BLOCKED: '${name}' changes the Mendix app's version control. ${VIA_VC}; don't call the handler directly.`);
} else if (name === "mendix_app" && process.env.MENDIX_AUTONOMOUS_RUN && !["status", "stop"].includes(asked())) {
  // everything that isn't known to start nothing; those two note what the start does to the generated action files, which the run's commit needs (SPB-299)
  out("deny", "BLOCKED: a hands-off run starts the app with its own run-app.ps1 -Action start (or app-run.mjs), not 'mendix_app' directly. Nothing was run.");
} else if (name === "mendix_app" && action !== "status") {
  const project = loadProject(projectDir(event));
  if (!(project && project.allowRunApp === true)) {
    out("deny", `BLOCKED: Claude doesn't ${/^(run|stop|restart)$/.test(action) ? action : "control"} the app in this project: allowRunApp isn't true in .claude/mendix-project.json. Nothing was run or stopped. Only Josh decides on that setting, so don't change it on your own: ask him to do this in Studio Pro, or to say that Claude may run the app here.`);
  }
}
process.exit(0);
