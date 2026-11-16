// access-rules.mjs (SPB-016): rule matching by roles + XPath, member matching, the per-version refusals, and the
// snapshot/live comparison. Fixtures are shaped like Titan Time's Main.Assignment (six rules, 14 members each).
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { versionCaps, normalizeRule, findRule, findMembers, buildPlan, checkRules, applyIntent, ruleKey } from "../skills/studio-pro-authoring/scripts/lib/access-rules-core.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "studio-pro-authoring", "scripts", "access-rules.mjs");
const E = "Main.Assignment";
const ATTRS = ["Name", "StartDate", "EndDate", "Rate", "Hours", "Status", "Notes", "Billable", "Budget", "Approved", "Locked", "Comment", "PreApprovedHoursPM", "PreApprovedHoursCustomer"];
// raw member reads: the field that doesn't apply is "", and a None may read back absent
const rawMembers = (ro = []) => ATTRS.map((a, i) => i === 1
  ? { $Type: "DomainModels$MemberAccess", attribute: "", association: "Main.Assignment_Account", accessRights: "ReadOnly" }
  : { $Type: "DomainModels$MemberAccess", attribute: `${E}.${a}`, association: "", ...(ro.includes(a) || i === 0 ? { accessRights: "ReadOnly" } : {}) });
const rawRule = (roles, xpath) => ({ $Type: "DomainModels$AccessRule", moduleRoles: roles.map((r) => `Main.${r}`), xPathConstraint: xpath, allowCreate: false, allowDelete: false, documentation: "" });
const PM_ROLES = ["PreApprovedHoursPM", "PreApprovedHoursCustomer"];
const RAW = [
  [rawRule(["HR", "TitanManager", "Administrator"], ""), rawMembers()],
  [rawRule(["Consultant"], "[Main.Assignment_Account = '[%CurrentUser%]']"), rawMembers(PM_ROLES)],
  [rawRule(["ProjectManager"], "[Main.Assignment_Project/Main.Project/Main.Project_PM = '[%CurrentUser%]']"), rawMembers()],
  [rawRule(["Anonymous"], "[Main.AssignmentEntry_Assignment/Main.AssignmentEntry/Status = 'AwaitingCustomer']"), rawMembers(PM_ROLES)],
  [rawRule(["ProjectManager"], ""), rawMembers()],
  [rawRule(["TitanManager", "Administrator"], ""), rawMembers()],
];
const rules = () => RAW.map(([r, m], i) => normalizeRule(r, m, i));
const NEW = versionCaps("11.12.6"), OLD = versionCaps("11.12.2");
const ctx = (change, caps = NEW, rs = rules()) => ({ module: "Main", entity: "Assignment", entityIndex: 1, rules: rs, caps, change });
const ops = (calls) => calls.map((c) => c.args.operations);

test("fixture: six rules, 14 members, PreApprovedHours* are members 12 and 13", () => {
  const rs = rules();
  assert.equal(rs.length, 6);
  for (const r of rs) assert.equal(r.members.length, 14);
  assert.equal(rs[1].members[12].member, `${E}.PreApprovedHoursPM`);
  assert.equal(rs[3].members[13].accessRights, "ReadOnly");
});

test("absent accessRights and defaultMemberAccessRights read as None", () => {
  const r = rules()[0];
  assert.equal(r.members[2].accessRights, "None");
  assert.equal(r.defaultMemberAccessRights, "None");
  assert.equal(r.members[1].kind, "association");
  // a None that reads back absent is not a difference
  const explicit = RAW.map(([x, m], i) => normalizeRule({ ...x, defaultMemberAccessRights: "None" }, m.map((a) => ({ accessRights: "None", ...a })), i));
  assert.deepEqual(checkRules(rules(), { type: "none" }, explicit).ok, true);
});

test("single match: Consultant picks rule 1 and sets both members, one call each", () => {
  const p = buildPlan(ctx({ type: "member-rights", roles: ["Consultant"], members: PM_ROLES, rights: "None" }));
  assert.equal(p.error, undefined);
  assert.match(p.notes[0], /MATCHED rule 1/);
  assert.deepEqual(ops(p.calls), [
    [{ path: "/entities/1/accessRules/1/memberAccesses/12/accessRights", operation: { type: "set", value: "None" } }],
    [{ path: "/entities/1/accessRules/1/memberAccesses/13/accessRights", operation: { type: "set", value: "None" } }],
  ]);
  assert.equal(p.calls[0].args.documentType, "DomainModels$DomainModel");
  assert.equal(p.calls[0].args.documentName, "Main");
  // 11.12.6 can remove a rule: the fallback is remove + add the whole changed rule, never member remove + add
  assert.equal(p.fallback.length, 2);
  assert.deepEqual(p.fallback[0].args.operations[0], { path: "/entities/1/accessRules", operation: { type: "remove", index: 1 } });
  const added = p.fallback[1].args.operations[0].operation.value;
  assert.equal(added.memberAccesses.length, 14);
  assert.equal(added.memberAccesses[12].accessRights, "None");
  assert.equal(added.memberAccesses[1].association, "Main.Assignment_Account");
  for (const c of [...p.calls, ...p.fallback]) assert.ok(!c.args.operations.some((o) => /memberAccesses$/.test(o.path)), "no member remove/add");
});

test("ambiguous role: ProjectManager is in rules 2 and 4; XPath picks one", () => {
  const amb = buildPlan(ctx({ type: "xpath", roles: ["Main.ProjectManager"], xpath: "[x]" }));
  assert.match(amb.error, /AMBIGUOUS: 2 rules/);
  assert.deepEqual(amb.candidates.map((r) => r.index), [2, 4]);
  assert.equal(amb.calls.length, 0);
  assert.equal(findRule(rules(), { roles: ["Main.ProjectManager"], xpathHas: "Project_PM" }).rule.index, 2);
  assert.equal(findRule(rules(), { roles: ["Main.ProjectManager"], noXPath: true }).rule.index, 4);
  const none = findRule(rules(), { roles: ["Main.ProjectManager"], xpathHas: "nothing like this" });
  assert.match(none.error, /NO MATCH/);
  assert.deepEqual(none.candidates.map((r) => r.index), [2, 4]);
});

test("ambiguous role: Administrator is in rules 0 and 5, refused with both candidates", () => {
  // Administrator is in rules 0 and 5
  const p = buildPlan(ctx({ type: "create", roles: ["Administrator"], value: true }));
  assert.match(p.error, /AMBIGUOUS/);
  assert.deepEqual(p.candidates.map((r) => r.xPathConstraint), ["", ""]);
});

test("unknown member: refused with the rule's members listed", () => {
  const p = buildPlan(ctx({ type: "member-rights", roles: ["Consultant"], members: ["PreApprovedHoursPM", "NoSuchAttr"], rights: "None" }));
  assert.match(p.error, /UNKNOWN MEMBER: NoSuchAttr/);
  assert.equal(p.candidates.length, 14);
  assert.equal(p.calls.length, 0);
  // qualified and short names both resolve; an association by its name
  assert.deepEqual(findMembers(rules()[1], [`${E}.PreApprovedHoursPM`, "Main.Assignment_Account", "Assignment_Account"], E).found.map((f) => f.index), [12, 1, 1]);
});

test("other roles in the matched rule are called out", () => {
  const p = buildPlan(ctx({ type: "delete", roles: ["HR"], value: true }));
  assert.match(p.notes.join("\n"), /ALSO AFFECTS: this rule also holds Main.TitanManager, Main.Administrator/);
  assert.deepEqual(ops(p.calls), [[{ path: "/entities/1/accessRules/0/allowDelete", operation: { type: "set", value: true } }]]);
});

test("11.12.2 refuses member rights, default rights and rule removal: Studio Pro steps, no calls, no fallback", () => {
  for (const change of [
    { type: "member-rights", roles: ["Consultant"], members: PM_ROLES, rights: "None" },
    { type: "default-rights", roles: ["Anonymous"], rights: "ReadOnly" },
  ]) {
    const p = buildPlan(ctx(change, OLD));
    assert.equal(p.calls.length, 0, change.type);
    assert.equal(p.fallback.length, 0, change.type);
    assert.ok(p.studioProSteps.length > 0);
    assert.match(p.studioProSteps.join(" "), /Access rules tab/);
    assert.ok(p.intent, "intent still saved so check can verify Josh's change");
  }
  assert.equal(OLD.removeRule, false);
  // untested versions are treated the same way
  assert.equal(versionCaps("11.13.0").setMemberRights, false);
  assert.equal(versionCaps(undefined).setMemberRights, false);
  assert.equal(versionCaps("11.15.0").setMemberRights, true);
  // what 11.12.2 accepts still gets a call
  const x = buildPlan(ctx({ type: "xpath", roles: ["Consultant"], xpath: "[Main.Assignment_Account = '[%CurrentUser%]'][Status = 'Open']" }, OLD));
  assert.equal(x.calls.length, 1);
});

test("roles: add by array add, remove by index; set is never used; foreign roles refused", () => {
  const add = buildPlan(ctx({ type: "add-role", roles: ["ProjectManager"], noXPath: true, role: "HR" }));
  assert.deepEqual(ops(add.calls), [[{ path: "/entities/1/accessRules/4/moduleRoles", operation: { type: "add", value: "Main.HR" } }]]);
  const rem = buildPlan(ctx({ type: "remove-role", roles: ["TitanManager", "Administrator"], xpathHas: "", noXPath: true, role: "Administrator" }));
  assert.match(rem.error, /AMBIGUOUS/); // TitanManager + Administrator: rules 0 and 5, both without XPath
  const rem2 = buildPlan(ctx({ type: "remove-role", roles: ["HR"], role: "Administrator" }));
  assert.deepEqual(ops(rem2.calls), [[{ path: "/entities/1/accessRules/0/moduleRoles", operation: { type: "remove", index: 2 } }]]);
  assert.match(buildPlan(ctx({ type: "add-role", roles: ["Consultant"], role: "Other.Role" })).error, /FOREIGN ROLE/);
});

test("new rule: house style, every member, explicit None default", () => {
  const p = buildPlan(ctx({ type: "new-rule", roles: ["Consultant"], xpath: "[Status = 'Open']", members: ["Name"], rights: "ReadOnly" }, OLD));
  assert.equal(p.calls.length, 1);
  const op = p.calls[0].args.operations[0];
  assert.equal(op.path, "/entities/1/accessRules");
  assert.equal(op.operation.type, "add");
  const v = op.operation.value;
  assert.equal(v.allowCreate, false); assert.equal(v.allowDelete, false);
  assert.equal(v.defaultMemberAccessRights, "None");
  assert.equal(v.memberAccesses.length, 14);
  assert.deepEqual(v.memberAccesses.filter((m) => m.accessRights !== "None").map((m) => m.attribute), [`${E}.Name`]);
  assert.match(buildPlan(ctx({ type: "new-rule", roles: ["Consultant"] })).error, /needs --xpath/);
  assert.match(buildPlan(ctx({ type: "new-rule", roles: ["Consultant"], xpath: "[Main.Assignment_Account = '[%CurrentUser%]']" })).error, /DUPLICATE/);
});

test("check: intended member change lands -> CHANGED only, ok", () => {
  const before = rules();
  const intent = { type: "member-rights", ruleKey: ruleKey(before[1]), members: [`${E}.PreApprovedHoursPM`], rights: "None" };
  const live = structuredClone(before); delete live[1].members[12].accessRights; live[1].members[12].accessRights = "None";
  const r = checkRules(before, intent, live);
  assert.equal(r.ok, true);
  assert.equal(r.changed.length, 1);
  assert.match(r.changed[0].text, /PreApprovedHoursPM ReadOnly -> None/);
});

test("check: a re-added rule at the end still compares; a side change is UNEXPECTED; a missing one NOT LANDED", () => {
  const before = rules();
  const intent = { type: "member-rights", ruleKey: ruleKey(before[3]), members: [`${E}.PreApprovedHoursPM`, `${E}.PreApprovedHoursCustomer`], rights: "None" };
  // the fallback: rule 3 removed and added back at the end with the change
  const changed = applyIntent(before, intent)[3];
  const live = [...before.slice(0, 3), ...before.slice(4), changed].map((r, i) => ({ ...r, index: i }));
  const ok = checkRules(before, intent, live);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(ok.changed.length, 2);
  // something else moved too
  const bad = structuredClone(live); bad[0].members[0].accessRights = "ReadWrite";
  const r = checkRules(before, intent, bad);
  assert.equal(r.ok, false);
  assert.equal(r.unexpected.length, 1);
  assert.match(r.unexpected[0].text, /Main.Assignment.Name ReadOnly -> ReadWrite/);
  // nothing landed
  const none = checkRules(before, intent, before);
  assert.equal(none.ok, false);
  assert.equal(none.missing.length, 2);
  // the 11.12.2 member remove + add duplicate shows up as UNEXPECTED
  const dup = structuredClone(applyIntent(before, intent)); dup[3].members.push({ ...dup[3].members[12] });
  assert.equal(checkRules(before, intent, dup).unexpected.length, 1);
});

test("check: an added rule compares by content", () => {
  const p = buildPlan(ctx({ type: "new-rule", roles: ["Consultant"], xpath: "[Status = 'Open']" }));
  const live = [...rules(), { ...p.intent.rule, index: 6 }];
  assert.equal(checkRules(rules(), p.intent, live).ok, true);
  const wrong = structuredClone(live); wrong[6].allowCreate = true;
  const r = checkRules(rules(), p.intent, wrong);
  assert.equal(r.ok, false);
  assert.equal(r.unexpected.length, 1); assert.equal(r.missing.length, 1);
});

test("CLI: usage errors exit 2 without connecting", () => {
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: "utf8", cwd: path.dirname(SCRIPT) });
  assert.equal(run().status, 2);
  assert.equal(run("plan", "--role", "Main.X", "--xpath", "[a]").status, 2);
  assert.equal(run("plan", "--entity", "Main.Assignment", "--role", "Main.X").status, 2);
  assert.equal(run("check").status, 2);
});
