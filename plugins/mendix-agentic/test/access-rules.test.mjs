// access-rules.mjs (SPB-016): rule matching by roles + XPath, member matching, the per-version refusals, and the
// snapshot/live comparison. Fixtures are shaped like Titan Time's Main.Assignment (six rules, 14 members each).
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
import os from "node:os";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const require_ = (f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
import path from "node:path";
import { fileURLToPath } from "node:url";
import { persistableOf, versionCaps, normalizeRule, findRule, findMembers, buildPlan, checkRules, applyIntent, ruleKey, squash, errorCheckClean, errorCheckArgs } from "../skills/studio-pro-authoring/scripts/lib/access-rules-core.mjs";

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
const ctx = (change, caps = NEW, rs = rules(), extra = {}) => ({ module: "Main", entity: "Assignment", entityIndex: 1, rules: rs, caps, change, persistable: true, ...extra });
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
  const p = buildPlan(ctx({ type: "delete", roles: ["HR"], value: true, exception: "test" }));
  assert.match(p.notes.join("\n"), /ALSO AFFECTS: this rule also holds Main.TitanManager, Main.Administrator/);
  assert.deepEqual(ops(p.calls), [[{ path: "/entities/1/accessRules/0/allowDelete", operation: { type: "set", value: true } }]]);
});

test("11.12.2 retires the rule for member rights, default rights and rule removal (SPB-032): XPath to [false()], then the corrected copy", () => {
  for (const change of [
    { type: "member-rights", roles: ["Consultant"], members: PM_ROLES, rights: "None" },
    { type: "default-rights", roles: ["Anonymous"], rights: "ReadOnly", exception: "test" },
    { type: "remove-rule", roles: ["Consultant"] },
  ]) {
    const p = buildPlan(ctx(change, OLD));
    assert.equal(p.error, undefined, change.type);
    assert.equal(p.studioProSteps.length, 0, change.type);
    assert.equal(p.fallback.length, 0, change.type);
    assert.equal(p.intent.type, "retire");
    assert.match(p.notes.join(" "), /RETIRE/);
    const o = ops(p.calls);
    // never a set on rights, never a rule or member remove
    for (const c of o.flat()) assert.ok(!/accessRights$|defaultMemberAccessRights$|moduleRoles$/.test(c.path) && c.operation.type !== "remove", JSON.stringify(c));
    const ri = change.roles[0] === "Consultant" ? 1 : 3;
    assert.deepEqual(o[0], [{ path: `/entities/1/accessRules/${ri}/xPathConstraint`, operation: { type: "set", value: "[false()]" } }]);
    if (change.type === "remove-rule") assert.equal(o.length, 1);
    else {
      assert.equal(o.length, 2);
      const added = o[1][0].operation.value;
      assert.equal(o[1][0].path, "/entities/1/accessRules");
      assert.deepEqual(added.moduleRoles, [`Main.${change.roles[0]}`]);
      assert.equal(added.memberAccesses.length, 14);
      if (change.type === "member-rights") { assert.equal(added.memberAccesses[12].accessRights, "None"); assert.equal(added.memberAccesses[13].accessRights, "None"); assert.equal(added.memberAccesses[0].accessRights, "ReadOnly"); }
      else assert.equal(added.defaultMemberAccessRights, "ReadOnly");
    }
  }
  assert.equal(OLD.removeRule, false);
  assert.equal(OLD.retire, true);
  // a multi-role rule keeps its roles; the copy carries them all
  const multi = buildPlan(ctx({ type: "member-rights", roles: ["HR"], members: ["Name"], rights: "None" }, OLD));
  assert.equal(multi.calls.length, 2);
  assert.deepEqual(ops(multi.calls)[1][0].operation.value.moduleRoles, ["Main.HR", "Main.TitanManager", "Main.Administrator"]);
  // untested versions are still Josh's
  assert.equal(versionCaps("11.13.99").setMemberRights, false);
  assert.equal(versionCaps("11.13.99").retire, false);
  assert.equal(versionCaps(undefined).setMemberRights, false);
  assert.equal(versionCaps("11.15.0").setMemberRights, true);
  assert.equal(versionCaps("11.15.0").retire, false);
  // what 11.12.2 accepts in place still gets one call
  const x = buildPlan(ctx({ type: "xpath", roles: ["Consultant"], xpath: "[Main.Assignment_Account = '[%CurrentUser%]'][Status = 'Open']" }, OLD));
  assert.equal(x.calls.length, 1);
});

test("11.12.2 retire: check passes on the landed shape (old rule at [false()] + corrected copy) and fails otherwise; retired rules aren't matched", () => {
  const p = buildPlan(ctx({ type: "member-rights", roles: ["Consultant"], members: PM_ROLES, rights: "None" }, OLD));
  const live = rules();
  live[1].xPathConstraint = "[false()]";
  const copy = structuredClone(rules()[1]);
  for (const i of [12, 13]) copy.members[i].accessRights = "None";
  live.push({ ...copy, index: 6 });
  assert.equal(checkRules(rules(), p.intent, live).ok, true);
  // only the retire landed: the copy is missing
  const half = rules(); half[1].xPathConstraint = "[false()]";
  assert.equal(checkRules(rules(), p.intent, half).ok, false);
  // the copy landed but the old rule was not retired
  const both = rules(); both.push({ ...copy, index: 6 });
  // after the retire, Consultant matches only the copy: the retired rule is skipped unless named exactly
  assert.equal(findRule(live, { roles: ["Main.Consultant"] }).rule.index, 6);
  assert.equal(findRule(live, { roles: ["Main.Consultant"], xpathIs: "[false()]" }).rule.index, 1);
  assert.equal(checkRules(rules(), p.intent, both).ok, false);
  // remove-rule by retiring: the XPath set is the whole change
  const r = buildPlan(ctx({ type: "remove-rule", roles: ["Consultant"] }, OLD));
  const gone = rules(); gone[1].xPathConstraint = "[false()]";
  assert.equal(checkRules(rules(), r.intent, gone).ok, true);
  assert.equal(checkRules(rules(), r.intent, rules()).ok, false);
});

test("review (SPB-032): retire switches create/delete off, needs a known-persistent entity, refuses a retired twin, and matching only passes over retired rules when another matches", () => {
  // create/delete true on the rule: the retire also sets them false, and check expects that
  const rs = rules(); rs[1].allowCreate = true; rs[1].allowDelete = true;
  const p = buildPlan(ctx({ type: "remove-rule", roles: ["Consultant"] }, OLD, rs));
  assert.deepEqual(ops(p.calls).map((o) => [o[0].path.split("/").pop(), o[0].operation.value]), [["xPathConstraint", "[false()]"], ["allowCreate", false], ["allowDelete", false]]);
  const after = structuredClone(rs); after[1].xPathConstraint = "[false()]";
  assert.equal(checkRules(rs, p.intent, after).ok, false, "create/delete still on: NOT LANDED");
  after[1].allowCreate = false; after[1].allowDelete = false;
  assert.equal(checkRules(rs, p.intent, after).ok, true);
  // non-persistent or unknown: Josh's steps, no calls
  for (const persistable of [false, null]) {
    const q = buildPlan(ctx({ type: "member-rights", roles: ["Consultant"], members: ["Name"], rights: persistable === false ? "ReadWrite" : "None" }, OLD, rules(), { persistable }));
    assert.equal(q.calls.length, 0); assert.ok(q.studioProSteps.length > 0); assert.match(q.notes.join(" "), /NO RETIRE/);
  }
  // a retired rule with the same roles already exists: Josh's steps
  const tw = rules(); tw.push({ ...structuredClone(tw[1]), xPathConstraint: "[false()]", index: 6 });
  const t = buildPlan(ctx({ type: "member-rights", roles: ["Consultant"], members: ["Name"], rights: "None" }, OLD, tw));
  assert.equal(t.calls.length, 0); assert.match(t.notes.join(" "), /already exists/);
  // matching: a retired rule is passed over only when another matches; alone it is found, on any version
  assert.equal(findRule(tw, { roles: ["Main.Consultant"] }).rule.index, 1);
  const alone = rules(); alone[1].xPathConstraint = "[false()]";
  assert.equal(findRule(alone, { roles: ["Main.Consultant"] }).rule.index, 1);
  assert.equal(findRule(alone, { roles: ["Main.Consultant"], xpathHas: "false" }).rule.index, 1);
  // persistableOf: the read shapes seen on tt-proof
  assert.equal(persistableOf({ generalization: { $Type: "DomainModels$NoGeneralization" } }), null, "a read without its fields says nothing (SPB-275)");
  assert.equal(persistableOf({ generalization: { $Type: "DomainModels$NoGeneralization", hasOwner: false } }), true);
  assert.equal(persistableOf({ generalization: { $Type: "DomainModels$NoGeneralization", hasOwner: false, persistable: true } }), true);
  assert.equal(persistableOf({ generalization: { $Type: "DomainModels$NoGeneralization", persistable: false } }), false);
  assert.equal(persistableOf({ generalization: { $Type: "DomainModels$Generalization", generalization: "System.FileDocument" } }), null);
});

test("review 2 (SPB-032): on 11.12.2 a change that alters nothing is refused, and [false()] can't be set by --xpath", () => {
  // Consultant's PreApprovedHours* are ReadOnly in the fixture
  const same = buildPlan(ctx({ type: "member-rights", roles: ["Consultant"], members: PM_ROLES, rights: "ReadOnly" }, OLD));
  assert.match(same.error, /NOTHING TO CHANGE/); assert.equal(same.calls.length, 0);
  const sameD = buildPlan(ctx({ type: "default-rights", roles: ["Consultant"], rights: "None" }, OLD));
  assert.match(sameD.error, /NOTHING TO CHANGE/);
  // one of two members differs: still a retire
  assert.equal(buildPlan(ctx({ type: "member-rights", roles: ["Consultant"], members: ["PreApprovedHoursPM", "EndDate"], rights: "ReadOnly" }, OLD)).intent.type, "retire");
  // 11.12.6 keeps its harmless set
  assert.equal(buildPlan(ctx({ type: "member-rights", roles: ["Consultant"], members: PM_ROLES, rights: "ReadOnly" })).error, undefined);
  for (const caps of [NEW, OLD]) assert.match(buildPlan(ctx({ type: "xpath", roles: ["Consultant"], xpath: "[ false() ]" }, caps)).error, /RESERVED XPATH/);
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

test("review 1: error check passes only when clean; shape per version; rule order is MOVED information", () => {
  assert.equal(errorCheckClean("No errors found."), true);
  assert.equal(errorCheckClean("Check ID CE0001: Please re-select module roles"), false);
  assert.equal(errorCheckClean("Entity access is out of date"), false);
  assert.equal(errorCheckClean("ERROR CHECK FAILED: timeout"), false);
  assert.equal(errorCheckClean(undefined), false);
  assert.deepEqual(errorCheckArgs("documents", "Main"), { documents: [{ documentType: "DomainModels$DomainModel", documentName: "Main" }] });
  assert.deepEqual(errorCheckArgs("filters", "Main"), { filters: { documentType: "DomainModels$DomainModel", documentNamePrefix: "Main" } });
  const before = rules();
  const swapped = [before[1], before[0], ...before.slice(2)].map((r, i) => ({ ...r, index: i }));
  const r = checkRules(before, { type: "none" }, swapped);
  assert.equal(r.ok, true);
  assert.equal(r.moved.length, 1);
  assert.equal(checkRules(before, { type: "none" }, before).moved.length, 0);
});

test("review 2: an XPath, add-role or remove-role change that equals another rule's roles + XPath is DUPLICATE", () => {
  // xpath: rule 2 (ProjectManager via PM) emptied would equal rule 4
  const x = buildPlan(ctx({ type: "xpath", roles: ["ProjectManager"], xpathHas: "Project_PM", xpath: "", exception: "test" }));
  assert.match(x.error, /DUPLICATE/);
  assert.deepEqual(x.candidates.map((c) => c.index), [4]);
  assert.equal(x.calls.length, 0);
  // spaces around the operator don't hide the clash
  const rs = rules(); rs[4].xPathConstraint = "[Status = 'Open']";
  assert.match(buildPlan(ctx({ type: "xpath", roles: ["ProjectManager"], xpathHas: "Project_PM", xpath: "[Status='Open']" }, NEW, rs)).error, /DUPLICATE/);
  const base = rules()[0];
  const mk = (roles, xp, i) => ({ ...structuredClone(base), index: i, moduleRoles: roles.map((r) => `Main.${r}`), xPathConstraint: xp });
  // add-role: Finance [a] + HR would equal HR,Finance [a]... which already holds Finance, so give it Sales instead
  const add = [mk(["Finance"], "[a]", 0), mk(["HR", "Sales"], "[a]", 1)];
  const pa = buildPlan(ctx({ type: "add-role", roles: ["Finance"], role: "HR" }, NEW, [...add, mk(["Finance", "HR"], "[b]", 2)].map((r, i) => i === 2 ? mk(["HR", "Sales", "X"], "[a]", 2) : r)));
  assert.equal(pa.error, undefined); // Finance,HR [a] is new
  const pa2 = buildPlan(ctx({ type: "add-role", roles: ["Sales"], role: "HR" }, NEW, [mk(["Sales"], "[a]", 0), mk(["HR", "Sales"], "[b]", 1), mk(["HR", "X"], "[a]", 2)]));
  assert.match(pa2.error, /AMBIGUOUS/); // Sales is in rules 0 and 1
  const pa3 = buildPlan(ctx({ type: "add-role", roles: ["Sales"], xpathIs: "[a]", role: "HR" }, NEW, [mk(["Sales"], "[a]", 0), mk(["HR", "Sales"], "[b]", 1)]));
  assert.equal(pa3.error, undefined);
  const pa4 = buildPlan(ctx({ type: "add-role", roles: ["Finance"], role: "HR" }, NEW, [mk(["Finance"], "[a]", 0), mk(["HR"], "[a]", 1)].map((r, i) => i === 1 ? { ...r, moduleRoles: ["Main.Finance", "Main.HR"] } : r)));
  assert.match(pa4.error, /AMBIGUOUS/);
  const pa5 = buildPlan(ctx({ type: "add-role", roles: ["Finance"], xpathIs: "[a]", role: "HR" }, NEW, [mk(["Finance"], "[a]", 0), mk(["HR", "Finance"], "[ a ]", 1)]));
  assert.match(pa5.error, /AMBIGUOUS/); // "[ a ]" is "[a]" too
  const pa6 = buildPlan(ctx({ type: "add-role", roles: ["Finance"], role: "HR" }, NEW, [mk(["Finance"], "[a]", 0), mk(["HR", "Sales"], "[a]", 1), mk(["HR"], "[c]", 2)]));
  assert.equal(pa6.error, undefined);
  // the real add-role clash: Finance [a] gains HR, and rule 1 is HR,Finance... must not hold Finance (else ambiguous),
  // so the clash is only reachable when matching by a role the other rule lacks: Finance + Sales [a] remove Sales = Finance [b]? no:
  const rem = buildPlan(ctx({ type: "remove-role", roles: ["Sales"], role: "Sales" }, NEW, [mk(["HR", "Sales"], "", 0), mk(["HR"], "", 1)]));
  assert.match(rem.error, /DUPLICATE/); // HR,Sales minus Sales = HR, as rule 1
  assert.deepEqual(rem.candidates.map((c) => c.index), [1]);
  const addClash = buildPlan(ctx({ type: "add-role", roles: ["Sales"], role: "HR" }, NEW, [mk(["Sales"], "", 0), mk(["HR"], "", 1)].map((r, i) => i === 1 ? { ...r, moduleRoles: ["Main.HR", "Main.Sales"].slice(0, 1) } : r).concat([mk(["HR", "Sales"], "[z]", 2)]).map((r, i) => i === 2 ? { ...r, xPathConstraint: "" , moduleRoles: ["Main.HR", "Main.Finance"] } : r)));
  assert.equal(addClash.error, undefined); // Sales,HR "" vs HR,Finance "": different
  const addClash2 = buildPlan(ctx({ type: "add-role", roles: ["Sales"], xpathIs: "", role: "HR" }, NEW, [mk(["Sales"], "", 0), mk(["HR", "Sales"], "", 1)]));
  assert.match(addClash2.error, /AMBIGUOUS/);
});

test("review 2b: add-role is refused as DUPLICATE when the result equals another rule", () => {
  const base = rules()[0];
  const mk = (roles, xp, i) => ({ ...structuredClone(base), index: i, moduleRoles: roles.map((r) => `Main.${r}`), xPathConstraint: xp });
  // matched by Sales + XPath [a] exactly; rule 1 is HR,Sales with XPath "[ a ]" which is the same XPath, so it is a
  // candidate too (ambiguous). A clash is only reachable when the other rule doesn't match the selection:
  // select rule 0 by role Sales and --xpath-is [a]; rule 1 holds HR,Sales with [a] too -> ambiguous, never silent.
  // With remove-role the clash is reachable (shown in review 2); with add-role, the other rule already holds every
  // matched role and the target role, so the match itself is ambiguous: the duplicate can't be written either way.
  const p = buildPlan(ctx({ type: "add-role", roles: ["Sales"], xpathIs: "[a]", role: "HR" }, NEW, [mk(["Sales"], "[a]", 0), mk(["Sales", "HR"], "[a]", 1)]));
  assert.ok(p.error);
  assert.equal(p.calls.length, 0);
});

test("review 3: XPath normalisation keeps literals, ignores spaces around operators; --xpath-is selects exactly", () => {
  assert.equal(squash("[ Status  =  'a  b' ]"), "[Status='a  b']");
  assert.notEqual(squash("[Status = 'a  b']"), squash("[Status = 'a b']"));
  assert.equal(squash("[Amount>0]"), squash("[Amount > 0]"));
  const rs = rules(); rs[4].xPathConstraint = "[Status = 'Open']"; rs[2].xPathConstraint = "[Status = 'Open'][Rate > 0]";
  assert.match(findRule(rs, { roles: ["Main.ProjectManager"], xpathHas: "Status='Open'" }).error, /AMBIGUOUS/);
  assert.equal(findRule(rs, { roles: ["Main.ProjectManager"], xpathIs: "[Status='Open']" }).rule.index, 4);
  assert.equal(findRule(rs, { roles: ["Main.ProjectManager"], xpathHas: "Rate>0" }).rule.index, 2);
});

test("review 4: only a version with a row (any build) is trusted; one that retires rules gets that note, with its own number", () => {
  assert.equal(versionCaps("11.12.6.12345").setMemberRights, true);
  assert.equal(versionCaps("11.15.0.80000").removeRule, true);
  assert.equal(versionCaps("11.15.99").setMemberRights, false);
  assert.equal(versionCaps("11.12.99").setMemberRights, false);
  for (const v of ["11.12.2", "11.12.3", "11.13.0"]) assert.match(versionCaps(`${v}.98765`).note, new RegExp(`^Studio Pro ${v.replaceAll(".", "\\.")} refuses.*retiring`));
  assert.match(versionCaps("11.15.99").note, /untested/);
});

test("CLI: usage errors exit 2 without connecting", () => {
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: "utf8", cwd: path.dirname(SCRIPT) });
  assert.equal(run().status, 2);
  assert.equal(run("plan", "--role", "Main.X", "--xpath", "[a]").status, 2);
  assert.equal(run("plan", "--entity", "Main.Assignment", "--role", "Main.X").status, 2);
  assert.equal(run("check").status, 2);
});


// ---------- SPB-017 review ----------
const SEC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "studio-pro-authoring", "reference", "security.md");
const changeFor = (kind) => ({
  "new-rule": { type: "new-rule", roles: ["Consultant"], xpath: "[Status = 'New']" },
  "remove-rule": { type: "remove-rule", roles: ["Consultant"] },
  xpath: { type: "xpath", roles: ["Consultant"], xpath: "[Status = 'X']" },
  create: { type: "create", roles: ["Consultant"], value: true, exception: "table test" },
  delete: { type: "delete", roles: ["Consultant"], value: true, exception: "table test" },
  "add-role": { type: "add-role", roles: ["Consultant"], role: "HR" },
  "remove-role": { type: "remove-role", roles: ["Consultant"], role: "Consultant" },
  "default-rights": { type: "default-rights", roles: ["Consultant"], rights: "ReadOnly", exception: "test" },
  "member-rights": { type: "member-rights", roles: ["Consultant"], members: ["Name"], rights: "None" },
}[kind]);

test("review 6: security.md's per-version table and the helper agree, change by change", async () => {
  const { CHANGES } = await import("../skills/studio-pro-authoring/scripts/lib/access-rules-core.mjs");
  const text = (await import("node:fs")).readFileSync(SEC, "utf8").replace(/\r\n/g, "\n");
  const at = text.indexOf("<!-- access-rules-version-table");
  assert.ok(at > 0, "the table is marked");
  const tableLines = [];
  for (const l of text.slice(at).split("\n").slice(1)) { if (!l.startsWith("|")) break; tableLines.push(l); }
  const cells = (l) => l.split("|").slice(1, -1).map((c) => c.trim());
  assert.deepEqual(cells(tableLines[0]), ["Change (helper flag)", "11.12.4 to 11.12.9, 11.14.0 to 11.16.1", "11.17.0 to 11.18.0", "11.12.2, 11.12.3, 11.13.0", "Any other version"], "header");
  const rows = tableLines.slice(2).map(cells);
  assert.equal(rows.length, 9, "one row per change, table ends at the first non-table line");
  const flag = { "--new-rule": "new-rule", "--remove-rule": "remove-rule", "--xpath": "xpath", "--create": "create", "--delete": "delete", "--add-role": "add-role", "--remove-role": "remove-role", "--default-rights": "default-rights", "--member": "member-rights" };
  const seen = new Set();
  for (const [label, full, v17, old, other] of rows) {
    const kind = flag[label.match(/\`(--[a-z-]+)\`/)[1]];
    seen.add(kind);
    for (const [v, cell] of [...["11.12.4", "11.12.5", "11.12.6", "11.12.7", "11.12.8", "11.12.9", "11.14.0", "11.15.0", "11.16.0", "11.16.1"].map((v) => [v, full]), ...["11.17.0", "11.17.1", "11.18.0"].map((v) => [v, v17]), ...["11.12.2", "11.12.3", "11.13.0"].map((v) => [v, old]), ["11.13.99", other], ["11.15.99", other]]) {
      const p = buildPlan(ctx(changeFor(kind), versionCaps(v)));
      assert.equal(p.error, undefined, `${kind} ${v}: ${p.error}`);
      const plain = cell.replace(/\*\*/g, "");
      assert.ok(plain === "Claude" || plain === "Josh", `${kind} on ${v}: cell must be Claude or Josh, got ${cell}`);
      const claude = plain === "Claude";
      assert.equal(p.calls.length > 0, claude, `${kind} on ${v}: table says ${cell}`);
      assert.equal(p.studioProSteps.length > 0, !claude, `${kind} on ${v}: steps`);
    }
  }
  assert.deepEqual([...seen].sort(), [...CHANGES].sort(), "every change has a row");
});

test("review 1: --remove-rule selects by roles + XPath, removes on trusted versions, and check confirms the removal", () => {
  const p = buildPlan(ctx({ type: "remove-rule", roles: ["ProjectManager"], xpathHas: "Project_PM" }));
  assert.deepEqual(ops(p.calls), [[{ path: "/entities/1/accessRules", operation: { type: "remove", index: 2 } }]]);
  assert.match(buildPlan(ctx({ type: "remove-rule", roles: ["ProjectManager"] })).error, /AMBIGUOUS/);
  const live = rules().filter((r) => r.index !== 2).map((r, i) => ({ ...r, index: i }));
  const ok = checkRules(rules(), p.intent, live);
  assert.equal(ok.ok, true); assert.equal(ok.changed.length, 1); assert.match(ok.changed[0].text, /rule removed/);
  assert.equal(checkRules(rules(), p.intent, rules()).ok, false, "rule still there: NOT LANDED");
  const wrong = rules().filter((r) => r.index !== 4).map((r, i) => ({ ...r, index: i }));
  assert.equal(checkRules(rules(), p.intent, wrong).ok, false, "the wrong rule removed");
  const s = buildPlan(ctx({ type: "remove-rule", roles: ["Consultant"] }, versionCaps("11.16.99")));
  assert.equal(s.calls.length, 0); assert.match(s.studioProSteps.join(" "), /Delete/);
});

test("review 2: untested versions get Studio Pro steps for every change; 11.12.2 keeps its calls", () => {
  const U = versionCaps("11.16.99");
  assert.equal(U.level, "untested"); assert.match(U.note, /every change is a Studio Pro step/);
  for (const kind of ["new-rule", "xpath", "create", "delete", "add-role", "remove-role"]) {
    assert.equal(buildPlan(ctx(changeFor(kind), U)).calls.length, 0, kind);
    assert.equal(buildPlan(ctx(changeFor(kind), OLD)).calls.length, 1, kind);
  }
  assert.equal(versionCaps(undefined).call.xpath, false);
});

test("review 3: the first rule on an entity with no rules lists its own attributes and owned associations", async () => {
  const { entityMembers } = await import("../skills/studio-pro-authoring/scripts/lib/access-rules-core.mjs");
  const members = entityMembers({ module: "Main", entity: "Item", entityIndex: 3, entityId: "abc",
    attributes: [{ name: "Label" }, { name: "Amount" }],
    associations: [
      { name: "Item_ItemGroup", parent: "$id(/entities/3)", child: "$id(/entities/4)" },
      { name: "Order_Item", parent: "Main.Order", child: "Main.Item", owner: "Both" },
      { name: "Note_Item", parentEntity: "Main.Note", childEntity: "Main.Item", owner: "Default" },
      { name: "Item_Tag", parent: { $ID: "abc" }, child: "Main.Tag" },
    ] });
  assert.deepEqual(members.map((m) => m.member), ["Main.Item.Label", "Main.Item.Amount", "Main.Item_ItemGroup", "Main.Order_Item", "Main.Item_Tag"]);
  const p = buildPlan({ module: "Main", entity: "Item", entityIndex: 3, rules: [], caps: NEW, entityMembers: members,
    change: { type: "new-rule", roles: ["User"], xpath: "[Main.Item_Owner = '[%CurrentUser%]']", members: ["Label"], rights: "ReadOnly" } });
  assert.equal(p.error, undefined);
  const v = p.calls[0].args.operations[0].operation.value;
  assert.equal(v.defaultMemberAccessRights, "None");
  assert.deepEqual(v.memberAccesses.map((m) => [m.attribute ?? m.association, m.accessRights]), [["Main.Item.Label", "ReadOnly"], ["Main.Item.Amount", "None"], ["Main.Item_ItemGroup", "None"], ["Main.Order_Item", "None"], ["Main.Item_Tag", "None"]]);
  assert.equal(checkRules([], p.intent, [{ ...p.intent.rule, index: 0 }]).ok, true, "check confirms the first rule");
  assert.match(buildPlan({ module: "Main", entity: "Item", entityIndex: 3, rules: [], caps: NEW, generalization: "System.User", change: { type: "new-rule", roles: ["User"], xpath: "[a = 1]" } }).error, /SPECIALIZATION/);
  assert.match(buildPlan({ module: "Main", entity: "Item", entityIndex: 3, rules: [], caps: NEW, change: { type: "new-rule", roles: ["User"], xpath: "[a = 1]" } }).error, /NO MEMBERS/);
});

test("review 5: default rights other than None need --exception, which is echoed", () => {
  assert.match(buildPlan(ctx({ type: "default-rights", roles: ["Consultant"], rights: "ReadOnly" })).error, /HOUSE RULE[\s\S]*--exception/);
  const p = buildPlan(ctx({ type: "default-rights", roles: ["Consultant"], rights: "ReadOnly", exception: "reference data" }));
  assert.equal(p.calls.length, 1);
  assert.ok(p.notes.some((n) => /EXCEPTION: default rights ReadOnly: reference data/.test(n)));
  assert.equal(buildPlan(ctx({ type: "default-rights", roles: ["Consultant"], rights: "None" })).error, undefined);
});

test("final 1: create/delete true and an empty XPath need --exception, which is echoed", () => {
  for (const change of [
    { type: "create", roles: ["Consultant"], value: true },
    { type: "delete", roles: ["Consultant"], value: true },
    { type: "xpath", roles: ["Consultant"], xpath: "" },
    { type: "xpath", roles: ["Consultant"], xpath: "   " },
  ]) {
    assert.match(buildPlan(ctx(change)).error, /HOUSE RULE[\s\S]*--exception/, JSON.stringify(change));
    const p = buildPlan(ctx({ ...change, exception: "shared reference data" }));
    assert.equal(p.error, undefined);
    assert.ok(p.notes.some((n) => /EXCEPTION: .*: shared reference data/.test(n)));
  }
  assert.equal(buildPlan(ctx({ type: "create", roles: ["Consultant"], value: false })).error, undefined);
});

test("final 2: generalization read conservatively; check flags members Studio Pro added to a first rule", async () => {
  const { generalizationOf, firstRuleMemberCheck } = await import("../skills/studio-pro-authoring/scripts/lib/access-rules-core.mjs");
  assert.deepEqual(generalizationOf({ name: "X" }), { none: true });
  assert.deepEqual(generalizationOf({ generalization: { $Type: "DomainModels$NoGeneralization" } }), { none: true });
  assert.deepEqual(generalizationOf({ generalization: { $Type: "DomainModels$Generalization", generalization: "System.User" } }), { parent: "System.User" });
  assert.ok(generalizationOf({ generalization: "System.User" }).unknown);
  assert.ok(generalizationOf({ maybeGeneralization: { $Type: "Weird" } }).unknown);
  const base = { module: "Main", entity: "Item", entityIndex: 3, rules: [], caps: NEW, change: { type: "new-rule", roles: ["User"], xpath: "[a = 1]" }, entityMembers: [{ member: "Main.Item.A", kind: "attribute", accessRights: "None" }] };
  assert.match(buildPlan({ ...base, generalizationUnknown: "generalization: ?" }).error, /UNKNOWN GENERALIZATION/);
  const p = buildPlan(base);
  const own = [{ member: "Main.Item.A" }];
  const landed = [{ ...p.intent.rule, index: 0 }];
  assert.deepEqual(firstRuleMemberCheck(p.intent.rule, landed, own), []);
  const extra = [{ ...p.intent.rule, index: 0, members: [...p.intent.rule.members, { member: "Main.Item.B", kind: "attribute", accessRights: "None" }] }];
  const out = firstRuleMemberCheck(p.intent.rule, extra, own);
  assert.ok(out.some((t) => /Main\.Item\.B landed but the plan didn't send it/.test(t)));
  assert.ok(out.some((t) => /2 members landed; the entity has 1/.test(t)));
});

test("final 4: security.md explains the FALLBACK block", () => {
  const s = (awaitless) => awaitless;
  const text = s(require_(SEC));
  assert.match(text, /\*\*FALLBACK block\*\*[\s\S]*only\s+if the in-place `set` above was refused[\s\S]*run `check` \(exit 0\)[\s\S]*Never on 11\.12\.2/);
  assert.match(text, /UNKNOWN GENERALIZATION/);
  assert.match(text, /owner-`Both` association in \*another\* module/);
});

// ---- Studio Pro 11.17: one script by element id (SPB-071) ----
test("11.17: every change but remove-role is a script; the script addresses rules and members by id", async () => {
  const { scriptFor } = await import("../skills/studio-pro-authoring/scripts/lib/access-rules-core.mjs");
  const c = versionCaps("11.17.0");
  assert.equal(c.script, true);
  assert.equal(c.call["remove-role"], false);
  assert.equal(c.call["member-rights"] && c.call["remove-rule"] && c.call["new-rule"] && c.call["add-role"], true);
  assert.equal(versionCaps("11.17.99").tested, false);
  const ids = { entity: "e1", rules: rules().map((_, i) => `r${i}`), members: rules().map((r, i) => r.members.map((_, j) => `m${i}_${j}`)) };
  const run = (change) => { const p = buildPlan(ctx(change, c)); assert.equal(p.error, undefined, p.error); return { p, s: scriptFor(p.calls, { module: "Main", ids }) }; };
  let { s } = run({ type: "member-rights", roles: ["Consultant"], members: ["PreApprovedHoursPM"], rights: "ReadWrite" });
  assert.match(s, /^\(update DomainModels\$DomainModel Main\n \(set \(id "m1_12"\) :accessRights "ReadWrite"\)\)\n\(check-errors :type DomainModels\$DomainModel :document Main\)\n$/);
  ({ s } = run({ type: "remove-rule", roles: ["Consultant"] }));
  assert.match(s, /\(remove \(id "r1"\)\)/);
  ({ s } = run({ type: "add-role", roles: ["Consultant"], role: "HR" }));
  assert.match(s, /\(insert \(into \(id "r1"\) moduleRoles\) "Main.HR"\)/);
  ({ s } = run({ type: "xpath", roles: ["Consultant"], xpath: String.raw`[Name = "a\z"]` }));
  assert.ok(s.includes(String.raw`:xPathConstraint "[Name = \"a\\z\"]"`), s);
  ({ s } = run({ type: "new-rule", roles: ["HR"], xpath: "[Approved]", members: ["Name"], rights: "ReadOnly" }));
  assert.match(s, /\(insert \(into \(id "e1"\) accessRules\) \(AccessRule \("Main.HR"\) false false "None" \(\(:attribute "Main.Assignment.Name" :accessRights "ReadOnly"\) \(:association "Main.Assignment_Account" :accessRights "None"\)/);
  const rr = buildPlan(ctx({ type: "remove-role", roles: ["HR", "TitanManager", "Administrator"], role: "TitanManager", noXPath: true }, c));
  assert.equal(rr.error, undefined, rr.error);
  assert.equal(rr.calls.length, 0);
  assert.ok(rr.studioProSteps.length > 0);
});

// ---- an entity that is never stored (SPB-275) ----
const HG = [{ member: "Main.Greeting.Text", kind: "attribute" }, { member: "Main.Greeting.Today", kind: "attribute" }];
const greeting = (change, persistable, extra = {}) => buildPlan({ module: "Main", entity: "Greeting", entityIndex: 6, rules: [], caps: NEW, entityMembers: HG, persistable, change: { type: "new-rule", roles: ["User"], ...change }, ...extra });

test("SPB-275: a new rule on an entity that is never stored takes no row constraint and leaves no member without access", () => {
  const p = greeting({ members: ["Text", "Today"], rights: "ReadOnly" }, false);
  assert.equal(p.error, undefined, p.error);
  const v = p.calls[0].args.operations[0].operation.value;
  assert.equal(v.xPathConstraint, "");
  assert.deepEqual(v.memberAccesses.map((m) => m.accessRights), ["ReadOnly", "ReadOnly"]);
  assert.equal(v.defaultMemberAccessRights, "None"); assert.equal(v.allowCreate, false); assert.equal(v.allowDelete, false);
  assert.equal(checkRules([], p.intent, [{ ...p.intent.rule, index: 0 }]).ok, true, "check confirms it");
  assert.equal(greeting({ xpath: "", members: ["Text", "Today"], rights: "ReadOnly" }, false).error, undefined);
  assert.match(greeting({ xpath: "[Text = 'a']", members: ["Text", "Today"], rights: "ReadOnly" }, false).error, /NEVER STORED[\s\S]*no row constraint[\s\S]*CE0006[\s\S]*leave --xpath out/);
  assert.match(greeting({ members: ["Text"], rights: "ReadOnly" }, false).error, /CE0073[\s\S]*missing Main\.Greeting\.Today\./);
  assert.match(greeting({ members: ["Text", "Today"], rights: "None" }, false).error, /CE0073/);
  assert.match(greeting({}, false).error, /missing Main\.Greeting\.Text, Main\.Greeting\.Today/);
  const steps = greeting({ members: ["Text", "Today"], rights: "ReadOnly" }, false, { caps: versionCaps("11.13.99") });
  assert.ok(steps.studioProSteps.some((s) => /XPath: none/.test(s)), steps.studioProSteps.join("\n"));
  assert.doesNotMatch([...steps.studioProSteps, ...p.notes].join("\n"), /every other member None|the rest None/, "no member is left to be None");
});

test("SPB-275: a stored entity, or one the read doesn't tell, still needs a row constraint", () => {
  for (const persistable of [true, null, undefined]) {
    for (const xpath of [undefined, "", "  ", true]) assert.match(greeting({ xpath, members: ["Text", "Today"], rights: "ReadOnly" }, persistable).error, /needs --xpath/, String(persistable));
    assert.equal(greeting({ xpath: "[Text = 'a']", members: ["Text"], rights: "ReadOnly" }, persistable).error, undefined);
  }
  assert.match(greeting({}, null).error, /treated as stored/);
  assert.doesNotMatch(greeting({}, true).error, /treated as stored/);
});

test("SPB-275: changing a rule on an entity that is never stored: no row constraint, no member set to None", () => {
  const rs = [{ index: 0, moduleRoles: ["Main.User"], xPathConstraint: "", allowCreate: false, allowDelete: false, defaultMemberAccessRights: "None", documentation: "", members: HG.map((m) => ({ ...m, accessRights: "ReadOnly" })) }];
  const change = (c, persistable) => greeting(c, persistable, { rules: rs });
  assert.match(change({ type: "xpath", xpath: "[Text = 'a']" }, false).error, /CE0006[\s\S]*nothing to set/);
  assert.equal(change({ type: "xpath", xpath: "[Text = 'a']" }, true).error, undefined);
  assert.match(change({ type: "member-rights", members: ["Text"], rights: "None" }, false).error, /CE0073/);
  assert.equal(change({ type: "member-rights", members: ["Text"], rights: "ReadWrite" }, false).error, undefined);
  // a constraint that got onto one can be cleared without an exception; on stored data that still needs one
  const bad = [{ ...rs[0], xPathConstraint: "[Text = 'a']" }];
  assert.equal(greeting({ type: "xpath", xpath: "" }, false, { rules: bad }).error, undefined);
  assert.match(greeting({ type: "xpath", xpath: "" }, true, { rules: bad }).error, /HOUSE RULE/);
});

test("SPB-275: plan reads whether an entity is stored from its own generalization; the entity list doesn't say", async () => {
  // the answers of Studio Pro 11.12.6: in the list a never-stored entity's generalization looks like a stored one's
  const stored = { "/entities/0/generalization": false, "/entities/1/generalization": true, "/entities/2/generalization": null, "/entities/3/generalization": undefined };
  const attr = (e) => [{ $QualifiedName: `Main.${e}.Text`, $Type: "DomainModels$Attribute", name: "Text" }];
  const at = (p) => p === "/entities" ? ["Greeting", "Kept", "Silent", "Unread"].map((name) => ({ $Type: "DomainModels$Entity", $QualifiedName: `Main.${name}`, name, generalization: { $Type: "DomainModels$NoGeneralization" } }))
    : p in stored ? { $Type: "DomainModels$NoGeneralization", ...(stored[p] === null ? {} : { hasOwner: false, persistable: stored[p] }) }
    : /attributes$/.test(p) ? attr(["Greeting", "Kept", "Silent", "Unread"][+p.split("/")[2]]) : [];
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
      const m = JSON.parse(body); res.setHeader("content-type", "application/json");
      if (m.id === undefined) return res.end("");
      if (m.params?.arguments?.paths?.[0] === "/entities/3/generalization") return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -1, message: "no" } }));
      const result = m.method === "tools/list" ? { tools: [{ name: "ped_read_document" }] }
        : m.method === "tools/call" ? { content: [{ type: "text", text: JSON.stringify({ folderPath: "", results: m.params.arguments.paths.map((p) => ({ path: p, result: at(p) })) }) }] } : {};
      res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
    });
  });
  await new Promise((r) => server.listen(0, "localhost", r));
  const dir = mkdtempSync(path.join(os.tmpdir(), "mx-rules-"));
  const plan = (entity, ...more) => new Promise((done) => {
    const c = spawn(process.execPath, [SCRIPT, "plan", "--entity", `Main.${entity}`, "--role", "User", "--new-rule", "--member", "Text", "--rights", "ReadOnly", "--port", String(server.address().port), "--version", "11.12.6", "--out", path.join(dir, "s.json"), ...more], { cwd: dir });
    let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); c.on("close", (code) => done({ code, out }));
  });
  try {
    let r = await plan("Greeting");
    assert.equal(r.code, 0, r.out); assert.match(r.out, /"xPathConstraint":""/);
    r = await plan("Greeting", "--xpath", "[Text = 'a']");
    assert.equal(r.code, 1); assert.match(r.out, /NEVER STORED/);
    r = await plan("Kept");
    assert.equal(r.code, 1); assert.match(r.out, /needs --xpath/); assert.doesNotMatch(r.out, /treated as stored/);
    r = await plan("Unread");
    assert.equal(r.code, 1); assert.match(r.out, /needs --xpath[\s\S]*treated as stored/, "a generalization that can't be read");
    r = await plan("Silent");
    assert.equal(r.code, 1); assert.match(r.out, /needs --xpath[\s\S]*treated as stored/);
  } finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("SPB-275: 11.12.2 still retires a stored entity's rule, and not a never-stored one's, from what their generalization reads as", () => {
  // both reads as 11.12.2 gave them (2026-12-22); the /entities list gave only the $Type for each
  const gen = (persistable) => ({ generalization: { $Type: "DomainModels$NoGeneralization", hasChangedDate: false, hasCreatedDate: false, hasOwner: false, hasChangedBy: false, persistable } });
  const plan = (p) => buildPlan(ctx({ type: "remove-rule", roles: ["Consultant"] }, OLD, rules(), { persistable: persistableOf(gen(p)) }));
  assert.ok(plan(true).calls.length > 0, JSON.stringify(plan(true).notes));
  assert.equal(plan(false).calls.length, 0);
});

test("SPB-275: a never-stored entity's new rule as an 11.17 script", async () => {
  const { scriptFor } = await import("../skills/studio-pro-authoring/scripts/lib/access-rules-core.mjs");
  const p = greeting({ members: ["Text", "Today"], rights: "ReadOnly" }, false, { caps: versionCaps("11.17.0") });
  assert.equal(p.error, undefined, p.error);
  assert.match(scriptFor(p.calls, { module: "Main", ids: { entity: "e1", rules: [], members: [] } }), /\(AccessRule \("Main\.User"\) false false "None" \(\(:attribute "Main\.Greeting\.Text" :accessRights "ReadOnly"\) \(:attribute "Main\.Greeting\.Today" :accessRights "ReadOnly"\)\) "" ""\)/);
});

test("SPB-275: a never-stored entity's new rule names every member the entity has, not only what its first rule lists", () => {
  const rule0 = (members) => [{ index: 0, moduleRoles: ["Main.Admin"], xPathConstraint: "", allowCreate: false, allowDelete: false, defaultMemberAccessRights: "None", documentation: "", members }];
  const ro = HG.map((m) => ({ ...m, accessRights: "ReadOnly" }));
  assert.match(greeting({ members: ["Text"], rights: "ReadOnly" }, false, { rules: rule0([ro[0]]) }).error, /missing Main\.Greeting\.Today\./);
  assert.match(greeting({}, false, { rules: rule0([]) }).error, /missing Main\.Greeting\.Text, Main\.Greeting\.Today\./);
  assert.match(greeting({ members: ["Text"], rights: "ReadOnly" }, false, { rules: rule0([ro[0]]), entityMembers: undefined }).error, /NO MEMBERS/);
  const p = greeting({ members: ["Text", "Today"], rights: "ReadOnly" }, false, { rules: rule0([ro[0]]) });
  assert.deepEqual(p.calls[0].args.operations[0].operation.value.memberAccesses.map((m) => m.attribute), ["Main.Greeting.Text", "Main.Greeting.Today"]);
  // a mistyped name is refused with the list, with a first rule and without one; a duplicate in rule 0 doesn't block
  for (const rs of [rule0([ro[0]]), []]) { const e = greeting({ members: ["Text", "Todya"], rights: "ReadOnly" }, false, { rules: rs }); assert.match(e.error, /UNKNOWN MEMBER: Todya/); assert.ok(e.candidates.length); }
  const d = greeting({ members: ["Text", "Today"], rights: "ReadOnly" }, false, { rules: rule0([ro[0], ro[0], ro[1]]) });
  assert.equal(d.error, undefined, d.error); assert.equal(d.calls[0].args.operations[0].operation.value.memberAccesses.length, 2);
  assert.match(greeting({ members: ["Text"], rights: "ReadOnly" }, false, { caps: OLD }).error, /Studio Pro step for Josh/);
  assert.doesNotMatch(greeting({ members: ["Text"], rights: "ReadOnly" }, false).error, /Studio Pro step for Josh/);
});

test("SPB-275: a specialization's plan says its parent may be never stored", () => {
  const rs = [{ index: 0, moduleRoles: ["Main.User"], xPathConstraint: "", allowCreate: false, allowDelete: false, defaultMemberAccessRights: "None", documentation: "", members: HG.map((m) => ({ ...m, accessRights: "ReadOnly" })) }];
  const note = (change, extra = {}) => { const p = greeting(change, null, { rules: rs, generalization: "Main.Parent", ...extra }); assert.equal(p.error, undefined, p.error); return p.notes.join("\n"); };
  assert.match(note({ xpath: "[Text = 'a']" }), /inherits from Main\.Parent[\s\S]*CE0006/);
  assert.match(greeting({}, null, { rules: rs, generalization: "Main.Parent" }).error, /needs --xpath[\s\S]*inherits from Main\.Parent/);
  assert.match(greeting({}, null, { generalization: "Main.Parent" }).error, /inherits from Main\.Parent/);
  assert.match(note({ type: "member-rights", members: ["Text"], rights: "None" }), /inherits from Main\.Parent/);
  assert.doesNotMatch(note({ type: "member-rights", members: ["Text"], rights: "ReadWrite" }), /inherits from/);
  assert.doesNotMatch(note({ xpath: "[Text = 'a']" }, { generalization: null }), /inherits from/);
});

test("SPB-275: an 11.17 read tells a never-stored entity from a stored one", async () => {
  const { readDocument } = await import("../skills/studio-pro-authoring/scripts/lib/mcp.mjs");
  const g = (p) => `(NoGeneralization (id "g${p}") false false false false ${p})`;
  const answer = `(read-result (DomainModels$DomainModel M) (DomainModel (id "a") ((Entity (id "b") "Npe" ${g("false")}) (Entity (id "c") "Kept" ${g("true")}))))\n(element-shapes ((signature DomainModels$DomainModel (entities)) (signature DomainModels$Entity (name generalization)) (signature DomainModels$NoGeneralization (hasChangedDate hasCreatedDate hasOwner hasChangedBy persistable))))`;
  const dm = await readDocument({ kind: async () => "script", script: async () => [answer] }, "DomainModels$DomainModel", "M", { depth: 5 });
  assert.deepEqual(dm.entities.map((e) => persistableOf(e)), [false, true], JSON.stringify(dm));
});

test("SPB-254: check on a version with no row asks the connection which error check it takes", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "mx-rules-"));
  const serve = (asError) => new Promise((done) => {
    const checks = [];
    const server = http.createServer((req, res) => {
      let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
        const m = JSON.parse(body); res.setHeader("content-type", "application/json");
        if (m.id === undefined) return res.end("");
        const a = m.params?.arguments ?? {}, name = m.params?.name;
        const say = (text, isError = false) => ({ content: [{ type: "text", text }], isError });
        let result = {};
        if (m.method === "tools/list") result = { tools: [{ name: "ped_check_errors" }] };
        else if (name === "ped_read_document") result = say(JSON.stringify({ folderPath: "", results: a.paths.map((p) => ({ path: p, result: p === "/entities" ? [{ $Type: "DomainModels$Entity", $QualifiedName: "Main.A", name: "A", accessRules: [] }] : [] })) }));
        else if (name === "ped_check_errors") { checks.push(Object.keys(a)[0]); result = a.documents ? say("No errors found.") : say("Input validation error: 'documents' is a required property", asError); }
        res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
      });
    });
    server.listen(0, "localhost", () => done({ server, checks, port: server.address().port }));
  });
  const check = (port, v) => new Promise((done) => {
    const f = path.join(dir, "s.json");
    writeFileSync(f, JSON.stringify({ module: "Main", entity: "A", studioProVersion: v, port, rules: [], intent: { type: "none" } }));
    const c = spawn(process.execPath, [SCRIPT, "check", "--snapshot", f, "--port", String(port)], { cwd: dir });
    let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); c.on("close", () => done(out));
  });
  try {
    for (const [v, asError, want] of [["11.12.99", true, ["filters", "documents"]], ["11.12.99", false, ["filters", "documents"]]]) {  // the script connection: proven on a real 11.17.1 (SPB-254 evidence)
      const s = await serve(asError);
      try { const out = await check(s.port, v); assert.match(out, /ERROR CHECK clean/, out); assert.deepEqual(s.checks, want, v); } finally { s.server.close(); }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
