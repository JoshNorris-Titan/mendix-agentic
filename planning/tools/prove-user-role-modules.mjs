// SPB-019 proof: add and remove module roles on a user role through Studio Pro's model service, on a throwaway or a
// proof copy only (never a real checkout). The app must be open with open-app.ps1 (it starts the model service).
//   node planning/tools/prove-user-role-modules.mjs <app key in apps.json>
// Steps, each read back and checked with the suite's own logic (user-role-modules.mjs), every other user role
// compared with before:
//   1 make a probe user role ZZ_RoleProbe holding System.User          (security.mjs user-role's write)
//   2 add a non-System module role of the app to it                     (user-role-modules --add)
//   3 remove it again                                                   (user-role-modules --remove)
//   4 the same add and remove on an existing user role the app already had, so it isn't only proven on our own role
//   5 delete the probe user role; the user roles must equal step 0's exactly
// Evidence: planning/reviews/spb-019-evidence/<app>.json. Exit 0 only when every step is clean.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkUserRoleModules, planUserRoleModules } from "../../plugins/mendix-agentic/skills/autonomous/scripts/user-role-modules.mjs";

const app = process.argv[2];
if (!app) { console.error("usage: node prove-user-role-modules.mjs <app>"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const [port, token] = fs.readFileSync(path.join(process.env.LOCALAPPDATA, "spb-box", `${app}.model-token`), "utf8").trim().split(" ");
async function ms(method, p, body) {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 400)}`);
  try { return JSON.parse(text); } catch { return text; }
}
const ops = async (unitId, operations) => {
  const contextId = crypto.randomUUID();
  await ms("POST", "/model/operations", { contextId, operations });
  await ms("PUT", `/model/unit/by-id/${unitId}`, { contextId });
};
const project = async () => ms("GET", `/model/unit/by-id/${(await ms("GET", `/model/units?documentType=${encodeURIComponent("Security$ProjectSecurity")}`))[0].$ID}`);
const strip = (rs) => rs.map((r) => ({ name: r.name, moduleRoles: r.moduleRoles }));
const known = new Set();
for (const s of await ms("GET", `/model/units?documentType=${encodeURIComponent("Security$ModuleSecurity")}`)) for (const r of (await ms("GET", `/model/unit/by-id/${s.$ID}`)).moduleRoles) known.add(`${s.$ModuleName}.${r.name}`);

const log = { app, at: new Date().toISOString(), steps: [] };
let ok = true;
const p0 = await project();
log.before = strip(p0.userRoles);
const PROBE = "ZZ_RoleProbe";
if (p0.userRoles.some((r) => r.name === PROBE)) throw new Error(`${PROBE} is already there; delete it first`);
const extra = [...known].find((r) => !r.startsWith("System.") && !p0.userRoles.some((u) => u.name === PROBE));
log.moduleRoleUsed = extra;

async function change(step, name, add, remove) {
  const p = await project();
  const entry = { step, role: name, add, remove };
  try {
    const plan = planUserRoleModules(p.userRoles, name, { add, remove }, known);
    entry.before = plan.before; entry.want = plan.after;
    await ops(p.$ID, [{ type: "setProperty", unitId: p.$ID, targetId: plan.role.$ID, propertyName: "moduleRoles", value: plan.after }]);
    const after = (await project()).userRoles;
    entry.got = after.find((r) => r.name === name)?.moduleRoles;
    entry.problems = checkUserRoleModules(p.userRoles, after, name, plan.after);
  } catch (e) { entry.problems = [e.message]; }
  entry.outcome = entry.problems.length ? "FAIL" : "works";
  if (entry.problems.length) ok = false;
  log.steps.push(entry);
  console.log(`${step}: ${entry.outcome}${entry.problems.length ? " " + entry.problems.join("; ") : ""}`);
}

// 1 probe role
try {
  const el = { $ID: crypto.randomUUID(), $Type: "Security$UserRole", guid: crypto.randomUUID(), name: PROBE, description: "SPB-019 probe; safe to delete",
    moduleRoles: ["System.User"], manageAllRoles: false, manageableRoles: [], manageUsersWithoutRoles: false, checkSecurity: true };
  await ops(p0.$ID, [{ type: "createElement", element: el }, { type: "insertElement", unitId: p0.$ID, targetId: p0.$ID, propertyName: "userRoles", index: p0.userRoles.length, elementId: el.$ID }]);
  const got = (await project()).userRoles.find((r) => r.name === PROBE);
  log.steps.push({ step: "1 make probe role", outcome: got ? "works" : "FAIL", got: got?.moduleRoles });
  console.log(`1 make probe role: ${got ? "works" : "FAIL"}`);
  if (!got) ok = false;
} catch (e) { ok = false; log.steps.push({ step: "1 make probe role", outcome: "FAIL", problems: [e.message] }); console.log(`1: FAIL ${e.message}`); }

await change("2 add on probe role", PROBE, [extra], []);
await change("3 remove on probe role", PROBE, [], [extra]);
// 4 an existing role: the first one (by name) that doesn't hold `extra` and isn't the probe
const existing = p0.userRoles.find((r) => !r.moduleRoles.includes(extra));
log.existingRole = existing?.name;
if (existing) { await change("4a add on existing role", existing.name, [extra], []); await change("4b remove on existing role", existing.name, [], [extra]); }

// 5 delete the probe role
try {
  const p = await project();
  const probe = p.userRoles.find((r) => r.name === PROBE);
  if (probe) await ops(p.$ID, [{ type: "removeElement", unitId: p.$ID, elementId: probe.$ID }]);
  log.after = strip((await project()).userRoles);
  const same = JSON.stringify(log.after) === JSON.stringify(log.before);
  log.steps.push({ step: "5 delete probe, user roles as before", outcome: same ? "works" : "FAIL" });
  console.log(`5 delete probe, user roles as before: ${same ? "works" : "FAIL"}`);
  if (!same) ok = false;
} catch (e) { ok = false; log.steps.push({ step: "5", outcome: "FAIL", problems: [e.message] }); console.log(`5: FAIL ${e.message}`); }

const out = path.join(here, "..", "reviews", "spb-019-evidence", `${app}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(log, null, 2));
console.log(`${ok ? "ALL CLEAN" : "PROBLEMS"} -> ${out}`);
process.exit(ok ? 0 : 1);
