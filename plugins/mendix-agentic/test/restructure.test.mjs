// Deleting, renaming and moving documents (SPB-037): the plan restructure.mjs sends, worked out from a whole-model read.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { index, inverse, locate, plan, references } from "../skills/autonomous/scripts/restructure-core.mjs";

let n = 0;
const id = (p) => `${p}-${++n}`;
// a microflow: start -> one call per name -> end
function mf(module, name, calls = [], extra = {}) {
  const start = { $ID: id("s"), $Type: "Microflows$StartEvent" }, end = { $ID: id("e"), $Type: "Microflows$EndEvent" };
  const acts = calls.map((c) => ({ $ID: id("a"), $Type: "Microflows$ActionActivity", caption: c, autoGenerateCaption: false,
    action: { $ID: id("ca"), $Type: "Microflows$MicroflowCallAction", microflowCall: { $ID: id("mc"), $Type: "Microflows$MicroflowCall", microflow: c, parameterMappings: [] } } }));
  const chain = [start, ...acts, end];
  const uid = id("u");
  return { $ID: uid, $UnitID: uid, $Type: "Microflows$Microflow", $ModuleName: module, $QualifiedName: `${module}.${name}`, name,
    objectCollection: { $ID: id("oc"), $Type: "Microflows$MicroflowObjectCollection", objects: chain },
    flows: chain.slice(1).map((d, i) => ({ $ID: id("f"), $Type: "Microflows$SequenceFlow", origin: chain[i].$ID, destination: d.$ID, isErrorHandler: false })),
    allowedModuleRoles: [], ...extra };
}
const mod = (name, extra = {}) => ({ $ID: id("m"), $UnitID: "", $Type: "Projects$Module", name, ...extra });
function app(...units) {
  const mods = ["A", "B"].map((x) => mod(x));
  return [...mods, mod("Market", { fromAppStore: true }), mod("System"), ...units];
}
const calls = (u) => u.objectCollection.objects.filter((o) => o.action).map((o) => o.action.microflowCall.microflow);

test("delete: what only it used goes too; a kept caller has the call spliced out", () => {
  const caller = mf("B", "ACT_Caller", ["A.SUB_Target", "A.SUB_Shared"]);
  const all = app(mf("A", "SUB_Only"), mf("A", "SUB_Shared"), mf("A", "SUB_Target", ["A.SUB_Only", "A.SUB_Shared"]), caller, mf("B", "ACT_Other", ["A.SUB_Shared"]));
  const p = plan(index(all), { action: "delete", target: "A.SUB_Target" });
  assert.deepEqual(p.report.deletedAlong, ["A.SUB_Only"]);
  assert.deepEqual(p.report.stops, []);
  const ops = p.steps.find((s) => s.unitId === caller.$ID).ops;
  const act = caller.objectCollection.objects[1];
  assert.deepEqual(ops.map((o) => o.type), ["setProperty", "removeElement", "removeElement"]);
  assert.equal(ops[0].value, caller.objectCollection.objects[2].$ID, "the flow into the call now goes to what came after it");
  assert.equal(ops[2].elementId, act.$ID);
  assert.ok(p.steps.at(-1).kind === "delete", "the target is deleted last, after its dependents are fixed");
});

test("delete with --replace-with points callers at the replacement, caption too", () => {
  const caller = mf("B", "ACT_Caller", ["A.SUB_Old"]);
  const p = plan(index(app(mf("A", "SUB_Old"), mf("A", "SUB_New"), caller)), { action: "delete", target: "A.SUB_Old", replaceWith: "A.SUB_New" });
  const ops = p.steps.find((s) => s.unitId === caller.$ID).ops;
  assert.deepEqual(ops.map((o) => [o.propertyName, o.value]), [["microflow", "A.SUB_New"], ["caption", "A.SUB_New"]]);
});

test("a flagged-as-used document is never deleted along", () => {
  const p = plan(index(app(mf("A", "SUB_Kept", [], { markAsUsed: true }), mf("A", "SUB_Target", ["A.SUB_Kept"]))), { action: "delete", target: "A.SUB_Target" });
  assert.deepEqual(p.report.deletedAlong, []);
});

test("a reference that can't be taken out is a STOP", () => {
  const nav = { $ID: "nav", $UnitID: "nav", $Type: "Navigation$NavigationDocument", profiles: [{ $ID: "pr", $Type: "Navigation$NavigationProfile", homePage: { $ID: "hp", $Type: "Navigation$HomePage", page: "A.Home" } }] };
  const page = { $ID: "pg", $UnitID: "pg", $Type: "Pages$Page", $ModuleName: "A", $QualifiedName: "A.Home", name: "Home" };
  const p = plan(index(app(page, nav)), { action: "delete", target: "A.Home" });
  assert.equal(p.report.stops.length, 1);
  assert.match(p.report.stops[0], /HomePage\.page = A\.Home/);
});

test("a menu item and a button that used the deleted thing are removed", () => {
  const nav = { $ID: "nav", $UnitID: "nav", $Type: "Navigation$NavigationDocument", menu: { $ID: "mic", $Type: "Menus$MenuItemCollection", items: [
    { $ID: "mi", $Type: "Menus$MenuItem", items: [], action: { $ID: "pca", $Type: "Pages$PageClientAction", pageSettings: { $ID: "ps", $Type: "Pages$PageSettings", page: "A.P" } } }] } };
  const page = { $ID: "pg", $UnitID: "pg", $Type: "Pages$Page", $ModuleName: "A", $QualifiedName: "A.P", name: "P" };
  const host = { $ID: "h", $UnitID: "h", $Type: "Pages$Page", $ModuleName: "B", $QualifiedName: "B.Host", name: "Host", widgets: [
    { $ID: "btn", $Type: "Pages$ActionButton", name: "b1", action: { $ID: "mca", $Type: "Pages$PageClientAction", pageSettings: { $ID: "ps2", $Type: "Pages$PageSettings", page: "A.P" } } }] };
  const p = plan(index(app(page, nav, host)), { action: "delete", target: "A.P" });
  const removed = p.steps.flatMap((s) => s.ops ?? []).filter((o) => o.type === "removeElement").map((o) => o.elementId).sort();
  assert.deepEqual(removed, ["btn", "mi"]);
});

test("rename: every caller follows, parameters by prefix", () => {
  const caller = mf("B", "ACT_Caller", ["A.SUB_X"]);
  caller.objectCollection.objects[1].action.microflowCall.parameterMappings.push({ $ID: "pm", $Type: "Microflows$MicroflowCallParameterMapping", parameter: "A.SUB_X.Order", argument: "$Order" });
  const p = plan(index(app(mf("A", "SUB_X"), caller)), { action: "rename", target: "A.SUB_X", to: "SUB_Y" });
  const values = p.steps.flatMap((s) => s.ops).filter((o) => o.unitId === caller.$ID).map((o) => o.value).sort();
  assert.deepEqual(values, ["A.SUB_Y", "A.SUB_Y", "A.SUB_Y.Order"]);
});

test("refusals: Marketplace and System modules, a module rename, a clash", () => {
  const ix = index(app(mf("Market", "SUB_M"), mf("A", "SUB_X"), mf("A", "SUB_Y")));
  assert.throws(() => plan(ix, { action: "delete", target: "Market" }), /REFUSED.*Marketplace/);
  assert.throws(() => plan(ix, { action: "delete", target: "System" }), /REFUSED/);
  assert.doesNotThrow(() => plan(ix, { action: "delete", target: "Market", allowModule: ["Market"] }));
  assert.throws(() => plan(ix, { action: "rename", target: "A", to: "C" }), /MODULE_RENAME_FORBIDDEN/);
  assert.throws(() => plan(ix, { action: "rename", target: "A.SUB_X", to: "SUB_Y" }), /already exists/);
  assert.throws(() => plan(ix, { action: "rename", target: "A.SUB_X", to: "Bad.Name" }), /no dots/);
});

test("move across modules: copy, repoint callers, roles mapped by name, old deleted", () => {
  const sec = { $ID: "sec", $UnitID: "sec", $Type: "Security$ModuleSecurity", $ModuleName: "B", moduleRoles: [{ $ID: "r", name: "User" }] };
  const caller = mf("B", "ACT_Caller", ["A.SUB_X"]);
  const p = plan(index(app(mf("A", "SUB_X", [], { allowedModuleRoles: ["A.User", "A.Admin"] }), caller, sec)), { action: "move", target: "A.SUB_X", to: "B/Moved" });
  const copy = p.steps.find((s) => s.kind === "copy");
  assert.deepEqual([copy.module, copy.folders, copy.roles], ["B", ["Moved"], ["B.User"]]);
  assert.match(p.report.access[0], /A\.User, A\.Admin -> B\.User/);
  assert.equal(p.steps.find((s) => s.unitId === caller.$ID).ops[0].value, "B.SUB_X");
  assert.equal(p.steps.at(-1).kind, "delete");
});

test("delete a module: everything in it goes, callers outside are fixed", () => {
  const caller = mf("B", "ACT_Caller", ["A.SUB_1"]);
  const p = plan(index(app(mf("A", "SUB_1"), mf("A", "SUB_2", ["A.SUB_1"]), caller)), { action: "delete", target: "A" });
  assert.deepEqual(p.report.deleted.sort(), ["A", "A.SUB_1", "A.SUB_2"]);
  assert.equal(p.steps.filter((s) => s.kind === "ops").length, 1, "only the caller outside the module is fixed");
});

test("inverse puts back removed elements at their place and old values", () => {
  const u = mf("B", "ACT_Caller", ["A.SUB_T"]);
  const act = u.objectCollection.objects[1];
  const [into, out] = u.flows;
  const ops = [{ type: "setProperty", unitId: u.$ID, targetId: into.$ID, propertyName: "destination", value: out.destination },
    { type: "removeElement", unitId: u.$ID, elementId: out.$ID }, { type: "removeElement", unitId: u.$ID, elementId: act.$ID }];
  const back = inverse(u, ops);
  assert.deepEqual(back.map((o) => o.type), ["createElement", "insertElement", "createElement", "insertElement", "setProperty"]);
  assert.deepEqual([back[1].propertyName, back[1].index, back[1].elementId], ["objects", 1, act.$ID]);
  assert.deepEqual([back[3].propertyName, back[3].index], ["flows", 1]);
  assert.equal(back[4].value, act.$ID);
  assert.equal(locate(u, act.$ID).parentId, u.objectCollection.$ID);
});

test("references skips the units it's told to and finds names under a name", () => {
  const all = [mf("A", "X", ["A.Y"]), mf("A", "Z", ["A.Y"])];
  assert.equal(references(all, (v) => v === "A.Y").length, 2); // the call in each; captions are free text
  assert.equal(references(all, (v) => v === "A.Y", new Set([all[0].$ID])).length, 1);
});
