// Adding and removing module roles on one existing user role (SPB-019). Pure: no model access, so it is unit-tested
// (test/user-role-modules.test.mjs) and shared by security.mjs and the proof script.
//   planUserRoleModules(userRoles, name, { add, remove }, knownModuleRoles) -> { role, before, after, added, removed }
// userRoles is Security$ProjectSecurity's userRoles as the model service reads them ({ $ID, name, moduleRoles }).
// The user role is found by its exact name, never by position. Refuses, with the reason, when:
//   - no user role has that name, or nothing is asked for
//   - a module role isn't Module.Role or isn't in the app (a typo would otherwise be written)
//   - one module role is both added and removed
//   - an add is already on the role, or a remove isn't on it (the request was based on a wrong reading)
//   - the change takes away the role's last System module role (production security fails without one); a role
//     that had none already isn't blocked from other changes
// Order is kept: the role's existing module roles stay where they are and adds go on the end.
export function planUserRoleModules(userRoles, name, { add = [], remove = [] } = {}, knownModuleRoles) {
  const fail = (m) => { throw new Error(m); };
  const role = userRoles.find((r) => r.name === name);
  if (!role) fail(`no user role ${name} (user roles: ${userRoles.map((r) => r.name).join(", ") || "none"})`);
  if (!add.length && !remove.length) fail("nothing to change: give --add and/or --remove");
  for (const r of [...add, ...remove]) if (!/^[A-Za-z_]\w*\.[A-Za-z_]\w*$/.test(r)) fail(`${r} is not a qualified module role (Module.Role)`);
  const both = add.filter((r) => remove.includes(r));
  if (both.length) fail(`${both.join(", ")} is both added and removed`);
  if (knownModuleRoles) {
    const unknown = add.filter((r) => !knownModuleRoles.has(r));
    if (unknown.length) fail(`no module role ${unknown.join(", ")} in the app`);
  }
  const before = [...(role.moduleRoles ?? [])];
  const already = add.filter((r) => before.includes(r));
  if (already.length) fail(`${name} already has ${already.join(", ")}`);
  const missing = remove.filter((r) => !before.includes(r));
  if (missing.length) fail(`${name} doesn't have ${missing.join(", ")} (it has: ${before.join(", ") || "none"})`);
  const after = [...before.filter((r) => !remove.includes(r)), ...[...new Set(add)]];
  const sys = (l) => l.some((r) => r.startsWith("System."));
  if (sys(before) && !sys(after)) fail(`${name} would be left with no System module role; production security needs one (System.User or System.Administrator)`);
  return { role, before, after, added: [...new Set(add)], removed: [...new Set(remove)] };
}

// After the write: the changed role holds exactly `after`, and every other user role is as it was. Returns the list
// of problems (empty when it landed cleanly).
export function checkUserRoleModules(beforeRoles, afterRoles, name, after) {
  const problems = [];
  const key = (r) => JSON.stringify(r.moduleRoles ?? []);
  const got = afterRoles.find((r) => r.name === name);
  if (!got) problems.push(`user role ${name} is gone`);
  else if (key(got) !== JSON.stringify(after)) problems.push(`${name} has ${key(got)}, not ${JSON.stringify(after)}`);
  for (const r of beforeRoles) {
    if (r.name === name) continue;
    const a = afterRoles.find((x) => x.name === r.name);
    if (!a) problems.push(`user role ${r.name} is gone`);
    else if (key(a) !== key(r)) problems.push(`user role ${r.name} changed: ${key(r)} -> ${key(a)}`);
  }
  for (const a of afterRoles) if (!beforeRoles.some((r) => r.name === a.name)) problems.push(`new user role ${a.name} appeared`);
  return problems;
}

export const splitRoles = (s) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
