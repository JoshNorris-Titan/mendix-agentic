// Deleting, renaming and moving documents (SPB-037): the plan restructure.mjs sends, worked out from a whole-model read.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { index, inverse, locate, plan, references, replaceName, usesModule, usesName } from "../skills/autonomous/scripts/restructure-core.mjs";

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

// ---- SPB-040: nanoflows, snippets, enumerations and constants ----
const doc = (type, module, name, extra = {}) => { const uid = id("d"); return { $ID: uid, $UnitID: uid, $Type: type, $ModuleName: module, $QualifiedName: `${module}.${name}`, name, ...extra }; };
// a microflow whose one activity logs with node `expr`
function logFlow(module, name, expr) {
  const u = mf(module, name, ["X.Placeholder"]);
  const act = u.objectCollection.objects[1];
  act.action = { $ID: id("la"), $Type: "Microflows$LogMessageAction", node: expr, messageTemplate: { $ID: id("mt"), $Type: "Microflows$StringTemplate", text: "hi", arguments: [] } };
  return u;
}
const settings = (constant) => ({ $ID: "ps", $UnitID: "ps", $Type: "Settings$ProjectSettings", settingsParts: [{ $ID: "cs", $Type: "Settings$ConfigurationSettings", configurations: [
  { $ID: "cf", $Type: "Settings$Configuration", name: "Default", constantValues: [{ $ID: "cv", $Type: "Settings$ConstantValue", constant, sharedOrPrivateValue: { $ID: "sv", $Type: "Settings$SharedValue", value: "x" } }] }] }] });

test("names are found as whole tokens, inside expressions, never inside string literals", () => {
  assert.ok(usesName("getKey(A.Enum.Low)", ["A.Enum"]));
  assert.ok(usesName("@A.Const + 'x'", ["A.Const"]));
  assert.ok(!usesName("A.EnumOther.Low", ["A.Enum"]));
  assert.ok(!usesName("BA.Enum", ["A.Enum"]));
  assert.ok(!usesName("'A.Const' + 'it''s'", ["A.Const"]));
  assert.equal(replaceName("'A.Enum' + getKey(A.Enum.Low)", "A.Enum", "B.Enum"), "'A.Enum' + getKey(B.Enum.Low)");
  assert.equal(replaceName("A.X", "A.X", "B.$&"), "B.$&", "the new name is taken literally");
  assert.ok(usesModule("$o/A.Assoc", "A") && !usesModule("BA.X", "A") && !usesModule("'A.X'", "A"));
});

test("rename an enumeration or a constant: expressions and run configurations follow", () => {
  const f = logFlow("B", "ACT_Log", "getKey(A.Level.High) + @A.Key");
  const ps = settings("A.Key");
  const all = app(doc("Enumerations$Enumeration", "A", "Level"), doc("Constants$Constant", "A", "Key"), f, ps);
  const e = plan(index(all), { action: "rename", target: "A.Level", to: "Severity" });
  assert.deepEqual(e.steps.flatMap((s) => s.ops).filter((o) => o.unitId === f.$ID).map((o) => o.value), ["getKey(A.Severity.High) + @A.Key"]);
  const c = plan(index(all), { action: "rename", target: "A.Key", to: "Token" });
  const vals = c.steps.slice(1).flatMap((s) => s.ops).map((o) => o.value).sort();
  assert.deepEqual(vals, ["A.Token", "getKey(A.Level.High) + @A.Token"]);
});

test("delete an enumeration used in an expression or as a type: STOP; --replace-with rewrites instead", () => {
  const f = logFlow("B", "ACT_Log", "getKey(A.Level.High)");
  const dm = { $ID: "dm", $UnitID: "dm", $Type: "DomainModels$DomainModel", $ModuleName: "B", entities: [{ $ID: "en", $Type: "DomainModels$Entity", name: "E", attributes: [
    { $ID: "at", $Type: "DomainModels$Attribute", name: "L", type: { $ID: "ty", $Type: "DomainModels$EnumerationAttributeType", enumeration: "A.Level" } }] }] };
  const all = app(doc("Enumerations$Enumeration", "A", "Level"), doc("Enumerations$Enumeration", "A", "Level2"), f, dm);
  const p = plan(index(all), { action: "delete", target: "A.Level" });
  assert.equal(p.report.stops.length, 2);
  assert.ok(p.report.stops.some((s) => /inside an expression/.test(s)) && p.report.stops.some((s) => /as a type or setting/.test(s)));
  assert.ok(!p.steps.some((s) => s.ops?.some((o) => o.type === "removeElement")), "the log activity is not spliced out");
  const r = plan(index(all), { action: "delete", target: "A.Level", replaceWith: "A.Level2" });
  assert.deepEqual(r.report.stops, []);
  assert.deepEqual(r.steps.flatMap((s) => s.ops ?? []).map((o) => o.value).sort(), ["A.Level2", "getKey(A.Level2.High)"]);
});

test("an expression that is only the name is a STOP, not a call to splice out", () => {
  const f = logFlow("B", "ACT_Log", "A.Key");
  const p = plan(index(app(doc("Constants$Constant", "A", "Key"), f)), { action: "delete", target: "A.Key" });
  assert.equal(p.report.stops.length, 1);
  assert.ok(!p.steps.some((s) => s.ops));
});

test("delete a constant: its run-configuration values go with it", () => {
  const p = plan(index(app(doc("Constants$Constant", "A", "Key"), settings("A.Key"))), { action: "delete", target: "A.Key" });
  assert.deepEqual(p.report.stops, []);
  assert.deepEqual(p.steps[0].ops, [{ type: "removeElement", unitId: "ps", elementId: "cv" }]);
  assert.match(p.report.fixed[0], /run configuration 'Default'/);
});

test("delete a snippet: taken off kept pages; on a layout it's a STOP; the only page using one takes it along", () => {
  const call = (sn) => ({ $ID: id("w"), $Type: "Pages$SnippetCallWidget", name: "snippetCall1", snippetCall: { $ID: id("sc"), $Type: "Pages$SnippetCall", snippet: sn, parameterMappings: [] } });
  const host = doc("Pages$Page", "B", "Host", { widgets: [call("A.Snip")] });
  const lay = doc("Pages$Layout", "B", "Lay", { widgets: [call("A.Snip")] });
  const p = plan(index(app(doc("Pages$Snippet", "A", "Snip"), host)), { action: "delete", target: "A.Snip" });
  assert.deepEqual(p.steps[0].ops, [{ type: "removeElement", unitId: host.$ID, elementId: host.widgets[0].$ID }]);
  const l = plan(index(app(doc("Pages$Snippet", "A", "Snip"), lay)), { action: "delete", target: "A.Snip" });
  assert.match(l.report.stops[0], /layout/);
  const only = doc("Pages$Page", "A", "OnlyUser", { widgets: [call("A.Snip2")] });
  const o = plan(index(app(doc("Pages$Snippet", "A", "Snip2"), only)), { action: "delete", target: "A.OnlyUser" });
  assert.deepEqual(o.report.deletedAlong, ["A.Snip2"]);
});

test("delete a nanoflow: a nanoflow call is spliced out, a button that ran it removed", () => {
  const nf = (module, name, calls = []) => {
    const u = mf(module, name, []); u.$Type = "Microflows$Nanoflow";
    const [start, end] = u.objectCollection.objects;
    const acts = calls.map((c) => ({ $ID: id("a"), $Type: "Microflows$ActionActivity", caption: "", autoGenerateCaption: true, action: { $ID: id("nca"), $Type: "Microflows$NanoflowCallAction", nanoflowCall: { $ID: id("nc"), $Type: "Microflows$NanoflowCall", nanoflow: c, parameterMappings: [] } } }));
    const chain = [start, ...acts, end]; u.objectCollection.objects = chain;
    u.flows = chain.slice(1).map((d, i) => ({ $ID: id("f"), $Type: "Microflows$SequenceFlow", origin: chain[i].$ID, destination: d.$ID, isErrorHandler: false }));
    return u;
  };
  const caller = nf("B", "ACT_Caller", ["A.NF"]);
  const host = doc("Pages$Page", "B", "Host", { widgets: [{ $ID: "btn", $Type: "Pages$ActionButton", name: "b", action: { $ID: "cna", $Type: "Pages$CallNanoflowClientAction", nanoflow: "A.NF" } }] });
  const p = plan(index(app(nf("A", "NF"), caller, host)), { action: "delete", target: "A.NF" });
  assert.deepEqual(p.report.stops, []);
  const removed = p.steps.flatMap((s) => s.ops ?? []).filter((o) => o.type === "removeElement").map((o) => o.elementId);
  assert.ok(removed.includes("btn") && removed.includes(caller.objectCollection.objects[1].$ID));
});

test("delete --replace-with a constant: a configuration that already has the replacement's value drops the old one", () => {
  const ps = settings("A.Key");
  ps.settingsParts[0].configurations[0].constantValues.push({ $ID: "cv2", $Type: "Settings$ConstantValue", constant: "A.Key2", sharedOrPrivateValue: { $ID: "sv2", $Type: "Settings$SharedValue", value: "y" } });
  const p = plan(index(app(doc("Constants$Constant", "A", "Key"), doc("Constants$Constant", "A", "Key2"), ps)), { action: "delete", target: "A.Key", replaceWith: "A.Key2" });
  assert.deepEqual(p.steps[0].ops, [{ type: "removeElement", unitId: "ps", elementId: "cv" }]);
});

test("two calls in a row to what is deleted: STOP, not a splice aimed at a removed flow", () => {
  const caller = mf("B", "ACT_Caller", ["A.T", "A.T"]);
  const p = plan(index(app(mf("A", "T"), caller)), { action: "delete", target: "A.T" });
  assert.equal(p.report.stops.length, 1);
  assert.match(p.report.stops[0], /next to each other/);
});

test("two calls to what is deleted with another call between them: both spliced", () => {
  const caller = mf("B", "ACT_Caller", ["A.T", "A.Other", "A.T"]);
  const p = plan(index(app(mf("A", "T"), mf("A", "Other"), caller)), { action: "delete", target: "A.T" });
  assert.deepEqual(p.report.stops, []);
  assert.equal(p.steps.filter((s) => s.unitId === caller.$ID).length, 2);
});

// task queues (SPB-051): a call that runs on a queue holds the queue's name in queueSettings.queue
const queue = (module, name) => ({ $ID: id("q"), $UnitID: id("qu"), $Type: "Queues$Queue", $ModuleName: module, $QualifiedName: `${module}.${name}`, name,
  config: { $ID: id("qc"), $Type: "Queues$BasicQueueConfig", parallelismExpression: "1", clusterWide: false } });
function onQueue(flow, q) {
  const call = flow.objectCollection.objects.find((o) => o.action).action.microflowCall;
  call.queueSettings = { $ID: id("qs"), $Type: "Queues$QueueSettings", queue: q, retry: null };
  return call;
}

test("rename a queue: every call on it follows", () => {
  const caller = mf("B", "ACT_Caller", ["A.SUB_Work"]);
  const call = onQueue(caller, "A.Batch");
  const p = plan(index(app(queue("A", "Batch"), mf("A", "SUB_Work"), caller)), { action: "rename", target: "A.Batch", to: "Bulk" });
  assert.deepEqual(p.report.stops, []);
  const ops = p.steps.find((s) => s.unitId === caller.$ID).ops;
  assert.deepEqual(ops.map((o) => [o.targetId, o.propertyName, o.value]), [[call.queueSettings.$ID, "queue", "A.Bulk"]]);
});

test("delete a queue in use: each call is taken off it (runs right away), not spliced out, not a STOP", () => {
  const caller = mf("B", "ACT_Caller", ["A.SUB_Work"]);
  const call = onQueue(caller, "A.Batch");
  const p = plan(index(app(queue("A", "Batch"), mf("A", "SUB_Work"), caller)), { action: "delete", target: "A.Batch" });
  assert.deepEqual(p.report.stops, []);
  assert.deepEqual(p.report.deletedAlong, [], "the queued microflow is still called, so it stays");
  const ops = p.steps.find((s) => s.unitId === caller.$ID).ops;
  assert.deepEqual(ops, [{ type: "setProperty", unitId: caller.$ID, targetId: call.$ID, propertyName: "queueSettings", value: null }]);
  assert.match(p.report.fixed[0], /off the task queue A\.Batch/);
  assert.equal(p.steps.at(-1).kind, "delete");
});

test("delete a queue --replace-with another: the calls move to it", () => {
  const caller = mf("B", "ACT_Caller", ["A.SUB_Work"]);
  const call = onQueue(caller, "A.Batch");
  const p = plan(index(app(queue("A", "Batch"), queue("A", "Bulk"), mf("A", "SUB_Work"), caller)), { action: "delete", target: "A.Batch", replaceWith: "A.Bulk" });
  const ops = p.steps.find((s) => s.unitId === caller.$ID).ops;
  assert.deepEqual(ops.map((o) => [o.targetId, o.propertyName, o.value]), [[call.queueSettings.$ID, "queue", "A.Bulk"]]);
});

// scheduled events (SPB-052): an event holds the microflow it runs in its own `microflow` property
const event = (module, name, runs) => ({ $ID: id("ev"), $UnitID: id("evu"), $Type: "ScheduledEvents$ScheduledEvent", $ModuleName: module, $QualifiedName: `${module}.${name}`, name,
  microflow: runs, enabled: false, timeZone: "Server", schedule: { $ID: id("sc"), $Type: "ScheduledEvents$DaySchedule", hourOfDay: 4, minuteOfHour: 0 } });

test("delete a microflow a scheduled event runs: the event is deleted too and listed, not a STOP", () => {
  const ev = event("B", "SE_Nightly", "A.SCH_Cleanup");
  const p = plan(index(app(mf("A", "SCH_Cleanup"), ev)), { action: "delete", target: "A.SCH_Cleanup" });
  assert.deepEqual(p.report.stops, []);
  assert.deepEqual(p.report.deletedEvents, ["B.SE_Nightly"]);
  assert.deepEqual(p.report.deletedAlong, [], "listed as an event, not as something nothing else used");
  assert.ok(p.steps.some((s) => s.kind === "delete" && s.unitId === ev.$ID), "the event is deleted");
  assert.equal(p.steps.filter((s) => s.kind === "ops").length, 0, "nothing is edited in the event");
});

test("delete with --replace-with: the event is pointed at the replacement and kept", () => {
  const ev = event("B", "SE_Nightly", "A.SCH_Cleanup");
  const p = plan(index(app(mf("A", "SCH_Cleanup"), mf("A", "SCH_Cleanup2"), ev)), { action: "delete", target: "A.SCH_Cleanup", replaceWith: "A.SCH_Cleanup2" });
  assert.deepEqual(p.report.deletedAlong, []);
  const ops = p.steps.find((s) => s.unitId === ev.$ID).ops;
  assert.deepEqual(ops.map((o) => [o.targetId, o.propertyName, o.value]), [[ev.$ID, "microflow", "A.SCH_Cleanup2"]]);
});

test("delete with --replace-with a microflow that takes parameters: STOP for the event", () => {
  const ev = event("B", "SE_Nightly", "A.SCH_Cleanup");
  const withParam = mf("A", "SUB_WithParam");
  withParam.objectCollection.objects.push({ $ID: id("p"), $Type: "Microflows$MicroflowParameterObject", name: "Order" });
  const p = plan(index(app(mf("A", "SCH_Cleanup"), withParam, ev)), { action: "delete", target: "A.SCH_Cleanup", replaceWith: "A.SUB_WithParam" });
  assert.equal(p.report.stops.length, 1);
  assert.match(p.report.stops[0], /takes Order; an event can only run a microflow with no parameters/);
});

test("rename a microflow a scheduled event runs: the event follows; renaming the event itself works", () => {
  const ev = event("B", "SE_Nightly", "A.SCH_Cleanup");
  const all = app(mf("A", "SCH_Cleanup"), ev);
  const p = plan(index(all), { action: "rename", target: "A.SCH_Cleanup", to: "SCH_Purge" });
  assert.deepEqual(p.steps.find((s) => s.unitId === ev.$ID).ops.map((o) => [o.propertyName, o.value]), [["microflow", "A.SCH_Purge"]]);
  const q = plan(index(all), { action: "rename", target: "B.SE_Nightly", to: "SE_Purge" });
  assert.deepEqual(q.steps.map((s) => s.what), ["rename B.SE_Nightly to SE_Purge"]);
});

test("delete the module a scheduled event lives in: the event goes with it, deleted once", () => {
  const ev = event("B", "SE_Nightly", "A.SCH_Cleanup");
  const p = plan(index(app(mf("A", "SCH_Cleanup"), ev)), { action: "delete", target: "B" });
  assert.equal(p.steps.filter((s) => s.unitId === ev.$ID).length, 0, "no step of its own: it goes with its module");
});
