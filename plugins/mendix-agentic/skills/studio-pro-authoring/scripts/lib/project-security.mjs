// Project security's user roles (name and module roles) by the two routes left when the connection can't read
// Security$ProjectSecurity (11.12.6 answers "Unknown document type"; SPB-136). Read-only, both of them:
//   userRolesFromModelService(app)  Studio Pro's model service (the app open through the suite with a modelPort): the
//                                   model as Studio Pro holds it, unsaved edits included. Each GET has 10 s by default:
//                                   it is a probe before the disk route, and the read takes about 1 s on the throwaway.
//   userRolesFromDisk(checkoutDir)  the checkout's mprcontents (MPR v2): the last save, so an unsaved user-role
//                                   change isn't seen
// Each returns { source, userRoles: [{ name, moduleRoles }] } or throws with what was missing. An error never quotes
// the model service's reply body (it could carry a value that shouldn't be printed): a status and a fixed description.
// Neither route can tell which app it read: the caller checks the user roles against the connection's modules
// (unknownModules). Route by route (SPB-136, 11.12.6 throwaway): the connection, Unknown document type; mx dump-mpr
// --unit-type Security$ProjectSecurity, works but reads the file (the last save, about 30 s); these two work.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { decode, clean } from "./bson.mjs";
import { readModelToken } from "../../../../lib/model-token.mjs";

const TYPE = "Security$ProjectSecurity";
export const PROBE_TIMEOUT_MS = 10000;

// [{ name, moduleRoles }] from a userRoles list, refusing anything not shaped like one (a null item, a name that isn't
// text, module roles that aren't a list of text)
function roleList(list, nameKey, rolesKey, where) {
  if (!Array.isArray(list)) throw new Error(`${where} has no user role list`);
  return list.map((u, i) => {
    if (!u || typeof u !== "object" || typeof u[nameKey] !== "string") throw new Error(`${where}: user role ${i} has no name`);
    const roles = u[rolesKey] ?? [];
    if (!Array.isArray(roles) || roles.some((r) => typeof r !== "string")) throw new Error(`${where}: user role ${u[nameKey]}'s module roles aren't a list of names`);
    return { name: u[nameKey], moduleRoles: roles };
  });
}

export async function userRolesFromModelService(app, { localAppData, timeoutMs = PROBE_TIMEOUT_MS } = {}) {
  if (!app) throw new Error("no app for the model service (autonomous.app in .claude/mendix-project.json, or --model-app)");
  const { port, token } = readModelToken(app, localAppData);
  const get = async (p, step) => {
    let r; let text;
    try {
      r = await fetch(`http://127.0.0.1:${port}${p}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeoutMs) });
      text = await r.text();
    } catch (e) {
      const why = e.name === "TimeoutError" ? `no answer within ${timeoutMs / 1000} s` : `no answer (${e.cause?.code ?? e.name})`;
      throw new Error(`the model service on 127.0.0.1:${port} gave ${step} ${why}; was ${app} opened through the suite?`);
    }
    if (!r.ok) throw new Error(`the model service on 127.0.0.1:${port} refused ${step}: HTTP ${r.status}`);
    try { return JSON.parse(text); } catch { throw new Error(`the model service on 127.0.0.1:${port} answered ${step} with something that isn't JSON`); }
  };
  const units = await get(`/model/units?documentType=${encodeURIComponent(TYPE)}`, "the unit list");
  if (!Array.isArray(units) || units.length !== 1 || typeof units[0]?.$ID !== "string") throw new Error(`the model service listed ${Array.isArray(units) ? units.length : "no"} ${TYPE} unit(s), not one`);
  const unit = await get(`/model/unit/by-id/${encodeURIComponent(units[0].$ID)}`, "project security");
  return { source: `the model service (127.0.0.1:${port}, ${app})`,
    userRoles: roleList(unit?.userRoles, "name", "moduleRoles", `the model service's ${TYPE}`) };
}

export function userRolesFromDisk(checkoutDir) {
  const root = checkoutDir && join(checkoutDir, "mprcontents");
  if (!root || !existsSync(root)) throw new Error(`no MPR v2 checkout (mprcontents) at ${checkoutDir ?? "(no checkout)"}`);
  const found = [];
  (function walk(d) {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".mxunit")) {
        const buf = readFileSync(p);
        if (!buf.includes(TYPE)) continue;
        // a file that names the type but can't be read is an error naming it, never "no such unit"
        if (buf.length < 5 || buf.readInt32LE(0) !== buf.length) throw new Error(`${p} names ${TYPE} but its length header doesn't match the file; it can't be read`);
        let unit;
        try { unit = decode(buf); } catch (err) { throw new Error(`${p} names ${TYPE} but can't be read: ${err.message}`); }
        if (unit.$Type === TYPE) found.push({ p, unit });
      }
    }
  })(root);
  // one project security per app; more than one (a half-resolved merge) is not something to guess between
  if (found.length !== 1) throw new Error(`${found.length} ${TYPE} units under ${root}, not one`);
  const u = clean(found[0].unit);
  return { source: `the checkout on disk (${found[0].p}; the last save)`, userRoles: roleList(u.UserRoles, "Name", "ModuleRoles", found[0].p) };
}

// The modules the user roles name ("Module.Role") that aren't among the app's modules: user roles read from another
// app's checkout or model service. System is left out (the connection may not list it).
export function unknownModules(userRoles, appModules) {
  const known = new Set(appModules);
  const named = new Set(userRoles.flatMap((u) => u.moduleRoles.map((r) => r.split(".")[0])));
  return [...named].filter((m) => m !== "System" && !known.has(m)).sort();
}
