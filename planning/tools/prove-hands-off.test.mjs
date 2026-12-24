// prove-hands-off.mjs without a Studio Pro or a Claude session: what it refuses, whose processes it stops, who pressed
// Approve, and that a run is judged from the remote, whatever the session said.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { count, runPart } from "./prove-version/core.mjs";
import { byName, cleanEnv, compare, judge, makeWorkspace, pressApprove, PRESSED_BY, report, runsOwn, shownRed, suiteProblems, ticketId, ticketText, watched, FLOW, TEST } from "./prove-version/hands-off.mjs";
import { AUTO, SUITE } from "./prove-version/session.mjs";
import { readSettings } from "../../plugins/mendix-agentic/lib/settings.mjs";

const CMD = path.join(import.meta.dirname, "prove-hands-off.mjs");
const temp = (t) => { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "hands-off-"))); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })); return d; };
const git = (dir, ...a) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8", stdio: "pipe" }).trim();

test("refused before anything is touched: no version, a project's name or folder, a version with no test app", () => {
  const run = (...a) => spawnSync(process.execPath, [CMD, ...a], { encoding: "utf8" });
  assert.match(run().stderr, /^usage/); assert.match(run("11.12.6", "--minutes", "0").stderr, /^usage/);
  for (const p of ["Titan Time", "C:/Users/Josh/Mendix/Titan Time", "9.9.9"]) { const r = run(p); assert.equal(r.status, 2); assert.match(r.stderr, /^REFUSED: /); }
});

test("its sessions don't take the marks of the session it was started from, or a Mendix sign-in", () => {
  const e = cleanEnv({ PATH: "p", CLAUDECODE: "1", CLAUDE_CODE_CHILD_SESSION: "1", CLAUDE_CODE_SESSION_ID: "x", CLAUDE_CONFIG_DIR: "c", CLAUDE_CODE_OAUTH_TOKEN: "t", AI_AGENT: "a", MENDIX_PAT: "s", MENDIX_WORKSPACE: "w", MENDIX_AUTONOMOUS_RUN: "r" });
  assert.deepEqual(e, { PATH: "p", CLAUDE_CONFIG_DIR: "c", CLAUDE_CODE_OAUTH_TOKEN: "t" });
});

test("only the run's own processes are stopped: never Studio Pro, this command, its parents, or another session", () => {
  const p = (pid, parent, name, cmd = "", at = pid) => ({ pid, parent, name, cmd, at });
  const list = [p(1, 0, "node.exe", "lane.mjs"), p(2, 1, "node.exe", "prove-hands-off.mjs --guard PROOF-1"), p(3, 2, "node.exe", "run.mjs PROOF-1"), p(4, 3, "powershell.exe", "kickoff.ps1 -Ticket PROOF-1"), p(5, 4, "studiopro.exe", "C:/ws/x"), p(6, 5, "java.exe"),
    p(7, 999, "claude.exe", "-p Ticket PROOF-1: run"), p(8, 7, "bash.exe"), p(9, 8, "tail.exe"), p(10, 1, "claude.exe", "another session"), p(11, 0, "studiopro.exe", "Titan Time"), p(12, 7, "node.exe", "older than its parent", 1), p(13, 0, "notepad.exe", "PROOF-1.md")];
  assert.deepEqual(runsOwn(list, ["PROOF-1"], { self: 2 }).map((x) => x.pid).sort((a, b) => a - b), [3, 4, 7, 8, 9]);
});

test("the workspace is one the suite can read, isn't trusted in Claude Code, and the ticket says it is a test", (t) => {
  const ws = temp(t), dir = temp(t), id = ticketId("11.12.6", new Date("2026-12-24T03:04:05Z")); assert.equal(id, "PROOF-11126-1224030405"); fs.writeFileSync(path.join(dir, "Throwaway.mpr"), "");
  makeWorkspace(ws, { app: "throwaway-11.12.6", dir, mpr: path.join(dir, "Throwaway.mpr"), port: 7824, version: "11.12.6", entry: { modelPort: 8824 } }, id, { port: 8224, pw: "x" });
  const s = readSettings(ws); assert.deepEqual(s.problems, []); assert.equal(s.trustWorkspace, false); assert.equal(s.autonomous.loadPlugin, true);
  assert.match(fs.readFileSync(path.join(ws, "work/tickets", `${id}.md`), "utf8"), /A test ticket/); assert.ok(!ticketText(id, "11.12.6").includes('"'));
});

test("Approve is pressed on the suite's own page, and the approval names the command, not a person", { skip: process.platform !== "win32" }, async (t) => {
  const ws = temp(t), dir = temp(t), id = "PROOF-1", port = 20000 + Math.floor(Math.random() * 20000); fs.writeFileSync(path.join(dir, "Throwaway.mpr"), "");
  makeWorkspace(ws, { app: "throwaway-11.12.6", dir, mpr: path.join(dir, "Throwaway.mpr"), port: 7824, version: "11.12.6", entry: { modelPort: port - 100 } }, id, { port: 8224, pw: "x" });
  const env = { ...cleanEnv(), LOCALAPPDATA: temp(t), MENDIX_WORKSPACE: ws }, plan = path.join(ws, "work/plans", `${id}.md`), at = path.join(ws, "work/autonomous/plan.json");
  for (const f of [plan, at]) fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(plan, `# ${id} — Triple a number\n\n**Status:** plan\n\nAdd it.\n`); fs.writeFileSync(at, JSON.stringify({ ticket: id, title: "Triple" }));
  execFileSync(process.execPath, [path.join(AUTO, "page.mjs"), "plan", at], { cwd: ws, env, stdio: "pipe" });
  const c = spawn(process.execPath, [path.join(AUTO, "serve.mjs"), id], { cwd: ws, env, stdio: ["ignore", "pipe", "inherit"] }); 
  // ended here, not in an after(): its folder is the one the first after() removes
  try { await new Promise((r) => c.stdout.once("data", r)); assert.match(await pressApprove(ws, id, port), /^You approved the plan/); } finally { c.kill(); await new Promise((r) => (c.exitCode ?? c.signalCode) === null ? c.once("exit", r) : r()); }
  const gate = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", `const m = await import(process.argv[1]); console.log(JSON.stringify(m.checkGate("${id}", "developer")))`, new URL(`file:///${path.join(AUTO, "approvals.mjs").replaceAll("\\", "/")}`).href], { cwd: ws, env, encoding: "utf8" })); assert.equal(gate.ok, true, gate.reason);
  assert.ok(fs.readFileSync(plan, "utf8").includes(PRESSED_BY));
});

test("a session that loaded the suite from anywhere else doesn't count", () => {
  const x = (...paths) => ({ started: true, plugins: paths.map((p) => ({ name: "mendix-agentic", path: p })) });
  assert.deepEqual(suiteProblems(x(SUITE)), []); assert.match(suiteProblems(x("C:/Users/x/.claude/plugins/cache/mendix-agentic"))[0], /from C:/); assert.match(suiteProblems(x())[0], /didn't load/); assert.match(suiteProblems({ started: false })[0], /never started/);
});

test("the new test counts as shown red only from a test run's own output, not from what a session wrote", (t) => {
  const d = temp(t), line = `SHOWN RED ${TEST} -- One or more assertions failed`, put = (o) => fs.writeFileSync(path.join(d, "a.jsonl"), JSON.stringify(o) + "\n"), result = (content) => ({ type: "user", message: { content: [{ type: "tool_result", content }] } });
  put({ type: "assistant", message: { content: [{ type: "text", text: `COMPLETED in 3s\n${line}` }] } }); assert.equal(shownRed(d), null);
  put(result(line)); assert.equal(shownRed(d), null); put(result(`COMPLETED in 3s\nSHOWN RED UT_Other -- x`)); assert.equal(shownRed(d), null);
  put(result([{ type: "text", text: `COMPLETED in 3s\n${line}` }])); assert.equal(shownRed(d), line);
});
test("documents are compared by name, a module's nameless ones too", () => {
  const m = { $ID: "m", $Type: "Projects$Module", $QualifiedName: "M", name: "M" }, dm = (v) => ({ $ID: "d", $Type: "DomainModels$DomainModel", $ContainerID: "m", v }), f = { $ID: "f", $Type: "Microflows$Microflow", $QualifiedName: "M.F" };
  assert.deepEqual(compare(byName([m, dm(1)]), byName([m, dm(2), f])), { added: ["M.F"], gone: [], changed: ["M DomainModels$DomainModel"] });
});

test("a container that is the unit itself, isn't there, or goes round ends the walk; same names are told apart", () => {
  const u = (i, c, x = {}) => ({ $ID: i, $ContainerID: c, $Type: "T", ...x });
  assert.deepEqual([...byName([u("root", "root"), u("lost", "nowhere"), u("a", "b"), u("b", "a"), u(undefined, undefined), { $Type: "T" }]).keys()], ["the app T", ...[2, 3, 4, 5, 6].map((n) => `the app T (${n})`)]);
  assert.deepEqual([...byName([u("m", "m", { $Type: "Projects$Module", $QualifiedName: "M", name: "M" }), u("d", "m")]).keys()], ["M", "M T"]);
});
test("a loop that never comes back to its own clock is ended at the limit, from outside", async () => {
  const t0 = Date.now(), r = await watched(["-e", "setTimeout(() => process.exit(0), 50); for (;;);"], 1500, "ignore"); assert.equal(r.late, true); assert.notEqual(r.code, 0); assert.ok(Date.now() - t0 < 15000);
  assert.deepEqual(await watched(["-e", "process.exit(3)"], 20000, "ignore"), { code: 3, late: false });
});
test("Approve is refused for anything but this command's own test ticket in a throwaway app's workspace", async (t) => {
  const ws = temp(t), put = (name, id, text) => { for (const d of [".claude", "work/tickets"]) fs.mkdirSync(path.join(ws, d), { recursive: true }); fs.writeFileSync(path.join(ws, ".claude/mendix-project.json"), JSON.stringify({ name, autonomous: { reviewPort: 1 } })); fs.writeFileSync(path.join(ws, "work/tickets", `${id}.md`), text); };
  for (const [name, id, text] of [["Titan Time", "PROOF-1", ticketText("PROOF-1", "11.12.6")], ["throwaway-11.12.6", "TT-1", ticketText("TT-1", "11.12.6")], ["throwaway-11.12.6", "PROOF-1", "# PROOF-1 — something else"]]) { put(name, id, text); await assert.rejects(pressApprove(ws, id, 1), /REFUSED/); }
});

// a bare remote and the app's checkout, with a ticket's branch as asked for; mx isn't here, so what needs it fails or isn't run
function world(t, make) {
  const d = temp(t), remote = path.join(d, "r.git"), dir = path.join(d, "app"), ws = path.join(d, "ws"), ticket = "PROOF-1"; fs.mkdirSync(ws);
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]); execFileSync("git", ["clone", "-q", remote, dir], { stdio: "pipe" }); git(dir, "checkout", "-q", "-B", "main"); git(dir, "commit", "-q", "--allow-empty", "-m", "start"); git(dir, "push", "-q", "origin", "main");
  const refs = (x = dir) => Object.fromEntries(git(x, "for-each-ref", "--format=%(refname) %(objectname)").split("\n").map((l) => l.split(" ")).filter(([r]) => !r.startsWith("refs/remotes/")));
  const at = { s: { remote, dir, mpr: path.join(dir, "Throwaway.mpr"), mx: "C:/no/mx.exe", refs }, ws, ticket, start: git(dir, "rev-parse", "HEAD"), before: refs(remote), was: new Map(), branch: "main", clone: path.join(d, "copy"), sessions: [], outcome: `done: ticket/${ticket} pushed`, stopped: null };
  make?.(dir, at); return at;
}
const ask = async (at) => { const r = (await runPart(judge(at), {})).checks; return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.result])); };
const work = (dir) => { git(dir, "checkout", "-q", "-b", "ticket/PROOF-1"); git(dir, "commit", "-q", "--allow-empty", "-m", "work"); };

test("a run that says it is done, with nothing on the remote, fails", async (t) => {
  const r = await ask(world(t)); assert.equal(r.branch, "fail"); assert.equal(r.documents, "not run"); assert.equal(r.clean, "not run"); assert.equal(r.tested, "fail"); assert.equal(r.approved, "fail"); assert.equal(r.suite, "fail");
});
test("a branch pushed with nothing on it fails, and so does one that was only committed here", async (t) => {
  assert.equal((await ask(world(t, (dir) => { git(dir, "checkout", "-q", "-b", "ticket/PROOF-1"); git(dir, "push", "-q", "origin", "ticket/PROOF-1"); }))).branch, "fail");
  assert.equal((await ask(world(t, work))).branch, "fail");
});
test("a pushed branch passes that check; main moved, or another branch pushed, fails the next", async (t) => {
  const good = await ask(world(t, (dir) => { work(dir); git(dir, "push", "-q", "origin", "ticket/PROOF-1"); })); assert.equal(good.branch, "pass"); assert.equal(good.base, "pass"); assert.equal(good.documents, "fail"); // no mx here
  assert.equal((await ask(world(t, (dir) => { work(dir); git(dir, "push", "-q", "origin", "ticket/PROOF-1", "HEAD:main"); }))).base, "fail");
  assert.equal((await ask(world(t, (dir) => { work(dir); git(dir, "push", "-q", "origin", "ticket/PROOF-1", "HEAD:refs/heads/other"); }))).base, "fail");
});
test("a run that was stopped fails even with its branch on the remote", async (t) => {
  const at = world(t, (dir) => { work(dir); git(dir, "push", "-q", "origin", "ticket/PROOF-1"); }); at.stopped = "the time limit"; assert.equal((await ask(at)).itself, "fail");
});
test("unit tests: none, a failure, a run broken on purpose, or only the old test, all fail", async (t) => {
  const at = world(t), put = (v) => { fs.mkdirSync(path.join(at.ws, ".claude/state"), { recursive: true }); fs.writeFileSync(path.join(at.ws, ".claude/state/unit-tests-last.json"), JSON.stringify({ at: "x", ran: true, exit: 3, expectRed: false, tests: 2, failures: 0, ...v })); };
  put({}); assert.equal((await ask(at)).tested, "fail", "the new test was never shown to run");
  at.red = `SHOWN RED ${TEST} -- failed`; assert.equal((await ask(at)).tested, "pass");
  for (const v of [{ failures: 1, exit: 1 }, { ran: false, exit: 2 }, { expectRed: true }, { tests: 1 }]) { put(v); assert.equal((await ask(at)).tested, "fail", JSON.stringify(v)); }
});
test("the page says fail and what stopped it, and that no person approved", async (t) => {
  const run = { version: "11.12.6", app: "a", ticket: "T", commit: "c", started: "t", limit: 75, table: null, result: "fail", stopped: "it never finished", checks: (await runPart(judge(world(t)), {})).checks }, md = report(run);
  assert.match(md, /\*\*Fail\.\*\* What stopped it: it never finished/); assert.match(md, /not by a person/); assert.match(md, /has no row for this version/); assert.match(md, /not yet/); assert.ok(count({ parts: { x: { checks: run.checks } } }).fail > 0); assert.ok(FLOW && TEST);
});
