#!/usr/bin/env node
// Static check of data-source flows, over the Studio Pro connection (read-only).
// A DS_ flow that runs with entity access on and writes something its allowed roles may only
// read fails at runtime with a security error the error check never shows (seen on Ameristar
// Orion X: the account list's DS_ flow writing the holder's read-only TotalCount).
//
//   node ds-smoke.mjs [--mcp-port 7790] [--version 11.12.6] [--modules Main,Core] [--prefix DS_]
//                     [--model-app <app>] [--checkout <dir>]
//
// --modules  default: every writable module that is not from the Marketplace.
// --prefix   flow name prefix to scan (default DS_; ACT_ works too).
//
// For each flow: entity access on or off, its allowed roles, and for entity access on, every
// change, create, commit and delete checked against the entity's access rules. A flow's module
// roles reach another module's entities through the user roles that hold both
// (Security$ProjectSecurity), as at runtime. Where the connection can't read project security (11.12.6: "Unknown
// document type"), the user roles come from the model service (--model-app, default the workspace's autonomous.app),
// else from the checkout on disk (--checkout, default the workspace's; the last save), and a SECURITY line says which
// (SPB-136). Those user roles must name only modules the connection's app has (WRONG APP, exit 2, otherwise).
// mx dump-mpr reads it too but is the file again, and slower.
// Lines: OK (nothing to flag), FLAG (a role cannot do what the flow does, or another module's entity is written by a
// flow role no user role holds, so it can't be followed: SPB-136 review), CHECK (nothing flagged but an UNKNOWN), NO ROLES (a DS_, ACT_
// or NAV_ flow with no allowed roles: a page cannot call it), INFO (a sub-flow without roles, as
// expected), UNKNOWN (an object whose entity the scan could not tell).
// Exit codes: 0 nothing flagged; 1 something flagged; 2 no connection, a domain model or project security that couldn't
// be read (by the connection, nor on 11.12.6 by the model service or the checkout), user roles from another app, a flow
// that couldn't be read, or an option given without its value.

import { findWorkspace, readProject, parseArgs } from "./lib/workspace.mjs";
import { connect, readDocument, findDocuments } from "./lib/mcp.mjs";
import { userRolesFromModelService, userRolesFromDisk, unknownModules, PROBE_TIMEOUT_MS } from "./lib/project-security.mjs";

const { opts } = parseArgs(process.argv.slice(2));
function stop(code, msg) { console.log(msg); process.exit(code); }
// a value-taking option given bare (or followed by another option) is a mistake, not "use the default"
for (const k of ["model-app", "checkout", "mcp-port", "modules", "prefix", "version"]) {
  if (opts[k] === true) stop(2, `USAGE: --${k} needs a value. node ds-smoke.mjs [--mcp-port 7790] [--version 11.12.6] [--modules Main,Core] [--prefix DS_] [--model-app <app>] [--checkout <dir>]`);
}
const port = Number(opts["mcp-port"] || readProject(findWorkspace()).mcpPort);
if (!port) stop(2, "NO PORT: pass --mcp-port or set mcpPort in .claude/mendix-project.json.");
const prefix = String(opts.prefix || "DS_");

let client;
try { client = await connect(port); } catch (e) { stop(2, `NO CONNECTION on port ${port}: ${e.message}`); }

let modules;
if (typeof opts.modules === "string") modules = opts.modules.split(",").map((s) => s.trim()).filter(Boolean);
else modules = (await client.json("list_modules", {})).modules.filter((m) => m.writable && !m.fromMarketplace).map((m) => m.moduleName);

// User roles: which module roles travel together.
// 11.12.6's connection can't read project security at all ("Unknown document type", seen live in the SPB-056 review
// round): the model service, else the checkout on disk, gives the user roles instead (SPB-136). Without any of them a
// role can't be followed across modules, so the scan stops rather than guess.
let userRoles;
try {
  const security = await readDocument(client, "Security$ProjectSecurity", null, { depth: 3 });
  userRoles = (security.userRoles || []).map((u) => ({ name: u.name, moduleRoles: u.moduleRoles || [] }));
} catch (e) {
  if (!/Unknown document type/i.test(e.message)) stop(2, `READ FAILED project security: ${e.name}: ${e.message.split("\n")[0]}`);
  const project = readProject(findWorkspace());
  const v = opts.version || project.studioProVersion;
  const app = typeof opts["model-app"] === "string" ? opts["model-app"] : project.autonomous?.app;
  const checkout = typeof opts.checkout === "string" ? opts.checkout : project.checkoutDir;
  const why = [];
  let source;
  for (const [route, read] of [["model service", () => userRolesFromModelService(app)], ["checkout", () => userRolesFromDisk(checkout)]]) {
    try {
      const got = await read();
      userRoles = got.userRoles; source = got.source;
      console.log(`SECURITY  user roles from ${got.source}: the connection answers "Unknown document type" for Security$ProjectSecurity`);
      if (route === "checkout") {
        console.log(`          The model service wasn't used: ${why[0].replace(/^model service: /, "")} (each request has ${PROBE_TIMEOUT_MS / 1000} s).`);
        console.log("          The last save: save in Studio Pro first if a user role's module roles changed since.");
      }
      break;
    } catch (err) { why.push(`${route}: ${err.message.split("\n")[0]}`); }
  }
  if (!userRoles) {
    stop(2, `NOT SUPPORTED: this Studio Pro's connection (${v ? `Studio Pro ${v}` : "version not set"}) answers "Unknown document type" for Security$ProjectSecurity (11.12.6 does this; 11.15 reads it), and neither other route gave the user roles (${why.join("; ")}). Open the app through the suite with a modelPort, or pass --checkout <dir> (an MPR v2 checkout), or check the flows' entity access by hand.`);
  }
  // Neither route knows which app it read: user roles naming modules the connection's app doesn't have came from
  // another app (a --model-app or --checkout, or the workspace's, that isn't the --mcp-port app). Refuse, not guess.
  let appModules;
  try { appModules = (await client.json("list_modules", {})).modules.map((m) => m.moduleName); }
  catch (err) { stop(2, `READ FAILED the app's module list (to check the user roles from ${source} are this app's): ${err.message.split("\n")[0]}`); }
  const foreign = unknownModules(userRoles, appModules);
  if (foreign.length) stop(2, `WRONG APP: the user roles from ${source} name module(s) ${foreign.join(", ")}, which the app on port ${port} doesn't have. Pass the --model-app or --checkout of the app on that port.`);
}
// The entity-module roles a flow role carries, per user role that holds it.
function carriers(flowRole, entityModule) {
  return userRoles.filter((u) => u.moduleRoles.includes(flowRole))
    .map((u) => ({ user: u.name, roles: u.moduleRoles.filter((r) => r.startsWith(`${entityModule}.`)) }));
}

const domainCache = new Map();
async function entityOf(qname) {
  const mod = qname.split(".")[0];
  if (!domainCache.has(mod)) {
    // a read that fails (on 11.12.x a path-by-path read past its budget too) is a failure of the scan, not an entity
    // that isn't there: say which and stop (SPB-056 review)
    let dm;
    try { dm = await readDocument(client, "DomainModels$DomainModel", mod, { depth: 5 }); }
    catch (e) {
      // no such domain model (not a module of this app): the entity is unknown, as before. Only the read's own
      // "Could not find '<module>'" answer means that; a child path that wasn't found part way is a failed read.
      const gone = `Could not find '${mod}'`;
      if (e.name !== "ReadBudgetError" && e.path === undefined && e.message.includes(gone)) dm = { entities: [] };
      else stop(2, `READ FAILED the ${mod} domain model (for ${qname}): ${e.name}: ${e.message.split("\n")[0]}. Nothing was scanned past this point.`);
    }
    domainCache.set(mod, new Map((dm.entities || []).map((e) => [`${mod}.${e.name}`, e])));
  }
  return domainCache.get(mod).get(qname) || null;
}

const RANK = { None: 0, ReadOnly: 1, ReadWrite: 2 };
function rights(entity, roles, member) {
  let best = "None"; let create = false; let del = false; let any = false;
  for (const r of entity.accessRules || []) {
    if (!(r.moduleRoles || []).some((x) => roles.includes(x))) continue;
    any = true;
    if (r.allowCreate) create = true;
    if (r.allowDelete) del = true;
    if (member) {
      const m = (r.memberAccesses || []).find((a) => a.attribute === member || a.association === member);
      const v = m ? (m.accessRights || "None") : (r.defaultMemberAccessRights || "None");
      if (RANK[v] > RANK[best]) best = v;
    }
  }
  return { member: best, create, del, any };
}

const flows = [];
for (const mod of modules) {
  for (const d of await findDocuments(client, mod, "Microflows$Microflow")) {
    const name = d.qualifiedName.split(".").pop();
    if (name.startsWith(prefix)) flows.push(d.qualifiedName);
  }
}

let flagged = 0;
for (const q of flows) {
  // one read of the whole flow on 11.17 (no paths there); two path reads on 11.12/11.15, as before
  const script = (await client.kind()) === "script";
  // a flow that can't be read stops the scan (exit 2), never reads as "flagged"
  const readFlow = async () => {
    try { return await readDocument(client, "Microflows$Microflow", q, { depth: 8 }); }
    catch (e) { stop(2, `READ FAILED ${q}: ${e.name}: ${e.message.split("\n")[0]}. Nothing was scanned past this point.`); }
  };
  const full = script ? await readFlow() : null;
  const head = script ? null : (await client.json("ped_read_document", { documentType: "Microflows$Microflow", documentName: q, paths: ["/applyEntityAccess", "/allowedModuleRoles"] })).results;
  const access = script ? full.applyEntityAccess === true : head[0].result === true;
  const rawRoles = script ? full.allowedModuleRoles : head[1].result;
  const roles = Array.isArray(rawRoles) ? rawRoles : [];
  if (!roles.length) {
    // Sub-flows have no roles by rule; a flow a page or menu calls must have them.
    const called = /^(DS|ACT|NAV)_/.test(q.split(".").pop());
    console.log(`${called ? "NO ROLES " : "INFO     "} ${q}: no allowed roles${called ? ", so no page can call it" : " (a sub-flow; expected)"}`);
    if (called) flagged++;
    continue;
  }
  if (!access) { console.log(`OK        ${q}: entity access off; gated by its allowed roles (${roles.join(", ")})`); continue; }

  const doc = full ?? (await readFlow());
  const objs = (doc.objectCollection && doc.objectCollection.objects) || [];
  const vars = new Map();
  for (const o of objs) {
    if (o.$Type === "Microflows$MicroflowParameterObject" && o.variableType && o.variableType.entity) vars.set(o.name, o.variableType.entity);
    const a = o.action;
    if (!a) continue;
    if (a.$Type === "Microflows$CreateObjectAction" && a.entity) vars.set(a.outputVariableName, a.entity);
    if (a.$Type === "Microflows$RetrieveAction" && a.retrieveSource && a.retrieveSource.entity) vars.set(a.outputVariableName, a.retrieveSource.entity);
  }
  const problems = [];
  const unknown = [];
  const unheld = new Set();
  for (const o of objs) {
    const a = o.action;
    if (!a) continue;
    let variable; let entityName; const checks = [];
    if (a.$Type === "Microflows$ChangeObjectAction") { variable = a.changeVariableName; for (const i of a.items || []) checks.push(["write", i.attribute || i.association]); }
    else if (a.$Type === "Microflows$CreateObjectAction") { entityName = a.entity; checks.push(["create"]); for (const i of a.items || []) checks.push(["write", i.attribute || i.association]); }
    else if (a.$Type === "Microflows$CommitAction") { variable = a.commitVariableName; checks.push(["commit"]); }
    else if (a.$Type === "Microflows$DeleteAction") { variable = a.deleteVariableName; checks.push(["delete"]); }
    else continue;
    entityName = entityName || vars.get(variable);
    if (!entityName) { unknown.push(`${a.$Type.split("$")[1]} on $${variable}`); continue; }
    const entity = await entityOf(entityName);
    if (!entity) { unknown.push(`${entityName} (not in its module's domain model)`); continue; }
    const emod = entityName.split(".")[0];
    for (const flowRole of roles) {
      const paths = flowRole.startsWith(`${emod}.`) ? [{ user: null, roles: [flowRole] }] : carriers(flowRole, emod);
      // no user role holds the flow's role: its rights on another module's entity can't be followed, so it isn't OK
      if (!paths.length) { unheld.add(flowRole); unknown.push(`no user role holds ${flowRole}, so its rights on ${entityName} can't be followed`); continue; }
      for (const p of paths) {
        const who = p.user ? `${flowRole} (user role ${p.user}: ${p.roles.join(", ") || `no ${emod} role`})` : flowRole;
        for (const [kind, member] of checks) {
          const r = rights(entity, p.roles, member);
          if (kind === "write" && r.member !== "ReadWrite") problems.push(`${who} has ${r.member} on ${member}, which the flow writes`);
          if (kind === "create" && !r.create) problems.push(`${who} may not create ${entityName}`);
          if (kind === "delete" && !r.del) problems.push(`${who} may not delete ${entityName}`);
          if (kind === "commit" && !r.any) problems.push(`${who} has no access rule on ${entityName}, which the flow commits`);
        }
      }
    }
  }
  if (problems.length || unheld.size) {
    flagged++;
    console.log(`FLAG      ${q}: entity access ON (${roles.join(", ")})`);
    for (const p of [...new Set(problems)]) console.log(`          - ${p}`);
    for (const r of unheld) console.log(`          - no user role holds ${r}: check the user roles are this app's, or give ${r} to a user role`);
    if (problems.length) console.log("          Fix: turn entity access off (the flow is gated by its allowed roles), or grant the right; see grid-tables.md.");
  } else if (unknown.length) {
    console.log(`CHECK     ${q}: entity access on; nothing flagged, but not every write could be checked (UNKNOWN below)`);
  } else {
    console.log(`OK        ${q}: entity access on; every write is allowed for ${roles.join(", ")}`);
  }
  for (const u of unknown) console.log(`UNKNOWN   ${q}: ${u}; check it by hand`);
}
console.log(`RESULT    ${flows.length} ${prefix}* flow(s) in ${modules.join(", ")}; ${flagged} flagged`);
process.exit(flagged ? 1 : 0);
