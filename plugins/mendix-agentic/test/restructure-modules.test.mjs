// SPB-098: restructure.mjs waits after a module create or delete (two module calls back to back can hang Studio Pro
// 11.12.6, SPB-042) and moves a deleted module's leftover themesource folder out of the checkout, putting it back on
// undo. Runs against a model kept in memory and a clock the test moves, so it needs no Studio Pro and doesn't wait.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyChecked, makePlan, modulePace, paced, themesourceDir, undoPlan } from "../skills/autonomous/scripts/restructure.mjs";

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
