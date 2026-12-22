// SPB-098: restructure.mjs waits after a module create or delete (two module calls back to back can hang Studio Pro
// 11.12.6, SPB-042) and moves a deleted module's leftover themesource folder out of the checkout, putting it back on
// undo. Runs against a model kept in memory and a clock the test moves, so it needs no Studio Pro and doesn't wait.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ageOutHolds, applyChecked, BUSY_MS, dropEmptyHold, HOLD_DAYS, makePlan, modulePace, paced, themesourceDir, undoPlan } from "../skills/autonomous/scripts/restructure.mjs";

let n = 0;
const id = (p) => `${p}-${++n}`;
const clone = (x) => JSON.parse(JSON.stringify(x));
function mf(module, name, calls = []) {
  const start = { $ID: id("s"), $Type: "Microflows$StartEvent" }, end = { $ID: id("e"), $Type: "Microflows$EndEvent" };
  const acts = calls.map((c) => ({ $ID: id("a"), $Type: "Microflows$ActionActivity", caption: c, autoGenerateCaption: false,
    action: { $ID: id("ca"), $Type: "Microflows$MicroflowCallAction", microflowCall: { $ID: id("mc"), $Type: "Microflows$MicroflowCall", microflow: c, parameterMappings: [] } } }));
  const chain = [start, ...acts, end];
  const uid = id("u");
  return { $ID: uid, $UnitID: uid, $Type: "Microflows$Microflow", $ModuleName: module, $QualifiedName: `${module}.${name}`, name,
    objectCollection: { $ID: id("oc"), $Type: "Microflows$MicroflowObjectCollection", objects: chain },
    flows: chain.slice(1).map((d, i) => ({ $ID: id("f"), $Type: "Microflows$SequenceFlow", origin: chain[i].$ID, destination: d.$ID, isErrorHandler: false })),
    allowedModuleRoles: [] };
}
const mod = (name) => ({ $ID: id("m"), $UnitID: "", $Type: "Projects$Module", name });

// an in-memory model; every call is logged with the clock's time, so the test can see what waited
let clock = 0;
function fakeModel(units) {
  const db = new Map(units.map((u) => [u.$ID, clone(u)]));
  const pending = new Map();
  const find = (v, want, parent) => {
    if (!v || typeof v !== "object") return null;
    if (!Array.isArray(v) && v.$ID === want) return { el: v, parent };
    for (const x of Object.values(v)) { const r = find(x, want, v); if (r) return r; }
    return null;
  };
  const m = {
    calls: [],
    all: async () => [...db.values()].map(clone),
    get: async (uid) => clone(db.get(uid)),
    list: async (t) => [...db.values()].filter((u) => u.$Type === t).map(clone),
    async ops(unitId, ops) {
      m.calls.push(["ops", unitId, clock]);
      const u = db.get(unitId);
      for (const o of ops) {
        if (o.type === "setProperty") find(u, o.targetId).el[o.propertyName] = o.value;
        else if (o.type === "removeElement") { const { parent } = find(u, o.elementId); parent.splice(parent.findIndex((e) => e?.$ID === o.elementId), 1); }
        else if (o.type === "createElement") pending.set(o.element.$ID, clone(o.element));
        else if (o.type === "insertElement") find(u, o.targetId).el[o.propertyName].splice(o.index, 0, pending.get(o.elementId));
      }
    },
    async remove(uid) { m.calls.push(["remove", db.get(uid)?.name ?? uid, clock]); db.delete(uid); },
    async createAs(unit) { m.calls.push(["create", unit.name ?? unit.$ID, clock]); db.set(unit.$ID, clone(unit)); return clone(unit); },
    async moduleId(name) { return [...db.values()].find((u) => u.$Type === "Projects$Module" && u.name === name).$ID; },
  };
  return m;
}

const real = { ...modulePace };
let slept;
beforeEach(() => { clock = 1_000_000; slept = []; modulePace.now = () => clock; modulePace.sleep = async (ms) => { slept.push(ms); clock += ms; }; });
afterEach(() => Object.assign(modulePace, real));

test("paced: a write right after a module create or delete waits out the 15 s; other writes don't start the wait", async () => {
  assert.equal(real.gapMs, 15000);
  const a = mod("A"), b = mod("B"), x = mf("B", "X");
  const m = fakeModel([a, b, x]);
  const p = paced(m, [a.$ID]);
  await p.ops(x.$ID, []); await p.ops(x.$ID, []);
  assert.deepEqual(slept, [], "document writes don't wait");
  await p.remove(a.$ID); // a module delete
  clock += 4000; // 4 s later
  await p.remove(x.$ID); // any write waits the rest of the gap
  assert.deepEqual(slept, [11000]);
  await p.ops(b.$ID, []);
  assert.deepEqual(slept, [11000], "a document delete starts no wait");
  await p.createAs({ $ID: "new", $Type: "Projects$Module", name: "C" }, "project");
  await p.remove("new"); // the module it just made is known as a module by its id
  assert.deepEqual(slept, [11000, 15000]);
  assert.equal(await p.settle(), 15000, "settle waits out the gap after the last module call");
  assert.equal(await p.settle(), 0);
});

test("paced: a module call that fails still counts (it may land), and a second wrapper of the same model shares the clock", async () => {
  const a = mod("A");
  const m = fakeModel([a]);
  m.remove = async () => { throw new Error("no answer in 90 s"); };
  await assert.rejects(paced(m, [a.$ID]).remove(a.$ID));
  await paced(m).createAs({ $ID: id("d"), $Type: "Microflows$Microflow", name: "Y" }, a.$ID);
  assert.deepEqual(slept, [15000]);
});

// a module delete: module A (one microflow) goes, a caller in B has its call spliced out
function moduleScenario() {
  const project = { $ID: "project", $UnitID: "project", $Type: "Projects$Project" };
  const a = mod("A"), b = mod("B");
  const units = [project, a, b, mf("A", "SUB_Old"), mf("B", "ACT_Caller", ["A.SUB_Old"])];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spb098-"));
  fs.mkdirSync(path.join(dir, "themesource", "a", "web"), { recursive: true });
  fs.writeFileSync(path.join(dir, "themesource", "a", "web", "main.scss"), "// A's own styles\n");
  fs.mkdirSync(path.join(dir, "themesource", "b"), { recursive: true });
  return { units, dir, m: fakeModel(units) };
}
const checks = () => ({ check: async () => ({ errors: [], unsure: [] }), mx: async () => [] });

test("apply a module delete: the checks start 15 s after it, and its themesource folder is held out of the checkout", async () => {
  const { dir, m } = moduleScenario();
  const P = await makePlan(m, dir, { action: "delete", target: "A" });
  P.holdDir = path.join(dir, "plan.json.held");
  const at = { check: [] };
  const c = { check: async () => { at.check.push(clock); return { errors: [], unsure: [] }; }, mx: async () => [] };
  await applyChecked(m, P, dir, () => {}, c);
  assert.equal(P.outcome, "clean");
  const del = m.calls.find(([k, what]) => k === "remove" && what === "A");
  assert.ok(del, "module A deleted");
  assert.ok(at.check.at(-1) >= del[2] + 15000, "the after-check ran 15 s or more after the module delete");
  assert.equal(fs.existsSync(themesourceDir(dir, "A")), false, "themesource/a is gone from the checkout");
  assert.equal(fs.existsSync(themesourceDir(dir, "B")), true, "another module's folder stays");
  assert.deepEqual(P.held.map((h) => [h.module, path.relative(dir, h.to)]), [["A", path.join("plan.json.held", "themesource", "a")]]);
  assert.equal(fs.readFileSync(path.join(P.holdDir, "themesource", "a", "web", "main.scss"), "utf8"), "// A's own styles\n");
});

test("undo a module delete: the module comes back 15 s after the delete, and so does its own themesource folder", async () => {
  const { dir, m } = moduleScenario();
  const P = await makePlan(m, dir, { action: "delete", target: "A" });
  P.holdDir = path.join(dir, "plan.json.held");
  await applyChecked(m, P, dir, () => {}, checks());
  // Studio Pro gives a module made again its own default folder: the held one takes its place
  const made = m.createAs;
  m.createAs = async (unit, c) => { if (unit.$Type === "Projects$Module") { fs.mkdirSync(path.join(themesourceDir(dir, unit.name), "web"), { recursive: true }); fs.writeFileSync(path.join(themesourceDir(dir, unit.name), "web", "main.scss"), "// default\n"); } return made(unit, c); };
  clock += 1000;
  slept = [];
  await undoPlan(m, P, () => {});
  const back = m.calls.find(([k, what]) => k === "create" && what === "A");
  const del = m.calls.find(([k, what]) => k === "remove" && what === "A");
  assert.ok(back[2] >= del[2] + 15000, "the module create waited for the gap after the delete");
  assert.equal(fs.readFileSync(path.join(themesourceDir(dir, "A"), "web", "main.scss"), "utf8"), "// A's own styles\n");
  assert.deepEqual(P.held, []);
  assert.equal(fs.existsSync(path.join(P.holdDir, "themesource", "a")), false);
});

test("a rollback right after a module delete waits before making the module again", async () => {
  const { dir, m } = moduleScenario();
  const P = await makePlan(m, dir, { action: "delete", target: "A" });
  P.holdDir = path.join(dir, "plan.json.held");
  let n = 0;
  await applyChecked(m, P, dir, () => {}, { check: async (e) => (n++ ? { errors: e, unsure: [] } : { errors: [], unsure: [] }), mx: async () => [] });
  assert.equal(P.outcome, "rolled-back");
  const del = m.calls.find(([k, what]) => k === "remove" && what === "A");
  const back = m.calls.find(([k, what]) => k === "create" && what === "A");
  assert.ok(back[2] >= del[2] + 15000);
  assert.equal(fs.readFileSync(path.join(themesourceDir(dir, "A"), "web", "main.scss"), "utf8"), "// A's own styles\n", "its folder is back");
});

test("a deleted module with no themesource folder, or one whose name a module still has, holds nothing", async () => {
  const { dir, m } = moduleScenario();
  fs.rmSync(themesourceDir(dir, "A"), { recursive: true });
  const P = await makePlan(m, dir, { action: "delete", target: "A" });
  await applyChecked(m, P, dir, () => {}, checks());
  assert.equal(P.held, undefined);
  // a module "a" still in the model (Studio Pro keeps names unique, but don't take a folder a module still has)
  const s = moduleScenario();
  const Q = await makePlan(s.m, s.dir, { action: "delete", target: "A" });
  const list = s.m.list;
  s.m.list = async (t) => [...(await list(t)), ...(t === "Projects$Module" ? [{ $ID: "x", $Type: "Projects$Module", name: "a" }] : [])];
  await applyChecked(s.m, Q, s.dir, () => {}, checks());
  assert.equal(Q.held, undefined);
  assert.equal(fs.existsSync(themesourceDir(s.dir, "A")), true);
});

// review round 2 (SPB-098)
test("the checkout's folder can't all be removed (a file held open): it is put back whole, and nothing is left held", async () => {
  const { dir, m } = moduleScenario();
  fs.writeFileSync(path.join(themesourceDir(dir, "A"), "web", "locked.scss"), "locked\n");
  const P = await makePlan(m, dir, { action: "delete", target: "A" });
  P.holdDir = path.join(dir, "plan.json.held");
  const saved = [];
  const realRm = fs.rmSync;
  fs.rmSync = (p, o) => {
    if (path.resolve(p) === themesourceDir(dir, "A")) {
      saved.push(clone(P.held)); // recorded before the removal starts
      realRm(path.join(p, "web", "main.scss"));
      throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
    }
    return realRm(p, o);
  };
  try { await applyChecked(m, P, dir, () => {}, checks()); } finally { fs.rmSync = realRm; }
  assert.equal(P.outcome, "clean", "the module delete itself stands");
  assert.equal(saved[0].length, 1, "the hold was in the plan before the checkout's copy was touched");
  assert.equal(fs.readFileSync(path.join(themesourceDir(dir, "A"), "web", "main.scss"), "utf8"), "// A's own styles\n", "the removed file is back");
  assert.deepEqual(P.held, []);
  assert.equal(fs.existsSync(path.join(P.holdDir, "themesource", "a")), false, "no orphaned copy");
  assert.match(P.why.join("\n"), /left in the checkout as it was/);
});

test("apply and undo wait out the gap even when they fail", async () => {
  const { dir, m } = moduleScenario();
  const P = await makePlan(m, dir, { action: "delete", target: "A" });
  P.holdDir = path.join(dir, "plan.json.held");
  const all = m.all;
  let reads = 0;
  m.all = async () => { if (++reads === 2) throw new Error("read-back timed out"); return all(); }; // the read-back after the delete
  const made = m.createAs;
  m.createAs = async (u, c) => { if (u.$Type === "Projects$Module") { await made(u, c); throw new Error("no answer in 90 s"); } return made(u, c); };
  await applyChecked(m, P, dir, () => {}, checks());
  assert.equal(P.outcome, "undo-incomplete");
  const last = m.calls.filter(([k, w]) => (k === "create" || k === "remove") && w === "A").at(-1);
  assert.equal(last[0], "create");
  assert.ok(clock >= last[2] + 15000, "returned 15 s after the failed module create");
});

test("undo over a folder with files the module's own hasn't: that folder is set aside, not deleted", async () => {
  const { dir, m } = moduleScenario();
  const P = await makePlan(m, dir, { action: "delete", target: "A" });
  P.holdDir = path.join(dir, "plan.json.held");
  await applyChecked(m, P, dir, () => {}, checks());
  fs.mkdirSync(path.join(themesourceDir(dir, "A"), "web"), { recursive: true });
  fs.writeFileSync(path.join(themesourceDir(dir, "A"), "web", "main.scss"), "// default\n");
  fs.writeFileSync(path.join(themesourceDir(dir, "A"), "user-new.txt"), "mine\n");
  await undoPlan(m, P, () => {});
  assert.equal(fs.readFileSync(path.join(themesourceDir(dir, "A"), "web", "main.scss"), "utf8"), "// A's own styles\n");
  assert.equal(fs.existsSync(path.join(themesourceDir(dir, "A"), "user-new.txt")), false);
  assert.equal(P.setAside.length, 1);
  assert.deepEqual(P.setAside[0].files, ["user-new.txt"]);
  assert.equal(fs.readFileSync(path.join(P.setAside[0].to, "user-new.txt"), "utf8"), "mine\n");
});

test("a second plan holding into the same hold folder doesn't write over the first's copy; a relative hold folder is made absolute", async () => {
  const { dir, m } = moduleScenario();
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    const P = await makePlan(m, dir, { action: "delete", target: "A" });
    P.holdDir = "plan.json.held";
    await applyChecked(m, P, dir, () => {}, checks());
    assert.ok(path.isAbsolute(P.holdDir) && path.isAbsolute(P.held[0].to));
    await m.createAs(mod("A"), "project");
    fs.mkdirSync(themesourceDir(dir, "A"), { recursive: true });
    fs.writeFileSync(path.join(themesourceDir(dir, "A"), "second.scss"), "second\n");
    const Q = await makePlan(m, dir, { action: "delete", target: "A" });
    Q.holdDir = "plan.json.held";
    clock += 20000;
    await applyChecked(m, Q, dir, () => {}, checks());
    assert.notEqual(Q.held[0].to, P.held[0].to);
    assert.equal(fs.readFileSync(path.join(P.held[0].to, "web", "main.scss"), "utf8"), "// A's own styles\n", "the first plan's copy is untouched");
    assert.equal(fs.readFileSync(path.join(Q.held[0].to, "second.scss"), "utf8"), "second\n");
  } finally { process.chdir(cwd); }
});

test("a document delete starts no wait and holds no folder", async () => {
  const { dir, m } = moduleScenario();
  const P = await makePlan(m, dir, { action: "delete", target: "A.SUB_Old" });
  await applyChecked(m, P, dir, () => {}, checks());
  assert.equal(P.outcome, "clean");
  assert.deepEqual(slept, []);
  assert.equal(P.held, undefined);
  assert.equal(fs.existsSync(themesourceDir(dir, "A")), true);
});

// ---- SPB-128 ----
test("themesourceDir: a name that leads out of themesource, or deeper into it, is refused; a module name is not", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spb128-"));
  assert.equal(themesourceDir(dir, "MyModule"), path.join(dir, "themesource", "mymodule"));
  for (const bad of ["..", ".", "../outside", "a/b", "a\\b", "", path.join(dir, "elsewhere"), "..\\..\\x"])
    assert.throws(() => themesourceDir(dir, bad), /REFUSED/, `'${bad}' refused`);
});

const DAY = 86400000;
function holdScenario() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb128-holds-"));
  const state = path.join(root, "state"), tmp = path.join(root, "tmp");
  fs.mkdirSync(state, { recursive: true }); fs.mkdirSync(tmp, { recursive: true });
  // "now" sits two busy-windows after the real clock: files the test writes (at the real time) then look
  // untouched for over an hour, as the sweep needs. A fixed date stopped working once the real clock passed it.
  const now = Date.now() + 2 * BUSY_MS;
  const plan = (name, P, { files = ["themesource/a/web/main.scss"] } = {}) => {
    const file = path.join(state, `${name}.json`);
    fs.writeFileSync(file, JSON.stringify(P));
    for (const x of files) { fs.mkdirSync(path.dirname(path.join(`${file}.held`, x)), { recursive: true }); fs.writeFileSync(path.join(`${file}.held`, x), "x"); }
    if (!files.length) fs.mkdirSync(path.join(`${file}.held`, "themesource"), { recursive: true });
    fs.utimesSync(file, new Date(now - 2 * DAY), new Date(now - 2 * DAY)); // not written in the last hour
    return file;
  };
  const ago = (d) => new Date(now - d * DAY).toISOString();
  return { state, tmp, now, plan, ago };
}

test("ageOutHolds: a kept apply's hold goes after 30 days and the plan says when; anything else stays", () => {
  assert.equal(HOLD_DAYS, 30);
  const { state, tmp, now, plan, ago } = holdScenario();
  const cleanOld = plan("clean-old", { outcome: "clean", finishedAt: ago(31) });
  const unconfOld = plan("unconfirmed-old", { outcome: "kept-unconfirmed", finishedAt: ago(45) });
  const cleanNew = plan("clean-new", { outcome: "clean", finishedAt: ago(29) });
  const rolled = plan("rolled-back", { outcome: "rolled-back", finishedAt: ago(90) });
  const failedUndo = plan("undo-incomplete", { outcome: "undo-incomplete", finishedAt: ago(90) });
  const midway = plan("never-finished", { done: ["x"] });
  const setAside = plan("set-aside", { outcome: "clean", finishedAt: ago(90), setAside: [{ from: "f", to: "t", files: ["user.txt"] }] });
  const empty = plan("emptied-by-undo", { outcome: "clean", finishedAt: ago(1) }, { files: [] });
  fs.mkdirSync(path.join(state, "not-a-plan.json.held"), { recursive: true }); fs.writeFileSync(path.join(state, "not-a-plan.json.held", "f"), "x");
  fs.writeFileSync(path.join(state, "not-a-plan.json"), "{ not json");
  const removed = ageOutHolds({ stateDir: state, tmpRoot: tmp, now });
  assert.deepEqual(removed.sort(), [`${cleanOld}.held`, `${empty}.held (empty)`, `${unconfOld}.held`].sort());
  for (const f of [cleanOld, unconfOld]) {
    assert.equal(fs.existsSync(`${f}.held`), false);
    assert.equal(JSON.parse(fs.readFileSync(f, "utf8")).holdAgedOut, new Date(now).toISOString());
  }
  for (const f of [cleanNew, rolled, failedUndo, midway, setAside]) {
    assert.equal(fs.existsSync(`${f}.held`), true, `${path.basename(f)} keeps its hold`);
    assert.equal(JSON.parse(fs.readFileSync(f, "utf8")).holdAgedOut, undefined);
  }
  assert.equal(fs.existsSync(path.join(state, "not-a-plan.json.held", "f")), true, "an unreadable plan's hold stays");
  assert.deepEqual(ageOutHolds({ stateDir: state, tmpRoot: tmp, now }), [], "a second run finds nothing more");
});

test("ageOutHolds: a plan with no finishedAt (made before SPB-128) is aged by its file's time", () => {
  const { state, tmp, now, plan } = holdScenario();
  const f = plan("old-style", { outcome: "clean" });
  fs.utimesSync(f, new Date(now - 40 * DAY), new Date(now - 40 * DAY));
  const g = plan("old-style-recent", { outcome: "clean" });
  fs.utimesSync(g, new Date(now - 2 * DAY), new Date(now - 2 * DAY));
  ageOutHolds({ stateDir: state, tmpRoot: tmp, now });
  assert.equal(fs.existsSync(`${f}.held`), false);
  assert.equal(fs.existsSync(`${g}.held`), true);
});

test("ageOutHolds: the temp folder's holds (library callers) go after 30 days, an empty one at once, a set-aside one never", () => {
  const { state, tmp, now } = holdScenario();
  const mk = (name, file) => { const p = path.join(tmp, name, file); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, "x"); fs.utimesSync(path.join(tmp, name), new Date(now - 2 * DAY), new Date(now - 2 * DAY)); return path.join(tmp, name); };
  const old = mk(String(now - 31 * DAY), "themesource/a/main.scss");
  const recent = mk(String(now - 3 * DAY), "themesource/a/main.scss");
  const aside = mk(String(now - 90 * DAY), "themesource/a.found-at-undo/user.txt");
  const other = mk("not-ours", "f.txt");
  const empty = path.join(tmp, String(now - DAY), "themesource"); fs.mkdirSync(empty, { recursive: true }); fs.utimesSync(path.dirname(empty), new Date(now - DAY), new Date(now - DAY));
  const removed = ageOutHolds({ stateDir: state, tmpRoot: tmp, now });
  assert.deepEqual(removed.sort(), [old, `${path.dirname(empty)} (empty)`].sort());
  for (const d of [recent, aside, other]) assert.equal(fs.existsSync(d), true);
});

test("apply records when it finished; an undo after the hold aged out says why the folder can't come back", async () => {
  const { dir, m } = moduleScenario();
  const state = path.join(dir, "state"); fs.mkdirSync(state);
  const file = path.join(state, "plan.json");
  const P = await makePlan(m, dir, { action: "delete", target: "A" });
  P.holdDir = `${file}.held`;
  const save = () => fs.writeFileSync(file, JSON.stringify(P));
  await applyChecked(m, P, dir, save, checks());
  assert.equal(P.outcome, "clean");
  assert.ok(Number.isFinite(Date.parse(P.finishedAt)), "finishedAt recorded");
  assert.equal(fs.existsSync(P.holdDir), true);
  assert.deepEqual(ageOutHolds({ stateDir: state, tmpRoot: path.join(dir, "none"), now: Date.parse(P.finishedAt) + 10 * DAY }), [], "kept within 30 days");
  ageOutHolds({ stateDir: state, tmpRoot: path.join(dir, "none"), now: Date.parse(P.finishedAt) + 31 * DAY });
  assert.equal(fs.existsSync(P.holdDir), false);
  const Q = JSON.parse(fs.readFileSync(file, "utf8"));
  await assert.rejects(undoPlan(m, Q, () => {}), /aged out .*30 days, SPB-128/);
});

test("dropEmptyHold removes a hold with only empty folders and keeps one with a file", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb128-drop-"));
  fs.mkdirSync(path.join(root, "a", "themesource", "x"), { recursive: true });
  fs.mkdirSync(path.join(root, "b", "themesource"), { recursive: true }); fs.writeFileSync(path.join(root, "b", "themesource", "f"), "x");
  assert.equal(dropEmptyHold(path.join(root, "a")), true); assert.equal(fs.existsSync(path.join(root, "a")), false);
  assert.equal(dropEmptyHold(path.join(root, "b")), false); assert.equal(fs.existsSync(path.join(root, "b", "themesource", "f")), true);
  assert.equal(dropEmptyHold(path.join(root, "gone")), true);
});

// ---- SPB-128 review ----
test("ageOutHolds: an odd entry (a plan file holding null or a list, a broken link in the temp folder) doesn't stop the sweep", () => {
  const { state, tmp, now, plan, ago } = holdScenario();
  for (const [name, body] of [["a-null", "null"], ["b-list", "[]"], ["c-number", "7"]]) {
    const file = path.join(state, `${name}.json`); fs.writeFileSync(file, body);
    fs.mkdirSync(path.join(`${file}.held`, "themesource", "a"), { recursive: true }); fs.writeFileSync(path.join(`${file}.held`, "themesource", "a", "f"), "x");
  }
  const gone = path.join(tmp, "..", "gone-target"); fs.mkdirSync(gone);
  fs.symlinkSync(gone, path.join(tmp, "100"), "junction"); fs.rmSync(gone, { recursive: true });
  assert.throws(() => fs.statSync(path.join(tmp, "100")), "the junction is broken");
  const after = plan("z-clean-old", { outcome: "clean", finishedAt: ago(40) });
  const tmpOld = path.join(tmp, String(now - 40 * DAY)); fs.mkdirSync(path.join(tmpOld, "themesource", "a"), { recursive: true }); fs.writeFileSync(path.join(tmpOld, "themesource", "a", "f"), "x");
  fs.utimesSync(tmpOld, new Date(now - 40 * DAY), new Date(now - 40 * DAY));
  const removed = ageOutHolds({ stateDir: state, tmpRoot: tmp, now });
  assert.deepEqual(removed.sort(), [`${after}.held`, tmpOld].sort(), "the sweep went on past them");
  for (const n of ["a-null", "b-list", "c-number"]) assert.equal(fs.existsSync(path.join(state, `${n}.json.held`)), true);
});

test("ageOutHolds: a plan whose undo is running or stopped short, or that was written in the last hour, keeps its hold", () => {
  assert.equal(BUSY_MS, 3600000);
  const { state, tmp, now, plan, ago } = holdScenario();
  const undoing = plan("undoing", { outcome: "clean", finishedAt: ago(40), undoOutcome: "undoing" });
  const stopped = plan("undo-stopped", { outcome: "clean", finishedAt: ago(40), undoOutcome: "undo-incomplete" });
  const stoppedEmpty = plan("undo-stopped-empty", { outcome: "clean", finishedAt: ago(40), undoOutcome: "undo-incomplete" }, { files: [] });
  const fresh = plan("written-just-now", { outcome: "clean", finishedAt: ago(40) });
  fs.utimesSync(fresh, new Date(now - 60000), new Date(now - 60000));
  const tmpFresh = path.join(tmp, String(now - 40 * DAY)); fs.mkdirSync(path.join(tmpFresh, "themesource", "a"), { recursive: true }); fs.writeFileSync(path.join(tmpFresh, "themesource", "a", "f"), "x");
  fs.utimesSync(tmpFresh, new Date(now - 60000), new Date(now - 60000)); // an apply or undo was at it a minute ago
  const done = plan("undone", { outcome: "clean", finishedAt: ago(40), undoOutcome: "undone" });
  assert.deepEqual(ageOutHolds({ stateDir: state, tmpRoot: tmp, now }), [`${done}.held`]);
  for (const f of [undoing, stopped, stoppedEmpty, fresh]) assert.equal(fs.existsSync(`${f}.held`), true, `${path.basename(f)} keeps its hold`);
  assert.equal(fs.existsSync(tmpFresh), true);
});

test("undo records its outcome in the plan: undone when it finishes, undo-incomplete when it stops short (and the hold then stays)", async () => {
  const { dir, m } = moduleScenario();
  const state = path.join(dir, "state"); fs.mkdirSync(state);
  const file = path.join(state, "plan.json");
  const P = await makePlan(m, dir, { action: "delete", target: "A" });
  P.holdDir = `${file}.held`;
  const save = () => fs.writeFileSync(file, JSON.stringify(P));
  const seen = [];
  await applyChecked(m, P, dir, save, checks());
  assert.equal(P.undoOutcome, undefined, "a clean apply ran no undo");
  const create = m.createAs;
  m.createAs = async (u, c) => { seen.push(JSON.parse(fs.readFileSync(file, "utf8")).undoOutcome); throw new Error("Studio Pro said no"); };
  await assert.rejects(undoPlan(m, P, save), /UNDO INCOMPLETE/);
  assert.deepEqual(seen, ["undoing"], "the plan says undoing before the undo writes anything");
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).undoOutcome, "undo-incomplete");
  const late = Date.parse(P.finishedAt) + 40 * DAY;
  assert.deepEqual(ageOutHolds({ stateDir: state, tmpRoot: path.join(dir, "none"), now: late }), [], "a stopped undo keeps the hold for a retry");
  m.createAs = create;
  await undoPlan(m, P, save);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).undoOutcome, "undone");
  assert.equal(fs.readFileSync(path.join(themesourceDir(dir, "A"), "web", "main.scss"), "utf8"), "// A's own styles\n", "the retried undo put the folder back");
});

// ---- SPB-128 second review ----
test("ageOutHolds: a temp hold whose top folder is old but has something changed inside it in the last hour is left", () => {
  const { state, tmp, now } = holdScenario();
  const hold = path.join(tmp, String(now - 40 * DAY));
  const inner = path.join(hold, "themesource", "a");
  fs.mkdirSync(inner, { recursive: true }); fs.writeFileSync(path.join(inner, "f"), "x");
  const longAgo = new Date(now - 40 * DAY);
  for (const p of [path.join(inner, "f"), path.join(hold, "themesource"), hold]) fs.utimesSync(p, longAgo, longAgo);
  fs.utimesSync(inner, new Date(now - 60000), new Date(now - 60000)); // an undo working two levels down a minute ago
  assert.deepEqual(ageOutHolds({ stateDir: state, tmpRoot: tmp, now }), []);
  assert.equal(fs.existsSync(path.join(inner, "f")), true);
  fs.utimesSync(inner, longAgo, longAgo);
  assert.deepEqual(ageOutHolds({ stateDir: state, tmpRoot: tmp, now }), [hold], "once nothing in it is recent, it goes");
});

test("an apply refused at its first write leaves no undoOutcome behind (it can be applied again)", async () => {
  const { dir, m } = moduleScenario();
  const P = await makePlan(m, dir, { action: "delete", target: "A" });
  const remove = m.remove, ops = m.ops;
  m.remove = m.ops = async () => { throw new Error("the Developer is closed"); };
  await assert.rejects(applyChecked(m, P, dir, () => {}, checks()), /REFUSED at the first write/);
  assert.equal(P.undoOutcome, undefined);
  assert.equal(P.done, undefined);
  m.remove = remove; m.ops = ops;
});

test("a rollback (applyChecked undoing itself) records undoOutcome undone", async () => {
  const { dir, m } = moduleScenario();
  const P = await makePlan(m, dir, { action: "delete", target: "A" });
  let calls = 0; // clean before the change, an error after it
  await applyChecked(m, P, dir, () => {}, { check: async (e) => ({ errors: calls++ ? e.slice(0, 1) : [], unsure: [] }), mx: async () => [] });
  assert.equal(P.outcome, "rolled-back");
  assert.equal(P.undoOutcome, "undone");
});
