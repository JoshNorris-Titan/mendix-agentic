// the one launcher Josh runs himself (skills/open-studio-pro), and the checkout check's branch and
// unsaved-edits warnings. Pure parts only: nothing here opens Studio Pro or touches its settings.
// Run with: node --test plugins/mendix-agentic/test/open-studio-pro.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const LAUNCH = path.join(ROOT, "skills", "open-studio-pro", "scripts", "launch.mjs");
const CHECKOUT = path.join(ROOT, "skills", "studio-pro-authoring", "scripts", "lib", "checkout.mjs");
const load = (f) => import(pathToFileURL(f).href);
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

// A workspace with a checkout "main" holding an .mpr whose _MetaData says which Studio Pro saved it.
async function workspace(project = {}, { savedBy = "11.12.6", branch = "main" } = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-osp-"));
  const app = path.join(ws, "main");
  fs.mkdirSync(app);
  git(app, "init", "-q", "-b", branch);
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path.join(app, "Demo.mpr"));
  db.exec("create table _MetaData (_FormatVersion integer, _ProductVersion text, _BuildVersion text, _SchemaHash text)");
  db.prepare("insert into _MetaData values (2, ?, ?, 'x')").run(savedBy, savedBy);
  db.close();
  git(app, "-c", "user.email=t@example.com", "-c", "user.name=Test", "commit", "-q", "--allow-empty", "-m", "one");
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", studioProVersion: "11.12.6", mcpPort: 7796, ...project }));
  return { ws, app, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}
// facts the machine would give, fixed so the plan doesn't depend on this computer
// knownMprs: [] keeps the machine's own Studio Pro settings out (on a side-by-side version, such as 11.12.6 from SPB-093,
// plan() would otherwise read them and warn about a real workspace sharing the test's port)
const calm = { portHolder: null, freeRamGB: 8, installed: true, knownMprs: [] };

test("versions compare by number, part by part", async () => {
  const { compareVersions } = await load(CHECKOUT);
  assert.equal(compareVersions("11.12.6", "11.12.6"), 0);
  assert.ok(compareVersions("11.12.2", "11.12.6") < 0);
  assert.ok(compareVersions("11.12.10", "11.12.9") > 0);
  assert.ok(compareVersions("11.9", "11.15") < 0);
  assert.equal(compareVersions("11.15", "11.15.0"), 0);
  assert.ok(compareVersions("10.24.13", "11.12.6") < 0);
});

test("a model saved by another Studio Pro version is refused, in either direction", async () => {
  const { versionProblem } = await load(LAUNCH);
  assert.equal(versionProblem("11.12.6", "11.12.6"), null);
  assert.equal(versionProblem(null, "11.12.6"), null, "unreadable: no refusal (the plan warns instead)");
  assert.match(versionProblem("11.12.2", "11.12.6"), /would upgrade the model/);
  assert.match(versionProblem("11.15.0", "11.12.6"), /can't open a model saved by a newer version/);
});

test("the branch warning: only on another branch, and a detached checkout counts", async () => {
  const { branchWarning } = await load(CHECKOUT);
  assert.equal(branchWarning("main", "main"), null);
  assert.equal(branchWarning(null, "main"), null);
  assert.equal(branchWarning("main", null), null);
  assert.match(branchWarning("develop", "main"), /on branch develop, not main/);
  for (const b of ["TT-671", "ticket/TT-671", "feature/ABC-12-fix"]) assert.equal(branchWarning(b, "main"), null, b);
  assert.match(branchWarning("HEAD", "main"), /no branch \(detached\)/);
});

test("the machine checks: a listening port and too little free memory each refuse", async () => {
  const { machineProblems } = await load(LAUNCH);
  assert.deepEqual(machineProblems({ port: 7796, portHolder: null, freeRamGB: 4, minFreeRamGB: 1.5 }), []);
  const port = machineProblems({ port: 7796, portHolder: 4, freeRamGB: 4, minFreeRamGB: 1.5 });
  assert.equal(port.length, 1);
  assert.match(port[0], /port 7796 is already listening \(pid 4, Windows' HTTP listener/);
  const ram = machineProblems({ port: 7796, portHolder: null, freeRamGB: 1.2, minFreeRamGB: 1.5 });
  assert.equal(ram.length, 1);
  assert.match(ram[0], /only 1\.2 GB of memory is free and a launch needs 1\.5 GB/);
  assert.equal(machineProblems({ port: 7796, portHolder: 9123, freeRamGB: 0.5, minFreeRamGB: 1.5 }).length, 2);
  assert.deepEqual(machineProblems({ port: 7796, portHolder: null, freeRamGB: 1.5, minFreeRamGB: 1.5 }), [], "exactly the floor is enough");
});

test("the launch settings need no autonomous block, and Josh's launch adds no arguments, not a run's", async () => {
  const { launchSettings } = await load(LAUNCH);
  const { readSettings } = await load(path.join(ROOT, "lib", "settings.mjs"));
  const w = await workspace({ launch: { args: ["--my-flag"] }, autonomous: { app: "demo", studioProArgs: ["--enable-automation-mode"] } });
  try {
    const s = readSettings(w.ws);
    const mine = launchSettings(s);
    assert.deepEqual(mine.problems, []);
    assert.deepEqual(mine.settings.args, [], "a retired launch.args is ignored");
    assert.equal(launchSettings(s, { handsOff: true }).settings.args[0], "--enable-automation-mode");
    assert.equal(mine.settings.studioPro, "C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe");
    assert.equal(mine.settings.mpr, path.join(w.ws, "main", "Demo.mpr"));
  } finally { w.done(); }
  const bare = await workspace({});
  try {
    const { settings, problems } = launchSettings(readSettings(bare.ws));
    assert.deepEqual(problems, []);
    assert.deepEqual(settings.args, []);
    assert.equal(settings.minFreeRamGB, 1.5);
    assert.equal(settings.branch, "main");
  } finally { bare.done(); }
});

test("Josh's launch turns on the model service, and only that, for a project set up for it (SPB-057)", async () => {
  const { launchSettings, plan } = await load(LAUNCH);
  const { readSettings } = await load(path.join(ROOT, "lib", "settings.mjs"));
  const w = await workspace({ autonomous: { app: "demo", modelPort: 8796 } });
  try {
    const s = readSettings(w.ws);
    const mine = launchSettings(s).settings;
    assert.equal(mine.modelApp, "demo");
    assert.equal(mine.modelPort, 8796);
    assert.deepEqual(mine.args, [], "no automation mode on Josh's launch");
    // a hands-off run's launch (open-app.ps1) starts the service itself
    const run = launchSettings(s, { handsOff: true }).settings;
    assert.equal(run.modelPort, null);
    // a taken model port only warns
    const taken = await plan(w.ws, { facts: { ...calm, savedBy: "11.12.6", actualBranch: "main", modelPortHolder: 4 } });
    assert.deepEqual(taken.refuse, []);
    assert.ok(taken.warn.some((x) => /model service's port 8796 is already listening \(pid 4\)/.test(x)), taken.warn.join("\n"));
    const free = await plan(w.ws, { facts: { ...calm, savedBy: "11.12.6", actualBranch: "main", modelPortHolder: null } });
    assert.ok(!free.warn.some((x) => /model service/.test(x)));
  } finally { w.done(); }
  // no model port, or no app to name the token after: no service
  for (const autonomous of [{ app: "demo" }, { modelPort: 8796 }]) {
    const n = await workspace({ autonomous });
    try {
      const st = launchSettings(readSettings(n.ws)).settings;
      assert.equal(st.modelPort, null, JSON.stringify(autonomous));
      assert.equal(st.modelApp, null);
    } finally { n.done(); }
  }
  const bare = await workspace({});
  try { assert.equal(launchSettings(readSettings(bare.ws)).settings.modelPort, null); } finally { bare.done(); }
  // not a port number: no service, and a warning
  const str = await workspace({ autonomous: { app: "demo", modelPort: "8796" } });
  try {
    assert.equal(launchSettings(readSettings(str.ws)).settings.modelPort, null);
    const p = await plan(str.ws, { facts: { ...calm, savedBy: "11.12.6", actualBranch: "main" } });
    assert.ok(p.warn.some((x) => /modelPort is "8796", not a port number/.test(x)), p.warn.join("\n"));
  } finally { str.done(); }
  // the same port as MCP: no service, and a warning
  const same = await workspace({ autonomous: { app: "demo", modelPort: 7796 } });
  try {
    assert.equal(launchSettings(readSettings(same.ws)).settings.modelPort, null);
    const p = await plan(same.ws, { facts: { ...calm, savedBy: "11.12.6", actualBranch: "main" } });
    assert.ok(p.warn.some((x) => /modelPort is 7796, the same as mcpPort/.test(x)), p.warn.join("\n"));
  } finally { same.done(); }
});

test("the launchers share one model-service step (launch-core.ps1 Get-ModelServiceArgs)", () => {
  const core = fs.readFileSync(path.join(ROOT, "skills", "open-studio-pro", "scripts", "launch-core.ps1"), "utf8");
  const mine = fs.readFileSync(path.join(ROOT, "skills", "open-studio-pro", "scripts", "open-studio-pro.ps1"), "utf8");
  const run = fs.readFileSync(path.join(ROOT, "skills", "autonomous", "scripts", "open-app.ps1"), "utf8");
  assert.match(core, /function Get-ModelServiceArgs/);
  assert.match(core, /icacls \$tokenFile \/inheritance:r/);
  assert.match(mine, /Get-ModelServiceArgs \$p\.modelApp \$p\.modelPort/);
  assert.match(run, /Get-ModelServiceArgs \$App \$a\.modelPort/);
  for (const f of [mine, run]) assert.doesNotMatch(f, /web-server-access-token=\$token/, "the token step lives only in launch-core.ps1");
});

test("the plan: a clean workspace has nothing to refuse; the wrong version and branch are caught", async () => {
  const { plan, readSavedBy } = await load(LAUNCH);
  const ok = await workspace({});
  try {
    assert.deepEqual(await readSavedBy(path.join(ok.app, "Demo.mpr")), { savedBy: "11.12.6", cause: null });
    // no Studio Pro in Mendix's default folder: refused
    let r = await plan(ok.ws, { facts: { ...calm, installed: false } });
    assert.equal(r.refuse.length, 1);
    assert.match(r.refuse[0], /isn't installed at C:\/Program Files\/Mendix\/11\.12\.6\/modeler\/studiopro\.exe$/);
    // a Studio Pro there: nothing to refuse
    r = await plan(ok.ws, { facts: { ...calm, installed: true } });
    assert.deepEqual(r.refuse, []);
    assert.deepEqual(r.warn, []);
    assert.equal(r.savedBy, "11.12.6");
    assert.equal(r.actualBranch, "main");
    // the machine's facts reach the plan
    r = await plan(ok.ws, { facts: { portHolder: 4, freeRamGB: 0.4, installed: true } });
    assert.equal(r.refuse.length, 2);
  } finally { ok.done(); }
  const off = await workspace({ branch: "main" }, { savedBy: "11.12.2", branch: "release" });
  try {
    const r = await plan(off.ws, { facts: calm });
    assert.ok(r.refuse.some((x) => /last saved by Studio Pro 11\.12\.2/.test(x)));
    assert.ok(r.warn.some((x) => /on branch release, not main/.test(x)));
  } finally { off.done(); }
  const none = await workspace({ mcpPort: undefined, studioProVersion: undefined });
  try {
    const r = await plan(none.ws, { facts: calm });
    assert.ok(r.refuse.some((x) => /no "studioProVersion"/.test(x)));
    assert.ok(r.refuse.some((x) => /no "mcpPort"/.test(x)));
  } finally { none.done(); }
});

test("on a Node whose node:sqlite needs --experimental-sqlite, the version is read with the flag, and a Node without it is named", async () => {
  const { plan, readSavedBy, readSavedByInChild } = await load(LAUNCH);
  const noSqlite = () => Promise.reject(Object.assign(new Error("No such built-in module: node:sqlite"), { code: "ERR_UNKNOWN_BUILTIN_MODULE" }));
  const w = await workspace({}, { savedBy: "11.12.2" });
  try {
    const mpr = path.join(w.app, "Demo.mpr");
    // the retry, in a real child Node with the flag
    assert.deepEqual(readSavedByInChild(mpr), { savedBy: "11.12.2", cause: null });
    assert.deepEqual(await readSavedBy(mpr, { importSqlite: noSqlite }), { savedBy: "11.12.2", cause: null });
    // so the refusal of a model saved by another version holds when the import fails (it was a warning)
    let r = await plan(w.ws, { facts: { ...calm, readSavedBy: { importSqlite: noSqlite } } });
    assert.ok(r.refuse.some((x) => /last saved by Studio Pro 11\.12\.2/.test(x)), JSON.stringify(r));
    // a Node with no node:sqlite even with the flag (before 22.5: exit 9, the flag unknown): the warning names Node
    const old = (mpr2) => readSavedByInChild(mpr2, () => ({ status: 9, stdout: "", stderr: "node: bad option: --experimental-sqlite" }));
    r = await plan(w.ws, { facts: { ...calm, readSavedBy: { importSqlite: noSqlite, child: old } } });
    assert.equal(r.savedBy, null);
    const warning = r.warn.find((x) => /version check was skipped/.test(x));
    assert.match(warning, /this Node \(v\d+\.\d+\.\d+\) has no node:sqlite.*needs Node 22\.5 or later/);
    // a file that isn't a database: the cause is the file, not Node
    const junk = path.join(w.ws, "junk.mpr");
    fs.writeFileSync(junk, "not a database at all, just text that is long enough to have a header".repeat(4));
    const bad = await readSavedBy(junk);
    assert.equal(bad.savedBy, null);
    assert.match(bad.cause, /couldn't be read/);
    assert.match(readSavedByInChild(junk).cause, /couldn't be read/);
  } finally { w.done(); }
});

test("a child that can't start, times out, is killed or fails otherwise is named as that, not as an old Node", async () => {
  const { readSavedByInChild } = await load(LAUNCH);
  const child = (r) => readSavedByInChild("x.mpr", () => ({ stdout: "", stderr: "", ...r })).cause;
  const notNode = (cause) => assert.doesNotMatch(cause, /no node:sqlite/, cause);
  let c = child({ status: null, signal: null, error: Object.assign(new Error("spawnSync node EPERM"), { code: "EPERM" }) });
  assert.match(c, /couldn't be started \(EPERM\)/); notNode(c);
  c = child({ status: null, signal: null, error: Object.assign(new Error("spawnSync node ENOENT"), { code: "ENOENT" }) });
  assert.match(c, /couldn't be started \(ENOENT\)/); notNode(c);
  c = child({ status: null, signal: "SIGTERM", error: Object.assign(new Error("spawnSync node ETIMEDOUT"), { code: "ETIMEDOUT" }) });
  assert.match(c, /didn't finish within 15 s/); notNode(c);
  c = child({ status: null, signal: "SIGKILL" });
  assert.match(c, /was ended by SIGKILL/); notNode(c);
  c = child({ status: null, signal: null });
  assert.match(c, /couldn't be started \(no exit code\)/); notNode(c);
  c = child({ status: 1, stderr: "something odd\nmore" });
  assert.match(c, /failed with exit code 1 \(something odd\)/); notNode(c);
  assert.match(child({ status: 3 }), /no node:sqlite/);
  assert.match(child({ status: 9 }), /no node:sqlite/);
});

test("the read never writes, on any Node: a missing .mpr is not created, and an existing one is unchanged", async () => {
  const { readSavedBy, readSavedByInChild } = await load(LAUNCH);
  const w = await workspace({});
  try {
    const missing = path.join(w.ws, "gone.mpr");
    assert.match((await readSavedBy(missing)).cause, /couldn't be read \(no such file/);
    assert.match(readSavedByInChild(missing).cause, /couldn't be read \(no such file/);
    assert.equal(fs.existsSync(missing), false);
    const mpr = path.join(w.app, "Demo.mpr");
    const before = fs.readFileSync(mpr);
    assert.equal((await readSavedBy(mpr)).savedBy, "11.12.6");
    assert.equal(readSavedByInChild(mpr).savedBy, "11.12.6");
    assert.ok(fs.readFileSync(mpr).equals(before));
    assert.deepEqual(fs.readdirSync(w.app).filter((f) => /^Demo\.mpr-/.test(f)), [], "no journal or WAL files left");
  } finally { w.done(); }
});

test("the launcher's command line: settings without an autonomous block print a plan, not a refusal to read them", async () => {
  const w = await workspace({});
  try {
    const r = spawnSync("node", ["--no-warnings", LAUNCH, "--workspace", w.ws], { encoding: "utf8" });
    const out = JSON.parse(r.stdout);
    assert.equal(out.error, undefined);
    assert.equal(out.port, 7796);
    assert.doesNotMatch(r.stdout + r.stderr, /autonomous mode/);
  } finally { w.done(); }
});

test("checkout check: the branch it should be on comes from the workspace, and unsaved edits are named on older versions", async () => {
  const { checkoutCurrent, describe, unsavedEditsNote } = await load(CHECKOUT);
  const w = await workspace({ branch: "main" }, { branch: "feature" });
  try {
    const r = checkoutCurrent(w.app);
    assert.equal(r.expected, "main");
    assert.equal(r.wrongBranch, true);
    assert.match(describe(r), /WARN {2}the checkout is on branch feature, not main/);
    assert.equal(checkoutCurrent(w.app, { branch: "feature" }).wrongBranch, false);
  } finally { w.done(); }
  assert.match(unsavedEditsNote("11.12.2"), /live there but unsaved/);
  assert.match(unsavedEditsNote("11.12.99"), /isn't proven to save edits/);
  assert.equal(unsavedEditsNote("11.12.6"), null);
  assert.equal(unsavedEditsNote("11.15.0"), null);
  assert.equal(unsavedEditsNote(null), null);
});

// SPB-227: the wait for the app's .mpr.lock is the project's launch.lockWaitMinutes (whole minutes, 1 to 15), default 10;
// both launchers hand it to Start-AppInStudioPro and say how long the lock took
test("the launch settings carry launch.lockWaitMinutes, default 10, a wrong one warned about and 10 used; both launchers pass it on", async () => {
  const { launchSettings } = await load(LAUNCH);
  const { readSettings } = await load(path.join(ROOT, "lib", "settings.mjs"));
  for (const [given, want, warned] of [[undefined, 10, false], [12, 12, false], [15, 15, false], [1, 1, false], [16, 10, true], [0, 10, true], [2.5, 10, true], ["12", 10, true]]) {
    const w = await workspace(given === undefined ? {} : { launch: { lockWaitMinutes: given } });
    try {
      const s = readSettings(w.ws);
      assert.equal(launchSettings(s).settings.lockWaitMinutes, want, `given ${JSON.stringify(given)}`);
      assert.equal(launchSettings(s, { handsOff: true }).settings.lockWaitMinutes, want);
      assert.equal(s.problems.some((p) => /launch\.lockWaitMinutes .* must be a whole number of minutes from 1 to 15; using the default/.test(p)), warned, s.problems.join("; "));
    } finally { w.done(); }
  }
  const osp = fs.readFileSync(path.join(ROOT, "skills", "open-studio-pro", "scripts", "open-studio-pro.ps1"), "utf8");
  assert.match(osp, /\$owner = Start-AppInStudioPro \$p\.studioPro \$launchArgs \$p\.mpr \$name \$p\.lockWaitMinutes\r?\n/);
  assert.match(osp, /"lock: \$name is held by studiopro pid \$\(\$owner\.Id\) \(\$\(\$owner\.LockSeconds\) s after the launch\)"/);
  assert.match(osp, /would wait up to \$\(\$p\.lockWaitMinutes\) min after the launch/);
  const run = fs.readFileSync(path.join(ROOT, "skills", "autonomous", "scripts", "open-app.ps1"), "utf8");
  assert.match(run, /\$owner = Start-AppInStudioPro \$cfg\.studioPro \(@\(\$a\.args\) \+ \$extra\) \$a\.mpr \$App \$p\.lockWaitMinutes\r?\n/);
  assert.match(run, /\(\$\(\$owner\.LockSeconds\) s after the launch\)/);
});
