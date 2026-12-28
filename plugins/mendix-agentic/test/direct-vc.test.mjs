// SPB-153: where it is proven (11.17.0) Claude calls vc_commit and vc_push itself, after lib/direct-vc.mjs's checks
// (hooks/guard-handlers.mjs), and hooks/after-vc.mjs says afterwards what git shows. Each test builds a workspace with
// a Mendix checkout and a bare "server" under the OS temp folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { checkBefore, checkAfter, directRoute, errorsBefore, FETCH_MS, GUARD, GUARD_OVER, lookAgain, SERVER_MS, UNSENT_MS } from "../lib/direct-vc.mjs";
import { LATE_MS, LOCK_MS, QUESTION_MS } from "../lib/vc-connection.mjs";
import { PROBE_MS } from "../lib/sign-in-box.mjs";
import { modelWrites, noteModelWrite } from "../lib/model-writes.mjs";
import { standInOwner } from "./fixtures/stand-in-owner.mjs";
import { studioProNow } from "../lib/error-check.mjs";
import { readSettings } from "../lib/settings.mjs";
import { listed, versionsWith } from "../lib/studio-pro-versions.mjs";

const HOOKS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks");
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
const absent = () => ({ state: "absent", detail: "no box", windows: [] });
const present = () => ({ state: "present", detail: "box" });

function setup(settings = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "dvc-ws-"));
  const server = path.join(ws, "server.git");
  git(ws, "init", "-q", "--bare", "-b", "main", server);
  const app = path.join(ws, "app");
  fs.mkdirSync(app);
  git(app, "init", "-q", "-b", "main");
  git(app, "config", "user.email", "t@example.com");
  git(app, "config", "user.name", "Test");
  fs.writeFileSync(path.join(app, "Demo.mpr"), "index");
  git(app, "add", "-A");
  git(app, "commit", "-q", "-m", "init");
  git(app, "remote", "add", "origin", server);
  git(app, "push", "-q", "-u", "origin", "main");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", mpr: "Demo.mpr", studioProVersion: "11.17.0", ...settings }));
  const project = () => readSettings(ws);
  // another clone that pushes, so the server moves on
  const other = () => {
    const o = path.join(ws, "other");
    if (!fs.existsSync(o)) { git(ws, "clone", "-q", server, o); git(o, "config", "user.email", "o@example.com"); git(o, "config", "user.name", "O"); }
    fs.writeFileSync(path.join(o, `f${crypto.randomUUID()}.txt`), "x");
    git(o, "add", "-A"); git(o, "commit", "-q", "-m", "theirs"); git(o, "push", "-q");
  };
  // a Studio Pro that answers the whole-app error list with `text`, its clean answers already known to count
  const studio = async (text) => {
    const answer = path.join(ws, "answer.txt"), state = path.join(ws, ".claude", "state"), file = path.join(ws, ".claude", "mendix-project.json"); fs.writeFileSync(answer, text);
    const c = spawn(process.execPath, [path.join(HOOKS, "..", "test", "fixtures", "fake-errors-server.mjs"), answer], { stdio: ["ignore", "pipe", "inherit"] }); kids.push(c);
    const port = await new Promise((ok) => c.stdout.once("data", (d) => ok(Number(String(d)))));
    // it is the app's own: its process is the one in the lock file
    const lock = path.join(app, "Demo.mpr.lock"); fs.writeFileSync(lock, JSON.stringify({ ProcessId: c.pid })); fs.writeFileSync(path.join(app, ".git", "info", "exclude"), "*.lock\n");
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), mcpPort: port }));
    fs.mkdirSync(state, { recursive: true }); fs.writeFileSync(path.join(state, "last-check.json"), JSON.stringify({ [studioProNow({ mprPath: path.join(app, "Demo.mpr"), mcpPort: port }, port)]: { steady: true, seenAt: Date.now() } }));
    return (t) => fs.writeFileSync(answer, t);
  }, kids = [];
  return { ws, app, server, project, other, studio, env: { CLAUDE_PROJECT_DIR: ws }, done: () => { for (const k of kids) k.kill(); fs.rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } };
}

test("directRoute: only a version it is proven on (11.15.0 to 11.18.0)", () => {
  assert.equal(directRoute({ studioProVersion: "11.17.0" }), true);
  assert.equal(directRoute({ studioProVersion: "11.18.0" }), true);
  assert.equal(directRoute({ studioProVersion: "11.17.1" }), true);   // SPB-261
  assert.equal(directRoute({ studioProVersion: "11.17.99" }), false);
  for (const v of ["11.15.0", "11.16.0", "11.16.1"]) assert.equal(directRoute({ studioProVersion: v }), true, v);   // SPB-300
  assert.equal(directRoute({ studioProVersion: "11.14.0" }), false);
  assert.equal(directRoute({ studioProVersion: "11.12.6" }), false);
  assert.equal(directRoute({}), false);
  assert.equal(directRoute(null), false);
});

test("commit: a clean checkout level with the server passes; the message is checked", () => {
  const w = setup({ outward: { forbid: ["Claude"] } });
  try {
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed");
    const ok = checkBefore({ handler: "vc_commit", payload: { message: "TT-1: totals" }, project: w.project(), signIn: absent });
    assert.equal(ok.ok, true, ok.reason);
    assert.equal(ok.branch, "main");
    assert.equal(ok.head, git(w.app, "rev-parse", "HEAD"));
    // the stand-in Demo.mpr isn't an app file, so the private-constant check (SPB-125) can only say it couldn't run
    assert.deepEqual(ok.notes.filter((n) => !/couldn't check the private constants/.test(n)), []);
    assert.match(checkBefore({ handler: "vc_commit", payload: {}, project: w.project(), signIn: absent }).reason, /needs a message/);
    assert.match(checkBefore({ handler: "vc_commit", payload: { message: "-x" }, project: w.project(), signIn: absent }).reason, /dash/);
    assert.match(checkBefore({ handler: "vc_commit", payload: { message: "TT-1: built by Claude" }, project: w.project(), signIn: absent }).reason, /"Claude".*outward\.forbid/);
  } finally { w.done(); }
});

test("commit: an agent file among the changes is refused", () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.app, "CLAUDE.md"), "notes");
    assert.match(checkBefore({ handler: "vc_commit", payload: { message: "TT-1: x" }, project: w.project(), signIn: absent }).reason, /agent files.*CLAUDE\.md/);
  } finally { w.done(); }
});

test("the server has newer work: refused, pointing at vc.mjs, for a commit and a push", () => {
  const w = setup();
  try {
    w.other();
    const c = checkBefore({ handler: "vc_commit", payload: { message: "TT-1: x" }, project: w.project(), signIn: absent });
    assert.equal(c.ok, false);
    assert.match(c.reason, /server has 1 commit\(s\).*can't combine.*vc\.mjs commit/);
    fs.writeFileSync(path.join(w.app, "mine.txt"), "x"); git(w.app, "add", "-A"); git(w.app, "commit", "-q", "-m", "mine");
    assert.match(checkBefore({ handler: "vc_push", project: w.project(), signIn: absent }).reason, /vc\.mjs pull, then vc\.mjs push/);
  } finally { w.done(); }
});

test("push: nothing to push is refused; a commit waiting passes", () => {
  const w = setup();
  try {
    assert.match(checkBefore({ handler: "vc_push", project: w.project(), signIn: absent }).reason, /nothing to push/);
    fs.writeFileSync(path.join(w.app, "mine.txt"), "x"); git(w.app, "add", "-A"); git(w.app, "commit", "-q", "-m", "mine");
    assert.equal(checkBefore({ handler: "vc_push", project: w.project(), signIn: absent }).ok, true);
  } finally { w.done(); }
});

test("a branch with nothing on the server, and a server that can't be reached, are refused", () => {
  const w = setup();
  try {
    git(w.app, "checkout", "-q", "-b", "ticket/X-1");
    assert.match(checkBefore({ handler: "vc_commit", payload: { message: "X-1: y" }, project: w.project(), signIn: absent }).reason, /no branch on the server/);
    git(w.app, "checkout", "-q", "main");
    git(w.app, "remote", "set-url", "origin", path.join(w.ws, "gone.git"));
    assert.match(checkBefore({ handler: "vc_commit", payload: { message: "X-1: y" }, project: w.project(), signIn: absent }).reason, /couldn't reach the server/);
  } finally { w.done(); }
});

test("Josh's message names another branch: refused; naming this one, or none, passes", () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed");
    const p = { handler: "vc_commit", payload: { message: "TT-1: x" }, project: w.project(), signIn: absent };
    assert.match(checkBefore({ ...p, said: "commit to develop" }).reason, /names branch develop, but the checkout is on main/);
    assert.equal(checkBefore({ ...p, said: "commit to main" }).ok, true);
    assert.equal(checkBefore({ ...p, said: "looks good" }).ok, true);
    // a report, not an ask, names no branch for the step
    assert.equal(checkBefore({ ...p, said: "the commit to develop failed yesterday" }).ok, true);
  } finally { w.done(); }
});

test("the sign-in box: showing is refused with nothing sent; a look that fails is a note", () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed");
    const p = { handler: "vc_commit", payload: { message: "TT-1: x" }, project: w.project() };
    assert.match(checkBefore({ ...p, signIn: present }).reason, /answer Studio Pro's sign-in box first/);
    const r = checkBefore({ ...p, signIn: () => ({ state: "failed", detail: "UI Automation failed" }) });
    assert.equal(r.ok, true);
    assert.ok(r.notes.some((n) => /couldn't look for Studio Pro's sign-in box \(UI Automation failed\)/.test(n)), r.notes.join("; "));
  } finally { w.done(); }
});

test("after: a commit made, one not made, one that timed out; a push level with the server or not", () => {
  const w = setup();
  try {
    const project = w.project();
    const before = git(w.app, "rev-parse", "HEAD");
    // nothing changed
    assert.match(checkAfter({ handler: "vc_commit", project, answer: "Nothing to commit", before }).text, /no commit was made/);
    // a timeout says never again
    const t = checkAfter({ handler: "vc_commit", project, answer: "Request timed out", failed: true, before });
    assert.equal(t.ok, false);
    assert.match(t.text, /may still land.*Never commit again/);
    // a commit made (with Studio Pro's note), not yet pushed
    fs.writeFileSync(path.join(w.app, "mine.txt"), "x"); git(w.app, "add", "-A"); git(w.app, "commit", "-q", "-m", "TT-1: x");
    git(w.app, "notes", "--ref=mx_metadata", "add", "-m", "meta");
    const c = checkAfter({ handler: "vc_commit", project, answer: "Committed successfully.", before });
    assert.equal(c.ok, true);
    assert.match(c.text, /committed [0-9a-f]{10} on main; Studio Pro note: yes\. Not pushed yet: push it now \(vc_push\)/);
    // not pushed: the commit is here, never commit it again
    const n = checkAfter({ handler: "vc_push", project, answer: "Push failed" });
    assert.equal(n.ok, false);
    assert.match(n.text, /NOT pushed.*never commit it again/);
    git(w.app, "push", "-q");
    const ok = checkAfter({ handler: "vc_push", project, answer: "Push succeeded." });
    assert.equal(ok.ok, true);
    assert.match(ok.text, /pushed: the server's main is at [0-9a-f]{10}, level with the checkout/);
  } finally { w.done(); }
});

// The hooks, run as Claude Code runs them
function run(hook, event, env = {}) {
  const r = spawnSync("node", [path.join(HOOKS, hook)], { input: JSON.stringify(event), encoding: "utf8", env: { ...process.env, MENDIX_AUTONOMOUS_RUN: "", ...env } });
  assert.equal(r.status, 0, `${hook} exited ${r.status}: ${r.stderr}`);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null;
}
const call = (name, payload = {}, extra = {}) => ({ hook_event_name: "PreToolUse", tool_name: "mcp__mendix__execute_handler", tool_use_id: "tu1", tool_input: { name, payload }, ...extra });

const CLEAN = "No problems found";
test("guard-handlers: 11.17 allows a commit that passes, with what to do next; refusals are denies", async () => {
  const w = setup();
  try {
    await w.studio(CLEAN);
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed");
    const ok = run("guard-handlers.mjs", call("vc_commit", { message: "TT-1: x" }), w.env);
    assert.equal(ok.permissionDecision, undefined);
    assert.match(ok.additionalContext, /commit on main passed the suite's checks.*call vc_push next/);
    const noted = JSON.parse(fs.readFileSync(path.join(w.ws, ".claude", "state", "direct-vc-vc_commit.json"), "utf8"));
    assert.deepEqual([noted.toolUseId, noted.handler, noted.head], ["tu1", "vc_commit", git(w.app, "rev-parse", "HEAD")]);
    // a refusal from the checks
    const no = run("guard-handlers.mjs", call("vc_push"), w.env);
    assert.equal(no.permissionDecision, "deny");
    assert.match(no.permissionDecisionReason, /nothing to push.*Nothing was sent to Studio Pro/);
    // a subagent, a hands-off run, any other vc_ handler
    assert.match(run("guard-handlers.mjs", call("vc_commit", { message: "TT-1: x" }, { agent_id: "a1" }), w.env).permissionDecisionReason, /subagent/);
    assert.match(run("guard-handlers.mjs", call("vc_commit", { message: "TT-1: x" }), { ...w.env, MENDIX_AUTONOMOUS_RUN: "1" }).permissionDecisionReason, /hands-off run.*commit\.mjs/);
    assert.equal(run("guard-handlers.mjs", call("vc_pull"), w.env).permissionDecision, "deny");
  } finally { w.done(); }
});

test("guard-handlers: 11.14, 11.12 and no version stay on vc.mjs", () => {
  for (const v of ["11.14.0", "11.12.6", undefined]) {
    const w = setup({ studioProVersion: v });
    try {
      const r = run("guard-handlers.mjs", call("vc_commit", { message: "TT-1: x" }), w.env);
      assert.equal(r.permissionDecision, "deny", String(v));
      assert.match(r.permissionDecisionReason, /only on a Studio Pro it is proven on \(11\.15\.0, 11\.16\.0, 11\.16\.1, 11\.17\.0, 11\.17\.1 and 11\.18\.0\).*vc\.mjs/);
    } finally { w.done(); }
  }
});

test("guard-handlers reads Josh's latest message for a branch he names", () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed");
    const tr = path.join(w.ws, "t.jsonl");
    fs.writeFileSync(tr, JSON.stringify({ type: "user", uuid: "u1", message: { role: "user", content: "ok, commit to develop" } }) + "\n");
    const r = run("guard-handlers.mjs", call("vc_commit", { message: "TT-1: x" }, { transcript_path: tr }), w.env);
    assert.equal(r.permissionDecision, "deny");
    assert.match(r.permissionDecisionReason, /names branch develop/);
  } finally { w.done(); }
});

test("the Sign In helper is let go only when the look for a box worked, and a permission prompt or a denial ends it (SPB-306)", { skip: process.platform !== "win32" && "Windows only" }, () => {
  const w = setup(), copy = path.join(w.ws, "suite"), owners = path.join(w.ws, "owners"), state = path.join(w.ws, ".claude", "state"), its = () => fs.readdirSync(state).filter((f) => /^direct-vc-vc_push\.json\.decline\./.test(f));
  try {
    fs.writeFileSync(path.join(w.app, "Demo.mpr.lock"), JSON.stringify({ ProcessId: 0 })); git(w.app, "commit", "-q", "--allow-empty", "-m", "mine");   // no Studio Pro to look at: the look fails
    for (const d of ["hooks", "lib", "skills", ".claude-plugin"]) fs.cpSync(path.join(HOOKS, "..", d), path.join(copy, d), { recursive: true }); standInOwner(path.join(copy, "lib")); fs.writeFileSync(owners, "own");
    const r = JSON.parse(spawnSync(process.execPath, [path.join(copy, "hooks/guard-handlers.mjs")], { input: JSON.stringify(call("vc_push")), encoding: "utf8", env: { ...process.env, ...w.env, MX_TEST_OWNERS: owners } }).stdout).hookSpecificOutput; assert.notEqual(r.permissionDecision, "deny", r.permissionDecisionReason); assert.match(r.additionalContext, /couldn't look for Studio Pro's sign-in box/); assert.deepEqual(its(), []);
    for (const ev of ["PermissionRequest", "PermissionDenied"]) {
      for (const f of ["1a2b3c4d", "1a2b3c4d.go"]) fs.writeFileSync(path.join(state, `direct-vc-vc_push.json.decline.${f}`), "");
      assert.equal(run("end-decline.mjs", { ...call("vc_push"), hook_event_name: ev }, w.env), null); assert.deepEqual(its(), [], ev);
    }
  } finally { w.done(); }
  const h = JSON.parse(fs.readFileSync(path.join(HOOKS, "hooks.json"), "utf8")).hooks; for (const ev of ["PermissionRequest", "PermissionDenied"]) assert.match(JSON.stringify(h[ev]), /\^mcp__mendix__execute_handler\$.*end-decline\.mjs/);
});

test("a call that passed lets the Sign In helper go, and after-vc ends it and says how many boxes it cancelled (SPB-306)", { skip: process.platform !== "win32" && "Windows only" }, () => {
  const w = setup(), state = path.join(w.ws, ".claude", "state"), its = () => fs.readdirSync(state).filter((f) => /^direct-vc-vc_push\.json\.decline\./.test(f)), copy = path.join(w.ws, "suite");
  try {
    // the real hooks, with a look for a box that finds none: no Studio Pro here
    for (const d of ["hooks", "lib", "skills", ".claude-plugin"]) fs.cpSync(path.join(HOOKS, "..", d), path.join(copy, d), { recursive: true });
    const look = path.join(copy, "lib", "sign-in-box.mjs"), text = fs.readFileSync(look, "utf8"), changed = text.replace(/export function findSignInBox\([^\n]*\n/, (l) => `${l}  return { state: "absent", detail: "none", windows: [] };\n`); assert.notEqual(changed, text); fs.writeFileSync(look, changed); standInOwner(path.join(copy, "lib")); fs.writeFileSync(path.join(w.ws, "owners"), "own"); w.env.MX_TEST_OWNERS = path.join(w.ws, "owners");
    fs.writeFileSync(path.join(w.app, "Demo.mpr.lock"), JSON.stringify({ ProcessId: 0 })); git(w.app, "commit", "-q", "--allow-empty", "-m", "mine");
    const hook = (f, ev) => { const r = spawnSync(process.execPath, [path.join(copy, "hooks", f)], { input: JSON.stringify(ev), encoding: "utf8", env: { ...process.env, ...w.env } }); return JSON.parse(r.stdout).hookSpecificOutput; };
    const r = hook("guard-handlers.mjs", call("vc_push")); assert.notEqual(r.permissionDecision, "deny", r.permissionDecisionReason);
    const go = its().find((f) => f.endsWith(".go")); assert.ok(go, its().join()); fs.writeFileSync(path.join(state, go.replace(/go$/, "n")), "2");
    git(w.app, "push", "-q");
    assert.match(hook("after-vc.mjs", { ...call("vc_push"), hook_event_name: "PostToolUse", tool_response: [{ type: "text", text: "Push succeeded." }] }).additionalContext, /Studio Pro's Sign In box came up 2 times and was cancelled/); assert.deepEqual(its(), []);
  } finally { w.done(); }
});

test("after-vc: reports from git, matched to the guard's note; other handlers and versions are left alone", async () => {
  const w = setup();
  try {
    await w.studio(CLEAN);
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed");
    run("guard-handlers.mjs", call("vc_commit", { message: "TT-1: x" }), w.env);
    git(w.app, "commit", "-q", "-am", "TT-1: x");
    const post = { ...call("vc_commit", { message: "TT-1: x" }), hook_event_name: "PostToolUse", tool_response: [{ type: "text", text: "Committed successfully." }] };
    assert.match(run("after-vc.mjs", post, w.env).additionalContext, /after-vc: committed [0-9a-f]{10} on main.*push it now/);
    assert.equal(fs.existsSync(path.join(w.ws, ".claude", "state", "direct-vc-vc_commit.json")), false);
    const fail = { ...call("vc_push"), hook_event_name: "PostToolUseFailure", error: "MCP error -32001: Request timed out" };
    assert.match(run("after-vc.mjs", fail, w.env).additionalContext, /push didn't answer in time.*may still land/);
    assert.equal(run("after-vc.mjs", { ...call("mendix_app", { action: "status" }), hook_event_name: "PostToolUse" }, w.env), null);
  } finally { w.done(); }
  const old = setup({ studioProVersion: "11.14.0" });
  try {
    assert.equal(run("after-vc.mjs", { ...call("vc_commit"), hook_event_name: "PostToolUse", tool_response: "x" }, old.env), null);
  } finally { old.done(); }
});

test("review fixes: a branch tracking a differently named server branch; own handler names only; one note per handler", async () => {
  const { stepOf } = await import("../lib/direct-vc.mjs");
  assert.equal(stepOf("vc_commit"), "commit");
  assert.equal(stepOf("constructor"), null);
  assert.equal(stepOf("__proto__"), null);
  const w = setup();
  try {
    // local "fix" tracks origin/ticket/ABC-1
    git(w.app, "checkout", "-q", "-b", "fix");
    git(w.app, "push", "-q", "origin", "fix:ticket/ABC-1");
    git(w.app, "branch", "-q", "--set-upstream-to=origin/ticket/ABC-1");
    fs.writeFileSync(path.join(w.app, "mine.txt"), "x"); git(w.app, "add", "-A"); git(w.app, "commit", "-q", "-m", "mine");
    assert.equal(checkBefore({ handler: "vc_push", project: w.project(), signIn: absent }).ok, true);
    git(w.app, "push", "-q", "origin", "fix:ticket/ABC-1");
    assert.match(checkAfter({ handler: "vc_push", project: w.project(), answer: "Push succeeded." }).text, /pushed: the server's ticket\/ABC-1 is at/);
    // a commit and a push noted in one turn keep their own notes
    assert.equal(run("guard-handlers.mjs", call("constructor"), w.env), null);
    await w.studio(CLEAN);
    // an unpushed commit (so the push has something to push) and an uncommitted change
    fs.writeFileSync(path.join(w.app, "waiting.txt"), "w"); git(w.app, "add", "-A"); git(w.app, "commit", "-q", "-m", "waiting");
    fs.writeFileSync(path.join(w.app, "more.txt"), "y");
    run("guard-handlers.mjs", call("vc_commit", { message: "TT-1: y" }), w.env);
    run("guard-handlers.mjs", { ...call("vc_push"), tool_use_id: "tu2" }, w.env);
    const st = path.join(w.ws, ".claude", "state");
    assert.ok(fs.existsSync(path.join(st, "direct-vc-vc_commit.json")) && fs.existsSync(path.join(st, "direct-vc-vc_push.json")));
    git(w.app, "add", "-A"); git(w.app, "commit", "-q", "-m", "TT-1: y");
    const post = { ...call("vc_commit", { message: "TT-1: y" }), hook_event_name: "PostToolUse", tool_response: [{ type: "text", text: "Committed successfully." }] };
    assert.match(run("after-vc.mjs", post, w.env).additionalContext, /committed [0-9a-f]{10} on fix/);
    assert.ok(fs.existsSync(path.join(st, "direct-vc-vc_push.json")));
  } finally { w.done(); }
});

// SPB-300: Studio Pro's commit over the connection doesn't ask about errors, so the guard does
test("guard-handlers: an app with errors isn't committed; a private constant without a value isn't one; not known is no", async () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed");
    const ask = () => run("guard-handlers.mjs", call("vc_commit", { message: "TT-1: x" }), w.env), note = path.join(w.ws, ".claude", "state", "direct-vc-vc_commit.json");
    const say = await w.studio('(problems (Core.ACT_Save Microflows$Microflow (error "Undefined variable \'$X\'." (End event))) :check 7 :page (1 1 1))');
    const no = ask(); assert.equal(no.permissionDecision, "deny"); assert.match(no.permissionDecisionReason, /the app has 1 error: Undefined variable '\$X'\..*Nothing was sent to Studio Pro/); assert.equal(fs.existsSync(note), false);
    say('(problems (nil Settings$ProjectSettings (error "The active configuration contains private constant values that require a value to be entered" (Settings))) :check 8 :page (1 1 1))');
    assert.equal(ask().permissionDecision, undefined);
    say("(something else)"); const odd = ask(); assert.equal(odd.permissionDecision, "deny"); assert.match(odd.permissionDecisionReason, /couldn't be told.*vc\.mjs commit.*Commit window, which asks for itself/);
  } finally { w.done(); }
});

test("errorsBefore: a check still running after the hook's time is no yet, and goes on", async () => {
  const w = setup();
  try {
    await w.studio("HANG"); const t0 = Date.now();
    assert.match(await errorsBefore({ root: w.ws, project: w.project(), ms: 1500 }), /still being checked for errors.*call vc_commit again in a minute/); assert.ok(Date.now() - t0 < 10000);
    assert.equal(await errorsBefore({ root: w.ws, project: w.project(), ask: async () => ({ state: "clean" }) }), null);
    // the second time in a row it isn't asked for a third: the way out is named, with what the one that went on came to
    const none = { state: "unknown", running: true, why: "the app is still being checked for errors" }, ask = async () => none, one = { root: w.ws, project: w.project(), ask };
    assert.match(await errorsBefore(one), /call vc_commit again in a minute/); const two = await errorsBefore(one); assert.match(two, /couldn't be told \(the app is still being checked for errors\).*vc\.mjs commit -m/); assert.doesNotMatch(two, /in a minute/);
    const file = path.join(w.ws, ".claude/state/commit-check.json"); fs.writeFileSync(file, JSON.stringify({ asked: Date.now() - 60000, ended: Date.now(), why: "Studio Pro didn't answer" })); assert.match(await errorsBefore(one), /couldn't be told \(Studio Pro didn't answer\)/);
    fs.writeFileSync(file, JSON.stringify({ asked: Date.now() - 11 * 60000 })); assert.match(await errorsBefore(one), /again in a minute/, "one from long before is no first try");
    assert.match(await errorsBefore({ ...one, ask: async () => ({ state: "clean" }) }) ?? "clean", /^clean$/); assert.equal(fs.existsSync(file), false);
    assert.match(await errorsBefore({ ...one, ask: async () => ({ state: "other", why: "port 1 is served by another Studio Pro (pid 9)" }) }), /another Studio Pro \(pid 9\)\. Nothing was committed/);
  } finally { w.done(); }
});

// the background check leaves what it came to when it can't tell, for the next one who asks
test("the check that goes on by itself notes that it couldn't tell", async () => {
  const w = setup(), run1 = () => spawnSync(process.execPath, [path.join(HOOKS, "..", "lib", "commit-check.mjs"), w.ws, ""], { encoding: "utf8" });
  try {
    await w.studio("(something else)"); assert.equal(JSON.parse(run1().stdout).state, "unknown"); const file = path.join(w.ws, ".claude/state/commit-check.json"), n = JSON.parse(fs.readFileSync(file, "utf8")); assert.match(n.why, /isn't a list of errors/); assert.ok(n.ended); fs.rmSync(file);
    fs.rmSync(path.join(w.app, "Demo.mpr.lock")); assert.match(JSON.parse(run1().stdout).why, /isn't proven to be this app's/);
  } finally { w.done(); }
});

// the hooks as they run, from a copy whose look at Studio Pro's windows says what `windows` holds, a list a look
function played(w, windows) {
  const copy = path.join(w.ws, "suite"), list = path.join(w.ws, "looks.json"), state = path.join(w.ws, ".claude", "state"); fs.writeFileSync(list, JSON.stringify(windows));
  for (const d of ["hooks", "lib", "skills", ".claude-plugin"]) fs.cpSync(path.join(HOOKS, "..", d), path.join(copy, d), { recursive: true });
  const look = path.join(copy, "lib", "sign-in-box.mjs"), text = fs.readFileSync(look, "utf8");
  fs.writeFileSync(look, `import fs from "node:fs";\n${text.replace(/export function findSignInBox\([^\n]*\n/, (l) => `${l}  { const f = ${JSON.stringify(list)}, all = JSON.parse(fs.readFileSync(f, "utf8")), now = all.length > 1 ? all.shift() : all[0]; fs.writeFileSync(f, JSON.stringify(all)); return { state: now.includes("Sign In") ? "present" : "absent", detail: "played", windows: now }; }\n`)}`);
  const hook = (f, ev) => { const r = spawnSync(process.execPath, [path.join(copy, "hooks", f)], { input: JSON.stringify(ev), encoding: "utf8", env: { ...process.env, ...w.env } }); return JSON.parse(r.stdout).hookSpecificOutput; };
  return { copy, hook, helpers: () => fs.readdirSync(state).filter((f) => /\.decline\./.test(f)), note: () => JSON.parse(fs.readFileSync(path.join(state, "direct-vc-vc_commit.json"), "utf8")) };
}
test("the guard's order: errors deny and leave no Sign In helper; the windows and HEAD are looked at again after the check; a Sign In box that came up meanwhile is a person's", { skip: process.platform !== "win32" && "Windows only" }, async () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed"); const say = await w.studio('(problems (M.A Microflows$Microflow (error "Bad" (End))) :check 7 :page (1 1 1))'), p = played(w, [[]]), ask = () => p.hook("guard-handlers.mjs", call("vc_commit", { message: "TT-1: x" }));
    const no = ask(); assert.equal(no.permissionDecision, "deny"); assert.match(no.permissionDecisionReason, /1 error: Bad/); assert.deepEqual(p.helpers(), [], "ended with the refusal");
    say(CLEAN); const looks = path.join(w.ws, "looks.json"); fs.writeFileSync(looks, JSON.stringify([[], ["Sign In"]])); const box = ask(); assert.equal(box.permissionDecision, "deny"); assert.match(box.permissionDecisionReason, /answer Studio Pro's sign-in box first/); assert.deepEqual(p.helpers(), []);
    fs.writeFileSync(looks, JSON.stringify([["Early"], ["Later"]])); assert.equal(ask().permissionDecision, undefined); assert.deepEqual(p.note().windows, ["Later"]); assert.ok(p.helpers().some((f) => f.endsWith(".go")), "let go only now");
    // the noted windows reach after-vc: a question open before the call is only named, never answered
    fs.writeFileSync(looks, JSON.stringify([["Question"]])); assert.equal(ask().permissionDecision, undefined);
    const after = p.hook("after-vc.mjs", { ...call("vc_commit", { message: "TT-1: x" }), hook_event_name: "PostToolUseFailure", error: "Request timed out" }); assert.match(after.additionalContext, /has a question open, which may be what holds it: Josh answers it there/); assert.deepEqual(p.helpers(), []);
  } finally { w.done(); }
  // the branch moving on is seen too, and a changed branch refuses
  const v = setup(), was = checkBefore({ handler: "vc_push", project: v.project(), signIn: absent });
  try { assert.equal(was.ok, false); const r = { ok: true, branch: "main", head: "old", notes: [] }, o = { handler: "vc_commit", project: v.project(), signIn: () => ({ state: "absent", windows: ["X"] }), owner: () => ({ is: "own" }) };
    const now = lookAgain(r, o); assert.deepEqual([now.head, now.windows, now.looked], [git(v.app, "rev-parse", "HEAD"), ["X"], true]); assert.equal(lookAgain(r, { ...o, signIn: () => ({ state: "failed" }) }).looked, false);
    assert.match(lookAgain({ ...r, branch: "other" }, o).reason, /was on other when the checks began and is on main now/);
  } finally { v.done(); }
});

test("Claude's own commit and push are proven this app's as the last thing: another app's, or one not known, is refused with the way out", { skip: process.platform !== "win32" && "Windows only" }, async () => {
  const w = setup();
  try {
    await w.studio(CLEAN); const p = played(w, [[]]), f = path.join(w.ws, "owners"); standInOwner(path.join(p.copy, "lib")); w.env.MX_TEST_OWNERS = f;
    const ask = (owners, name) => { fs.writeFileSync(f, owners); return p.hook("guard-handlers.mjs", call(name, name === "vc_commit" ? { message: "TT-1: x" } : {})); };
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed"); git(w.app, "commit", "-q", "--allow-empty", "-m", "mine");
    // for a commit it is asked before the errors and again after them: here it changed hands in between
    for (const [name, first, way] of [["vc_push", "", /vc\.mjs push\)/], ["vc_commit", "own,", /vc\.mjs commit -m/]]) {
      const other = ask(`${first}other`, name); assert.equal(other.permissionDecision, "deny"); assert.match(other.permissionDecisionReason, /another Studio Pro \(pid 9\)\. Without closing anything, Josh can still commit and push by hand/); assert.deepEqual(p.helpers().filter((x) => x.includes(name)), [], name);
      const odd = ask(`${first}unknown`, name); assert.equal(odd.permissionDecision, "deny"); assert.match(odd.permissionDecisionReason, /isn't proven to be this app's \(a test\)/); assert.match(odd.permissionDecisionReason, way); assert.deepEqual(p.helpers().filter((x) => x.includes(name)), [], name);
      assert.equal(ask("own", name).permissionDecision, undefined, name);
    }
  } finally { w.done(); }
  // on the port it is given, with what time is left
  const v = setup(); try { let got; lookAgain({ ok: true, branch: "main", notes: [] }, { handler: "vc_push", project: v.project(), port: 77, until: Date.now() + 4999, signIn: (m, o) => { assert.ok(Number.isInteger(o.timeoutMs)); return absent(); }, owner: (...a) => { got = a; return { is: "own" }; } }); assert.equal(got[0], 77); assert.ok(got[2].ms <= 5000); } finally { v.done(); }
});

test("a commit after a suite script changed an open document: Studio Pro is cleared of its question first, and whose Studio Pro answers is proven after that (SPB-328)", { skip: process.platform !== "win32" && "Windows only" }, async () => {
  const w = setup(), lad = process.env.LOCALAPPDATA;
  try {
    await w.studio(CLEAN); const p = played(w, [[]]), owners = path.join(w.ws, "owners"), ran = path.join(w.ws, "ran"), mpr = w.project().mprPath, save = path.join(p.copy, "skills/autonomous/scripts/save-app.ps1");
    standInOwner(path.join(p.copy, "lib")); w.env.MX_TEST_OWNERS = owners; process.env.LOCALAPPDATA = path.join(w.ws, "lad"); fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed");
    const lib = path.join(p.copy, "lib/direct-vc.mjs"), spent = path.join(w.ws, "spent"), state = path.join(w.ws, ".claude", "state"), text = fs.readFileSync(lib, "utf8"), top = /export async function errorsBefore\([^\n]*\n/; assert.match(text, top); fs.writeFileSync(lib, text.replace(top, (l) => `${l}  fs.writeFileSync(${JSON.stringify(spent)}, String(ms + process.uptime() * 1000));\n`));
    const ask = (exit, said, own = "own") => { fs.writeFileSync(owners, own); fs.rmSync(ran, { force: true }); fs.writeFileSync(save, `param([string]$Mpr, [switch]$ForCommit, [string]$Changed, [int]$Seconds)\nif (-not $ForCommit -or -not (Test-Path -LiteralPath $Changed)) { throw 'x' }\n[IO.File]::WriteAllText('${ran}', $Mpr); [IO.File]::WriteAllText('${ran}.helper', "$(Get-ChildItem -LiteralPath '${state}' -Filter '*.decline.*' -Name)"); [Threading.Thread]::Sleep(3000)\n"${said}"; exit ${exit}`); return p.hook("guard-handlers.mjs", call("vc_commit", { message: "TT-1: x" })); };
    const flow = { $Type: "Microflows$Microflow", $QualifiedName: "M.A", $ModuleName: "M" };
    const none = ask(0, "saved: x"); assert.equal(none.permissionDecision, undefined, none.permissionDecisionReason); assert.equal(fs.existsSync(ran), false, "nothing noted: Studio Pro isn't looked at");
    noteModelWrite(mpr, flow);
    const theirs = ask(3, "Studio Pro has unsaved changes in Page 'M.B'"); assert.equal(theirs.permissionDecision, "deny"); assert.match(theirs.permissionDecisionReason, /Page 'M\.B'.*nothing was saved: name it to him/); assert.deepEqual(p.helpers(), []); assert.equal(modelWrites(mpr).length, 1);
    const yes = ask(0, "saved: Microflow 'M.A'"); assert.equal(yes.permissionDecision, undefined, yes.permissionDecisionReason); assert.match(yes.additionalContext, /saved first, any edit of Josh's in it too, so tell him: Microflow 'M\.A'/); assert.equal(fs.readFileSync(ran, "utf8"), mpr); assert.equal(modelWrites(mpr).length, 0);
    assert.ok(p.helpers().some((f) => f.endsWith(".go")), "the Sign In helper is let go");
    const id = (l) => /\.decline\.([0-9a-f]{8})/.exec(l)?.[1]; assert.ok(id(fs.readFileSync(`${ran}.helper`, "utf8"))); assert.notEqual(id(p.helpers().join(" ")), id(fs.readFileSync(`${ran}.helper`, "utf8")), "a new one: the first waits 120 s at most");
    assert.ok(Number(fs.readFileSync(spent, "utf8")) >= GUARD.checks + 3000, "the look for errors has the time the save took on top");
    noteModelWrite(mpr, flow); const other = ask(0, "saved: x", "own,other"); assert.equal(other.permissionDecision, "deny"); assert.match(other.permissionDecisionReason, /another Studio Pro/); assert.equal(fs.existsSync(ran), true);
    // a commit that went through shows that Studio Pro asked about none of them
    noteModelWrite(mpr, flow); ask(1, "NOT SAVED: LOCKED"); assert.equal(modelWrites(mpr).length, 1); git(w.app, "commit", "-q", "--allow-empty", "-m", "made");
    p.hook("after-vc.mjs", { ...call("vc_commit"), hook_event_name: "PostToolUse", tool_response: [{ type: "text", text: "Committed successfully." }] }); assert.equal(modelWrites(mpr).length, 0);
  } finally { process.env.LOCALAPPDATA = lad; w.done(); }
});

test("the guard's checks share one deadline: past it nothing more is started, and it is a no that says to call again", () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed"); let looked = 0; const p = { handler: "vc_commit", payload: { message: "TT-1: x" }, project: w.project(), signIn: (m, o) => { looked++; assert.ok(o.timeoutMs <= PROBE_MS); return absent(); } };
    const slow = (ms) => () => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); return { checked: false, reason: "x" }; };
    const no = checkBefore({ ...p, until: Date.now() + 2500, privates: slow(3000) }); assert.equal(no.ok, false); assert.match(no.reason, /took longer than they may.*call vc_commit again/); assert.equal(looked, 0);
    assert.equal(checkBefore({ ...p, until: Date.now() + 60_000, privates: slow(0) }).ok, true); assert.equal(looked, 1);
  } finally { w.done(); }
});

test("the guard checks the errors on the port the session uses, not the settings' one", async () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed"); await w.studio('(problems (M.A Microflows$Microflow (error "Bad" (End))) :check 7 :page (1 1 1))');
    const f = path.join(w.ws, ".claude/mendix-project.json"), s = JSON.parse(fs.readFileSync(f, "utf8")); fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { type: "http", url: `http://localhost:${s.mcpPort}/mcp` } } })); fs.writeFileSync(f, JSON.stringify({ ...s, mcpPort: 9 }));
    assert.match(run("guard-handlers.mjs", call("vc_commit", { message: "TT-1: x" }), { ...w.env, CLAUDE_CONFIG_DIR: w.ws }).permissionDecisionReason, /1 error: Bad/);
  } finally { w.done(); }
});

test("each hook's waits fit in its time limit, with room", () => {
  const h = JSON.parse(fs.readFileSync(path.join(HOOKS, "hooks.json"), "utf8")).hooks, limits = (ev, f) => h[ev].flatMap((x) => x.hooks).filter((x) => x.command.includes(f)).map((x) => x.timeout * 1000);
  const commit = PROBE_MS + QUESTION_MS + LOCK_MS + LATE_MS + 15_000 + FETCH_MS, push = SERVER_MS + FETCH_MS + PROBE_MS + UNSENT_MS + QUESTION_MS + 2 * LOCK_MS;
  for (const ev of ["PostToolUse", "PostToolUseFailure"]) { const [n] = limits(ev, "after-vc.mjs"); assert.ok(n >= commit + 15_000 && n >= push + 15_000, `${ev}: ${n} for ${commit} and ${push}`); }
  // the guard: one clock. A check that goes past the checks' end is a refusal, then nothing more runs; the errors get 5 s at least; the
  // last look ends by `all`, but for one short command of Windows' (8 s)
  const src = fs.readFileSync(path.join(HOOKS, "guard-handlers.mjs"), "utf8"), [n] = limits("PreToolUse", "guard-handlers.mjs");
  assert.match(src, /until: started \+ GUARD\.checks/); assert.match(src, /Math\.max\(GUARD\.errorsLeast, ends\.checks - Date\.now\(\)\)/); assert.match(src, /until: ends\.all/);
  assert.ok(n >= GUARD.checks + GUARD_OVER + 10_000, "a check past its end"); assert.ok(GUARD.all >= GUARD.checks + GUARD.errorsLeast + PROBE_MS / 2, "time for the last look"); assert.ok(n >= GUARD.all + 8_000 + 5_000, "the last look");
});

test("a refusal in Studio Pro's own words is no time-out; no words, or a connection that broke, can still land", () => {
  const w = setup();
  try {
    const project = w.project(), before = git(w.app, "rev-parse", "HEAD"), p = { handler: "vc_commit", project, failed: true, before, was: [], signIn: absent, lateMs: 1200 }, t0 = Date.now();
    const no = checkAfter({ ...p, lateMs: 20000, answer: "Error invoking tool 'vc_commit': There are no changes to commit." }).text; assert.match(no, /^no commit was made .*There are no changes to commit/); assert.doesNotMatch(no, /in time|may still land|Never commit again/); assert.ok(Date.now() - t0 < 10000, "not waited for");
    for (const answer of ["", "fetch failed", "read ECONNRESET", "Request timed out", "Unexpected end of JSON input", "Streamable HTTP error: 502"]) { const t = checkAfter({ ...p, answer }).text; assert.match(t, /(didn't answer in time|ended with "[^"]+", which isn't an answer of Studio Pro's).*may still land.*Never commit again/, answer); assert.doesNotMatch(t, /commit again\.$/); }
    const never = checkAfter({ ...p, lateMs: 20000, answer: "connect ECONNREFUSED 127.0.0.1:7800" }).text; assert.match(never, /never reached Studio Pro .*nothing was sent, so none is coming.*then commit again/); assert.doesNotMatch(never, /may still land/);
    // where the branch was isn't known: stopped is said, and nothing about landing
    const stopped = checkAfter({ ...p, before: null, answer: "Request timed out", signIn: () => ({ state: "absent", windows: ["Question"] }), question: () => "UNSAVED: Studio Pro has unsaved changes. It was answered Cancel, so the commit didn't go ahead" }).text; assert.match(stopped, /was stopped, so none is coming; .*check git log first.*answered Cancel/); assert.doesNotMatch(stopped, /may still land/);
    git(w.app, "commit", "-q", "--allow-empty", "-m", "x"); assert.match(checkAfter({ ...p, answer: "The push hook said no." }).text, /commit ended with "The push hook said no\.", but it landed/);
    assert.match(checkAfter({ ...p, handler: "vc_push", answer: "Push failed: rejected" }).text, /^NOT pushed: the server's main .*Studio Pro answered: Push failed: rejected/);
    assert.match(checkAfter({ ...p, handler: "vc_push", answer: "Push failed: Connection timed out" }).text, /^NOT pushed: /); assert.match(checkAfter({ ...p, handler: "vc_push", answer: "connect ECONNREFUSED 127.0.0.1:7800" }).text, /^NOT pushed: the push never reached Studio Pro/);
    // pushed, and a colleague's commit on top of it at once
    git(w.app, "push", "-q"); w.other(); const top = checkAfter({ ...p, failed: false, handler: "vc_push", answer: "Push succeeded." }); assert.equal(top.ok, true, top.text); assert.match(top.text, /^pushed: the server's main has [0-9a-f]{10}, with newer work on top/);
  } finally { w.done(); }
});

test("a commit that comes in the second look, after its question was answered Cancel, is seen; a box from before a push is left", () => {
  const w = setup();
  try {
    const project = w.project(), before = git(w.app, "rev-parse", "HEAD"), base = { project, answer: "Request timed out", failed: true, before };
    // the question is answered, and the commit lands all the same a second later
    const l = checkAfter({ ...base, handler: "vc_commit", was: [], signIn: () => ({ state: "absent", windows: ["Question"] }), question: () => { spawn("git", ["-C", w.app, "-c", "alias.late=!sleep 1 && git commit -q --allow-empty -m late", "late"], { stdio: "ignore" }); return "UNSAVED: Studio Pro has unsaved changes. It was answered Cancel, so the commit didn't go ahead"; } });
    assert.match(l.text, /but it landed: [0-9a-f]{10}/);
    for (const was of [["Error"], null]) { let pressed = 0; const r = checkAfter({ ...base, handler: "vc_push", was, signIn: () => ({ state: "absent", windows: ["Error"] }), notSent: () => { pressed++; return "x"; } }).text; assert.equal(pressed, 0); assert.match(r, was ? /a box open \(Error\), as it had before this step: read it there/ : /a box open \(Error\), which may be what holds it/); assert.match(r, /may still land/); }
  } finally { w.done(); }
});

// SPB-305: after a step that ran out of time
test("after a commit that ran out of time: whether it exists and is on the server, a late one too", () => {
  const w = setup();
  try {
    const project = w.project(), before = git(w.app, "rev-parse", "HEAD"), p = { handler: "vc_commit", project, answer: "Request did not receive a response within the configured timeout", before, was: [], signIn: absent, lateMs: 1000 };
    assert.match(checkAfter(p).text, /Right now there is NO new commit: main is still at [0-9a-f]{10}.*may still land\. Never commit again/);
    // it lands while git is watched
    const late = spawn("git", ["-C", w.app, "-c", "alias.late=!sleep 2 && git commit -q --allow-empty -m late", "late"], { stdio: "ignore" });
    const l = checkAfter({ ...p, lateMs: 20000 }); assert.match(l.text, /it landed: [0-9a-f]{10} on main; .*NOT on the server yet: push it now \(vc_push\)\. Never commit it again/); assert.equal(l.ok, false); late.kill();
    git(w.app, "push", "-q"); const there = checkAfter(p); assert.equal(there.ok, true); assert.match(there.text, /it landed.*The server has it too: nothing is left to do/);
    git(w.app, "remote", "set-url", "origin", path.join(w.ws, "gone.git")); assert.match(checkAfter(p).text, /it landed.*Whether the server has it couldn't be told/);
  } finally { w.done(); }
});

test("what holds a step that ran out of time is named: the unsaved question and the not-sent box are closed, a sign-in and an older question are Josh's", () => {
  const w = setup();
  try {
    const project = w.project(), before = git(w.app, "rev-parse", "HEAD"), looks = (...windows) => () => ({ state: "absent", detail: "", windows }), asked = [];
    const c = { handler: "vc_commit", project, answer: "Request timed out", failed: true, before, was: [], lateMs: 500, question: (m, step) => { asked.push(step); return "UNSAVED: Studio Pro has unsaved changes in Microflow 'M.A' and asked to save them before the commit. It was answered Cancel, so the commit didn't go ahead"; }, notSent: () => "" };
    const q = checkAfter({ ...c, signIn: looks("Question") }).text; assert.match(q, /no commit was made .* none is coming: Studio Pro has unsaved changes in Microflow 'M\.A'.*answered Cancel.*save-app\.ps1" .*-ForCommit\), then commit again\. It saves every open document: .*ask him first/); assert.doesNotMatch(q, /Never commit again/); assert.deepEqual(asked, ["commit"]);
    // one still open, one that was there before the step (never answered), the sign-in box, any other box
    assert.match(checkAfter({ ...c, signIn: looks("Question"), question: () => "UNSAVED: Studio Pro has unsaved changes. Its Question window is still open in Studio Pro: press Cancel there" }).text, /press Cancel there.*may still land once that is answered.*Never commit again/);
    assert.match(checkAfter({ ...c, was: ["Question"], signIn: looks("Question") }).text, /has a question open.*Josh answers it.*Never commit again/); assert.deepEqual(asked, ["commit"]);
    assert.match(checkAfter({ ...c, signIn: present }).text, /Sign In box, which holds it until Josh answers it/);
    assert.match(checkAfter({ ...c, signIn: looks("Error") }).text, /a box open \(Error\)/);
    fs.writeFileSync(path.join(w.app, "mine.txt"), "x"); git(w.app, "add", "-A"); git(w.app, "commit", "-q", "-m", "TT-1: x");
    const push = checkAfter({ ...c, handler: "vc_push", signIn: looks("Error"), notSent: () => "Studio Pro made the commit, but its push didn't go (it said: The changes could not be sent to the remote repository.)" });
    assert.equal(push.ok, false); assert.match(push.text, /^NOT pushed: .*could not be sent.*never commit it again\. Push again \(vc_push\)/);
    // there all the same, with the box up (seen on 11.17.0): pushed, and the box closed and named
    git(w.app, "push", "-q", "origin", "HEAD"); let closed = 0;
    const there = checkAfter({ ...c, handler: "vc_push", signIn: looks("Error"), notSent: () => { closed++; return "Studio Pro made the commit, but its push didn't go (it said: x)"; } });
    assert.equal(there.ok, true); assert.equal(closed, 1); assert.match(there.text, /^pushed: .*took it for not sent and showed a box, which is closed now/);
  } finally { w.done(); }
});
