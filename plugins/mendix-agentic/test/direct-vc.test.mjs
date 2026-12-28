// SPB-153: where it is proven (11.17.0) Claude calls vc_commit and vc_push itself, after lib/direct-vc.mjs's checks
// (hooks/guard-handlers.mjs), and hooks/after-vc.mjs says afterwards what git shows. Each test builds a workspace with
// a Mendix checkout and a bare "server" under the OS temp folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { checkBefore, checkAfter, directRoute } from "../lib/direct-vc.mjs";
import { readSettings } from "../lib/settings.mjs";

const HOOKS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks");
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
const absent = () => ({ state: "absent", detail: "no box" });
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
  return { ws, app, server, project, other, env: { CLAUDE_PROJECT_DIR: ws }, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

test("directRoute: only a version it is proven on (11.17.0, 11.17.1, 11.18.0)", () => {
  assert.equal(directRoute({ studioProVersion: "11.17.0" }), true);
  assert.equal(directRoute({ studioProVersion: "11.18.0" }), true);
  assert.equal(directRoute({ studioProVersion: "11.17.1" }), true);   // SPB-261
  assert.equal(directRoute({ studioProVersion: "11.17.99" }), false);
  assert.equal(directRoute({ studioProVersion: "11.16.1" }), false);
  assert.equal(directRoute({ studioProVersion: "11.15.0" }), false);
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

test("guard-handlers: 11.17 allows a commit that passes, with what to do next; refusals are denies", () => {
  const w = setup();
  try {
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

test("guard-handlers: 11.15, 11.12 and no version stay on vc.mjs", () => {
  for (const v of ["11.15.0", "11.12.6", undefined]) {
    const w = setup({ studioProVersion: v });
    try {
      const r = run("guard-handlers.mjs", call("vc_commit", { message: "TT-1: x" }), w.env);
      assert.equal(r.permissionDecision, "deny", String(v));
      assert.match(r.permissionDecisionReason, /only on a Studio Pro it is proven on \(11\.17\.0, 11\.17\.1 and 11\.18\.0\).*vc\.mjs/);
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
  const w = setup(), state = path.join(w.ws, ".claude", "state"), its = () => fs.readdirSync(state).filter((f) => /^direct-vc-vc_push\.json\.decline\./.test(f));
  try {
    fs.writeFileSync(path.join(w.app, "Demo.mpr.lock"), JSON.stringify({ ProcessId: 0 })); git(w.app, "commit", "-q", "--allow-empty", "-m", "mine");   // no Studio Pro to look at: the look fails
    const r = run("guard-handlers.mjs", call("vc_push"), w.env); assert.notEqual(r.permissionDecision, "deny", r.permissionDecisionReason); assert.match(r.additionalContext, /couldn't look for Studio Pro's sign-in box/); assert.deepEqual(its(), []);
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
    const look = path.join(copy, "lib", "sign-in-box.mjs"), text = fs.readFileSync(look, "utf8"), changed = text.replace(/export function findSignInBox\([^\n]*\n/, (l) => `${l}  return { state: "absent", detail: "none", windows: [] };\n`); assert.notEqual(changed, text); fs.writeFileSync(look, changed);
    fs.writeFileSync(path.join(w.app, "Demo.mpr.lock"), JSON.stringify({ ProcessId: 0 })); git(w.app, "commit", "-q", "--allow-empty", "-m", "mine");
    const hook = (f, ev) => { const r = spawnSync(process.execPath, [path.join(copy, "hooks", f)], { input: JSON.stringify(ev), encoding: "utf8", env: { ...process.env, ...w.env } }); return JSON.parse(r.stdout).hookSpecificOutput; };
    const r = hook("guard-handlers.mjs", call("vc_push")); assert.notEqual(r.permissionDecision, "deny", r.permissionDecisionReason);
    const go = its().find((f) => f.endsWith(".go")); assert.ok(go, its().join()); fs.writeFileSync(path.join(state, go.replace(/go$/, "n")), "2");
    git(w.app, "push", "-q");
    assert.match(hook("after-vc.mjs", { ...call("vc_push"), hook_event_name: "PostToolUse", tool_response: [{ type: "text", text: "Push succeeded." }] }).additionalContext, /Studio Pro's Sign In box came up 2 times and was cancelled/); assert.deepEqual(its(), []);
  } finally { w.done(); }
});

test("after-vc: reports from git, matched to the guard's note; other handlers and versions are left alone", () => {
  const w = setup();
  try {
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
  const old = setup({ studioProVersion: "11.15.0" });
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
