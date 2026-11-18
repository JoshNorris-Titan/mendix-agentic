// Delete, rename or move documents, folders and whole modules, and fix what depended on them (SPB-037). Through
// Studio Pro's model service (model.mjs): the MCP connection has no delete, move or rename.
//
//   node restructure.mjs [--app <app>] plan delete <target> [--replace-with Module.Doc] [--allow-module M] [--out f]
//   node restructure.mjs [--app <app>] plan rename <target> --to <NewName>                [--allow-module M] [--out f]
//   node restructure.mjs [--app <app>] plan move   <target> --to Module[/Folder[/Sub]]      [--allow-module M] [--out f]
//   node restructure.mjs [--app <app>] apply --plan <f>
//   node restructure.mjs [--app <app>] undo  --plan <f>
//
// <target>: a document (Module.Name), a module (Module) or a folder (Module/Folder[/Sub]).
// plan    reads the whole model (one GET) and prints what happens: what is deleted, what goes along with it (it only
//         existed for what is deleted), each dependent kept and how its reference is fixed (repointed, or taken out:
//         a call spliced out of its flow, a button or menu item removed), what moves, and any change to who can use
//         what. STOP lines are references it won't touch (a home page, a layout, a data source, ...): Josh decides.
//         Saves the plan with a copy of every unit it will change or delete, for undo. Changes nothing. Exit 1 on a STOP.
// apply   needs Gate 3 open (like every model write) and a plan with no STOP. Copies (a move) first, then the
//         dependents' fixes, then deletes, so nothing is left pointing at a missing document; reads the model back and
//         exits 1 if any reference to a gone name is left. Then prints the documents to error-check with check-all.mjs;
//         if any is not clean, run undo.
// undo    puts back every unit the plan changed or deleted, with its own ids (identical on 11.12.6, SPB-037), and
//         removes the copies a move made. Works while Studio Pro is open; no git reset needed.
// Marketplace modules and System are refused unless named with --allow-module.
// Library: makePlan(m, mprDir, opts) / applyPlan(m, P, mprDir, save) / undoPlan(m, P, save); m is model.mjs's model() or
// anything with the same all/get/list/ops/remove/createAs/moduleId (the planning proof uses its own connection).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { freshIds } from "./unit-json.mjs";
import { asWritten, index, inverse, leftovers, plan, references, replaceName, usesModule, usesName } from "./restructure-core.mjs";

async function containerMap(mprDir) {
  // folders live only on disk (Unit.ContainerID); Studio Pro writes the .mpr a few seconds after a change
  const { containers } = await import("../../studio-pro-authoring/scripts/lib/bson.mjs");
  return (await containers(mprDir)) ?? new Map();
}

export async function makePlan(m, mprDir, { action, target, to, replaceWith, allowModule = [] }) {
  const all = await m.all();
  const ix = index(all, await containerMap(mprDir));
  const p = plan(ix, { action, target, to, replaceWith, allowModule });
  // every unit this plan changes or deletes, as it is now, with where it lives: undo posts these back
  const touched = new Set();
  for (const s of p.steps) {
    if (s.unitId) touched.add(s.unitId);
    if (s.kind === "delete") {
      const u = ix.byId.get(s.unitId);
      if (u?.$Type === "Projects$Module") for (const x of all) if (x.$ModuleName === u.name) touched.add(x.$ID);
      if (u?.$Type === "Projects$Module" || u?.$Type === "Projects$Folder") {
        const inside = new Set([u.$ID]);
        for (let grew = true; grew;) { grew = false; for (const [id, c] of ix.containers) if (inside.has(c) && !inside.has(id)) { inside.add(id); touched.add(id); grew = true; } }
      }
    }
  }
  // where each unit lives: the disk's container when the model still has it (the .mpr lags a write by seconds), else
  // its module, else (a module) the project
  const project = all.find((u) => u.$Type === "Projects$Project")?.$ID ?? null;
  const moduleIdOf = (name) => ix.modules.find((x) => x.name === name)?.$ID ?? null;
  const where = (u) => {
    const c = ix.containers.get(u.$ID);
    if (c && (ix.byId.has(c) || c === project)) return c;
    return u.$Type === "Projects$Module" ? project : moduleIdOf(u.$ModuleName);
  };
  const snapshot = [...touched].map((id) => ix.byId.get(id)).filter(Boolean)
    .map((u) => ({ id: u.$ID, container: where(u), module: u.$ModuleName ?? null, unit: asWritten(u) }));
  return { action, target, to, replaceWith, at: new Date().toISOString(), report: p.report, steps: p.steps, snapshot };
}

export async function applyPlan(m, P, mprDir, save = () => {}) {
  if (P.report.stops.length) throw new Error(`REFUSED: the plan has STOP lines; Josh decides those first:\n  ${P.report.stops.join("\n  ")}`);
  P.created = []; P.createdFolders = []; P.done = []; P.undo = [];
  const folderCache = new Map();
  const containers = await containerMap(mprDir);
  async function folderIn(moduleName, parts) {
    let parent = await m.moduleId(moduleName);
    for (const name of parts) {
      const key = `${parent}/${name}`;
      if (!folderCache.has(key)) {
        const existing = (await m.list("Projects$Folder")).find((f) => f.name === name && containers.get(f.$ID) === parent);
        const id = existing?.$ID ?? (await m.createAs({ $ID: crypto.randomUUID(), $Type: "Projects$Folder", name }, parent)).$ID;
        if (!existing) { P.createdFolders.push(id); save(); }
        folderCache.set(key, id);
      }
      parent = folderCache.get(key);
    }
    return parent;
  }
  const copies = [];
  // copies first, then fixes, then deletes: no step leaves a reference to something not there
  const order = [...P.steps.filter((s) => s.kind === "copy"), ...P.steps.filter((s) => s.kind === "repoint-copies"),
    ...P.steps.filter((s) => s.kind === "ops"), ...P.steps.filter((s) => s.kind === "delete")];
  for (const s of order) {
    if (s.kind === "ops") {
      // the undo is worked out against the unit as it is right before this step, so undoing the steps in reverse puts
      // every element back at its exact place
      const back = inverse(await m.get(s.unitId), s.ops);
      await m.ops(s.unitId, s.ops);
      P.undo.push({ unitId: s.unitId, ops: back });
    }
    else if (s.kind === "copy") {
      const unit = freshIds(await m.get(s.from));
      if (s.roles) { if ("allowedModuleRoles" in unit) unit.allowedModuleRoles = s.roles; if ("allowedRoles" in unit) unit.allowedRoles = s.roles; }
      const made = await m.createAs(unit, await folderIn(s.module, s.folders));
      P.created.push(made.$ID); copies.push(made); save();
    } else if (s.kind === "repoint-copies") {
      const names = Object.keys(s.names);
      // every moved name in the value is rewritten, inside expressions too
      const rewrite = (v) => names.reduce((x, n) => replaceName(x, n, s.names[n]), v);
      for (const c of copies) {
        const u = await m.get(c.$ID);
        const ops = references([u], (v) => usesName(v, names)).map((h) => ({ type: "setProperty", unitId: u.$ID, targetId: h.holder.$ID, propertyName: h.prop, value: rewrite(h.value) }));
        if (ops.length) await m.ops(u.$ID, ops);
      }
    } else if (s.kind === "delete") await m.remove(s.unitId);
    P.done.push(s.what); save();
  }
  // the read-back: nothing may still point at a gone or old name
  const all = await m.all();
  const ix = index(all);
  const isModule = !P.target.includes(".") && !P.target.includes("/");
  let gone;
  if (P.action === "delete") gone = [...P.report.deleted.filter((n) => n.includes(".")), ...P.report.deletedAlong];
  else if (P.action === "rename") gone = isModule || P.target.includes("/") ? [] : [P.target];
  else gone = P.report.moved.map((x) => x.split(" -> ")[0]).filter((n) => !ix.byName.has(n));
  const moduleGone = isModule && P.action !== "move" ? P.target : null;
  const left = [...leftovers(all, gone),
    ...(moduleGone ? references(all, (v) => usesModule(v, moduleGone)).map((h) => `${h.unit.$QualifiedName ?? h.unit.$Type}: ${h.prop} = ${h.value}`) : [])];
  const check = new Set();
  for (const s of P.steps) { const u = s.kind === "ops" && ix.byId.get(s.unitId); if (u?.$QualifiedName) check.add(`${u.$Type}:${u.$QualifiedName}`); }
  for (const c of P.created) { const u = ix.byId.get(c); if (u) check.add(`${u.$Type}:${u.$QualifiedName}`); }
  P.check = [...check]; P.left = [...new Set(left)];
  // what the connection can't check: a snippet, or the app settings (a run configuration's constant values)
  P.mxCheck = P.check.some((e) => e.startsWith("Pages$Snippet:")) || P.steps.some((s) => s.kind === "ops" && ix.byId.get(s.unitId)?.$Type === "Settings$ProjectSettings");
  save();
  return P;
}

// modules, then folders, then documents
const rank = (u) => u.$Type === "Projects$Module" ? 0 : u.$Type === "Projects$Folder" ? 1 : 2;

const SINGLETONS = new Set(["DomainModels$DomainModel", "Security$ModuleSecurity", "Projects$ModuleSettings"]);

export async function undoPlan(m, P, save = () => {}) {
  // 1. what was deleted comes back with its own ids, containers before what's in them
  const now = new Set((await m.all()).map((u) => u.$ID));
  // a module and its singletons come back under new ids: snapshot id -> new id, kept in the plan as it grows so a
  // second undo after a half-done one doesn't make the module again
  const recreated = new Map(Object.entries(P.recreated ?? {}));
  const mark = (from, to) => { recreated.set(from, to); P.recreated = Object.fromEntries(recreated); save(); };
  for (const s of [...P.snapshot].sort((a, b) => rank(a.unit) - rank(b.unit))) {
    if (now.has(recreated.get(s.id) ?? s.id)) continue;
    if (SINGLETONS.has(s.unit.$Type)) {
      // a module made again comes with its own domain model, security and settings, which can't be deleted; the
      // snapshot's content is put into them instead
      const fresh = (await m.all()).find((u) => u.$Type === s.unit.$Type && u.$ModuleName === s.module);
      if (!fresh) throw new Error(`UNDO INCOMPLETE: no ${s.unit.$Type} in ${s.module} to fill`);
      const ops = [];
      for (const [k, v] of Object.entries(s.unit)) {
        if (k.startsWith("$")) continue;
        if (Array.isArray(v) && v.every((e) => e && typeof e === "object" && e.$ID)) v.forEach((e, i) => ops.push({ type: "createElement", element: e }, { type: "insertElement", unitId: fresh.$ID, targetId: fresh.$ID, propertyName: k, index: i, elementId: e.$ID }));
        else if (v === null || typeof v !== "object") { if (fresh[k] !== v) ops.push({ type: "setProperty", unitId: fresh.$ID, targetId: fresh.$ID, propertyName: k, value: v }); }
      }
      try { if (ops.length) await m.ops(fresh.$ID, ops); }
      catch (e) { throw new Error(`UNDO INCOMPLETE: filling ${s.unit.$Type} in ${s.module}: ${e.message.slice(0, 200)}`); }
      mark(s.id, fresh.$ID);
      continue;
    }
    const where = recreated.get(s.container) ?? s.container ?? (s.module ? await m.moduleId(s.module) : null);
    if (!where) throw new Error(`UNDO INCOMPLETE: don't know where ${s.unit.name ?? s.id} lived; put it back from the restore point`);
    let made;
    try { made = await m.createAs(s.unit, where); }
    catch (e) { throw new Error(`UNDO INCOMPLETE: ${s.unit.$Type} ${s.unit.name ?? s.id} into ${where}: ${e.message.slice(0, 200)}`); }
    // a module comes back under a new id (11.12.6; documents and folders keep theirs): what was inside it follows
    if (made?.$ID && made.$ID !== s.id) {
      mark(s.id, made.$ID);
      // its plain values go back, except sortIndex: saving a module's sortIndex hangs Studio Pro (11.12.6 and
      // 11.15.0, SPB-037), so a module brought back sits at the end of the App Explorer
      const back = Object.entries(s.unit).filter(([k, v]) => !k.startsWith("$") && k !== "sortIndex" && (v === null || typeof v !== "object") && made[k] !== v)
        .map(([k, v]) => ({ type: "setProperty", unitId: made.$ID, targetId: made.$ID, propertyName: k, value: v }));
      try { if (back.length) await m.ops(made.$ID, back); }
      catch (e) { throw new Error(`UNDO INCOMPLETE: ${s.unit.name ?? s.id}'s values: ${e.message.slice(0, 200)}`); }
    }
  }
  // 2. every change to a kept unit, undone in reverse order
  // (counted in the plan, so a second undo doesn't reverse a change twice)
  const rev = [...(P.undo ?? [])].reverse();
  for (let i = P.reversed ?? 0; i < rev.length; i++) { await m.ops(rev[i].unitId, rev[i].ops); P.reversed = i + 1; save(); }
  // 3. the copies and folders a move made go
  for (const id of [...(P.created ?? []), ...(P.createdFolders ?? [])].reverse()) await m.remove(id).catch(() => {});
  const back = new Set((await m.all()).map((u) => u.$ID));
  const missing = P.snapshot.filter((s) => !back.has(recreated.get(s.id) ?? s.id));
  if (missing.length) throw new Error(`UNDO INCOMPLETE: ${missing.map((s) => s.unit.name ?? s.id).join(", ")} not back; put the rest back from the restore point`);
  return P.snapshot.length;
}

export function printReport(r) {
  const list = (h, xs) => xs.length && console.log(`${h}\n${xs.map((x) => `  ${x}`).join("\n")}`);
  list("DELETED", r.deleted); list("DELETED ALONG WITH IT (nothing else used it)", r.deletedAlong);
  list("RENAMED", r.renamed); list("MOVED", r.moved); list("KEPT, REFERENCE FIXED", r.fixed);
  list("ACCESS CHANGES (Josh approves these)", r.access); list("STOP (Josh decides; apply refuses until these are gone)", r.stops);
}

const cli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (cli) {
  const args = process.argv.slice(2);
  const flag = (n) => { const i = args.indexOf(`--${n}`); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
  const { cfg } = await import("./approvals.mjs");
  const app = flag("app") ?? cfg.app;
  const out = flag("out"), planFile = flag("plan"), to = flag("to"), replaceWith = flag("replace-with");
  const allowModule = (flag("allow-module") ?? "").split(",").filter(Boolean);
  const [cmd, action, target] = args;
  const mprDir = path.dirname(cfg.mpr);
  try {
    const { model } = await import("./model.mjs");
    const m = model(app);
    if (cmd === "plan") {
      const P = { app, ...(await makePlan(m, mprDir, { action, target, to, replaceWith, allowModule })) };
      const file = out ?? path.join(cfg.workspace, ".claude", "state", `restructure-${action}-${String(target).replace(/[^\w.-]+/g, "_")}-${Date.now()}.json`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(P, null, 1));
      printReport(P.report);
      console.log(`PLAN ${file}`);
      process.exit(P.report.stops.length ? 1 : 0);
    } else if (cmd === "apply" || cmd === "undo") {
      if (!planFile) throw new Error(`${cmd} needs --plan <file> from restructure.mjs plan`);
      const P = JSON.parse(fs.readFileSync(planFile, "utf8"));
      if (P.app !== app) throw new Error(`the plan is for ${P.app}, not ${app}`);
      if (cmd === "undo") { console.log(`UNDONE: ${await undoPlan(m, P, () => fs.writeFileSync(planFile, JSON.stringify(P, null, 1)))} unit(s) back as they were`); process.exit(0); }
      await applyPlan(m, P, mprDir, () => fs.writeFileSync(planFile, JSON.stringify(P, null, 1)));
      for (const d of P.done) console.log(`done: ${d}`);
      if (P.left.length) { console.log(`LEFT POINTING AT A GONE NAME (run undo --plan ${planFile}):\n  ${P.left.join("\n  ")}`); process.exit(1); }
      console.log(`APPLIED. Error-check these, and run undo --plan ${planFile} if any is not clean:`);
      console.log(`  node <studio-pro-authoring scripts>/check-all.mjs --docs ${P.check.filter((e) => !e.startsWith("Pages$Snippet:")).join(",") || "(none changed)"}`);
      // the connection can't check a snippet (11.12.6: "No API registered for unit type 'Pages$Snippet'") or the app
      // settings (SPB-040); mx check reads the saved .mpr a few seconds after the write
      if (P.mxCheck)
        console.log(`  and, for the snippets and app settings the connection can't check: mx check "${cfg.mpr}" (wait ~6 s after apply)`);
      process.exit(0);
    }
    throw new Error("Usage: see the header of restructure.mjs");
  } catch (e) { console.error(e.message); process.exit(2); }
}
