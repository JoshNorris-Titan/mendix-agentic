// Adding and removing module roles on a user role (SPB-019): what is written and everything it refuses.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkUserRoleModules, planUserRoleModules, splitRoles } from "../skills/autonomous/scripts/user-role-modules.mjs";

const roles = () => [
  { $ID: "a", name: "Administrator", moduleRoles: ["System.Administrator", "Main.Admin"] },
  { $ID: "u", name: "User", moduleRoles: ["System.User", "Main.User"] },
  { $ID: "g", name: "Anonymous", moduleRoles: ["System.User"] },
];
const known = new Set(["System.Administrator", "System.User", "Main.Admin", "Main.User", "Reports.Viewer"]);

test("adds go on the end and removes keep the rest in order", () => {
  const p = planUserRoleModules(roles(), "User", { add: ["Reports.Viewer"], remove: ["Main.User"] }, known);
  assert.equal(p.role.$ID, "u");
  assert.deepEqual(p.before, ["System.User", "Main.User"]);
  assert.deepEqual(p.after, ["System.User", "Reports.Viewer"]);
});

test("the Administrator and anonymous roles can be changed like any other", () => {
  assert.deepEqual(planUserRoleModules(roles(), "Anonymous", { add: ["Reports.Viewer"] }, known).after, ["System.User", "Reports.Viewer"]);
  assert.deepEqual(planUserRoleModules(roles(), "Administrator", { remove: ["Main.Admin"] }, known).after, ["System.Administrator"]);
});

test("refusals", () => {
  const r = (name, change, k = known) => assert.throws(() => planUserRoleModules(roles(), name, change, k));
  r("Nobody", { add: ["Reports.Viewer"] });                    // no such user role
  r("user", { add: ["Reports.Viewer"] });                      // names are exact
  r("User", {});                                               // nothing asked
  r("User", { add: ["Viewer"] });                              // not qualified
  r("User", { add: ["Reports.Viewr"] });                       // not in the app
  r("User", { add: ["Main.User"] });                           // already there
  r("User", { remove: ["Reports.Viewer"] });                   // not there
  r("User", { add: ["Reports.Viewer"], remove: ["Reports.Viewer"] }); // both
  r("User", { remove: ["System.User"] });                      // no System role left
  assert.throws(() => planUserRoleModules(roles(), "User", { remove: ["System.User"] }, known), /no System module role/);
});

test("removing one System role is fine when another is added", () => {
  assert.deepEqual(planUserRoleModules(roles(), "User", { add: ["System.Administrator"], remove: ["System.User"] }, known).after, ["Main.User", "System.Administrator"]);
});

test("the read-back check passes a clean change and names anything else that moved", () => {
  const before = roles();
  const after = roles(); after[1].moduleRoles = ["System.User", "Main.User", "Reports.Viewer"];
  const want = ["System.User", "Main.User", "Reports.Viewer"];
  assert.deepEqual(checkUserRoleModules(before, after, "User", want), []);
  const moved = roles(); moved[1].moduleRoles = want; moved[2].moduleRoles = [];
  assert.match(checkUserRoleModules(before, moved, "User", want).join(), /Anonymous changed/);
  assert.match(checkUserRoleModules(before, roles(), "User", want).join(), /User has/);
  assert.match(checkUserRoleModules(before, [...after, { name: "X", moduleRoles: [] }], "User", want).join(), /new user role X/);
});

test("a role that already had no System role can still be changed", () => {
  const rs = [{ $ID: "x", name: "Legacy", moduleRoles: ["Main.Admin"] }];
  assert.deepEqual(planUserRoleModules(rs, "Legacy", { add: ["Main.User"] }, known).after, ["Main.Admin", "Main.User"]);
  assert.deepEqual(planUserRoleModules(roles(), "User", { remove: ["Main.User", "Main.User"] }, known).removed, ["Main.User"]);
});

test("splitRoles", () => assert.deepEqual(splitRoles(" A.B, C.D ,,"), ["A.B", "C.D"]));
