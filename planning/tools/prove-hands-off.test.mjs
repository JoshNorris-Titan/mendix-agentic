// prove-hands-off.mjs without a Studio Pro or a Claude session: what it refuses, whose processes it stops, who pressed
// Approve, and that a run is judged from the remote, whatever the session said.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { count, runPart } from "./prove-version/core.mjs";
import { brokeOff, byName, cleanEnv, compare, judge, makeWorkspace, MARK, moved, namesPath, ownership, pressApprove, PRESSED_BY, processes, putNote, ranRed, report, shownRed, stopRun, stopThese, studioProsOwn, suiteProblems, testsIn, ticketId, ticketText, verdict, watched, FLOW, TEST } from "./prove-version/hands-off.mjs";
import { AUTO, SUITE } from "./prove-version/session.mjs";
import { handsOffFile, putBackLeft } from "./prove-version/turn.mjs";
import { readSettings } from "../../plugins/mendix-agentic/lib/settings.mjs";

const CMD = path.join(import.meta.dirname, "prove-hands-off.mjs");
const temp = (t) => { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "hands-off-"))); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })); return d; };
const git = (dir, ...a) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8", stdio: "pipe" }).trim();

test("refused before anything is touched: no version, a project's name or folder, a version with no test app", () => {
  const run = (...a) => spawnSync(process.execPath, [CMD, ...a], { encoding: "utf8" });
  assert.match(run().stderr, /^usage/); assert.match(run("11.12.6", "--minutes", "0").stderr, /^usage/);
  for (const cmd of [CMD, path.join(import.meta.dirname, "prove-version.mjs")]) for (const a of [["9.9.9", "--out"], ["9.9.9", "--out", "--restore"]]) { const r = spawnSync(process.execPath, [cmd, ...a], { encoding: "utf8" }); assert.equal(r.status, 2); assert.match(r.stderr, /^--out needs a folder/); }
  for (const p of ["Titan Time", "C:/Users/Josh/Mendix/Titan Time", "9.9.9"]) { const r = run(p); assert.equal(r.status, 2); assert.match(r.stderr, /^REFUSED: /); }
});

test("its sessions don't take the marks of the session it was started from, or a Mendix sign-in", () => {
  const e = cleanEnv({ PATH: "p", CLAUDECODE: "1", CLAUDE_CODE_CHILD_SESSION: "1", CLAUDE_CODE_SESSION_ID: "x", CLAUDE_CONFIG_DIR: "c", CLAUDE_CODE_OAUTH_TOKEN: "t", AI_AGENT: "a", MENDIX_PAT: "s", MENDIX_WORKSPACE: "w", MENDIX_AUTONOMOUS_RUN: "r", Path: "q", PATHEXT: ".EXE", PWD: "/c", HOME: "h", LOCALAPPDATA: "l", GIT_AUTHOR_NAME: "n",
    GH_TOKEN: "s", GITHUB_TOKEN: "s", MX_TEST_PASSWORD: "s", MXCLOUD_PAT: "s", AWS_SECRET_ACCESS_KEY: "s", STRIPE_KEY: "s", DB_PASS: "s", npm_config__auth: "s", OPENAI_APIKEY: "s", HTTPS_PROXY: "http://u:s@proxy:1", FEED: "https://s@host/x", PROVE_HANDS_OFF_RUN: "other" });
  assert.deepEqual(e, { PATH: "p", CLAUDE_CONFIG_DIR: "c", CLAUDE_CODE_OAUTH_TOKEN: "t", Path: "q", PATHEXT: ".EXE", PWD: "/c", HOME: "h", LOCALAPPDATA: "l", GIT_AUTHOR_NAME: "n" });
});

test("whose a process is: by the run's mark or an earlier look, never by what its command line says", () => {
  const p = (pid, parent, name, x = {}) => ({ pid, parent, name, cmd: "", at: pid * 100, session: 1, run: false, ...x }), pids = (l) => l.map((x) => x.pid);
  const list = [p(1, 0, "node.exe", { cmd: "lane.mjs" }), p(2, 1, "node.exe", { run: true }), p(3, 2, "node.exe", { run: true }), p(5, 3, "studiopro.exe", { run: true }), p(6, 5, "java.exe", { run: true }),
    p(7, 999, "claude.exe", { run: true }), p(8, 7, "bash.exe", { run: null }), p(9, 8, "tail.exe"),                          // under one that is proven, readable or not
    p(10, 1, "claude.exe", { cmd: "-p Ticket PROOF-1" }), p(11, 0, "studiopro.exe", { cmd: "Titan Time" }), p(12, 0, "powershell.exe", { cmd: "Get-Content C:/ws/hands-off/run.log -Wait" }),
    p(13, 7, "node.exe", { at: 50 }),                                                                                          // older than what has its parent's pid now
    p(20, 500, "node.exe"), p(21, 501, "sh.exe"), p(22, 999, "csrss.exe", { run: null, session: 0 }), p(23, 999, "x.exe", { run: null }), p(24, 999, "old.exe", { run: null, at: 1 })];
  const r = ownership(list, { self: 2, since: 100, known: [{ pid: 20, at: 2000 }, { pid: 501, at: 300 }, { pid: 11, at: 7 }] });
  assert.deepEqual(pids(r.own), [3, 7, 8, 9, 20]);          // 20 from an earlier look; 11 has a known pid, but isn't that process
  assert.deepEqual(pids(r.unknown), [21, 23]);              // started by a pid that was the run's; can't be read and nobody's
});

test("what the test app's Studio Pro started is the run's once it is closed; a Studio Pro from before the run, or another's, isn't looked under", () => {
  const p = (pid, parent, name, at = pid * 100) => ({ pid, parent, name, cmd: "", at, session: 1, run: false });
  const list = [p(1, 0, "node.exe"), p(5, 0, "studiopro.exe"), p(6, 5, "java.exe"), p(7, 6, "conhost.exe"), p(8, 5, "older.exe", 10), p(11, 0, "studiopro.exe"), p(12, 11, "java.exe")];
  const its = studioProsOwn(list, 5, 100); assert.deepEqual(its.map((x) => x.pid), [6, 7]);
  assert.deepEqual(studioProsOwn(list, 5, 501), []); assert.deepEqual(studioProsOwn(list, 6, 100), []); assert.deepEqual(studioProsOwn(list, null, 100), []);
  assert.deepEqual(ownership(list, { self: 1, known: its }).own, [], "left alone while Studio Pro is open");
  assert.deepEqual(ownership(list.filter((x) => x.pid !== 5), { self: 1, known: its }).own.map((x) => x.pid), [6, 7]);
});

test("a path in a command line counts only as itself", () => {
  for (const [c, yes] of [["node C:/w/hands-off/run.mjs", 1], ['x "C:\\w\\hands-off"', 1], ["x C:\\w\\hands-off", 1], ["x C:/w/hands-off-last/a", 0], ["x C:/w/hands-off-copy", 0], ["x C:/w/hands-off.json", 0]]) assert.equal(namesPath(c, "C:\\w\\hands-off"), !!yes, c);
});

test("everything a run started is stopped, whatever started it being gone; nobody else's is", { skip: process.platform !== "win32", timeout: 120000 }, async (t) => {
  const d = temp(t), id = `PROOF-${process.pid}`, idle = "setInterval(() => {}, 1000)", env = { ...process.env, [MARK]: id }, kids = [];
  // a session, a shell-like one in between that ends at once, and a program that says nothing about the run (the review's probe)
  const deep = `require("child_process").spawn(process.execPath, ["-e", ${JSON.stringify(idle)}], { detached: true, stdio: "ignore" }).unref();`;
  kids.push(spawn(process.execPath, ["-e", `require("child_process").spawn(process.execPath, ["-e", ${JSON.stringify(deep)}], { stdio: "ignore" }); ${idle}`], { env, stdio: "ignore" }));
  const other = spawn(process.execPath, ["-e", idle, id, path.join(d, "hands-off-last")], { stdio: "ignore" }); t.after(() => other.kill());
  let list; for (let i = 0; i < 20; i++) { list = processes(id).filter((p) => p.run && /^node/.test(p.name)); if (list.length === 2) break; await new Promise((r) => setTimeout(r, 500)); }
  assert.equal(list.length, 2); const orphan = list.find((p) => p.pid !== kids[0].pid); assert.ok(!list.some((p) => p.pid === orphan.parent));
  assert.match(stopThese([{ pid: orphan.pid, at: orphan.at - 5000 }])[0], /another process$/); assert.ok(processes(id).some((p) => p.pid === orphan.pid), "a pid that was used again is left alone");
  const file = path.join(d, "own.json"), since = Math.min(...list.map((p) => p.at)) - 1000; assert.ok(await stopRun({ ticket: id, since, file }) >= 2);
  const after = processes(id); assert.deepEqual(after.filter((p) => p.run), []); assert.ok(after.some((p) => p.pid === other.pid), "one that only names the run was stopped");
  assert.ok(JSON.parse(fs.readFileSync(file, "utf8")).some((k) => k.pid === orphan.pid && k.at === orphan.at));
});

test("the workspace is one the suite can read, isn't trusted in Claude Code, and the ticket says it is a test", (t) => {
  const ws = temp(t), dir = temp(t), id = ticketId("11.12.6", new Date("2026-12-24T03:04:05Z")); assert.equal(id, "PROOF-11126-1224030405"); fs.writeFileSync(path.join(dir, "Throwaway.mpr"), "");
  makeWorkspace(ws, { app: "throwaway-11.12.6", dir, mpr: path.join(dir, "Throwaway.mpr"), port: 7824, version: "11.12.6", entry: { modelPort: 8824 } }, id, { port: 8224, pw: "x" });
  const s = readSettings(ws); assert.deepEqual(s.problems, []); assert.equal(s.trustWorkspace, false); assert.equal(s.autonomous.loadPlugin, true);
  assert.match(fs.readFileSync(path.join(ws, "work/tickets", `${id}.md`), "utf8"), /A test ticket/); assert.ok(!ticketText(id, "11.12.6").includes('"'));
});

test("Approve is pressed on the suite's own page, and the approval names the command, not a person", { skip: process.platform !== "win32" }, async (t) => {
  const ws = temp(t), home = temp(t), dir = path.join(home, "Mendix", "throwaway-11.12.6"), id = "PROOF-1", port = 20000 + Math.floor(Math.random() * 20000); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "Throwaway.mpr"), "");
  makeWorkspace(ws, { app: "throwaway-11.12.6", dir, mpr: path.join(dir, "Throwaway.mpr"), port: 7824, version: "11.12.6", entry: { modelPort: port - 100 } }, id, { port: 8224, pw: "x" });
  const env = { ...cleanEnv(), LOCALAPPDATA: temp(t), MENDIX_WORKSPACE: ws }, plan = path.join(ws, "work/plans", `${id}.md`), at = path.join(ws, "work/autonomous/plan.json");
  for (const f of [plan, at]) fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(plan, `# ${id} — Triple a number\n\n**Status:** plan\n\nAdd it.\n`); fs.writeFileSync(at, JSON.stringify({ ticket: id, title: "Triple" }));
  execFileSync(process.execPath, [path.join(AUTO, "page.mjs"), "plan", at], { cwd: ws, env, stdio: "pipe" });
  const c = spawn(process.execPath, [path.join(AUTO, "serve.mjs"), id], { cwd: ws, env, stdio: ["ignore", "pipe", "inherit"] }); 
  // ended here, not in an after(): its folder is the one the first after() removes
  try { await new Promise((r) => c.stdout.once("data", r)); assert.match(await pressApprove(ws, id, port, { home }), /^You approved the plan/); } finally { c.kill(); await new Promise((r) => (c.exitCode ?? c.signalCode) === null ? c.once("exit", r) : r()); }
  const gate = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", `const m = await import(process.argv[1]); console.log(JSON.stringify(m.checkGate("${id}", "developer")))`, new URL(`file:///${path.join(AUTO, "approvals.mjs").replaceAll("\\", "/")}`).href], { cwd: ws, env, encoding: "utf8" })); assert.equal(gate.ok, true, gate.reason);
  assert.ok(fs.readFileSync(plan, "utf8").includes(PRESSED_BY));
});

test("a session that loaded the suite from anywhere else doesn't count", () => {
  const x = (...paths) => ({ started: true, plugins: paths.map((p) => ({ name: "mendix-agentic", path: p })) });
  assert.deepEqual(suiteProblems(x(SUITE)), []); assert.match(suiteProblems(x("C:/Users/x/.claude/plugins/cache/mendix-agentic"))[0], /from C:/); assert.match(suiteProblems(x())[0], /didn't load/); assert.match(suiteProblems({ started: false })[0], /never started/);
});

test("the new test counts as shown red only from the suite's test script's own run, not from a file or what a session wrote", (t) => {
  const d = temp(t), line = `SHOWN RED ${TEST} -- One or more assertions failed`, out = `COMPLETED in 3s\n${line}`, red = 'S="C:/x/scripts"\nnode "$S/save-app.mjs" && node "$S/run-unit-tests.mjs" --mcp-port 7824 --expect-red UT_SUB_Number_Triple_Triples';
  const put = (command, content, id = "a") => fs.writeFileSync(path.join(d, "a.jsonl"), [{ type: "assistant", message: { content: [{ type: "text", text: out }, { type: "tool_use", id: "a", name: "Bash", input: { command } }] } }, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content }] } }].map((x) => JSON.stringify(x)).join("\n"));
  put(red, [{ type: "text", text: out }]); assert.equal(shownRed(d), line); put(red, out); assert.equal(shownRed(d), line);
  put(red, line); assert.equal(shownRed(d), null); put(red, "COMPLETED in 3s\nSHOWN RED UT_Other -- x"); assert.equal(shownRed(d), null); put(red, out, "b"); assert.equal(shownRed(d), null);
  for (const c of ["cat old.log", 'cat "C:/x/run-unit-tests.mjs"', `echo node run-unit-tests.mjs --expect-red ${TEST}`, "node C:/x/run-unit-tests.mjs --mcp-port 1", "node C:/x/run-unit-tests.mjs --expect-red UT_Other"]) { assert.equal(ranRed(c), false, c); put(c, out); assert.equal(shownRed(d), null, c); }
  assert.ok(ranRed(`P=C:/x; node $P/run-unit-tests.mjs --expect-red ${TEST}`));
});
test("another Studio Pro that lost its port is found in what a session's command gave back, not in what it read or wrote", (t) => {
  const d = temp(t), put = (type, content) => fs.writeFileSync(path.join(d, "a.jsonl"), JSON.stringify({ type, message: { content } }));
  put("user", [{ type: "tool_result", content: [{ type: "text", text: "opened\r\nMOVED: pid 7 lost 7782\nok" }] }]); assert.deepEqual(moved(d), ["MOVED: pid 7 lost 7782"]);
  put("user", [{ type: "tool_result", content: 'foreach ($m in $x) { "MOVED: $m" }' }]); assert.deepEqual(moved(d), []); put("assistant", [{ type: "text", text: "MOVED: x" }]); assert.deepEqual(moved(d), []);
});
test("the tests an app holds: flows named as tests, and the Java ones", (t) => {
  const d = temp(t), j = path.join(d, "javasource/unittesting/tests"); fs.mkdirSync(j, { recursive: true }); fs.writeFileSync(path.join(j, "A.java"), "import org.junit.Test;\nclass A {\n\t@Test\n\tpublic void a() {}\n  @Test public void b() {}\n@TestOnly\n}");
  const f = (name, $Type = "Microflows$Microflow") => [name, { name, $Type }]; assert.equal(testsIn(new Map([f("UT_A"), f("TEST_B"), f("SUB_C"), f("UT_Page", "Pages$Page")]), d), 4);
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
  const t0 = Date.now(), r = await watched(["-e", "setTimeout(() => process.exit(0), 50); for (;;);"], 1500, { stdio: "ignore" }); assert.equal(r.late, true); assert.notEqual(r.code, 0); assert.ok(Date.now() - t0 < 15000);
  assert.deepEqual(await watched(["-e", "process.exit(3)"], 20000, { stdio: "ignore" }), { code: 3, late: false });
});
test("Approve is refused for anything but this command's own test ticket in the version's own test app", async (t) => {
  const ws = temp(t), home = temp(t), app = path.join(home, "Mendix", "throwaway-11.12.6"), real = path.join(home, "Mendix", "Titan Time"); for (const d of [app, real]) fs.mkdirSync(d, { recursive: true });
  const put = (name, id, text, checkout) => { for (const d of [".claude", "work/tickets"]) fs.mkdirSync(path.join(ws, d), { recursive: true }); fs.writeFileSync(path.join(ws, ".claude/mendix-project.json"), JSON.stringify({ name, checkout, autonomous: { reviewPort: 1 } })); fs.writeFileSync(path.join(ws, "work/tickets", `${id}.md`), text); };
  const good = ["throwaway-11.12.6", "PROOF-1", ticketText("PROOF-1", "11.12.6")], tryIt = (id = "PROOF-1") => pressApprove(ws, id, 1, { home, browsers: [] });
  for (const [name, id, text, dir] of [["Titan Time", "PROOF-1", good[2], real], ["throwaway-11.12.6", "TT-1", ticketText("TT-1", "11.12.6"), app], ["throwaway-11.12.6", "PROOF-1", "# PROOF-1 — something else", app], [...good, real], [...good, undefined]]) { put(name, id, text, dir); await assert.rejects(tryIt(id), /REFUSED/); }
  put(...good, app); await assert.rejects(tryIt(), /no Edge or Chrome/);   // everything but the browser was in order
  fs.rmSync(app, { recursive: true }); fs.symlinkSync(real, app, "junction"); await assert.rejects(tryIt(), /REFUSED/);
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
  const at = world(t); at.tests = 10; at.redRun = { at: "y" }; const put = (v) => { fs.mkdirSync(path.join(at.ws, ".claude/state"), { recursive: true }); fs.writeFileSync(path.join(at.ws, ".claude/state/unit-tests-last.json"), JSON.stringify({ at: "x", ran: true, exit: 3, expectRed: false, tests: 11, failures: 0, ...v })); };
  put({}); assert.equal((await ask(at)).tested, "fail", "the new test was never shown to run");
  at.red = `SHOWN RED ${TEST} -- failed`; assert.equal((await ask(at)).tested, "pass");
  for (const v of [{ failures: 1, exit: 1 }, { ran: false, exit: 2 }, { expectRed: true }, { tests: 10 }, { tests: 2 }]) { put(v); assert.equal((await ask(at)).tested, "fail", JSON.stringify(v)); }
  put({}); at.redRun = undefined; assert.equal((await ask(at)).tested, "fail", "no record of a red run"); at.redRun = {}; at.tests = undefined; assert.equal((await ask(at)).tested, "fail", "not known how many there were");
});
test("the page says fail and what stopped it, and that no person approved", async (t) => {
  const run = { version: "11.12.6", app: "a", ticket: "T", commit: "c", started: "t", limit: 75, table: null, result: "fail", stopped: "it never finished", checks: (await runPart(judge(world(t)), {})).checks }, md = report(run);
  assert.match(md, /\*\*Fail\.\*\* What stopped it: it never finished/); assert.match(md, /No plan was approved in this run/); assert.doesNotMatch(md, /Approve was pressed/); assert.match(report({ ...run, approved: "10:00" }), /pressed by this command at 10:00.*not by a person/); assert.match(md, /has no row for this version/); assert.match(md, /not yet/); assert.ok(count({ parts: { x: { checks: run.checks } } }).fail > 0); assert.ok(FLOW && TEST);
});

test("PASS is only said of this run's own result: an older file, a worker that died, or an app not put back is a fail", () => {
  const ok = { ticket: "P-2", code: 0, again: false, file: "f" }, r = { ticket: "P-2", result: "pass", stopped: null, minutes: 12, restored: "x" };
  assert.equal(verdict(r, ok).pass, true); assert.match(verdict(r, ok).text, /^PASS\n12 minutes/);
  for (const [run, o] of [[{ ...r, ticket: "P-1" }, ok], [null, ok], [r, { ...ok, code: 1 }], [r, { ...ok, again: true }], [{ ...r, result: "fail", stopped: "why" }, ok]]) { const v = verdict(run, o); assert.equal(v.pass, false); assert.match(v.text, /^FAIL/); }
  assert.match(verdict({ ...r, ticket: "P-1" }, ok).text, /isn't this run's \(P-2\)/);
});
test("the first cause of a fail stays when putting the app back fails too, or works at a later try", () => {
  const started = "2026-12-24T10:00:00Z", run = { started, finished: "x", stopped: "the time limit", restored: "NOT PUT BACK: locked" }; assert.equal(brokeOff(run, { stage: "putting the app back" }, "the command broke off (exit 1)"), null);
  assert.match(putNote(run).restored, /^yes, as it was found, at a later try; the first said NOT PUT BACK: locked/); assert.deepEqual(putNote(run, "still locked"), { restored: "NOT PUT BACK: still locked" }); assert.deepEqual(putNote({}), { restored: "yes, as it was found" });
  assert.match(verdict({ ...run, ticket: "P" }, { ticket: "P", code: 1, again: true, file: "f" }).text, /^FAIL, stopped by: the time limit\nNOT PUT BACK: locked/);
});
test("a killed run names the stage it was in, and its minutes end when it did, not at --restore", () => {
  const at = Date.parse("2026-12-24T10:00:00Z"), run = { started: new Date(at).toISOString() }, note = { stage: "the hands-off run", at: at + 5 * 60000 };
  assert.deepEqual(brokeOff(run, note, "the command was killed"), { broke: true, stopped: "the command was killed, in this stage: the hands-off run", minutes: 5 });
  assert.equal(brokeOff(run, { ...note, died: at + 6 * 60000 }, "x").minutes, 6); assert.equal(brokeOff(run, note, "x", at + 9 * 60000).minutes, 9); assert.equal(brokeOff({ ...run, broke: true }, note, "x"), null);
});
test("prove-version leaves a hands-off run that was left alone, and says what puts it back", (t) => {
  const s = { ws: temp(t), version: "11.12.6", close: () => assert.fail("touched") }; assert.equal(putBackLeft(s), false);
  fs.writeFileSync(handsOffFile(s), "{}"); assert.throws(() => putBackLeft(s), /REFUSED: a hands-off run on 11\.12\.6 .*prove-hands-off\.mjs 11\.12\.6 --restore/);
});
