// The pre-commit check on projects that aren't the starter: the settings that turn unit tests and new
// end-to-end specs off and name the test folder, the change set read from the saved model on disk (Studio Pro
// 11.12 has no changes.json), and the checks that stop a commit (lint on what the change brought, the
// project's own checks). Every test builds a throwaway MPR v2 checkout under the OS temp folder: BSON units
// in mprcontents/ and an .mpr holding only the Unit table. Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "pre-commit-check", "scripts");
const S = await import(pathToFileURL(path.join(PLUGIN, "lib", "settings.mjs")).href);
const { changeSet, touches, report, mprOnlyChanges } = await import(pathToFileURL(path.join(SCRIPTS, "change-set.mjs")).href);
process.removeAllListeners("warning"); // node:sqlite is experimental on Node 22
const { DatabaseSync } = await import("node:sqlite");

const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();

// ---- a minimal BSON writer: what Mendix units use (strings, int32, booleans, null, documents, arrays, Guids) ----
const GUID = Symbol("guid");
const guid = (s) => ({ [GUID]: s });
function guidBytes(s) {
  const h = s.replace(/-/g, "");
  const b = Buffer.from(h, "hex");
  return Buffer.concat([Buffer.from(b.subarray(0, 4)).reverse(), Buffer.from(b.subarray(4, 6)).reverse(), Buffer.from(b.subarray(6, 8)).reverse(), b.subarray(8)]);
}
function bson(obj, isArray = false) {
  const parts = [];
  const entries = isArray ? obj.map((v, i) => [String(i), v]) : Object.entries(obj);
  for (const [k, v] of entries) {
    const key = Buffer.from(`${k}\0`, "utf8");
    if (v && v[GUID]) { const b = guidBytes(v[GUID]); const len = Buffer.alloc(4); len.writeInt32LE(16); parts.push(Buffer.from([5]), key, len, Buffer.from([4]), b); }
    else if (typeof v === "string") { const s = Buffer.from(`${v}\0`, "utf8"); const len = Buffer.alloc(4); len.writeInt32LE(s.length); parts.push(Buffer.from([2]), key, len, s); }
    else if (typeof v === "number") { const n = Buffer.alloc(4); n.writeInt32LE(v); parts.push(Buffer.from([16]), key, n); }
    else if (typeof v === "boolean") parts.push(Buffer.from([8]), key, Buffer.from([v ? 1 : 0]));
    else if (v === null) parts.push(Buffer.from([10]), key);
    else if (Array.isArray(v)) parts.push(Buffer.from([4]), key, bson(v, true));
    else parts.push(Buffer.from([3]), key, bson(v));
  }
  const body = Buffer.concat(parts);
  const len = Buffer.alloc(4); len.writeInt32LE(body.length + 5);
  return Buffer.concat([len, body, Buffer.from([0])]);
}

const ID = {
  project: "00000000-0000-0000-0000-000000000001", module: "10000000-0000-0000-0000-000000000001",
  folder: "20000000-0000-0000-0000-000000000001", subA: "30000000-0000-0000-0000-000000000001",
  subB: "30000000-0000-0000-0000-000000000002", page: "40000000-0000-0000-0000-000000000001",
  dm: "50000000-0000-0000-0000-000000000001",
};
const unitFile = (dir, id) => path.join(dir, "mprcontents", id.slice(0, 2), id.slice(2, 4), `${id}.mxunit`);
function writeUnit(dir, id, body) {
  const f = unitFile(dir, id);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, bson({ $ID: guid(id), ...body }));
}
function writeMpr(dir, rows) {
  const f = path.join(dir, "App.mpr");
  fs.rmSync(f, { force: true });
  const db = new DatabaseSync(f);
  db.exec("CREATE TABLE Unit (UnitID BLOB, ContainerID BLOB)");
  const ins = db.prepare("INSERT INTO Unit (UnitID, ContainerID) VALUES (?, ?)");
  for (const [id, container] of rows) ins.run(guidBytes(id), container ? guidBytes(container) : null);
  db.close();
}

// A workspace with an app checkout at main/: committed once, then changed (saved, uncommitted) the way a ticket would.
function app(settings = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-precommit-"));
  const dir = path.join(ws, "main");
  fs.mkdirSync(dir);
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "t@example.com");
  git(dir, "config", "user.name", "Test");
  fs.writeFileSync(path.join(dir, ".gitignore"), "/.mxcli/\n");
  writeUnit(dir, ID.module, { $Type: "Projects$ModuleImpl", Name: "Main" });
  writeUnit(dir, ID.folder, { $Type: "Projects$Folder", Name: "Flows" });
  writeUnit(dir, ID.subA, { $Type: "Microflows$Microflow", Name: "SUB_A", Steps: 1 });
  writeUnit(dir, ID.page, { $Type: "Forms$Page", Name: "Old_Page" });
  writeUnit(dir, ID.dm, { $Type: "DomainModels$DomainModel", Name: "", Entities: [3, { Name: "Order", Size: 1 }, { Name: "Line", Size: 1 }], Associations: [3] });
  writeMpr(dir, [[ID.module, ID.project], [ID.folder, ID.module], [ID.subA, ID.folder], [ID.page, ID.module], [ID.dm, ID.module]]);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");
  // the change: SUB_A renamed and edited, SUB_B added, the page deleted, the domain model's entities changed, a Java file
  writeUnit(dir, ID.subA, { $Type: "Microflows$Microflow", Name: "SUB_A2", Steps: 2 });
  writeUnit(dir, ID.subB, { $Type: "Microflows$Microflow", Name: "SUB_B" });
  fs.rmSync(unitFile(dir, ID.page));
  writeUnit(dir, ID.dm, { $Type: "DomainModels$DomainModel", Name: "", Entities: [3, { Name: "Order", Size: 2 }, { Name: "Item", Size: 1 }], Associations: [3] });
  writeMpr(dir, [[ID.module, ID.project], [ID.folder, ID.module], [ID.subA, ID.folder], [ID.subB, ID.folder], [ID.dm, ID.module]]);
  fs.mkdirSync(path.join(dir, "javasource"), { recursive: true });
  fs.writeFileSync(path.join(dir, "javasource", "Thing.java"), "class Thing {}\n");
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ checkout: "main", mpr: "App.mpr", ...settings }, null, 2));
  return { ws, dir, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

// ---- settings ----

test("settings: unit tests on, no test folder, new end-to-end specs allowed and no project checks by default", () => {
  const s = S.normalize({}, null);
  assert.equal(s.tests.unit, true);
  assert.equal(s.tests.unitFolder, null);
  assert.equal(s.tests.newEndToEnd, true);
  assert.deepEqual(s.preCommit.checks, []);
  assert.equal(S.unitTestFolder(s), null);
  assert.deepEqual(S.sessionNotes(s), []);
});

test("settings: the test folder comes from tests.unitFolder, else the starter's layout for a starter-style project", () => {
  assert.deepEqual(S.unitTestFolder(S.normalize({ tests: { unitFolder: "Tests/990. Unit/Sales" } }, null)),
    { module: "Tests", folder: "990. Unit/Sales", from: "tests.unitFolder" });
  assert.deepEqual(S.unitTestFolder(S.normalize({ conventions: "starter" }, null)),
    { module: "Core", folder: "995. Unit Tests", from: "the starter's layout" });
  assert.equal(S.unitTestFolder(S.normalize({ conventions: "starter", tests: { unit: false } }, null)), null, "no tests, no folder");
  const bad = S.normalize({ tests: { unitFolder: "Core" } }, null);
  assert.equal(bad.tests.unitFolder, null);
  assert.match(bad.problems.join(), /tests\.unitFolder .* must be "<Module>\/<folder path>"/);
});

test("settings: tests.unit and tests.newEndToEnd false each put one plain line in the session's notes", () => {
  const notes = S.sessionNotes(S.normalize({ tests: { unit: false, newEndToEnd: false } }, null));
  assert.equal(notes.length, 2);
  assert.match(notes[0], /no unit tests \(tests\.unit: false\).*clicks/);
  assert.match(notes[1], /no new end-to-end specs \(tests\.newEndToEnd: false\)/);
});

test("settings: preCommit.checks needs a name and a command for each check", () => {
  const ok = S.normalize({ preCommit: { checks: [{ name: "E2E", run: "npm test", cwd: "tests" }] } }, null);
  assert.deepEqual(ok.problems, []);
  for (const checks of [[{ run: "x" }], [{ name: "x" }], [{ name: "x", run: "y", cwd: "" }], "npm test"]) {
    const s = S.normalize({ preCommit: { checks } }, null);
    assert.deepEqual(s.preCommit.checks, [], JSON.stringify(checks));
    assert.match(s.problems.join(), /preCommit\.checks/);
  }
});

// ---- the change set from disk ----

test("change set: every model document changed since the commit, by name, module and folder, and the other files", async (t) => {
  const { dir, done } = app();
  t.after(done);
  const cs = await changeSet({ checkoutDir: dir });
  const line = (u) => `${u.status} ${u.kind} ${u.module}/${u.folder}/${u.name}`;
  assert.deepEqual(cs.units.map(line), [
    "ADDED Microflow Main/Flows/SUB_B",
    "MODIFIED Domain model Main//",
    "MODIFIED Microflow Main/Flows/SUB_A2",
    "DELETED Page Main//Old_Page",
  ]);
  assert.deepEqual(cs.units.find((u) => u.name === "SUB_A2").details, ["renamed from SUB_A"]);
  assert.deepEqual(cs.units.find((u) => u.kind === "Domain model").details.sort(),
    ["entity added Main.Item", "entity changed Main.Order", "entity removed Main.Line"]);
  assert.deepEqual(cs.files, [{ status: "ADDED", path: "javasource/Thing.java" }]);
  assert.deepEqual(cs.touched, ["Main.DomainModel", "Main.Item", "Main.Line", "Main.Old_Page", "Main.Order", "Main.SUB_A2", "Main.SUB_B"]);
});

test("change set: nothing changed is an empty list, not an error; a non-MPR v2 folder is refused", async (t) => {
  const { dir, done } = app();
  t.after(done);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "the change");
  const cs = await changeSet({ checkoutDir: dir });
  assert.deepEqual([cs.units.length, cs.files.length], [0, 0]);
  const since = await changeSet({ checkoutDir: dir, base: "HEAD~1" });
  assert.equal(since.units.length, 4, "--base measures from an earlier commit");
  const r = spawnSync("node", [path.join(SCRIPTS, "change-set.mjs"), "--checkout", path.dirname(dir)], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stdout, /CANNOT READ .* not an MPR v2 checkout/);
});

// SPB-309: a document's folder and module are in the .mpr only, so moving one changes no unit file
test("change set: what only the .mpr says is named: a document moved, by itself or with an edit; a save that changed nothing in it isn't a change", async (t) => {
  const { dir, done } = app(); t.after(done);
  git(dir, "add", "-A"); git(dir, "commit", "-q", "-m", "the change");
  const tree = () => { git(dir, "add", "-A"); return git(dir, "write-tree"); }, was = tree(), rows = [[ID.module, ID.project], [ID.folder, ID.module], [ID.subA, ID.folder], [ID.subB, ID.folder], [ID.dm, ID.module]];
  const only = (before, changed) => mprOnlyChanges({ checkoutDir: dir, mpr: "App.mpr", before, after: tree(), changed });
  // the transaction number alone, as any save writes it
  writeMpr(dir, rows); const db = new DatabaseSync(path.join(dir, "App.mpr")); db.exec("CREATE TABLE _Transaction (LastTransactionID TEXT)"); db.exec("INSERT INTO _Transaction VALUES ('x')"); db.close();
  let cs = await changeSet({ checkoutDir: dir }); assert.deepEqual([cs.units, cs.files], [[], []]); assert.match(report(cs), /MPR +App\.mpr changed, but no document, folder or version in it did/); assert.deepEqual(await only(was), []);
  // SUB_B moved out of its folder, SUB_A2 moved and edited
  writeMpr(dir, rows.map(([id, c]) => [id, id === ID.subA || id === ID.subB ? ID.module : c])); writeUnit(dir, ID.subA, { $Type: "Microflows$Microflow", Name: "SUB_A2", Steps: 3 });
  assert.deepEqual(await only(was, ["App.mpr", `mprcontents/30/00/${ID.subA}.mxunit`]), ["Microflow SUB_B (moved to another folder or module)"]);
  cs = await changeSet({ checkoutDir: dir }); assert.deepEqual(cs.units.map((u) => [u.status, u.name, u.folder, u.details.join()]), [["MODIFIED", "SUB_A2", "", "moved from Main / Flows"], ["MODIFIED", "SUB_B", "", "moved from Main / Flows"]]);
  assert.deepEqual(cs.touched, ["Main.SUB_A2", "Main.SUB_B"]); assert.match(report(cs), /MODIFIED +Microflow +Main \/ SUB_B\n +moved from Main \/ Flows/); assert.doesNotMatch(report(cs), /^MPR/m);
  // an .mpr that can't be read is said, never passed over
  fs.writeFileSync(path.join(dir, "App.mpr"), "damaged"); cs = await changeSet({ checkoutDir: dir }); assert.match(report(cs), /MPR .*couldn't be read/); assert.match((await only(was)).join(), /couldn't be read/);
});

test("touches: a lint finding's element belongs to the change when it names a touched document or entity", () => {
  const t = ["Main.SUB_B", "Main.Order", "ProjectSecurity"];
  assert.ok(touches(t, "Main.SUB_B"));
  assert.ok(touches(t, "Main.Main.Order"), "mxcli writes some elements as Module.Module.Name");
  assert.ok(touches(t, "Main.Order.Status"), "an attribute of a touched entity");
  assert.ok(touches(t, "ProjectSecurity"));
  assert.ok(!touches(t, "Core.SUB_B"), "another module's document of the same name");
  assert.ok(!touches(t, "Main.Customer.Order"), "an attribute named Order on an untouched entity");
  assert.ok(!touches(t, "Main.SUB_Bee"));
  assert.ok(!touches(t, ""));
});

// ---- the checks that stop a commit ----

const checks = (ws, ...args) => spawnSync("node", [path.join(SCRIPTS, "project-checks.mjs"), "--workspace", ws, ...args], { encoding: "utf8" });
const pass = 'node -e "process.exit(0)"';

test("project checks: every check runs, in order; one that fails stops the commit and shows its output", (t) => {
  const { ws, done } = app({ preCommit: { checks: [
    { name: "first", run: pass },
    { name: "broken", run: 'node -e "console.log(\'region drifted\'); process.exit(3)"' },
    { name: "last", run: 'node -e "require(\'fs\').writeFileSync(\'ran.txt\', process.cwd())"', cwd: "main" },
  ] } });
  t.after(done);
  const r = checks(ws);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /LINT\s+off for this project/);
  assert.match(r.stdout, /PASS\s+first/);
  assert.match(r.stdout, /FAIL\s+broken \(exit 3/);
  assert.match(r.stdout, /\| region drifted/);
  assert.match(r.stdout, /PASS\s+last/);
  assert.ok(fs.existsSync(path.join(ws, "main", "ran.txt")), "a check runs in its cwd, after one that failed");
  assert.match(r.stdout, /RESULT\s+STOP: .*broken failed/);
});

test("project checks: all passing, or none set, lets the commit go ahead", (t) => {
  const a = app({ preCommit: { checks: [{ name: "fine", run: pass }] } });
  const b = app();
  t.after(() => { a.done(); b.done(); });
  for (const { ws } of [a, b]) {
    const r = checks(ws);
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /RESULT\s+nothing here stops the commit/);
  }
  assert.match(checks(b.ws).stdout, /CHECKS\s+none set/);
});

const REGISTER = `# Lint register

## Turned-off rules

| Rule | File | Reason |
|---|---|---|

## Accepted findings

| Rule | Element | Reason |
|---|---|---|
| QUAL002 | Main.Item | Accepted for the test. |
`;
const lintRun = (...findings) => [
  "Loading cached catalog (built 1s ago, full mode)...",
  ...findings.flatMap(([rule, element, text]) => [`  ⚠ ${text} [${rule}]`, `      at ${element}`, ""]),
  `${findings.length} issues: 0 errors, ${findings.length} warnings, 0 info`,
].join("\n");

function linted(t, now, before) {
  const a = app({ lint: { enabled: true } });
  t.after(a.done);
  fs.mkdirSync(path.join(a.ws, "docs"));
  fs.writeFileSync(path.join(a.ws, "docs", "lint-register.md"), REGISTER);
  fs.writeFileSync(path.join(a.ws, "now.txt"), now);
  fs.writeFileSync(path.join(a.ws, "before.txt"), before);
  return checks(a.ws, "--lint-output", path.join(a.ws, "now.txt"), "--base-lint-output", path.join(a.ws, "before.txt"));
}

test("lint: only a new finding on something the change touched, not accepted, stops the commit", (t) => {
  const r = linted(t,
    lintRun(["MPR002", "Main.SUB_B", "Microflow 'SUB_B' has no activities"],      // new, on a document the change added
      ["CONV013", "Main.Main.Order", "Order error handling"],                         // on a touched entity, already there
      ["QUAL002", "Main.Item", "Item has no documentation"],                         // touched, accepted in the register
      ["MPR002", "Main.Untouched", "Untouched has no activities"]),                  // elsewhere in the app
    lintRun(["CONV013", "Main.Main.Order", "Order error handling"], ["MPR002", "Main.Untouched", "Untouched has no activities"]));
  assert.equal(r.status, 1, r.stdout);
  const findings = r.stdout.split("\n").filter((l) => l.startsWith("FINDING"));
  assert.equal(findings.length, 1, r.stdout);
  assert.match(findings[0], /MPR002 Main\.SUB_B/);
  assert.match(r.stdout, /1 new finding\(s\) on this change .*; 1 on touched elements were already there at HEAD; 1 elsewhere in the app/);
  assert.match(r.stdout, /RESULT\s+STOP: .*1 new lint finding/);
});

test("lint: findings that were all there before the change don't stop the commit", (t) => {
  const old = lintRun(["CONV013", "Main.Main.Order", "Order error handling"]);
  const r = linted(t, old, old);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /0 new finding\(s\) on this change/);
});

test("lint: a run that couldn't see (fast-mode catalog) stops the commit, whatever it found", (t) => {
  const r = linted(t, lintRun().replace("full mode", "fast mode"), lintRun());
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /BLIND RUN/);
  assert.match(r.stdout, /CAN'T TRUST/);
});

test("lint: on, with no saved run and no mxcli to make one, stops the commit as not run", (t) => {
  const a = app({ lint: { enabled: true } });
  t.after(a.done);
  const r = spawnSync("node", [path.join(SCRIPTS, "project-checks.mjs"), "--workspace", a.ws], { encoding: "utf8", env: { ...process.env, MXCLI: "mxcli-not-installed-spb129" } });
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /CHANGE\s+4 model document\(s\) changed/, "the change set was read");
  assert.match(r.stdout, /LINT\s+NOT RUN: mxcli is not installed/);
});

test("lint: a new finding with no element can't be placed, so it counts as on the change", (t) => {
  const noElement = ["Loading cached catalog (built 1s ago, full mode)...", "  ⚠ Demo users are on [SEC003]", "", "1 issues: 0 errors, 1 warnings, 0 info"].join("\n");
  const r = linted(t, noElement, lintRun());
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /FINDING\s+SEC003/);
});

test("project checks: a lint or preCommit setting written wrongly stops the commit instead of switching the checks off", (t) => {
  for (const settings of [{ preCommit: { checks: [{ name: "ok", run: pass }, { name: "typo", command: "x" }] } }, { lint: { enabled: "true" } }, { preCommit: true }]) {
    const a = app(settings);
    t.after(a.done);
    const r = checks(a.ws);
    assert.equal(r.status, 1, `${JSON.stringify(settings)}\n${r.stdout}`);
    assert.match(r.stdout, /SETTINGS\s+(lint|preCommit)/);
    assert.match(r.stdout, /RESULT\s+STOP: .*written wrongly/);
  }
});

test("change set: a checkout in a subfolder of its repo, and the saved time from the newest changed unit", async (t) => {
  const { ws, dir, done } = app();
  t.after(done);
  // make the workspace the repo, with the checkout a subfolder of it
  fs.rmSync(path.join(dir, ".git"), { recursive: true, force: true });
  git(ws, "init", "-q", "-b", "main");
  git(ws, "config", "user.email", "t@example.com");
  git(ws, "config", "user.name", "Test");
  git(ws, "add", "-A");
  git(ws, "commit", "-q", "-m", "all");
  const later = new Date(Math.floor(Date.now() / 1000) * 1000 + 60000);
  writeUnit(dir, ID.subB, { $Type: "Microflows$Microflow", Name: "SUB_B", Steps: 9 });
  fs.utimesSync(unitFile(dir, ID.subB), later, later);
  fs.rmSync(unitFile(dir, ID.subA));
  const cs = await changeSet({ checkoutDir: dir });
  assert.deepEqual(cs.units.map((u) => `${u.status} ${u.name}`), ["MODIFIED SUB_B", "DELETED SUB_A2"]);
  assert.equal(cs.saved, later.toISOString(), "the newest changed unit, not the .mpr");
});
