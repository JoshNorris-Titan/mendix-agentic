// prove-version.mjs without a Studio Pro: what counts as working, what a resume goes back to, and what it refuses.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { EXPLAINED, explain, noticed, NotPossible, NotRun, count, report, runPart, settled, suggestRow } from "./prove-version/core.mjs";
import { clearGitLocks, gitLocks, holders, refusal, Session } from "./prove-version/session.mjs";
import { Writer } from "./prove-version/writer.mjs";
import { writes } from "./prove-version/parts/everyday.mjs";
import { design, session } from "./prove-version/parts/rare.mjs";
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
test("a read that timed out fails too, and isn't called a change", async () => {
  await assert.rejects(app({ answer: timeout }).call("pg_read_page", {}), (e) => /Request timed out/.test(e.message) && !/landed/.test(e.message));
});
const layout = (widgets, said = "SUCCESS") => one(design, "layout", app({ answer: () => said, model: { list: async () => [{ $ID: "1", $QualifiedName: "MyFirstModule.ZZ_PV_Layout" }], get: async () => ({ $ID: "1", content: { widgets } }) } })).then((r) => r.checks.layout.result);
test("a layout passes only with exactly one placeholder Main, and a refused type isn't a fail", async () => {
  const Main = { $Type: "Pages$Placeholder", name: "Main" };
  assert.equal(await layout([Main]), "pass"); assert.equal(await layout([]), "fail"); assert.equal(await layout([Main, Main]), "fail"); assert.equal(await layout([{ ...Main, name: "Other" }]), "fail");
  assert.equal(await layout([], "ERROR: 'x': Document type 'Pages$Layout' cannot be created."), "not possible"); assert.equal(await layout([], "ERROR: 'x': Validation errors in form {path: message}: {}"), "fail");
});
