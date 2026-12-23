// SPB-255: puts the test content in the base app the per-version test apps are copied from (apps.json "throwaway-base",
// made with Studio Pro 11.12.2's mx create-project). Open it first: open-app.ps1 -App throwaway-base.
// Everything goes in MyFirstModule through the model service, and is read back; what's already there is left alone, so
// it can be run again. Save in Studio Pro, or close it, and run mx check afterwards.
//   module role Manager and user role Manager; security at Production, strict mode on
//   entities Customer and Order, association Order_Customer, an access rule per role on each (Order: a row constraint)
//   page Order_Page (opened by Manager only), a copy of Home_Web; layout Proof_Layout
//   queue Order_Queue; microflows SUB_Order_Target and ACT_Order_Caller (calls the target)
//   constant ApiSecret, private in a second run configuration "Private" that isn't the active one: the value is per
//   machine and per folder, so in the active configuration every fresh copy would refuse to commit (CE7159)
//   with the Unit Testing module in the app (Marketplace 390, 10.0.8: mx module-import, then mx update-widgets, mx
//   rename-design-properties, and a commit before Studio Pro opens it): SUB_Number_Double and a unit test that calls
//   it, the TestRunner role on Administrator, the module's Startup as the after-startup flow. Skipped without it.
// Usage: node planning/tools/fill-version-base.mjs [app]
import crypto from "node:crypto";
import fs from "node:fs";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";
import { associationElement, entityElement } from "../../plugins/mendix-agentic/skills/autonomous/scripts/json-mapping.mjs";
import { copyClient } from "./copy-client.mjs";

const app = process.argv[2] ?? "throwaway-base", MOD = "MyFirstModule";
const c = copyClient(app), id = () => crypto.randomUUID();
const one = async (type, test) => { const u = (await c.list(type)).find(test ?? (() => true)); return u && c.get(u.$ID); };
const inMod = (type) => one(type, (u) => u.$ModuleName === MOD);
const doc = (type, name) => one(type, (u) => u.$QualifiedName === `${MOD}.${name}`);
// the suite's entity and association shapes come without ids: every element gets a new one
const ids = (v) => Array.isArray(v) ? v.map(ids) : v && typeof v === "object" ? { ...(v.$Type && { $ID: id() }), ...Object.fromEntries(Object.entries(v).filter(([k]) => k !== "$ID").map(([k, x]) => [k, ids(x)])) } : v;
const insert = (u, propertyName, index, el, target = u.$ID) => [{ type: "createElement", element: el },
  { type: "insertElement", unitId: u.$ID, targetId: target, propertyName, index, elementId: el.$ID }];
const set = (u, propertyName, value, target = u.$ID) => ({ type: "setProperty", unitId: u.$ID, targetId: target, propertyName, value });
const must = (what, ok) => { if (!ok) throw new Error(`${what}: not there after the write`); console.log(`ok  ${what}`); };
async function make(type, name, unit) {
  if (!(await doc(type, name))) await c.create(freshIds({ ...unit, name }), MOD);
  must(`${type} ${name}`, await doc(type, name));
}

// roles and security
let ms = await inMod("Security$ModuleSecurity");
if (!ms.moduleRoles.some((r) => r.name === "Manager")) await c.ops(ms.$ID, insert(ms, "moduleRoles", ms.moduleRoles.length, { $ID: id(), $Type: "Security$ModuleRole", name: "Manager", description: "" }));
ms = await inMod("Security$ModuleSecurity"); must("module role Manager", ms.moduleRoles.some((r) => r.name === "Manager"));
let ps = await one("Security$ProjectSecurity");
if (!ps.userRoles.some((r) => r.name === "Manager")) await c.ops(ps.$ID, insert(ps, "userRoles", ps.userRoles.length,
  { $ID: id(), $Type: "Security$UserRole", guid: id(), name: "Manager", description: "", moduleRoles: ["System.User", "Administration.User", "FeedbackModule.User", `${MOD}.User`, `${MOD}.Manager`], manageAllRoles: false, manageableRoles: [], manageUsersWithoutRoles: false, checkSecurity: true }));
await c.ops(ps.$ID, [set(ps, "securityLevel", "CheckEverything"), set(ps, "strictMode", true)]);
ps = await one("Security$ProjectSecurity");
must("user role Manager, Production, strict", ps.userRoles.some((r) => r.name === "Manager") && ps.securityLevel === "CheckEverything" && ps.strictMode);

// entities, association, access rules
let dm = await inMod("DomainModels$DomainModel");
for (const [i, [name, attributes]] of [["Customer", [["Name", "String"]]], ["Order", [["Number", "String"], ["Amount", "Decimal"], ["Shipped", "Boolean"]]]].entries()) {
  if (dm.entities.some((e) => e.name === name)) continue;
  const el = entityElement({ name, attributes: attributes.map(([n, type]) => ({ name: n, type })) }, { x: 100 + i * 300, y: 60 });
  el.generalization.persistable = true;
  for (const a of el.attributes) { if (a.type.$Type === "DomainModels$StringAttributeType") a.type.length = 200; if (a.type.$Type === "DomainModels$DecimalAttributeType") a.value.defaultValue = "0"; }
  await c.ops(dm.$ID, insert(dm, "entities", dm.entities.length, ids(el)));
  dm = await inMod("DomainModels$DomainModel"); must(`entity ${name}`, dm.entities.some((e) => e.name === name));
}
const ent = (n) => dm.entities.find((e) => e.name === n);
if (!dm.associations.some((a) => a.name === "Order_Customer")) await c.ops(dm.$ID, insert(dm, "associations", dm.associations.length, { ...ids(associationElement({ name: "Order_Customer" }, ent("Order").$ID, ent("Customer").$ID)), parent: ent("Order").$ID, child: ent("Customer").$ID }));
dm = await inMod("DomainModels$DomainModel"); must("association Order_Customer", dm.associations.some((a) => a.name === "Order_Customer"));
for (const [e, members] of [["Customer", ["Name"]], ["Order", ["Number", "Amount", "Shipped", "Order_Customer"]]])
  for (const role of ["User", "Manager"]) {
    if (ent(e).accessRules.some((r) => r.moduleRoles.includes(`${MOD}.${role}`))) continue;
    const rule = { $ID: id(), $Type: "DomainModels$AccessRule", moduleRoles: [`${MOD}.${role}`], documentation: "", allowCreate: role === "Manager", allowDelete: false, defaultMemberAccessRights: "None", xPathConstraintCaption: "",
      xPathConstraint: e === "Order" && role === "User" ? "[Shipped = false()]" : "",
      memberAccesses: members.map((n) => ({ $ID: id(), $Type: "DomainModels$MemberAccess", attribute: n.includes("_") ? "" : `${MOD}.${e}.${n}`, association: n.includes("_") ? `${MOD}.${n}` : "", accessRights: role === "Manager" ? "ReadWrite" : "ReadOnly" })) };
    await c.ops(dm.$ID, insert(dm, "accessRules", ent(e).accessRules.length, rule, ent(e).$ID));
    dm = await inMod("DomainModels$DomainModel"); must(`access rule ${e} for ${role}`, ent(e).accessRules.some((r) => r.moduleRoles.includes(`${MOD}.${role}`) && r.memberAccesses.length === members.length));
  }

// page, layout, queue, microflows, constant
await make("Pages$Page", "Order_Page", { ...(await doc("Pages$Page", "Home_Web")), url: "", allowedRoles: [`${MOD}.Manager`] });
const look = () => ({ $ID: id(), $Type: "Pages$Appearance", class: "", style: "", designProperties: [], dynamicClasses: "" });
await make("Pages$Layout", "Proof_Layout", { $ID: id(), $Type: "Pages$Layout", documentation: "", excluded: false, exportLevel: "Hidden", canvasWidth: 800, canvasHeight: 600, appearance: look(),
  content: { $ID: id(), $Type: "Pages$WebLayoutContent", layoutCall: null, layoutType: "Responsive", widgets: [{ $ID: id(), $Type: "Pages$Placeholder", name: "Main", appearance: look(), tabIndex: 0 }] } });
await make("Queues$Queue", "Order_Queue", { $ID: id(), $Type: "Queues$Queue", documentation: "", excluded: false, config: { $ID: id(), $Type: "Queues$BasicQueueConfig", parallelismExpression: "1", clusterWide: false } });
const fx = JSON.parse(fs.readFileSync(new URL("fixtures/spb051-flows-11.12.6.json", import.meta.url), "utf8"));
await make("Microflows$Microflow", "SUB_Order_Target", { ...fx.MF_SPB021_Target, allowedModuleRoles: [] });
const caller = structuredClone(fx.MF_SPB021_Caller);
caller.objectCollection.objects.find((o) => o.action?.$Type === "Microflows$MicroflowCallAction").action.microflowCall.microflow = `${MOD}.SUB_Order_Target`;
await make("Microflows$Microflow", "ACT_Order_Caller", { ...caller, allowedModuleRoles: [`${MOD}.Manager`] });
await make("Constants$Constant", "ApiSecret", { $ID: id(), $Type: "Constants$Constant", type: { $ID: id(), $Type: "DataTypes$StringType" }, documentation: "", excluded: false, exportLevel: "Hidden", defaultValue: "", exposedToClient: false });
const conf = async () => { const st = await one("Settings$ProjectSettings"); return [st, st.settingsParts.find((x) => x.$Type === "Settings$ConfigurationSettings")]; };
let [st, cs] = await conf();
if (!cs.configurations.some((x) => x.name === "Private")) {
  const el = { ...freshIds({ ...cs.configurations[0], constantValues: [], customSettings: [] }), name: "Private", runtimePortNumber: 8100, adminPortNumber: 8110, applicationRootUrl: "http://localhost:8100/" };
  await c.ops(st.$ID, insert(st, "configurations", cs.configurations.length, el, cs.$ID)); [st, cs] = await conf();
}
let pc = cs.configurations.find((x) => x.name === "Private");
if (!pc.constantValues.length) await c.ops(st.$ID, insert(st, "constantValues", 0, { $ID: id(), $Type: "Settings$ConstantValue", constant: `${MOD}.ApiSecret`, sharedOrPrivateValue: { $ID: id(), $Type: "Settings$PrivateValue" } }, pc.$ID));
[st, cs] = await conf(); pc = cs.configurations.find((x) => x.name === "Private");
must("private constant ApiSecret in configuration Private", pc.constantValues[0]?.sharedOrPrivateValue?.$Type === "Settings$PrivateValue");

// unit test
if (await one("Projects$Module", (u) => u.name === "UnitTesting")) {
  const at = (type, x, more) => ({ $ID: id(), $Type: `Microflows$${type}`, relativeMiddlePoint: { x, y: 200 }, size: { width: 20, height: 20 }, ...more });
  const call = (x, microflow, args, result = "") => at("ActionActivity", x, { size: { width: 120, height: 60 }, disabled: false, caption: "Activity", autoGenerateCaption: true, backgroundColor: "Default", documentation: "",
    action: { $ID: id(), $Type: "Microflows$MicroflowCallAction", errorHandlingType: "Rollback", useReturnVariable: !!result, outputVariableName: result,
      microflowCall: { $ID: id(), $Type: "Microflows$MicroflowCall", queueSettings: null, microflow, parameterMappings: Object.entries(args).map(([n, argument]) => ({ $ID: id(), $Type: "Microflows$MicroflowCallParameterMapping", parameter: `${microflow}.${n}`, argument })) } } });
  // the shell (texts, settings) is the fixture's; its objects and flows are replaced, start to end in a line
  const flow = (steps, extra = [], type = "DataTypes$VoidType", returnValue = "") => {
    const line = [at("StartEvent", 0), ...steps, at("EndEvent", 200 + steps.length * 200, { returnValue, documentation: "" })], t = fx.MF_SPB021_Target;
    return { ...t, documentation: "", microflowReturnType: { $ID: id(), $Type: type }, objectCollection: { ...t.objectCollection, objects: [...line, ...extra] },
      flows: line.slice(1).map((to, i) => ({ ...ids(t.flows[0]), origin: line[i].$ID, destination: to.$ID })) };
  };
  await make("Microflows$Microflow", "SUB_Number_Double", flow([], [at("MicroflowParameterObject", 0, { size: { width: 30, height: 30 }, variableType: { $ID: id(), $Type: "DataTypes$IntegerType" }, name: "Number", documentation: "", hasVariableNameBeenChanged: false, isRequired: true, defaultValue: "" })], "DataTypes$IntegerType", "$Number * 2"));
  await make("Microflows$Microflow", "UT_SUB_Number_Double_Doubles", flow([
    call(200, `${MOD}.SUB_Number_Double`, { Number: "21" }, "Result"),
    call(400, "UnitTesting.ReportStep", { Message: "'Doubling 21 gave ' + toString($Result)" }),
    call(600, "UnitTesting.AssertUsingExpression", { Name: "'21 doubled is 42'", Expression: "$Result = 42", FailureMessage: "'Expected 42, got ' + toString($Result)", StopOnFailure: "true" })]));
  const RUNNER = "UnitTesting.TestRunner", admin = async () => { ps = await one("Security$ProjectSecurity"); return ps.userRoles.find((r) => r.name === "Administrator"); };
  const a = await admin();
  if (!a.moduleRoles.includes(RUNNER)) await c.ops(ps.$ID, [set(ps, "moduleRoles", [...a.moduleRoles, RUNNER], a.$ID)]);
  must("TestRunner on Administrator", (await admin()).moduleRoles.includes(RUNNER));
  const runtime = async () => { st = await one("Settings$ProjectSettings"); return st.settingsParts.find((x) => x.$Type === "Settings$RuntimeSettings"); };
  const rt = await runtime();
  await c.ops(st.$ID, [set(st, "afterStartupMicroflow", "UnitTesting.Startup", rt.$ID)]);
  must("after startup UnitTesting.Startup", (await runtime()).afterStartupMicroflow === "UnitTesting.Startup");
}
