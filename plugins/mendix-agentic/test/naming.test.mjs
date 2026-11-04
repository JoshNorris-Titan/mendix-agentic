// The write-time naming check: runs naming-check.mjs as Claude Code would (one JSON event on
// stdin, answer on stdout) against a throwaway starter workspace. Run with:
//   node --test plugins/mendix-agentic/test/naming.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = path.join(ROOT, "hooks", "naming-check.mjs");
const RULES = JSON.parse(fs.readFileSync(path.join(ROOT, "rules", "naming.json"), "utf8"));

function runRaw(stdin, env) {
  const r = spawnSync("node", [HOOK], { input: stdin, encoding: "utf8", env: { ...process.env, ...env } });
  assert.equal(r.status, 0, `naming-check exited ${r.status}: ${r.stderr}`);
  return r.stdout ? JSON.parse(r.stdout) : null;
}
const run = (event, env) => runRaw(JSON.stringify(event), env);

function workspace() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-naming-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", naming: { rules: "starter" } }));
  return { ws, env: { CLAUDE_PROJECT_DIR: ws }, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

const decision = (out) => out && out.hookSpecificOutput && out.hookSpecificOutput.permissionDecision;
const reason = (out) => (out && out.hookSpecificOutput && out.hookSpecificOutput.permissionDecisionReason) || "";
const ev = (tool, tool_input) => ({ hook_event_name: "PreToolUse", tool_name: `mcp__mendix__${tool}`, tool_input });
const create = (...docs) => ev("ped_create_document", { documents: docs });
const mf = (name, moduleName = "Main", folderPath) => ({ documentType: "Microflows$Microflow", moduleName, documentName: name, folderPath, documentContent: { $Type: "Microflows$Microflow", name } });
const dm = (moduleName, ...operations) => ev("ped_update_document", { documentType: "DomainModels$DomainModel", documentName: moduleName, operations });

test("naming: well-named flows, enumerations and constants pass", () => {
  const w = workspace();
  try {
    for (const n of ["ACT_Order_Save", "SUB_Order_Total", "DS_Order_Overview", "NAV_Home", "VAL_Order", "SCE_Cleanup_Guarded", "ASU_Startup", "WFS_Approve", "WFA_Start", "NACT_Login", "NDS_Menu", "NOCH_Customer", "NSUB_Refresh"]) {
      assert.equal(run(create(mf(n)), w.env), null, n);
    }
    assert.equal(run(create(mf("UT_ACT_Order_Save_RejectsEmpty", "Core", "995. Unit Tests/Order")), w.env), null);
    assert.equal(run(create({ documentType: "Enumerations$Enumeration", moduleName: "Main", documentName: "ENUM_OrderStatus", documentContent: { $Type: "Enumerations$Enumeration" } }), w.env), null);
    assert.equal(run(create({ documentType: "Constants$Constant", moduleName: "Core", documentName: "CONST_IsTestEnv", folderPath: "998. Configuration", documentContent: { $Type: "Constants$Constant", type: "Boolean", defaultValue: "False" } }), w.env), null);
  } finally { w.done(); }
});

test("naming: a flow without a purpose prefix is denied and the rule is named", () => {
  const w = workspace();
  try {
    const out = run(create(mf("SaveOrder")), w.env);
    assert.equal(decision(out), "deny");
    assert.match(reason(out), /NAME-FLOW-PREFIX/);
    assert.match(reason(out), /Main\.SaveOrder/);
  } finally { w.done(); }
});

test("naming: event-handler and calculation prefixes are denied", () => {
  const w = workspace();
  try {
    for (const n of ["ACO_Order", "BCO_Order", "CAL_Total"]) {
      const out = run(create(mf(n)), w.env);
      assert.equal(decision(out), "deny", n);
      assert.match(reason(out), /NAME-FLOW-FORBIDDEN/, n);
    }
  } finally { w.done(); }
});

test("naming: enumeration and constant prefixes", () => {
  const w = workspace();
  try {
    const e = run(create({ documentType: "Enumerations$Enumeration", moduleName: "Main", documentName: "OrderStatus", documentContent: {} }), w.env);
    assert.equal(decision(e), "deny");
    assert.match(reason(e), /NAME-ENUM-PREFIX/);
    const c = run(create({ documentType: "Constants$Constant", moduleName: "Core", documentName: "ApiUrl", documentContent: {} }), w.env);
    assert.equal(decision(c), "deny");
    assert.match(reason(c), /NAME-CONST-PREFIX/);
  } finally { w.done(); }
});

test("naming: one bad document in a batch denies the batch and names only it", () => {
  const w = workspace();
  try {
    const out = run(create(mf("ACT_Good"), mf("Bad")), w.env);
    assert.equal(decision(out), "deny");
    assert.match(reason(out), /Main\.Bad/);
    assert.doesNotMatch(reason(out), /ACT_Good/);
  } finally { w.done(); }
});

test("naming: boolean attributes on a new entity and on an attribute add", () => {
  const w = workspace();
  try {
    const entity = (attrs) => ({ path: "/entities", operation: { type: "add", value: { $Type: "DomainModels$Entity", name: "Order", attributes: attrs } } });
    assert.equal(run(dm("Main", entity([{ name: "IsActive", type: "Boolean" }, { name: "Notes", type: "String" }])), w.env), null);
    const bad = run(dm("Main", entity([{ name: "Active", type: "Boolean" }])), w.env);
    assert.equal(decision(bad), "deny");
    assert.match(reason(bad), /NAME-BOOLEAN-PREFIX/);
    assert.match(reason(bad), /Main\.Order\.Active/);
    assert.equal(decision(run(dm("Main", entity([{ name: "Island", type: "Boolean" }])), w.env)), "deny", "Is must be followed by a capital");

    const addAttr = (value) => dm("Main", { path: "/entities/2/attributes", operation: { type: "add", value } });
    assert.equal(decision(run(addAttr({ $Type: "DomainModels$Attribute", name: "Approved", type: "Boolean" }), w.env)), "deny");
    assert.equal(decision(run(addAttr({ $Type: "DomainModels$Attribute", name: "Approved", type: { $Type: "DomainModels$BooleanAttributeType" } }), w.env)), "deny");
    assert.equal(run(addAttr({ $Type: "DomainModels$Attribute", name: "HasApproval", type: "Boolean" }), w.env), null);
    assert.equal(run(addAttr({ $Type: "DomainModels$Attribute", name: "Approved", type: "String" }), w.env), null);
  } finally { w.done(); }
});

test("naming: renaming a document is checked, other updates are not", () => {
  const w = workspace();
  try {
    const rename = (to) => ev("ped_update_document", { documentType: "Microflows$Microflow", documentName: "Main.ACT_Order_Save", operations: [{ path: "/name", operation: { type: "set", value: to } }] });
    assert.equal(decision(run(rename("OrderSave"), w.env)), "deny");
    assert.equal(run(rename("ACT_Order_Submit"), w.env), null);
    // An update to a legacy-named flow that does not rename it passes.
    const edit = ev("ped_update_document", { documentType: "Microflows$Microflow", documentName: "Main.OldFlow", operations: [{ path: "/objects", operation: { type: "add", value: { $Type: "Microflows$ActionActivity" } } }] });
    assert.equal(run(edit, w.env), null);
  } finally { w.done(); }
});

test("naming: modules outside the scope are exempt", () => {
  const w = workspace();
  try {
    assert.equal(run(create(mf("SomeFlow", "Acme_Theme")), w.env), null);
    assert.equal(run(create(mf("Login", "Administration")), w.env), null);
  } finally { w.done(); }
});

test("naming: page suffixes are reviewer-only, so pages pass", () => {
  const w = workspace();
  try {
    const page = ev("pg_patch_page", { moduleName: "Main", pageName: "Login", patches: [{ op: "replace", path: "", value: { title: "Sign in", widgets: [] } }] });
    assert.equal(run(page, w.env), null);
  } finally { w.done(); }
});

test("naming: fails open on anything it cannot read", () => {
  const w = workspace();
  try {
    assert.equal(runRaw("not json", w.env), null);
    assert.equal(runRaw("", w.env), null);
    assert.equal(run(ev("ped_create_document", null), w.env), null);
    assert.equal(run(ev("ped_create_document", { documents: "ACT_x" }), w.env), null);
    assert.equal(run(ev("ped_create_document", { documents: [null, 3, { documentType: "Microflows$Microflow" }] }), w.env), null);
    assert.equal(run(ev("ped_update_document", { documentType: "DomainModels$DomainModel", operations: "x" }), w.env), null);
    assert.equal(run(ev("ped_update_document", { documentType: "DomainModels$DomainModel", documentName: "Main", operations: [{ path: 3 }, { path: "/entities", operation: { type: "add", value: "x" } }] }), w.env), null);
    assert.equal(run(ev("pg_patch_page", { moduleName: "Main", patches: {} }), w.env), null);
    assert.equal(run(ev("ped_create_document", { documents: [{ documentType: "Some$NewType", moduleName: "Main", documentName: "x" }] }), w.env), null);
  } finally { w.done(); }
});

test("naming: silent outside a starter workspace", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-plain-"));
  try {
    assert.equal(run(create(mf("BadName")), { CLAUDE_PROJECT_DIR: ws }), null);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("naming.json: the decided rules are present and the hook can apply every hook rule", () => {
  const byId = Object.fromEntries(RULES.rules.map((r) => [r.id, r]));
  const flow = byId["NAME-FLOW-PREFIX"].requirePrefix;
  for (const p of ["ACT_", "SUB_", "DS_", "NAV_", "VAL_", "SCE_", "ASU_", "WFS_", "WFA_", "UT_"]) assert.ok(flow.includes(p), p);
  for (const p of ["ACO_", "BCO_", "CAL_"]) {
    assert.ok(!flow.includes(p), p);
    assert.ok(byId["NAME-FLOW-FORBIDDEN"].forbidPrefix.includes(p), p);
  }
  assert.deepEqual(byId["NAME-NANOFLOW-PREFIX"].requirePrefix, ["NACT_", "NSUB_", "NDS_", "NOCH_"]);
  assert.deepEqual(byId["NAME-BOOLEAN-PREFIX"].requirePrefix, ["Is", "Has", "Can", "Should", "Was", "Will"]);
  assert.deepEqual(byId["NAME-PAGE-SUFFIX"].requireSuffix, ["_NewEdit", "_View", "_Overview", "_Select", "_Details", "_Dashboard"]);
  assert.equal(byId["PLACE-UNIT-TEST"].folderPrefix, "995. Unit Tests");
  assert.ok(byId["NAME-SHARED-CONTAINER"].requirePrefix.includes("shared_"));
  const seen = new Set(["microflow", "enumeration", "constant", "booleanAttribute", "page"]);
  for (const r of RULES.rules.filter((x) => x.hook)) {
    assert.ok(seen.has(r.target), `${r.id} is a hook rule on a target the hook cannot see`);
    assert.ok(r.requirePrefix || r.forbidPrefix || r.requireSuffix, `${r.id} has nothing the hook can apply`);
  }
  assert.deepEqual(Object.keys(RULES.folders.Core).filter((k) => /^\d+$/.test(k)), ["900", "901", "903", "905", "993", "994", "995", "996", "997", "998"]);
});

test("naming.json: exemptions name Module.Document, so a same-named page elsewhere is not exempt", () => {
  for (const r of RULES.rules.filter((x) => Array.isArray(x.exempt))) {
    for (const e of r.exempt) assert.match(e, /^[A-Za-z][A-Za-z0-9_]*\.[A-Za-z][A-Za-z0-9_]*$/, `${r.id}: exemption ${e} is not module-qualified`);
  }
  assert.deepEqual(RULES.rules.find((r) => r.id === "NAME-PAGE-SUFFIX").exempt, ["Core.Entry", "Core.NotFound", "Core.SignIn"]);
});
