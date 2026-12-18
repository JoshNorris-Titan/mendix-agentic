// Project security's user roles (name and module roles) by the two routes left when the connection can't read
// Security$ProjectSecurity (11.12.6 answers "Unknown document type"; SPB-136). Read-only, both of them:
//   userRolesFromModelService(app)  Studio Pro's model service (the app open through the suite with a modelPort): the
//                                   model as Studio Pro holds it, unsaved edits included
//   userRolesFromDisk(checkoutDir)  the checkout's mprcontents (MPR v2): the last save, so an unsaved user-role
//                                   change isn't seen
// Each returns { source, userRoles: [{ name, moduleRoles }] } or throws with what was missing. Route by route
// (SPB-136, 11.12.6 throwaway): the connection, Unknown document type; mx dump-mpr --unit-type
// Security$ProjectSecurity, works but reads the file (the last save, about 30 s); these two work.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { decode, clean } from "./bson.mjs";
import { readModelToken } from "../../../../lib/model-token.mjs";

const TYPE = "Security$ProjectSecurity";

export async function userRolesFromModelService(app, { localAppData, timeoutMs = 30000 } = {}) {
  if (!app) throw new Error("no app for the model service (autonomous.app in .claude/mendix-project.json, or --model-app)");
  const { port, token } = readModelToken(app, localAppData);
  const get = async (p) => {
    let r;
    try { r = await fetch(`http://127.0.0.1:${port}${p}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeoutMs) }); }
    catch (e) { throw new Error(`the model service on 127.0.0.1:${port} didn't answer (${e.cause?.code ?? e.name}); was ${app} opened through the suite?`); }
    const text = await r.text();
    if (!r.ok) throw new Error(`GET ${p} -> ${r.status} ${text.slice(0, 200)}`);
    return JSON.parse(text);
  };
  const units = await get(`/model/units?documentType=${encodeURIComponent(TYPE)}`);
  if (!Array.isArray(units) || units.length !== 1) throw new Error(`the model service listed ${Array.isArray(units) ? units.length : "no"} ${TYPE} unit(s), not one`);
  const unit = await get(`/model/unit/by-id/${units[0].$ID}`);
  if (!Array.isArray(unit.userRoles)) throw new Error(`the model service's ${TYPE} has no userRoles list`);
  return { source: `the model service (127.0.0.1:${port}, ${app})`,
    userRoles: unit.userRoles.map((u) => ({ name: u.name, moduleRoles: u.moduleRoles || [] })) };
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
        if (buf.includes(TYPE) && decode(buf).$Type === TYPE) found.push({ p, buf });
      }
    }
  })(root);
  // one project security per app; more than one (a half-resolved merge) is not something to guess between
  if (found.length !== 1) throw new Error(`${found.length} ${TYPE} units under ${root}, not one`);
  const u = clean(decode(found[0].buf));
  if (!Array.isArray(u.UserRoles)) throw new Error(`${found[0].p} has no UserRoles list`);
  return { source: `the checkout on disk (${found[0].p}; the last save)`,
    userRoles: u.UserRoles.map((r) => ({ name: r.Name, moduleRoles: r.ModuleRoles || [] })) };
}
