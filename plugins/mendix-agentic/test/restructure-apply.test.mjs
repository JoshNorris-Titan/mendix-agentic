// restructure.mjs apply proves its own change and undoes itself when it left something broken (SPB-041). Runs against
// a model kept in memory and checks that answer as each test says, so it needs no Studio Pro.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { index, plan } from "../skills/autonomous/scripts/restructure-core.mjs";
import { applyChecked, newMxErrors, readCheckAll } from "../skills/autonomous/scripts/restructure.mjs";

let n = 0;
const id = (p) => `${p}-${++n}`;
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
const clone = (x) => JSON.parse(JSON.stringify(x));
const noMpr = fs.mkdtempSync(path.join(os.tmpdir(), "spb041-"));

// an in-memory model with the calls restructure.mjs makes: setProperty, removeElement, createElement + insertElement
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
      m.calls.push(["ops", unitId]);
      const u = db.get(unitId);
      for (const o of ops) {
        if (o.type === "setProperty") find(u, o.targetId).el[o.propertyName] = o.value;
        else if (o.type === "removeElement") { const { parent } = find(u, o.elementId); parent.splice(parent.findIndex((e) => e?.$ID === o.elementId), 1); }
        else if (o.type === "createElement") pending.set(o.element.$ID, clone(o.element));
        else if (o.type === "insertElement") find(u, o.targetId).el[o.propertyName].splice(o.index, 0, pending.get(o.elementId));
      }
    },
    async remove(uid) { m.calls.push(["remove", uid]); db.delete(uid); },
    async createAs(unit, container) { m.calls.push(["create", unit.$ID]); db.set(unit.$ID, clone(unit)); return clone(unit); },
    async moduleId(name) { return [...db.values()].find((u) => u.$Type === "Projects$Module" && u.name === name).$ID; },
  };
  return m;
}

// a delete of A.SUB_Old with B.ACT_Caller pointed at A.SUB_New: one dependent edited, one document deleted
function scenario() {
  const caller = mf("B", "ACT_Caller", ["A.SUB_Old"]);
  const units = [mod("A"), mod("B"), mf("A", "SUB_Old"), mf("A", "SUB_New"), caller];
  const p = plan(index(units), { action: "delete", target: "A.SUB_Old", replaceWith: "A.SUB_New" });
  const touched = new Set(p.steps.map((s) => s.unitId));
  const snapshot = units.filter((u) => touched.has(u.$ID)).map((u) => ({ id: u.$ID, container: units.find((x) => x.name === u.$ModuleName).$ID, module: u.$ModuleName, unit: clone(u) }));
  const P = { action: "delete", target: "A.SUB_Old", replaceWith: "A.SUB_New", report: p.report, steps: p.steps, snapshot };
  return { units, P, m: fakeModel(units) };
}
// checks answering from a script: one answer per call, in order
function checks(...answers) {
  const seen = [];
  return { seen, check: async (entries) => { seen.push(entries); const a = answers.shift() ?? {}; return { errors: [], unsure: [], ...(typeof a === "function" ? a(entries) : a) }; },
    mx: async () => { throw new Error("mx should not run for a microflow-only change"); } };
}
const asBefore = async (m, units) => assert.deepEqual((await m.all()).filter((u) => u.$Type !== "Projects$Module").sort((a, b) => a.$ID.localeCompare(b.$ID)),
  units.filter((u) => u.$Type !== "Projects$Module").map(clone).sort((a, b) => a.$ID.localeCompare(b.$ID)));

test("clean: checked before and after, kept", async () => {
  const { P, m } = scenario();
  const c = checks({}, {});
  await applyChecked(m, P, noMpr, () => {}, c);
  assert.equal(P.outcome, "clean");
  assert.deepEqual(c.seen, [["Microflows$Microflow:B.ACT_Caller"], ["Microflows$Microflow:B.ACT_Caller"]]);
  assert.ok(!(await m.all()).some((u) => u.$QualifiedName === "A.SUB_Old"));
});

test("errors after the change: undone by itself, the app as it was", async () => {
  const { units, P, m } = scenario();
  await applyChecked(m, P, noMpr, () => {}, checks({}, (e) => ({ errors: e, detail: "ERRORS 1 ..." })));
  assert.equal(P.outcome, "rolled-back");
  assert.match(P.why.join("\n"), /not clean after the change: Microflows\$Microflow:B\.ACT_Caller/);
  await asBefore(m, units);
});

test("errors before the change: refused, nothing changed", async () => {
  const { units, P, m } = scenario();
  await assert.rejects(applyChecked(m, P, noMpr, () => {}, checks((e) => ({ errors: e }))), /REFUSED: these already have errors/);
  assert.deepEqual(m.calls, []);
  await asBefore(m, units);
});

test("a check that can't answer: kept and flagged, not undone", async () => {
  const { P, m } = scenario();
  await applyChecked(m, P, noMpr, () => {}, checks({}, (e) => ({ unsure: e })));
  assert.equal(P.outcome, "kept-unconfirmed");
  assert.match(P.why.join("\n"), /couldn't answer for: Microflows\$Microflow:B\.ACT_Caller/);
  assert.ok(!(await m.all()).some((u) => u.$QualifiedName === "A.SUB_Old"));
});

test("a reference to a gone name left: undone without asking the error check", async () => {
  const { units, P, m } = scenario();
  P.steps = P.steps.filter((s) => s.kind !== "ops"); // the caller is never fixed, so it still calls A.SUB_Old
  const c = checks({});
  await applyChecked(m, P, noMpr, () => {}, c);
  assert.equal(P.outcome, "rolled-back");
  assert.match(P.why.join("\n"), /left pointing at a gone name/);
  assert.equal(c.seen.length, 0, "nothing to pre-check, and no post-check once a leftover is found");
  await asBefore(m, units);
});

test("apply failing partway: undone", async () => {
  const { units, P, m } = scenario();
  const remove = m.remove; let failed = false;
  m.remove = async (uid) => { if (!failed) { failed = true; throw new Error("409 conflict"); } return remove(uid); };
  await applyChecked(m, P, noMpr, () => {}, checks({}));
  assert.equal(P.outcome, "rolled-back");
  assert.match(P.why[0], /apply stopped partway: 409 conflict/);
  await asBefore(m, units);
});

test("the undo failing too: undo-incomplete", async () => {
  const { P, m } = scenario();
  m.createAs = async () => { throw new Error("service gone"); };
  await applyChecked(m, P, noMpr, () => {}, checks({}, (e) => ({ errors: e })));
  assert.equal(P.outcome, "undo-incomplete");
  assert.match(P.why.at(-1), /UNDO INCOMPLETE/);
});

// the app settings: the connection can't check them, mx check is compared with its run before
function settingsScenario() {
  const ps = { $ID: "ps", $UnitID: "ps", $Type: "Settings$ProjectSettings", settingsParts: [{ $ID: "cs", $Type: "Settings$ConfigurationSettings", configurations: [
    { $ID: "cf", $Type: "Settings$Configuration", name: "Default", constantValues: [{ $ID: "cv", $Type: "Settings$ConstantValue", constant: "A.Key", sharedOrPrivateValue: { $ID: "sv", $Type: "Settings$SharedValue", value: "x" } }] }] }] };
  const key = { $ID: "k", $UnitID: "k", $Type: "Constants$Constant", $ModuleName: "A", $QualifiedName: "A.Key", name: "Key" };
  const units = [mod("A"), mod("B"), key, ps];
  const p = plan(index(units), { action: "delete", target: "A.Key" });
  const snapshot = [ps, key].map((u) => ({ id: u.$ID, container: units[0].$ID, module: u.$ModuleName ?? null, unit: clone(u) }));
  return { units, m: fakeModel(units), P: { action: "delete", target: "A.Key", report: p.report, steps: p.steps, snapshot } };
}

test("app settings: a new mx check error undoes it; an old one doesn't count", async () => {
  {
    const { units, m, P } = settingsScenario();
    const runs = [["[error] CE0001 old"], ["[error] CE0001 old", "[error] CE1613 new"]];
    await applyChecked(m, P, noMpr, () => {}, { check: async () => ({ errors: [], unsure: [] }), mx: async () => runs.shift() });
    assert.equal(P.outcome, "rolled-back");
    assert.match(P.why.join("\n"), /mx check has new errors:\n {2}\[error\] CE1613 new/);
    await asBefore(m, units);
  }
  {
    const { m, P } = settingsScenario();
    await applyChecked(m, P, noMpr, () => {}, { check: async () => ({ errors: [], unsure: [] }), mx: async () => ["[error] CE0001 old"] });
    assert.equal(P.outcome, "clean");
  }
  {
    const { m, P } = settingsScenario();
    await applyChecked(m, P, noMpr, () => {}, { check: async () => ({ errors: [], unsure: [] }), mx: async () => { throw new Error("mx check didn't run: ENOENT"); } });
    assert.equal(P.outcome, "kept-unconfirmed");
  }
});

// ---- found in review (SPB-041) ----
test("a plan file applied before is refused: a second undo would skip what the first one counted", async () => {
  const { P, m } = scenario();
  await applyChecked(m, P, noMpr, () => {}, checks({}, (e) => ({ errors: e })));
  assert.equal(P.outcome, "rolled-back");
  const calls = m.calls.length;
  await assert.rejects(applyChecked(m, P, noMpr, () => {}, checks({}, {})), /REFUSED: this plan file was applied before \(rolled-back\)/);
  assert.equal(m.calls.length, calls, "nothing written");
});

test("a plan with STOP lines is refused before any check, not rolled back", async () => {
  const { P, m } = scenario();
  P.report.stops = ["Navigation: HomePage.page = A.SUB_Old"];
  const c = checks();
  await assert.rejects(applyChecked(m, P, noMpr, () => {}, c), /REFUSED: the plan has STOP lines/);
  assert.equal(c.seen.length, 0); assert.deepEqual(m.calls, []);
});

test("refused at the first write: a refusal (nothing changed), and the plan can be applied again", async () => {
  const { units, P, m } = scenario();
  const ops = m.ops; let refuse = true;
  m.ops = async (...a) => { if (refuse) throw new Error("the Developer is closed"); return ops(...a); };
  await assert.rejects(applyChecked(m, P, noMpr, () => {}, checks({})), /REFUSED at the first write; nothing was changed: the Developer is closed/);
  await asBefore(m, units);
  refuse = false;
  await applyChecked(m, P, noMpr, () => {}, checks({}, {}));
  assert.equal(P.outcome, "clean");
});

test("a check that throws after the change: kept and flagged, not exit 2", async () => {
  const { P, m } = scenario();
  let n = 0;
  await applyChecked(m, P, noMpr, () => {}, { check: async () => { if (n++) throw new Error("boom"); return { errors: [], unsure: [] }; }, mx: async () => [] });
  assert.equal(P.outcome, "kept-unconfirmed");
  assert.match(P.why.join("\n"), /couldn't answer for: .*\nboom/);
});

test("a menu item removed: the outcome says the menu was checked only by the read-back", async () => {
  const nav = { $ID: "nav", $UnitID: "nav", $Type: "Navigation$NavigationDocument", menu: { $ID: "mic", $Type: "Menus$MenuItemCollection", items: [
    { $ID: "mi", $Type: "Menus$MenuItem", items: [], action: { $ID: "pca", $Type: "Pages$PageClientAction", pageSettings: { $ID: "ps", $Type: "Pages$PageSettings", page: "A.P" } } }] } };
  const page = { $ID: "pg", $UnitID: "pg", $Type: "Pages$Page", $ModuleName: "A", $QualifiedName: "A.P", name: "P" };
  const units = [mod("A"), mod("B"), page, nav];
  const p = plan(index(units), { action: "delete", target: "A.P" });
  const P = { action: "delete", target: "A.P", report: p.report, steps: p.steps,
    snapshot: [nav, page].map((u) => ({ id: u.$ID, container: units[0].$ID, module: u.$ModuleName ?? null, unit: clone(u) })) };
  const m = fakeModel(units);
  const c = checks({}, {});
  await applyChecked(m, P, noMpr, () => {}, c);
  assert.equal(P.outcome, "clean");
  assert.match(P.why.join("\n"), /the menu changed: checked by the read-back/);
  assert.equal(c.seen.length, 0, "nothing the connection can be pointed at");
});

test("mx errors: a renamed or moved document's old error isn't new; a second copy of a line is", () => {
  const before = ["[error] [CE0148] \"x\" at Snippet 'A.Snip'", "[error] [CE1] \"y\" at Page 'A.P'"];
  assert.deepEqual(newMxErrors(before, ["[error] [CE0148] \"x\" at Snippet 'B.Snip'", "[error] [CE1] \"y\" at Page 'A.P'"], { moved: ["A.Snip -> B/Folder/Snip"] }), []);
  assert.deepEqual(newMxErrors(before, ["[error] [CE0148] \"x\" at Snippet 'A.Snip2'", "[error] [CE1] \"y\" at Page 'A.P'"], { renamed: ["A.Snip -> Snip2"] }), []);
  assert.deepEqual(newMxErrors(before, [...before, "[error] [CE1] \"y\" at Page 'A.P'"]), ["[error] [CE1] \"y\" at Page 'A.P'"]);
});

test("readCheckAll: with no summary (timed out), the ERRORS lines already printed still count", () => {
  const e = ["Microflows$Microflow:A.X", "Microflows$Microflow:A.Y", "Microflows$Microflow:A.Z"];
  const out = "CLEAN      Microflows$Microflow:A.X\nERRORS 1   Microflows$Microflow:A.Y\n           - The selected microflow 'Q' no longer exists.\ncheck-all.mjs stopped: SIGTERM";
  const r = readCheckAll(out, e);
  assert.deepEqual([r.errors, r.unsure], [["Microflows$Microflow:A.Y"], ["Microflows$Microflow:A.Z"]]);
  assert.deepEqual(readCheckAll("null", e).unsure, e, "valid JSON with no results is no answer");
});
