// prove-version.mjs without a Studio Pro: what counts as working, what a resume goes back to, and what it refuses.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { EXPLAINED, explain, noticed, NotPossible, NotRun, count, report, runPart, settled, suggestRow, withWarnings } from "./prove-version/core.mjs";
import { clearGitLocks, COPIES, gitLocks, holders, processes, refusal, Session, SUITE, TOOLS } from "./prove-version/session.mjs";
import { Writer } from "./prove-version/writer.mjs";
import { writes } from "./prove-version/parts/everyday.mjs";
import { design, session, together } from "./prove-version/parts/rare.mjs";
import { sharing } from "./prove-version/parts/screen.mjs";
import { fact, VERSIONS } from "../../plugins/mendix-agentic/lib/studio-pro-versions.mjs";
import { PARTS } from "./prove-version/parts.mjs";

const part = (checks, run) => ({ id: "p", title: "P", checks: Object.fromEntries(checks.map((c) => [c, c])), run });
const run = (p, version = "11.12.6") => ({ version, app: "a", commit: "c", started: "t", parts: { p } });

test("each ending is recorded as itself, and only a pass counts as working", async () => {
  const p = await runPart(part(["a", "b", "c", "d"], async (_, check) => {
    await check("a", async () => ({ said: "ok" })); await check("b", async () => assert.equal(1, 2));
    await check("c", async () => { throw new NotPossible("no such tool"); }); await check("d", async () => { throw new NotRun("needs b"); });
  }), {});
  assert.deepEqual(Object.values(p.checks).map((c) => c.result), ["pass", "fail", "not possible", "not run"]);
  assert.deepEqual(count(run(p)), { pass: 1, fail: 1, "not possible": 1, "not run": 1 });
});
test("a part that breaks off, or never reaches a check, leaves it as not run", async () => {
  const off = await runPart(part(["a", "b"], async (_, check) => { await check("a", async () => {}); throw new Error("Studio Pro went away"); }), {});
  assert.equal(off.checks.b.result, "not run"); assert.match(off.checks.b.said, /went away/); assert.equal(settled(off), false);
  const missed = await runPart(part(["a", "b"], async (_, check) => { await check("a", async () => {}); }), {});
  assert.equal(missed.checks.b.result, "not run"); assert.equal(settled(missed), false);
});
test("a failed or impossible check is settled; one never tried isn't, so --resume goes back to it", async () => {
  const p = await runPart(part(["a", "b"], async (_, check) => { await check("a", async () => assert.fail("x")); await check("b", async () => { throw new NotPossible("y"); }); }), {});
  assert.equal(settled(p), true); assert.equal(settled(undefined), false);
});
test("a check the part never declared, or the same one twice, breaks the part", async () => {
  assert.match((await runPart(part(["a"], async (_, check) => { await check("z", async () => {}); }), {})).error, /no check 'z'/);
  assert.match((await runPart(part(["a"], async (_, check) => { await check("a", async () => {}); await check("a", async () => {}); }), {})).error, /twice/);
});
test("a fact that differs from the table is named, and one not learnt is null", async () => {
  const p = await runPart(part(["a"], async (_, check) => { await check("a", async () => ({ facts: { connection: "script" } })); }), {});
  const s = suggestRow(run(p));
  assert.deepEqual(s.differs, [{ fact: "connection", table: "documents", run: "script" }]); assert.equal(s.row.errorCheck, null);
  assert.equal(suggestRow(run(p, "11.99.0")).inTable, false); assert.match(report(run(p)), /Not finished/);
});
test("refused: no test app, a project's checkout, another folder, a missing app, a remote that isn't its own", () => {
  const home = "C:/Users/x", dir = `${home}/Mendix/throwaway-11.12.6`, own = { home, remote: `${dir}-remote.git`, exists: () => true }, e = { mpr: `${dir}/Throwaway.mpr`, version: "11.12.6", studioPro: "C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe" };
  assert.equal(refusal("11.12.6", e, own), null);
  assert.match(refusal("11.12.6", undefined, own), /no test app/);
  assert.match(refusal("11.12.6", { ...e, workspace: "C:/w" }, own), /project's checkout/);
  assert.match(refusal("11.12.6", { mpr: "C:/Users/Josh/Mendix/Titan Time/app/App.mpr" }, own), /only the version's own test app/);
  assert.match(refusal("11.12.6", e, { ...own, exists: () => false }), /isn't there/);
  assert.match(refusal("11.12.6", e, { ...own, remote: "https://git.api.mendix.com/x.git" }), /team server/);
  assert.match(refusal("11.12.6", e, { ...own, push: "https://git.api.mendix.com/x.git" }), /team server/);
  assert.match(refusal("11.12.6", { ...e, version: "11.12.7" }, own), /wouldn't be 11\.12\.6's/); assert.match(refusal("11.12.6", { ...e, studioPro: "C:/Program Files/Mendix/11.12.7/modeler/studiopro.exe" }, own), /wouldn't be/);
});
test("a link under the test app's name, or its remote's, that leads to a project is refused", (t) => {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "refusal-"))), m = path.join(home, "Mendix"), dir = path.join(m, "throwaway-11.12.6"), real = path.join(m, "Titan Time"); t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  for (const d of [real, `${dir}-remote.git`, dir]) fs.mkdirSync(d, { recursive: true }); for (const d of [real, dir]) fs.writeFileSync(path.join(d, "Throwaway.mpr"), "");
  const e = { mpr: path.join(dir, "Throwaway.mpr"), version: "11.12.6", studioPro: "C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe" }, ask = () => refusal("11.12.6", e, { home, remote: `${dir}-remote.git` });
  assert.equal(ask(), null);
  fs.rmdirSync(`${dir}-remote.git`); fs.symlinkSync(real, `${dir}-remote.git`, "junction"); assert.match(ask(), /remote\.git is a link to .*Titan Time/); fs.unlinkSync(`${dir}-remote.git`);
  fs.rmSync(dir, { recursive: true }); fs.symlinkSync(real, dir, "junction"); assert.match(ask(), /is a link to .*Titan Time/);
});
// what a git that was ended half way leaves, in the test app and its remote
const lockWorld = (t) => {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "locks-"))), dir = path.join(home, "Mendix", "throwaway-11.12.6"), to = path.join(home, "aside"); t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }));
  const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8", stdio: "pipe" }).trim(); git("init", "-q", "--bare", "-b", "main", `${dir}-remote.git`); git("init", "-q", "-b", "main", dir); git("-C", dir, "commit", "-q", "--allow-empty", "-m", "a");
  const put = (r, f) => { const p = path.join(r, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, ""); return p; }; return { home, dir, to, git, put };
};
test("lock files a dead git left are moved out of the way in the test app and its remote, and git works again; nothing else is touched", async (t) => {
  const { home, dir, to, git, put } = lockWorld(t), all = ["index.lock", "HEAD.lock", "config.lock", "packed-refs.lock", "shallow.lock", "objects/maintenance.lock", "refs/heads/ticket/a.lock"]; for (const f of all) { put(path.join(dir, ".git"), f); put(`${dir}-remote.git`, f); }
  const other = put(path.join(home, "Mendix", "Titan Time", ".git"), "index.lock"), mine = put(dir, "Throwaway.mpr.lock"), odd = put(path.join(dir, ".git"), "hooks/x.lock"); assert.throws(() => git("-C", dir, "reset", "--hard", "-q"), /index\.lock/);
  assert.equal((await clearGitLocks("throwaway-11.12.6", to, { home, list: () => [] })).length, 14); assert.deepEqual([...gitLocks(path.join(dir, ".git")), ...gitLocks(`${dir}-remote.git`)], []); assert.equal(fs.readdirSync(to).length, 14); git("-C", dir, "reset", "--hard", "-q");
  for (const f of [other, mine, odd]) assert.ok(fs.existsSync(f), f); assert.deepEqual(await clearGitLocks("throwaway-11.12.6", to, { home, list: () => assert.fail("nothing to ask about") }), []);
});
test("a lock file is left while a git that can hold it is going, and in any folder that isn't the test app's own", async (t) => {
  const { home, dir, to, put } = lockWorld(t), f = put(path.join(dir, ".git"), "index.lock"), g = (x) => ({ pid: 5, name: "git.exe", cmd: "git commit", at: 1, ...x }), left = (list) => clearGitLocks("throwaway-11.12.6", to, { home, list: () => list, seconds: 0 });
  await assert.rejects(left([g()]), /may be in use by git\.exe 5/); assert.ok(fs.existsSync(f));
  assert.deepEqual(holders([g({ at: 9000 }), g({ cmd: `git -C "${home}" gc` }), g({ cmd: "git fsmonitor--daemon run" }), g({ name: "git-credential-manager.exe" })], dir, 1000), []); assert.equal(holders([g({ cmd: `git -C "${dir}" gc` }), g({ cmd: "git -C sub gc" })], dir, 1000).length, 2);
  for (const app of ["Titan Time", "throwaway-11.12.6/../Titan Time"]) await assert.rejects(clearGitLocks(app, to, { home, list: () => [] }), /only moved in a version's own test app/);
  const real = path.join(home, "Mendix", "Titan Time"), its = put(path.join(real, ".git"), "index.lock"); fs.rmSync(dir, { recursive: true }); fs.symlinkSync(real, dir, "junction"); await assert.rejects(left([]), /is really .*Titan Time/); assert.ok(fs.existsSync(its)); fs.unlinkSync(dir);
});
test("a live git that holds its lock is waited for, and one that was killed isn't", { skip: process.platform !== "win32" }, async (t) => {
  const { home, dir, to, git } = lockWorld(t), c = spawn("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "--allow-empty", "-a"], { stdio: "ignore", windowsHide: true, env: { ...process.env, GIT_EDITOR: "sleep 20 #" } }), f = path.join(dir, ".git", "index.lock"); t.after(() => c.kill());
  for (let i = 0; i < 50 && !fs.existsSync(f); i++) await new Promise((r) => setTimeout(r, 200)); await assert.rejects(clearGitLocks("throwaway-11.12.6", to, { home, seconds: 1 }), /may be in use by git\.exe/);
  // git itself, not its editor: that ending would let it tidy up
  execFileSync("powershell", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='git.exe'" | Where-Object { $_.CommandLine -like '*${path.basename(home)}*' } | Sort-Object CreationDate -Descending | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; exit 0`], { stdio: "pipe" }); assert.ok(fs.existsSync(f)); assert.deepEqual(await clearGitLocks("throwaway-11.12.6", to, { home }), [f]); git("-C", dir, "reset", "--hard", "-q");
});
test("the parts that take the mouse come last, and no id is used twice", () => {
  const screen = PARTS.map((p) => !!p.screen); assert.deepEqual(screen, [...screen].sort((a, b) => a - b));
  assert.equal(new Set(PARTS.map((p) => p.id)).size, PARTS.length);
});
test("a fail or a difference is listed with why, or as not explained; explaining it changes nothing else", async (t) => {
  EXPLAINED["11.12.6"] = { "clash/combine": { match: /rebase didn't finish/, why: "git store" } }; t.after(() => delete EXPLAINED["11.12.6"]);   // the test's own entry: the real ones come and go
  const said = "Studio Pro: the rebase didn't finish in time. Your changes ARE committed locally";
  const comb = await runPart({ id: "clash", title: "C", checks: { combine: "w" }, run: (_, check) => check("combine", async () => { throw new Error(said); }) }, {});
  const known = run(comb, "11.12.6"); assert.match(explain(known)[0].why, /git store/); assert.equal(count(known).fail, 1); assert.match(report(known), /\*\*fail\*\*/);
  assert.deepEqual(explain(run(comb, "11.17.0")), [{ what: "clash/combine", why: null }]); assert.match(report(run(comb, "11.17.0")), /not explained yet/);
});
test("a fail for another reason than the explained one isn't explained", async (t) => {
  EXPLAINED["11.12.6"] = { "clash/combine": { match: /rebase didn't finish/, why: "git store" } }; t.after(() => delete EXPLAINED["11.12.6"]);
  const p = await runPart({ id: "clash", title: "C", checks: { combine: "w" }, run: (_, check) => check("combine", async () => { throw new Error("connect ECONNREFUSED"); }) }, {});
  assert.equal(explain(run(p, "11.12.6"))[0].why, null);
});
test("Studio Pro gone in the middle: that check and the rest are not run, and the part isn't settled", async () => {
  const p = await runPart(part(["a", "b", "c"], async (_, check) => { await check("a", async () => {}); await check("b", async () => { throw new Error("fetch failed"); }); await check("c", async () => {}); }), { gone: () => true });
  assert.deepEqual(Object.values(p.checks).map((c) => c.result), ["pass", "not run", "not run"]); assert.equal(settled(p), false);
});
test("a break is noticed only by a check that used it and failed, and one that used it and passed is named", async () => {
  const s = { faked: 0 }, p = await runPart(part(["a", "b", "c"], async (_, check) => { await check("a", async () => { throw new Error("other"); }); await check("b", async () => { s.faked++; }); }), { s });
  assert.deepEqual(noticed(run(p)), { failed: [], passed: ["p/b"] });
  const q = await runPart(part(["a"], async (_, check) => { await check("a", async () => { s.faked++; throw new Error("nothing landed"); }); }), { s });
  assert.deepEqual(noticed(run(q)).failed, ["p/a"]);
});
test("the broken thing used in a part's setup: a fail resting on it counts, a pass doesn't, and breaking off for another reason isn't noticing", async () => {
  const s = { faked: 0 }, p = await runPart(part(["a", "b"], async (_, check) => { s.faked++; await check("a", async () => { throw new Error("it isn't there"); }); await check("b", async () => {}); }), { s });
  assert.deepEqual(noticed(run(p)), { failed: ["p/a"], passed: [] });
  const q = await runPart(part(["a", "b"], async (_, check) => { await check("a", async () => { s.faked++; }); throw new Error("something else"); }), { s });
  assert.deepEqual(noticed(run(q)), { failed: [], passed: ["p/a"] });
  const r = await runPart(part(["a"], async () => { s.faked++; throw new Error("nothing to work on"); }), { s });
  assert.deepEqual(noticed(run(r)).failed, ["p"]);
});

// Studio Pro's server answers "Request timed out" after 30 s, whatever became of the call (SPB-259, 11.16.0)
const TIMED_OUT = 'tools/call: {"code":-32000,"message":"Request timed out"}', DOC = { $ID: "1", $QualifiedName: "MyFirstModule.SUB_Order_Target" };
const app = (o) => Object.assign(Object.create(Session.prototype), { faked: 0, asked: [], ws: path.join(os.tmpdir(), "prove-version-test"), version: "11.16.0", port: 1, kind: "documents", names: [],
  tools: [{ name: "ped_check_errors", inputSchema: { properties: { filters: {} } } }, { name: "ped_create_document", inputSchema: { properties: { documents: {} } } }],
  async rpc(_, { name, arguments: a }) { this.asked.push(name); const t = this.answer(name, a); return { content: [{ type: "text", text: t }] }; } }, o);
const one = async (part, id, s) => (await runPart({ ...part, checks: { [id]: part.checks[id] }, run: (c, check) => part.run(c, async (i, fn) => (i === id ? check(i, fn) : undefined)) }, { s, w: new Writer(s) }));
fs.mkdirSync(path.join(os.tmpdir(), "prove-version-test", ".claude"), { recursive: true }); test.after(() => fs.rmSync(path.join(os.tmpdir(), "prove-version-test"), { recursive: true, force: true }));
const timeout = () => { throw new Error(TIMED_OUT); };
test("writes/saves: a change that timed out is a fail that says so, teaches no fact, and is sent once, though it landed", async (t) => {
  let doc = ""; const s = app({ disk: () => ({ newest: doc ? 2 : 1 }), git: () => "", model: { list: async () => [DOC], get: async () => ({ ...DOC, documentation: doc }) }, answer: (n, a) => { doc = a.operations[0].operation.value; timeout(); } });
  t.mock.timers.enable({ apis: ["setTimeout"] }); let done; const going = one(writes, "saves", s).finally(() => { done = true; });   // it waits 20 s first
  while (!done) { t.mock.timers.tick(1000); await new Promise(setImmediate); }
  const r = await going, c = r.checks.saves;
  assert.equal(c.result, "fail"); assert.match(c.said, /Request timed out.*may still have landed; run this part again \(--parts writes\)/); assert.deepEqual(r.facts, {}); assert.deepEqual(s.asked, ["ped_update_document"]);
});
test("session/owed: a change that timed out is a fail, whatever the gate then says", async () => {
  const s = app({ model: { list: async () => [], get: async () => null }, node: (f) => ({ status: 0, out: /error-gate/.test(f) ? '{"decision": "block","reason":"MyFirstModule.SUB_Order_Target"}' : "" }), answer: timeout });
  const c = (await one(session, "owed", s)).checks.owed; assert.equal(c.result, "fail"); assert.match(c.said, /--parts session/); assert.deepEqual(s.asked, ["ped_update_document"]);
});
// what the after-tool hook says to each check in turn; the gate lets go once `free` checks were made
const paying = async (t, says, free = 99) => {
  let checks = 0, saved = 0; const HELD = '{"decision": "block","reason":"MyFirstModule.SUB_Order_Target"}';
  const s = app({ model: { list: async () => [], get: async () => null }, answer: () => "No errors found.", ps: () => { saved++; return { status: 0, out: "" }; },
    node: (f, _, o) => { if (/error-gate/.test(f)) return { status: 0, out: checks >= free ? "" : HELD }; if (/after-tool/.test(f) && /ped_check_errors/.test(o.input)) return { status: 0, out: says[Math.min(checks++, says.length - 1)] }; return { status: 0, out: "" }; } });
  t.mock.timers.enable({ apis: ["setTimeout"] }); let done; const run = { ...session, checks: { paid: session.checks.paid }, run: (c, check) => session.run(c, async (i, fn) => (i === "paid" ? check(i, fn) : i === "owed" ? fn() : undefined)) };
  const going = runPart(run, { s, w: new Writer(s) }).finally(() => { done = true; }); while (!done) { t.mock.timers.tick(1000); await new Promise(setImmediate); }
  return { ...(await going).checks.paid, checks, saved };
};
const HALF = "it clears nothing. Its command-line check (mx check) is still running on the saved app: run the same error check again in half a minute.", NOW = "Studio Pro has had the time now: run the same error check again, and that answer counts.";
test("session/paid: a clean answer that clears nothing yet is asked again when the hook says so, and saved first when it says that", async (t) => {
  let r = await paying(t, [HALF, NOW, ""], 3); assert.equal(r.result, "pass", r.said); assert.equal(r.checks, 3); assert.equal(r.saved, 0); assert.match(r.said, /after 3 error check/);
  t.mock.timers.reset(); r = await paying(t, ["it clears nothing: mx check reads the saved app, and a write can wait for a save. Save first", ""], 2); assert.equal(r.result, "pass", r.said); assert.equal(r.saved, 1); assert.equal(r.checks, 2);
});
test("session/paid: a session that is never let go is a fail, and one told nothing isn't asked again", async (t) => {
  let r = await paying(t, [HALF]); assert.equal(r.result, "fail"); assert.equal(r.checks, 6);
  t.mock.timers.reset(); r = await paying(t, [""]); assert.equal(r.result, "fail"); assert.equal(r.checks, 1); assert.match(r.said, /the hook said nothing/);
  t.mock.timers.reset(); r = await paying(t, ["Save first"]); assert.equal(r.result, "fail"); assert.equal(r.saved, 1); assert.equal(r.checks, 2);
});
test("a read that timed out fails too, and isn't called a change", async () => {
  await assert.rejects(app({ answer: timeout }).call("pg_read_page", {}), (e) => /Request timed out/.test(e.message) && !/landed/.test(e.message));
});
const layout = (widgets, said = "SUCCESS") => one(design, "layout", app({ answer: () => said, model: { list: async () => [{ $ID: "1", $QualifiedName: "MyFirstModule.ZZ_PV_Layout" }], get: async () => ({ $ID: "1", content: { widgets } }) } })).then((r) => r.checks.layout.result);
test("a layout passes only with exactly one placeholder Main, and a refused type isn't a fail", async () => {
  const Main = { $Type: "Pages$Placeholder", name: "Main" };
  assert.equal(await layout([Main]), "pass"); assert.equal(await layout([]), "fail"); assert.equal(await layout([Main, Main]), "fail"); assert.equal(await layout([{ ...Main, name: "Other" }]), "fail");
  assert.equal(await layout([], "ERROR: 'x': Document type 'Pages$Layout' cannot be created."), "not possible"); assert.equal(await layout([], "ERROR: 'x': Validation errors in form {path: message}: {}"), "fail");
});

// ---- two apps at once (SPB-260, SPB-261): a stand-in session; what opens is what the suite's launcher was asked to open ----
const REFUSED = (port) => ({ status: 1, out: `== c\n  REFUSE  port ${port} is already listening (pid 4, Windows' HTTP listener). Close what holds it first\nNot launching c (1 reason(s) above).` });
const pair = (o = {}) => { const docs = { a: "", b: "" }, said = [];
  return Object.assign(Object.create(Session.prototype), { faked: 0, version: "11.14.0", app: "a", port: 1, dir: "C:\\x\\a", ws: "C:\\ws", mpr: "C:\\x\\a\\Throwaway.mpr", entry: { modelPort: 1000 }, docs, said,
    makeOthers() { return this.others; }, dropOthers() { said.push("dropped"); }, portNow: () => 301, heldOpen: (x) => x.app === "a-b",
    openAsProject(x) { said.push(`open ${x.app}`); return x.app === "a-b" ? { status: 0, out: "Open." } : REFUSED(x.port); }, whichApp: () => ({ status: 0, out: "== a\nPROVEN" }),
    async textIn(x) { const d = docs[x.app === "a" ? "a" : "b"]; return { model: d, connection: d }; }, close: (x) => { said.push(`close ${x ?? "a"}`); return `closed: ${x ?? "a"} (Studio Pro pid 5); lock present: False`; }, async connect() {}, async call() { return "MyFirstModule"; } }, o); };
const twoApps = async (t, s) => { t.mock.timers.enable({ apis: ["setTimeout"] }); let done; const going = runPart(together, { s, w: { documentation: async (_, __, text) => { s.docs.a = text; await s.wrote?.(text); } } }).finally(() => { done = true; });
  while (!done) { t.mock.timers.tick(1000); await new Promise(setImmediate); } t.mock.timers.reset(); return going; };
const results = (p) => Object.fromEntries(Object.entries(p.checks).map(([k, c]) => [k, c.result]));
test("two apps: opened by the suite's launcher from a workspace each, a third on the first's port refused, then the fact is learnt", async (t) => {
  const s = pair(), p = await twoApps(t, s);
  assert.deepEqual(results(p), { beside: "pass", own: "pass", taken: "pass", swapped: "not possible", after: "pass", first: "pass" }, JSON.stringify(p.checks)); assert.deepEqual(p.facts, { sideBySide: true });
  assert.deepEqual(s.said, ["open a-b", "open a-c", "close a-b", "open a-b", "close a", "dropped"]); assert.equal(s.third.port, s.port); assert.notEqual(s.second.port, s.port); assert.match(p.checks.taken.said, /port 1 is already listening/);
});
test("two apps: one on the other's port, by its text or by which-app, is the answer no", async (t) => {
  for (const o of [{ wrote(text) { this.docs.b = text; } }, { whichApp: () => ({ status: 1, out: "WRONG APP: do not write" }) }]) {
    const p = await twoApps(t, pair(o)); assert.equal(p.checks.own.result, "fail"); assert.deepEqual(p.facts, { sideBySide: false }); assert.deepEqual([p.checks.taken.result, p.checks.after.result, p.checks.first.result], ["not run", "not run", "not run"]);
  }
  // it couldn't tell, or broke off with the same exit code as a wrong app: nothing is learnt
  for (const r of [{ status: 2, out: "NOT PROVEN" }, { status: 1, out: "Error: EBUSY\n    at Object.readFileSync" }]) { const p = await twoApps(t, pair({ whichApp: () => r })); assert.equal(p.checks.own.result, "not run"); assert.deepEqual(p.facts, {}); }
});
test("two apps: the taken port fails when the app opens, is refused for something else, moves the setting, or leaves an app not itself", async (t) => {
  const third = (r) => ({ openAsProject: (x) => (x.app === "a-b" ? { status: 0, out: "" } : r) });
  let n = 0, asked = 0;   // moved: from the second app's port to the one the refused app names, which only that launch would write
  for (const [o, why] of [[third({ status: 0, out: "Open." }), /it was opened though port 1 is a's/], [third({ status: 1, out: "  REFUSE  only 1.0 GB of memory is free" }), /wasn't refused over its port/], [third(REFUSED(99)), /wasn't refused over its port/],
    [{ heldOpen: () => true }, /is open all the same/], [{ portNow: () => (n++ ? 1 : 301) }, /changed Studio Pro's port setting/], [{ whichApp: () => (++asked > 2 ? { status: 1, out: "WRONG APP" } : { status: 0, out: "PROVEN" }) }, /WRONG APP/]]) {
    const p = await twoApps(t, pair(o)); assert.equal(p.checks.taken.result, "fail", String(why)); assert.match(p.checks.taken.said, why); assert.notEqual(p.facts.sideBySide, true); assert.equal(p.checks.after.result, "pass");
  }
});
test("two apps: too little memory, or no answer in time, is not run; a port that turned out another's is no", async (t) => {
  const said = async (out) => { const p = await twoApps(t, pair({ openAsProject: () => ({ status: 1, out }) })); return [p.checks.beside.result, p.facts]; };
  assert.deepEqual(await said("  free RAM:   1.0 GB (needs 1.5 GB)\n  REFUSE  only 1.0 GB of memory is free and a launch needs 1.5 GB."), ["not run", {}]);
  assert.deepEqual(await said("Studio Pro is open but its MCP server on 301 didn't answer with the app open."), ["not run", {}]);
  assert.deepEqual(await said("Timed out after 600 s (lock wait 10 min): a-b's .mpr.lock wasn't rewritten"), ["not run", {}]);
  assert.deepEqual(await said("waiting: another launch of Studio Pro 11.16.0 is setting its portspawnSync powershell ETIMEDOUT"), ["not run", {}]);
  const third = await twoApps(t, pair({ openAsProject: (x) => (x.app === "a-b" ? { status: 0, out: "" } : { status: null, out: "spawnSync powershell ETIMEDOUT" }) })); assert.equal(third.checks.taken.result, "not run"); assert.deepEqual(third.facts, {});
  assert.deepEqual(await said("WRONG: port 301 isn't served by the Studio Pro that opened a-b (pid 5)"), ["not possible", { sideBySide: false }]);
  assert.deepEqual(await said("  free RAM:   9.0 GB (needs 1.5 GB)\n  REFUSE  something else"), ["fail", {}]);
});
test("two apps: a launcher or a which-app that says it worked and did nothing is a fail, and is noticed", async (t) => {
  const broken = { status: 0, out: "done (broken on purpose: nothing was run)" };
  const a = await twoApps(t, pair({ heldOpen: () => false, openAsProject() { this.faked++; return broken; } })); assert.equal(a.checks.beside.result, "fail"); assert.match(a.checks.beside.said, /no Studio Pro has a-b open/); assert.deepEqual(noticed(run(a)).failed, ["together/beside"]);
  const b = await twoApps(t, pair({ whichApp() { this.faked++; return broken; } })); assert.equal(b.checks.own.result, "fail"); assert.match(b.checks.own.said, /without saying PROVEN/); assert.deepEqual(noticed(run(b)), { failed: ["together/own"], passed: [] }); assert.deepEqual([a.facts, b.facts], [{}, {}]);
});
test("two apps: another Studio Pro of the version writing its own port meanwhile isn't the refused launch's doing", async (t) => {
  let n = 0; const p = await twoApps(t, pair({ portNow: () => (n++ ? 7782 : 301) }));
  assert.equal(p.checks.taken.result, "pass"); assert.match(p.checks.taken.said, /went from 301 to 7782 meanwhile, which isn't a-c's port/); assert.deepEqual(p.facts, { sideBySide: true });
});
test("two apps: one found gone when it is closed is a fail, not a close; so is a second that goes, or can't tell itself, once the first is closed", async (t) => {
  const GONE = "not open: a-b (the lock names pid 5, which isn't a running Studio Pro; the file is left as it is) (first closed the Crash Report box, unsent)";
  const NOT = "closing: a\nNOT closed: Studio Pro pid 5 already shows another window (Crash Report); answer it\nnot open: a";
  for (const [said, app, id] of [[GONE, "a-b", "after"], [NOT, "a-b", "after"], [GONE, undefined, "first"]]) {
    const p = await twoApps(t, pair({ close: (x) => (x === app ? said : `closed: ${x}`) })); assert.equal(p.checks[id].result, "fail"); assert.match(p.checks[id].said, /wasn't closed, it was gone already/); assert.deepEqual(p.facts, {});
  }
  // a version that asks about unsaved changes: closed by Discard, which is a close all the same
  const kept = await twoApps(t, pair({ close: () => "closing: a\nNOT closed: Studio Pro pid 5 is asking: Question\ndiscarded and closed: Studio Pro pid 5" })); assert.deepEqual([kept.checks.after.result, kept.checks.first.result], ["pass", "pass"]);
  // with the first closed: the second went too, shows the first's change, or its port answers as another app
  const later = (o) => pair({ off: false, close(x) { if (x === undefined) { this.off = true; this.then?.(); } return `closed: ${x ?? "a"}`; }, ...o });
  for (const [o, why, facts] of [[{ heldOpen(x) { return x.app === "a-b" && !this.off; } }, /went with it/, {}], [{ then() { this.docs.b = this.docs.a; } }, /reads the first's change/, { sideBySide: false }],
    [{ whichApp() { return this.off ? { status: 1, out: "WRONG APP" } : { status: 0, out: "PROVEN" }; } }, /WRONG APP/, { sideBySide: false }]]) {
    const s = later(o), p = await twoApps(t, s); assert.equal(p.checks.after.result, "pass"); assert.equal(p.checks.first.result, "fail", String(why)); assert.match(p.checks.first.said, why); assert.deepEqual(p.facts, facts);
  }
  let n = 0; const slow = await twoApps(t, pair({ openAsProject: (x) => (x.app === "a-c" ? REFUSED(x.port) : n++ ? { status: 1, out: "only 1.0 GB of memory is free" } : { status: 0, out: "" }) })); assert.equal(slow.checks.first.result, "not run"); assert.deepEqual(slow.facts, {});
});
test("the first app closed on purpose isn't a crash; gone any other time it is, and opening it again ends the exception", async (t) => {
  let open = true; const s = ofB(t, { isOpen: () => open, ps: () => ({ status: 0, out: "closed: a" }), launch: async () => ({ status: 0, out: "" }), async connect() {} });
  assert.equal(s.gone(), false); open = false; assert.equal(s.gone(), true); open = true; s.aside(); open = false; assert.equal(s.gone(), false);
  const r = await runPart(part(["x", "y"], async (_, check) => { await check("x", async () => { throw new Error("the second went"); }); await check("y", async () => {}); }), { s, gone: () => s.gone() }); assert.deepEqual([r.checks.x.result, r.checks.y.result], ["fail", "pass"]);
  s.app = "throwaway-0.0.0"; await s.open().catch(() => {}); assert.equal(s.meant ?? false, false); assert.equal(s.gone(), true);
});
const tmpWs = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "prove-two-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
test("the suite's launcher as shipped on a proven version; elsewhere a copy whose table alone says yes for that version", async (t) => {
  const s = pair({ ws: tmpWs(t) }); assert.equal(fact("11.16.0", "sideBySide"), true); assert.equal(s.besideSuite(), SUITE);
  const rel = "lib/studio-pro-versions.mjs", table = (at, k) => import(`${pathToFileURL(path.join(at, rel)).href}?${k}`);
  // whatever the rows say one day: a no, a "not known" and a version with no row each become yes, for that one fact only
  const with_ = (name, value) => Object.keys(VERSIONS).find((v) => VERSIONS[v][name] === value);
  for (const [v, name] of [[with_("directCommit", false), "directCommit"], [with_("moduleUpdate", null), "moduleUpdate"], ["11.99.0", "sideBySide"]]) {
    s.version = v; const at = path.join(s.ws, `turned-${v}`); fs.cpSync(path.join(SUITE, "lib"), path.join(at, "lib"), { recursive: true }); s.turnOn(at, name);
    const now = await table(at, v); assert.equal(now.fact(v, name), true); for (const x of Object.keys(VERSIONS)) assert.deepEqual(now.VERSIONS[x], x === v ? { ...VERSIONS[x], [name]: true } : VERSIONS[x], x);
  }
  for (const v of ["11.99.0"]) {
    s.version = v; const at = s.besideSuite(); assert.notEqual(at, SUITE);
    assert.equal((await table(at, "beside")).fact(v, "sideBySide"), true);
    const files = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(d, path.join(e.parentPath, e.name))).sort();
    assert.deepEqual(files(at), files(SUITE)); for (const f of files(at)) if (f !== path.normalize(rel)) assert.ok(fs.readFileSync(path.join(at, f)).equals(fs.readFileSync(path.join(SUITE, f))), f);
  }
});
test("commit over the connection: the suite's own route, from a copy whose table lets the version take it, with the Sign In box declined", async (t) => {
  const s = pair({ ws: tmpWs(t), version: "11.99.0" }), at = s.vcSuite({ direct: true }), now = await import(pathToFileURL(path.join(at, "lib/studio-pro-versions.mjs")).href);
  assert.equal(now.fact("11.99.0", "directCommit"), true); assert.match(fs.readFileSync(path.join(at, "skills/autonomous/scripts/ui.ps1"), "utf8"), /declined a Sign In box/);
  const plain = s.vcSuite(); assert.notEqual(plain, at); assert.ok(fs.readFileSync(path.join(plain, "lib/studio-pro-versions.mjs")).equals(fs.readFileSync(path.join(SUITE, "lib/studio-pro-versions.mjs"))), "every other step runs on the table as it ships");
  for (const c of COPIES) assert.ok(s.suites(path.join(s.ws, c, "x.mjs")), `--break doesn't reach ${c}`);
});
// a stand-in vc.mjs: commits for real in a small repository, and says what it is told to
const direct = async (t, o = {}) => {
  const home = tmpWs(t), dir = path.join(home, "app"), remote = path.join(home, "remote.git"), git = (...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: "pipe" }).trim(), asked = [];
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]); execFileSync("git", ["init", "-q", "-b", "main", dir]); git("config", "user.name", "t"); git("config", "user.email", "t@example.invalid"); git("remote", "add", "origin", remote); fs.writeFileSync(path.join(dir, "a.mxunit"), "0"); git("add", "."); git("commit", "-qm", "x"); git("push", "-q", "-u", "origin", "main");
  const made = () => { fs.writeFileSync(path.join(dir, "a.mxunit"), "1"); git("commit", "-qam", o.title ?? "Proof commit with no window"); git("notes", "--ref=mx_metadata", "add", "-m", "{}", "HEAD"); git("push", "-q", "origin", "main"); };
  const s = pair({ dir, remote, ws: home, version: "11.17.1", names: ["execute_handler"], git, watch: () => () => 0, vcSuite: (x) => { asked.push(x); return path.join(home, "suite"); },
    raw: async () => ({ text: JSON.stringify({ handlers: (o.has ?? ["vc_commit", "vc_push"]).map((name) => ({ name })) }) }), node: (f) => { if (/guard-vc/.test(f)) return { status: 0, out: "" }; if (o.lands !== false) made(); return { status: 0, out: "committed and pushed through Studio Pro's connection (Committed successfully. Push succeeded.)\ncommitted 1 on main; pushed", ...o.vc }; } });
  t.mock.timers.enable({ apis: ["setTimeout"] }); let done; const going = runPart({ ...sharing, checks: { direct: "d" }, run: (c, check) => sharing.run(c, async (i, fn) => (i === "direct" ? check(i, fn) : undefined)) }, { s, w: { documentation: async () => {} } }).finally(() => { done = true; });
  while (!done) { t.mock.timers.tick(1000); await new Promise(setImmediate); } t.mock.timers.reset(); const p = await going; return { p, c: p.checks.direct, asked };
};
const learnt = (p) => suggestRow({ version: "11.17.1", parts: { p } }).row.directCommit;
test("commit over the connection is a yes only when the suite's own commit went that way and arrived", async (t) => {
  const yes = await direct(t); assert.equal(yes.c.result, "pass", yes.c.said); assert.equal(learnt(yes.p), true); assert.deepEqual(yes.asked, [{ direct: true }]);
  const other = await direct(t, { vc: { out: "committed through Studio Pro's window\ncommitted 1 on main; pushed" } }); assert.equal(other.c.result, "fail"); assert.match(other.c.said, /didn't commit and push over the connection/); assert.equal(learnt(other.p), null);
  const said = await direct(t, { lands: false }); assert.equal(said.c.result, "fail"); assert.match(said.c.said, /there is no commit/); assert.equal(learnt(said.p), null);
  const late = await direct(t, { lands: false, vc: { status: 1, out: "REFUSED: Studio Pro's commit over its connection didn't finish (Request timed out)" } }); assert.equal(late.c.result, "not run"); assert.equal(learnt(late.p), null);
  const none = await direct(t, { has: [] }); assert.equal(none.c.result, "pass"); assert.equal(learnt(none.p), false); assert.deepEqual(none.asked, []);
});
// Claude's own route: the suite's real guard is stood in for by its words; the calls commit and push for real in a small repository
const route = async (t, o = {}) => {
  const home = tmpWs(t), dir = path.join(home, "app"), remote = path.join(home, "remote.git"), git = (...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: "pipe" }).trim(), asked = [];
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]); execFileSync("git", ["init", "-q", "-b", "main", dir]); git("config", "user.name", "t"); git("config", "user.email", "t@example.invalid"); git("remote", "add", "origin", remote); fs.writeFileSync(path.join(dir, "a.mxunit"), "0"); git("add", "."); git("commit", "-qm", "x"); git("push", "-q", "-u", "origin", "main");
  const s = pair({ dir, remote, ws: home, version: o.version ?? "11.17.1", names: ["execute_handler"], git, watch: () => () => o.boxes ?? 0,
    node(f, _, { input }) { const e = JSON.parse(input), n = path.basename(f, ".mjs"), name = e.tool_input.name; asked.push(`${n} ${name}`); assert.equal(e.agent_id, undefined);
      const said = n === "guard-handlers" ? (o.guard?.[name] ?? `guard-handlers: the ${name} on main passed the suite's checks.`) : (o.after?.[name] ?? (e.hook_event_name === "PostToolUseFailure" ? "after-vc: didn't answer in time" : name === "vc_commit" ? `after-vc: committed ${git("rev-parse", "HEAD").slice(0, 10)} on main` : "after-vc: pushed: the server's main is level")); return { status: 0, out: said }; },
    async raw(tool, { name, payload }) { asked.push(`${tool} ${name}`); if (o.fails?.[name]) throw new Error(o.fails[name]); if (o.idle === name) return { text: "Committed successfully. Push succeeded.", error: false };
      if (name === "vc_commit") { fs.writeFileSync(path.join(dir, "a.mxunit"), "1"); git("commit", "-qam", payload.message); git("notes", "--ref=mx_metadata", "add", "-m", "{}", "HEAD"); return { text: "Committed successfully.", error: false }; }
      git("push", "-q", "origin", "main"); return { text: "Push succeeded.", error: false }; } });
  t.mock.timers.enable({ apis: ["setTimeout"] }); let done; const going = runPart({ ...sharing, checks: { route: "r" }, run: (c, check) => sharing.run(c, async (i, fn) => (i === "route" ? check(i, fn) : undefined)) }, { s, w: { documentation: async () => {} } }).finally(() => { done = true; });
  while (!done) { t.mock.timers.tick(1000); await new Promise(setImmediate); } t.mock.timers.reset(); return { c: (await going).checks.route, asked };
};
test("Claude's own commit and push: the guard is asked before each, the hook after each, and git has the last word", async (t) => {
  const ok = await route(t, { boxes: 4 }); assert.equal(ok.c.result, "pass", ok.c.said); assert.match(ok.c.said, /4 Sign In box\(es\) declined/);
  assert.deepEqual(ok.asked, ["guard-handlers vc_commit", "execute_handler vc_commit", "after-vc vc_commit", "guard-handlers vc_push", "execute_handler vc_push", "after-vc vc_push"]);
  // refused, or answered with nothing said: the call is never made
  for (const [name, said, why] of [["vc_commit", '{"permissionDecision":"deny"} BLOCKED: x', /the guard refused vc_commit/], ["vc_commit", "", /didn't say it checked vc_commit/], ["vc_push", '"deny" nothing to push', /the guard refused vc_push/]]) {
    const r = await route(t, { guard: { [name]: said } }); assert.equal(r.c.result, "fail"); assert.match(r.c.said, why); assert.ok(!r.asked.includes(`execute_handler ${name}`));
  }
  // no answer in time is no result, and nothing is sent after it
  const late = await route(t, { boxes: 1, fails: { vc_commit: "execute_handler: Request timed out" } }); assert.equal(late.c.result, "not run"); assert.match(late.c.said, /1 Sign In box\(es\) declined/); assert.ok(!late.asked.includes("guard-handlers vc_push"));
  assert.equal((await route(t, { fails: { vc_push: "execute_handler: no such handler" } })).c.result, "fail");
  // it says so and it isn't so, or the hook after it doesn't agree
  const words = await route(t, { idle: "vc_commit" }); assert.equal(words.c.result, "fail"); assert.match(words.c.said, /there is no commit/);
  const unsent = await route(t, { idle: "vc_push" }); assert.equal(unsent.c.result, "fail"); assert.match(unsent.c.said, /the server doesn't have it/);
  assert.equal((await route(t, { after: { vc_push: "after-vc: NOT pushed: the server's main is x" } })).c.result, "fail");
  // where the table doesn't say yes, nothing is asked or sent, and it is no fail
  const no = await route(t, { version: "11.14.0" }); assert.equal(fact("11.14.0", "directCommit"), false); assert.equal(no.c.result, "not possible"); assert.deepEqual(no.asked, []);
});
test("the words the route check looks for are the suite's own hooks'", () => {
  const src = (f) => fs.readFileSync(path.join(SUITE, f), "utf8");
  assert.match(src("hooks/guard-handlers.mjs"), /passed the suite's checks/); assert.match(src("hooks/after-vc.mjs"), /additionalContext: `after-vc: \$\{r\.text\}/);
  assert.match(src("lib/direct-vc.mjs"), /text: `committed \$/); assert.match(src("lib/direct-vc.mjs"), /text: `pushed: the server's/);
});
test("the bare calls landing, as runs before SPB-261 recorded, teaches nothing about the suite's own route", () => {
  assert.equal(suggestRow({ version: "11.19.0", parts: { sharing: { facts: { directCommit: true } } } }).row.directCommit, null);
  assert.deepEqual(suggestRow({ version: "11.16.0", parts: { sharing: { facts: { directCommit: true } } } }).differs, []);
  assert.equal(suggestRow({ version: "11.19.0", parts: { sharing: { facts: { directCommit: false } } } }).row.directCommit, false);
});
// The real launcher, on a version that isn't installed, so it can start nothing whatever else it says
test("the suite's launcher really refuses a workspace whose port is taken, in the words the check looks for", { skip: process.platform !== "win32", timeout: 120000 }, async (t) => {
  const ws = tmpWs(t), server = http.createServer(); await new Promise((r) => server.listen(0, "127.0.0.1", r)); t.after(() => server.close());
  const s = pair({ ws, version: "11.99.0", dir: path.join(ws, "app"), port: server.address().port, env: { ...process.env, CLAUDE_PROJECT_DIR: ws, MENDIX_WORKSPACE: ws }, warnings: [], log() {} }), c = s.third;
  fs.mkdirSync(c.dir, { recursive: true }); fs.writeFileSync(c.mpr, ""); s.workspaceFor(c);
  const r = await Session.prototype.openAsProject.call(s, c);
  assert.notEqual(r.status, 0); assert.match(r.out, new RegExp(`REFUSE\\s+port ${c.port} is already listening`), r.out); assert.match(r.out, /11\.99\.0 isn't installed/); assert.match(r.out, new RegExp(`mcp port:\\s+${c.port}`));
});
test("the copies are made with a workspace each, and taken away again with their remotes", async (t) => {
  const home = tmpWs(t), dir = path.join(home, "throwaway-11.16.0"), git = (...a) => execFileSync("git", a, { stdio: "pipe" });
  git("init", "-q", "-b", "main", dir); fs.writeFileSync(path.join(dir, "Throwaway.mpr"), "x"); git("-C", dir, "add", "."); git("-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x"); git("-C", dir, "update-ref", "refs/notes/mx_metadata", "HEAD"); git("clone", "-q", "--mirror", dir, `${dir}-remote.git`);
  const s = Object.assign(Object.create(Session.prototype), { version: "11.16.0", app: "throwaway-11.16.0", dir, remote: `${dir}-remote.git`, mpr: path.join(dir, "Throwaway.mpr"), port: 7000, entry: { modelPort: 8000 }, ws: path.join(home, "ws"), closed: [], close(a) { this.closed.push(a); } });
  fs.mkdirSync(s.ws); const [b, c] = s.makeOthers();
  const set = (o) => JSON.parse(fs.readFileSync(path.join(o.ws, ".claude/mendix-project.json"), "utf8"));
  assert.deepEqual([set(b).mcpPort, set(c).mcpPort], [7300, 7000]); assert.equal(set(b).checkout, b.dir); assert.ok(fs.existsSync(b.mpr) && fs.existsSync(c.mpr)); assert.equal(set(b).autonomous.app, b.app);
  assert.throws(() => s.makeOthers(), /already there/); s.dropOthers(); assert.deepEqual(s.closed, [b.app, c.app]);
  for (const o of [b, c]) for (const p of [o.dir, o.remote, o.ws, o.config]) assert.equal(fs.existsSync(p), false, p); assert.ok(fs.existsSync(s.mpr) && fs.existsSync(s.remote));
});

// ---- what those parts stand on: asked of the right app, by its own lock, port and workspace ----
const ofB = (t, o = {}) => { const ws = tmpWs(t); return Object.assign(Object.create(Session.prototype), { faked: 0, version: "11.16.0", app: "throwaway-11.16.0", dir: path.join(ws, "throwaway-11.16.0"), mpr: path.join(ws, "throwaway-11.16.0", "Throwaway.mpr"), port: 7000, entry: { modelPort: 8000 }, ws, env: {}, warnings: [], log() {}, nap() {} }, o); };
const lockOf = (o, pid) => { fs.mkdirSync(path.dirname(o.mpr), { recursive: true }); fs.writeFileSync(`${o.mpr}.lock`, JSON.stringify({ ProcessId: pid })); return `${o.mpr}.lock`; };
test("a document's text is read both ways in: from the app's model service and over its connection", async (t) => {
  const s = ofB(t), b = s.second, name = "MyFirstModule.SUB_Order_Target", listen = async (answer) => { const x = http.createServer(async (q, r) => { let body = ""; for await (const c of q) body += c; r.setHeader("content-type", "application/json"); r.end(JSON.stringify(answer(q, body && JSON.parse(body)) ?? {})); }); await new Promise((r) => x.listen(0, r)); t.after(() => { x.closeAllConnections(); x.close(); }); return x.address().port; };
  const model = await listen((q) => (q.url.includes("by-id") ? { $ID: "1", documentation: "in the model" } : [{ $ID: "1", $QualifiedName: name }]));
  const connection = await listen((_, m) => ({ jsonrpc: "2.0", id: m.id, result: m.method === "tools/list" ? { tools: [{ name: "ped_read_document" }] } : m.method === "tools/call" ? { content: [{ type: "text", text: JSON.stringify({ results: [{ result: { documentation: "over the connection" } }] }) }] } : {} }));
  const was = process.env.LOCALAPPDATA; t.after(() => { if (was === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = was; }); process.env.LOCALAPPDATA = s.ws;
  fs.mkdirSync(path.join(s.ws, "mendix-agentic")); fs.writeFileSync(path.join(s.ws, "mendix-agentic", `${b.app}.model-token`), `${model} secret`);
  assert.deepEqual(await s.textIn({ ...b, port: connection }, "Microflows$Microflow", name), { model: "in the model", connection: "over the connection" });
});
test("which app is on a port is asked from that app's own workspace", (t) => {
  const s = ofB(t, { node: (file, args, o) => ({ file, args, ...o }) });
  for (const o of [s.first, s.second]) { const r = s.whichApp(o); assert.match(r.file, /which-app\.mjs$/); assert.deepEqual([r.cwd, r.env.CLAUDE_PROJECT_DIR, r.env.MENDIX_WORKSPACE], [o.ws, o.ws, o.ws], o.app); }
  assert.notEqual(s.first.ws, s.second.ws);
});
test("an app counts as open by its own lock, when a Studio Pro really holds it", (t) => {
  const s = ofB(t), look = processes.look; t.after(() => { processes.look = look; });
  assert.equal(s.heldOpen(s.second), false); lockOf(s.second, process.pid);
  processes.look = () => ({ name: "studiopro.exe", at: Date.now() - 60000 }); assert.equal(s.heldOpen(s.second), true); assert.equal(s.heldOpen(s.third), false); assert.equal(s.isOpen(), false);
  processes.look = () => ({ name: "node.exe", at: Date.now() - 60000 }); lockOf(s.third, process.pid); assert.equal(s.heldOpen(s.third), false);
});
test("closing one of the other apps clears that app's dead lock, not the first's", (t) => {
  const s = ofB(t, { ps: () => ({ status: 0, out: "closed" }) }), a = lockOf(s, 2 ** 30), b = lockOf(s.second, 2 ** 30);
  assert.equal(s.close(s.second.app), "closed"); assert.deepEqual([fs.existsSync(a), fs.existsSync(b)], [true, false]);
});
test("an app that was still starting when its launcher was ended is waited for, then closed; one that never gets there is said", (t) => {
  for (const words of ["close-app: Studio Pro pid 5 was started on x but doesn't hold its lock (still loading, or stopped on a message); not closing it", "NOT closed: Studio Pro pid 5 has no main window to ask (still starting?)"]) {
    let n = 0; const s = ofB(t, { ps: () => (++n > 40 ? { status: 0, out: "closed" } : { status: 1, out: words }) }); assert.equal(s.close(s.second.app), "closed"); assert.equal(n, 41);
    assert.throws(() => ofB(t, { ps: () => ({ status: 1, out: words }) }).close(), /close-app: /);
  }
});
test("a launcher is given longer than it may wait itself, and a port another Studio Pro lost is told, in either opener's words", async (t) => {
  const core = fs.readFileSync(path.join(SUITE, "skills/open-studio-pro/scripts/launch-core.ps1"), "utf8"), lock = +core.match(/LaunchWaitSeconds = (\d+)/)[1], most = +core.match(/AppLockWaitMinutes = (\d+)/)[1];
  let given; const s = ofB(t, { portNow: () => null, ps: (_, __, timeout) => { given = timeout; return { status: 0, out: "mcp: ok\n  MOVED  Studio Pro pid 7184 no longer serves port 7782\nMOVED: pid 9 lost 7001\nOpen. REMOVED" }; } });
  await s.openAsProject(s.second); assert.ok(given > lock + most * 60 + 240, String(given)); assert.deepEqual(s.warnings, ["MOVED  Studio Pro pid 7184 no longer serves port 7782", "MOVED: pid 9 lost 7001"]);
});
test("the Sign In box is declined in the test app and its two copies, and in nothing else", { skip: process.platform !== "win32", timeout: 120000 }, (t) => {
  const go = (dir) => { const r = spawnSync("powershell", ["-NoProfile", "-File", path.join(TOOLS, "prove-version", "decline-sign-in.ps1"), "-Mpr", path.join(home, dir, "Throwaway.mpr"), "-Stop", path.join(home, "stop")], { encoding: "utf8", windowsHide: true, timeout: 60000 }); return /isn't a version's test app/.test(r.stderr); }, home = tmpWs(t);
  for (const d of ["throwaway-11.99.0", "throwaway-11.99.0-b", "throwaway-11.99.0-c"]) assert.equal(go(d), false, d);   // not open, so it ends there
  for (const d of ["throwaway-11.99.0-d", "Titan Time", "throwaway"]) assert.equal(go(d), true, d);
});
test("what a run made for the other apps goes with them: its suite copies, and the model-service tokens written since", (t) => {
  const s = ofB(t, { close() {}, tokenOf: (o) => path.join(tokens, o.app) }), tokens = tmpWs(t), [b, c] = s.others;
  for (const x of COPIES) fs.mkdirSync(path.join(s.ws, x)); fs.writeFileSync(b.config, JSON.stringify({ apps: { [b.app]: {}, [c.app]: {} } })); const at = Date.now() / 1000;
  fs.utimesSync(b.config, at, at); fs.writeFileSync(s.tokenOf(b), "new"); fs.utimesSync(s.tokenOf(b), at + 5, at + 5); fs.writeFileSync(s.tokenOf(c), "old"); fs.utimesSync(s.tokenOf(c), at - 60, at - 60);
  s.dropOthers(); assert.deepEqual([fs.existsSync(s.tokenOf(b)), fs.existsSync(s.tokenOf(c))], [false, true]); for (const x of COPIES) assert.equal(fs.existsSync(path.join(s.ws, x)), false, x);
  fs.mkdirSync(path.join(s.ws, "suite")); s.dropOthers(); assert.equal(fs.existsSync(path.join(s.ws, "suite")), false, "also when no other app was made");
});
test("Studio Pro's Crash Report box is closed unsent before closing, and that is said", (t) => {
  const asked = [], s = ofB(t, { ps(file) { asked.push(path.basename(file)); if (/discard/.test(file)) return { status: 3, out: "closed the Crash Report box, unsent" }; return asked.length < 3 ? { status: 1, out: "NOT closed: Studio Pro pid 5 already shows another window (Crash Report); answer it in Studio Pro first" } : { status: 0, out: "closed: b" }; } });
  assert.equal(s.close(s.second.app), "closed: b (first closed the Crash Report box, unsent)"); assert.deepEqual(asked, ["close-app.ps1", "discard-changes.ps1", "close-app.ps1"]);
  assert.equal(s.warnings.length, 1); assert.match(s.warnings[0], /Crash Report box when throwaway-11\.16\.0-b was closed; closed the Crash Report box, unsent/);
  assert.throws(() => ofB(t, { ps: () => ({ status: 1, out: "NOT closed: Studio Pro pid 5 already shows another window (Something else); answer it in Studio Pro first" }) }).close(), /Something else/);
});
test("two windows left by a commit over an error are answered No, so the run's Studio Pro is closed (SPB-300)", (t) => {
  const asked = [], two = { status: 1, out: "NOT closed: Studio Pro pid 5 already shows another window (Question); answer it in Studio Pro first" };
  const with_ = (box) => ofB(t, { log() {}, ps(file) { const f = path.basename(file); asked.push(f); return f === "discard-changes.ps1" ? { status: 1, out: "NOT answered: 2 windows are open" } : f === "commit-box.ps1" ? { status: 0, out: box } : asked.includes("commit-box.ps1") ? { status: 0, out: "closed: b" } : two; } });
  const s = with_("Question: 'contains errors' [Yes / No]\n  answered No"); assert.match(s.close(s.second.app), /^closed: b \(first Question: .* answered No\)$/); assert.deepEqual(asked, ["close-app.ps1", "discard-changes.ps1", "commit-box.ps1", "close-app.ps1"]);
  asked.length = 0; const n = with_("Something: 'else' [OK]"); assert.throws(() => n.close(n.second.app), /2 windows are open/);
});
test("every write of the result carries the warnings so far, an earlier run's kept", () => {
  const run = {}; assert.deepEqual(withWarnings(run, [], []), {}); assert.deepEqual(withWarnings(run, ["old"], ["a"]).warnings, ["old", "a"]); assert.deepEqual(withWarnings(run, ["old"], ["a", "b"]).warnings, ["old", "a", "b"]);
  assert.match(report({ version: "11.16.0", app: "a", commit: "c", started: "t", parts: {}, warnings: ["a Crash Report box"] }), /\*\*Warning:\*\* a Crash Report box/);
  const src = fs.readFileSync(path.join(TOOLS, "prove-version.mjs"), "utf8"); assert.equal(src.match(/\bsave\(/g).length, 1, "prove-version.mjs writes the result one way"); assert.match(src, /put = \(\) => save\(withWarnings\(run, had, s\.warnings\), file\)/); assert.ok(src.lastIndexOf("put();") > src.lastIndexOf("s.close()"));
});
// The script itself, beside a stand-in for the suite's window functions: no window is looked at. It notes whatever is pressed.
test("the Crash Report box is closed by its window, never by a button of its own, and only a look that finds it gone says so", { skip: process.platform !== "win32", timeout: 120000 }, (t) => {
  const home = tmpWs(t), at = path.join(home, "planning/tools/prove-version"), ui = path.join(home, "plugins/mendix-agentic/skills/autonomous/scripts"), log = path.join(home, "log.txt");
  fs.mkdirSync(at, { recursive: true }); fs.mkdirSync(ui, { recursive: true }); fs.copyFileSync(path.join(TOOLS, "prove-version/discard-changes.ps1"), path.join(at, "discard-changes.ps1"));
  const go = (stays, ends) => {
    fs.writeFileSync(log, ""); fs.writeFileSync(path.join(ui, "ui.ps1"), `Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$script:shown = $true; $script:p = [pscustomobject]@{ Id = 5; HasExited = $false }
function Note($t) { Add-Content -LiteralPath '${log}' -Value $t }
function Start-Sleep { }
function Exit-UiInputLock { }
function Get-MprStudioPro($m) { $script:p }
$pattern = [pscustomobject]@{}; $pattern | Add-Member ScriptMethod Close { Note 'window closed'; $script:shown = ${stays ? "$true" : "$false"}; $script:p.HasExited = ${ends ? "$true" : "$false"} }
$pattern | Add-Member ScriptMethod Invoke { Note 'a button pressed'; $script:shown = $false }
$box = [pscustomobject]@{ Name = 'Crash Report' }; $box | Add-Member ScriptMethod GetCurrentPattern { param($k) $pattern }
function Get-Dialogs($p) { if ($p.HasExited) { throw 'gone' }; if ($script:shown) { $box } }
function Read-Uia($e, $n) { $e.$n }
function Get-Message($d) { 'Send a report?' }
function Find-In($d, $n, $k) { [pscustomobject]@{ Name = $n } }
function Find-Button($d, $n) { [pscustomobject]@{ Name = $n } }
function Press($b, $w) { Note "pressed $($b.Name)"; $script:shown = $false }
function Invoke-Uia($b, $w) { Note "pressed $($b.Name)"; $script:shown = $false }
`);
    const r = spawnSync("powershell", ["-NoProfile", "-File", path.join(at, "discard-changes.ps1"), "-Mpr", "C:\\x\\throwaway-11.99.0-b\\Throwaway.mpr"], { encoding: "utf8", windowsHide: true, timeout: 60000 });
    return { status: r.status, out: `${r.stdout}${r.stderr}`.trim(), did: fs.readFileSync(log, "utf8").trim() };
  };
  const gone = { status: 3, out: "closed the Crash Report box, unsent", did: "window closed" };
  assert.deepEqual(go(false, false), gone); assert.deepEqual(go(false, true), gone, "Studio Pro ended with it");
  const still = go(true, false); assert.equal(still.status, 1); assert.match(still.out, /^NOT answered: the Crash Report box was asked to close and still shows/); assert.doesNotMatch(still.out, /unsent/); assert.equal(still.did, "window closed");
});
