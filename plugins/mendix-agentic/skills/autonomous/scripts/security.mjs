// Security and roles with no person, through the model service (model.mjs).
//   level Off|Prototype|Production                 the app's security level (CheckNothing / CheckFormsAndMicroflows /
//                                                  CheckEverything); byte-identical to the App Security window's switch
//   module-role <Module.Role> [description]       a new module role
//   user-role <Name> <Module.Role,...>             a new user role holding those module roles
//   user-role-modules <Name> [--add M.R,...] [--remove M.R,...]
//                                                  add/remove module roles on an existing user role (user-role-modules.mjs
//                                                  says what it refuses); other roles are checked unchanged after
//   page-access <Module.Page> <Module.Role,...>    the module roles allowed to open a page (replaces the list)
//   show                                           level, user roles and their module roles
// Role names are checked against the app's module roles before writing; every write is read back and compared.
// Usage: node security.mjs [--app <app>] <command> ...   Writes need the build approved. Check with `mx check` after.
import crypto from "node:crypto";
import { expect, model } from "./model.mjs";
import { checkUserRoleModules, planUserRoleModules, splitRoles } from "./user-role-modules.mjs";

const LEVELS = { Off: "CheckNothing", Prototype: "CheckFormsAndMicroflows", Production: "CheckEverything" };
const args = process.argv.slice(2);
let app = (await import("./approvals.mjs")).cfg.app; // the configured app (the workspace's, config.mjs)
const ai = args.indexOf("--app");
if (ai >= 0) { app = args[ai + 1]; args.splice(ai, 2); }
const [cmd, a, b] = args;
const m = model(app);
const project = async () => m.get((await m.list("Security$ProjectSecurity"))[0].$ID);
const roles = (s) => s.split(",").map((x) => x.trim()).filter(Boolean);
try {
  if (cmd === "level") {
    if (!LEVELS[a]) throw new Error(`level is one of ${Object.keys(LEVELS).join(", ")}`);
    const p = await project();
    await m.ops(p.$ID, [{ type: "setProperty", unitId: p.$ID, targetId: p.$ID, propertyName: "securityLevel", value: LEVELS[a] }]);
    expect("the security level", (await project()).securityLevel, LEVELS[a]);
    console.log(`security level: ${LEVELS[a]}`);
  } else if (cmd === "module-role") {
    const [mod, name] = a.split(".");
    const sec = (await m.list("Security$ModuleSecurity")).find((s) => s.$ModuleName === mod);
    if (!sec) throw new Error(`no module ${mod}`);
    const unit = await m.get(sec.$ID);
    if (unit.moduleRoles.some((r) => r.name === name)) throw new Error(`${a} already exists`);
    const el = { $ID: crypto.randomUUID(), $Type: "Security$ModuleRole", name, description: b ?? "" };
    await m.ops(sec.$ID, [{ type: "createElement", element: el },
      { type: "insertElement", unitId: sec.$ID, targetId: sec.$ID, propertyName: "moduleRoles", index: unit.moduleRoles.length, elementId: el.$ID }]);
    expect(`module role ${a}`, (await m.get(sec.$ID)).moduleRoles.some((r) => r.name === name), true);
    console.log(`module role ${a} created`);
  } else if (cmd === "user-role") {
    const p = await project();
    if (p.userRoles.some((r) => r.name === a)) throw new Error(`user role ${a} already exists`);
    await m.requireRoles(roles(b ?? ""));
    const el = { $ID: crypto.randomUUID(), $Type: "Security$UserRole", guid: crypto.randomUUID(), name: a, description: "",
      moduleRoles: roles(b ?? ""), manageAllRoles: false, manageableRoles: [], manageUsersWithoutRoles: false, checkSecurity: true };
    await m.ops(p.$ID, [{ type: "createElement", element: el },
      { type: "insertElement", unitId: p.$ID, targetId: p.$ID, propertyName: "userRoles", index: p.userRoles.length, elementId: el.$ID }]);
    expect(`user role ${a}'s module roles`, (await project()).userRoles.find((r) => r.name === a)?.moduleRoles, el.moduleRoles);
    console.log(`user role ${a} created with ${el.moduleRoles.join(", ") || "no module roles"}`);
  } else if (cmd === "user-role-modules") {
    // add and/or remove module roles on an existing user role, leaving its other module roles and every other user role alone
    const flag = (f) => { const i = args.indexOf(f); return i >= 0 ? splitRoles(args[i + 1]) : []; };
    const p = await project();
    const plan = planUserRoleModules(p.userRoles, a, { add: flag("--add"), remove: flag("--remove") }, await m.moduleRoles());
    await m.ops(p.$ID, [{ type: "setProperty", unitId: p.$ID, targetId: plan.role.$ID, propertyName: "moduleRoles", value: plan.after }]);
    const problems = checkUserRoleModules(p.userRoles, (await project()).userRoles, a, plan.after);
    if (problems.length) throw new Error(`READ-BACK MISMATCH: ${problems.join("; ")}`);
    console.log(`user role ${a}: ${plan.before.join(", ")} -> ${plan.after.join(", ")}`);
  } else if (cmd === "page-access") {
    const page = await m.byName("Pages$Page", a);
    await m.requireRoles(roles(b ?? ""));
    await m.ops(page.$ID, [{ type: "setProperty", unitId: page.$ID, targetId: page.$ID, propertyName: "allowedRoles", value: roles(b ?? "") }]);
    const got = (await m.get(page.$ID)).allowedRoles;
    expect(`${a}'s allowed roles`, got, roles(b ?? ""));
    console.log(`${a} allowed roles: ${got.join(", ")}`);
  } else if (cmd === "show") {
    const p = await project();
    console.log(`level: ${p.securityLevel}`);
    for (const r of p.userRoles) console.log(`user role ${r.name}: ${r.moduleRoles.join(", ")}`);
  } else {
    throw new Error("Usage: see the header of security.mjs");
  }
} catch (e) { console.error(e.message); process.exit(1); }
