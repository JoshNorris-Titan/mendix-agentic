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
// apply   needs the build approved (like every model write) and a plan with no STOP. First error-checks the documents it will
//         edit and refuses (exit 2, nothing changed) if one already has errors. Copies (a move) first, then the
//         dependents' fixes, then deletes, so nothing is left pointing at a missing document. Then proves it (SPB-041):
//         reads the model back for references to a gone name, error-checks every changed document (check-all.mjs), and
//         when a snippet or the app settings are involved compares mx check with its run before. Exit 0 clean;
//         1 something was left, so it undid itself and the app is as it was; 3 nothing found wrong but a check couldn't
//         answer, so the change is kept for Josh to check; 4 the undo failed too (restore point).
// undo    puts back every unit the plan changed or deleted, with its own ids (identical on 11.12.6, SPB-037), and
//         removes the copies a move made. Works while Studio Pro is open; no git reset needed.
// Module calls (SPB-098): two module creates or deletes back to back can hang Studio Pro 11.12.6 (SPB-042), so after a
//         module create or delete, the next write waits until 15 s have passed, and apply and undo return only once
//         they have, also when they fail (whatever the session sends next is clear of it too). A deleted module's
//         themesource/<module> folder, which the model service leaves on disk, is moved out of the checkout into the
//         plan's hold folder (<plan file>.held/, never written over); undo puts it back, moving aside (into the hold
//         folder, SET ASIDE) a folder found there with files the module's own hasn't. A library caller with no plan file
//         holds it in the system temp folder, which a cleanup can empty before an undo. A kept apply's hold is removed
//         30 days after it (SPB-128, ageOutHolds, run at each plan and apply); an empty one at any age.
// Marketplace modules and System are refused unless named with --allow-module.
// Library: makePlan(m, mprDir, opts) / applyChecked(m, P, mprDir, save, checks) / applyPlan(m, P, mprDir, save) (no
// checks) / undoPlan(m, P, save) / cliChecks(cfg); m is model.mjs's model() or anything with the same
// all/get/list/ops/remove/createAs/moduleId (the planning proof uses its own connection).
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { freshIds } from "./unit-json.mjs";
import { asWritten, index, inverse, leftovers, plan, references, replaceName, usesModule, usesName } from "./restructure-core.mjs";

// SPB-042 / SPB-098: the second of two module creates or deletes in a row never answered in 2 of 8 rounds on 11.12.6;
// with 15 s between them it never did. modulePace is exported so the tests can run without the real wait.
export const modulePace = { gapMs: 15000, now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };
// when the last module call to each model connection was made: apply and its own undo (a rollback) share it
const lastModuleCall = new WeakMap();
// m with every write held back until modulePace.gapMs after the last module create or delete. A module call that failed
// or timed out counts too: it may still land. moduleIds are the ids remove() deletes a module by.
export function paced(m, moduleIds = []) {
  const mods = new Set(moduleIds);
  const settle = async () => {
    const left = lastModuleCall.has(m) ? lastModuleCall.get(m) + modulePace.gapMs - modulePace.now() : 0;
    if (left > 0) await modulePace.sleep(left);
    return Math.max(0, left);
  };
  const mark = () => lastModuleCall.set(m, modulePace.now());
  return {
    ...m,
    settle,
    async ops(unitId, ops) { await settle(); return m.ops(unitId, ops); },
    async remove(unitId) { await settle(); try { return await m.remove(unitId); } finally { if (mods.has(unitId)) mark(); } },
    async createAs(unit, containerId) {
      await settle();
      const isModule = unit?.$Type === "Projects$Module";
      try { const made = await m.createAs(unit, containerId); if (isModule && made?.$ID) mods.add(made.$ID); return made; }
      finally { if (isModule) mark(); }
    },
  };
}
const moduleIdsIn = (P) => (P.snapshot ?? []).filter((s) => s.unit?.$Type === "Projects$Module").map((s) => s.id);

// SPB-098: the model service deletes a module but leaves themesource/<module> (lower case) on disk. It is moved into the
// plan's hold folder, not deleted, so undo can put it back; a module of that name still in the model keeps it.
// SPB-128: only a folder directly inside themesource: a name that would lead out of it ('..', 'a/b', an absolute path)
// is refused, so nothing built on it can reach the rest of the checkout or beyond.
export function themesourceDir(mprDir, moduleName) {
  const root = path.resolve(mprDir, "themesource");
  const dir = path.resolve(root, String(moduleName).toLowerCase());
  if (!moduleName || path.dirname(dir) !== root || path.basename(dir) !== String(moduleName).toLowerCase())
    throw new Error(`REFUSED: '${moduleName}' is not a module name: its themesource folder would not be directly inside ${root}`);
  return dir;
}
// a path not taken yet: a hold folder is never written over (a second plan saved to the same file shares its hold folder)
function freePath(p) { let q = p; for (let i = 2; fs.existsSync(q); i++) q = `${p}-${i}`; return q; }
const filesIn = (d) => fs.readdirSync(d, { recursive: true }).filter((f) => fs.statSync(path.join(d, f)).isFile());
// the hold is never what leaves the checkout without the folder: it is copied whole and recorded (and the plan saved)
// before the checkout's copy is removed. If that removal stops partway (a file held open), the folder is put back from
// the hold and left in the checkout, as it was before SPB-098: P.why says so.
async function holdThemesource(m, P, mprDir, moduleName, save) {
  const note = (s) => { (P.why ??= []).push(s); save(); };
  if (!/^[A-Za-z_]\w*$/.test(moduleName)) return; // not a module name Studio Pro makes: its folder isn't touched
  const from = themesourceDir(mprDir, moduleName);
  if (!fs.existsSync(from)) return;
  if ((await m.list("Projects$Module")).some((x) => x.name.toLowerCase() === moduleName.toLowerCase())) return;
  P.holdDir = path.resolve(P.holdDir ?? path.join(os.tmpdir(), "mendix-agentic-restructure", `${Date.now()}`));
  const to = freePath(path.join(P.holdDir, "themesource", moduleName.toLowerCase()));
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try { fs.cpSync(from, to, { recursive: true }); }
  catch (e) { fs.rmSync(to, { recursive: true, force: true }); return note(`themesource/${moduleName.toLowerCase()} left in the checkout: copying it to the hold folder failed (${e.message})`); }
  const h = { module: moduleName, from, to };
  (P.held ??= []).push(h); save();
  try { fs.rmSync(from, { recursive: true, force: true }); }
  catch (e) {
    // put back whatever the partial removal took, from the full copy
    try {
      fs.cpSync(to, from, { recursive: true, force: true });
      P.held = P.held.filter((x) => x !== h); save();
      fs.rmSync(to, { recursive: true, force: true });
      note(`themesource/${moduleName.toLowerCase()} left in the checkout as it was: it couldn't all be moved out (${e.message})`);
    } catch (e2) {
      note(`THEMESOURCE SPLIT: ${from} was partly removed (${e.message}) and couldn't be put back (${e2.message}); the full copy is ${to} (undo puts it back)`);
    }
  }
}
// undo: each held folder goes back. Studio Pro gives a module made again a fresh themesource folder of its own (its
// default files, each also in the module's own copy); the held one takes its place. A file in that folder the held copy
// doesn't have was put there by someone, so the whole folder is moved aside into the hold folder, never deleted.
function restoreThemesource(P, save) {
  for (const h of [...(P.held ?? [])]) {
    if (!fs.existsSync(h.to)) throw new Error(`UNDO INCOMPLETE: the held themesource folder ${h.to} is gone${P.holdAgedOut ? ` (aged out ${P.holdAgedOut}: a kept apply's hold goes after ${HOLD_DAYS} days, SPB-128)` : ""}; ${h.from} can't be put back`);
    if (fs.existsSync(h.from)) {
      const own = new Set(filesIn(h.to));
      const extra = filesIn(h.from).filter((f) => !own.has(f));
      if (extra.length) {
        const aside = freePath(`${h.to}.found-at-undo`);
        fs.cpSync(h.from, aside, { recursive: true });
        (P.setAside ??= []).push({ from: h.from, to: aside, files: extra }); save();
      }
      fs.rmSync(h.from, { recursive: true, force: true });
    }
    fs.mkdirSync(path.dirname(h.from), { recursive: true });
    fs.cpSync(h.to, h.from, { recursive: true });
    P.held = P.held.filter((x) => x !== h); save();
    fs.rmSync(h.to, { recursive: true, force: true });
  }
}

// SPB-128: hold folders don't stay for ever. The hold is only there for an undo of an apply that was kept, so it is
// kept HOLD_DAYS (30) after that apply finished, long enough for a ticket's review and Josh's check, and then removed
// on the next plan or apply in the workspace; the plan file records when (P.holdAgedOut), so an undo after that says
// why the folder can't come back. A plan whose undo is running or stopped short (P.undoOutcome undoing or
// undo-incomplete), or that was written in the last hour, is left. Nothing else is removed: a hold of an apply that never finished, that was rolled
// back with an undo that failed, or that holds a folder set aside at undo (files someone put there) stays whatever its
// age, and a hold with no files in it (an undo already put everything back) goes at any age, except one whose plan's
// undo is running or stopped short, or was written in the last hour, which stays like any other. Only plans in
// <workspace>/.claude/state (where plan and jobs.mjs save them) are looked at; a plan saved elsewhere with --out keeps
// its hold. A library caller's hold in the system temp folder (no plan file to read) goes after the same 30 days.
export const HOLD_DAYS = 30;
const KEPT = new Set(["clean", "kept-unconfirmed"]);
const BUSY = new Set(["undoing", "undo-incomplete"]);
// SPB-128 review: a plan or temp hold changed in the last hour may belong to an apply or undo still running in another
// session; it is left for a later sweep (a temp hold by the newest time of anything inside it). Known limit: an undo
// that starts in the instant between the last re-read and the remove isn't seen. It would then stop with UNDO
// INCOMPLETE naming the folder (only for a hold over 30 days old), and the sweep's holdAgedOut write, a read and
// rewrite of the whole plan, can also put back what that undo saved meanwhile (P.recreated, P.reversed, undoOutcome).
export const BUSY_MS = 3600000;
// the newest change time of a folder or anything in it (an undo works in themesource/<module>, two levels down)
function newestMtime(d) {
  let t = fs.statSync(d).mtimeMs;
  for (const f of fs.readdirSync(d, { recursive: true })) { try { t = Math.max(t, fs.statSync(path.join(d, String(f))).mtimeMs); } catch {} }
  return t;
}
const hasFiles = (d) => { try { return filesIn(d).length > 0; } catch { return true; } };
// a hold folder with no files left in it (empty folders only) is removed; true if it is gone
export function dropEmptyHold(dir) {
  if (!dir || !fs.existsSync(dir)) return true;
  if (hasFiles(dir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}
export function ageOutHolds({ stateDir, tmpRoot = path.join(os.tmpdir(), "mendix-agentic-restructure"), now = Date.now(), days = HOLD_DAYS } = {}) {
  const removed = [];
  const old = (t) => Number.isFinite(t) && now - t > days * 86400000;
  for (const name of stateDir && fs.existsSync(stateDir) ? fs.readdirSync(stateDir) : []) {
    if (!name.endsWith(".json")) continue;
    const planFile = path.join(stateDir, name), hold = `${planFile}.held`;
    if (!fs.existsSync(hold)) continue;
    try {
      const read = () => { const P = JSON.parse(fs.readFileSync(planFile, "utf8")); return P && typeof P === "object" && !Array.isArray(P) ? P : null; };
      let P; try { P = read(); } catch { continue; } // not a plan we can read: left
      if (!P || !fs.statSync(hold).isDirectory()) continue;
      // a plan written in the last BUSY_MS (an apply or undo in another session saves it as it goes) is left alone
      if (now - fs.statSync(planFile).mtimeMs < BUSY_MS || BUSY.has(P.undoOutcome)) continue;
      if (!hasFiles(hold)) { fs.rmSync(hold, { recursive: true, force: true }); removed.push(`${hold} (empty)`); continue; }
      if (!KEPT.has(P.outcome) || P.setAside?.length) continue;
      if (!old(Date.parse(P.finishedAt ?? "") || fs.statSync(planFile).mtimeMs)) continue;
      // read again just before removing: an undo that started since says so in the plan before it touches the hold
      const again = read();
      if (!again || BUSY.has(again.undoOutcome) || now - fs.statSync(planFile).mtimeMs < BUSY_MS) continue;
      fs.rmSync(hold, { recursive: true, force: true });
    } catch { continue; } // one odd entry (a broken link, a file it can't read) doesn't stop the sweep
    try { const P = JSON.parse(fs.readFileSync(planFile, "utf8")); P.holdAgedOut = new Date(now).toISOString(); fs.writeFileSync(planFile, JSON.stringify(P, null, 1)); }
    catch { /* the hold is gone either way; the undo then says the folder is gone */ }
    removed.push(hold);
  }
  for (const name of tmpRoot && fs.existsSync(tmpRoot) ? fs.readdirSync(tmpRoot) : []) {
    const hold = path.join(tmpRoot, name);
    try {
      if (!/^\d+$/.test(name) || !fs.statSync(hold).isDirectory()) continue;
      if (now - newestMtime(hold) < BUSY_MS) continue; // it, or something in it, changed in the last hour: an apply or undo may be at it
      if (!hasFiles(hold)) { fs.rmSync(hold, { recursive: true, force: true }); removed.push(`${hold} (empty)`); continue; }
      if (fs.readdirSync(hold, { recursive: true }).some((f) => String(f).includes(".found-at-undo"))) continue; // set aside at undo: left
      if (!old(Number(name))) continue;
      fs.rmSync(hold, { recursive: true, force: true });
      removed.push(hold);
    } catch { continue; } // a broken link or a folder it can't read: left, and the sweep goes on
  }
  return removed;
}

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

// both return only once modulePace.gapMs has passed since their last module call, also when they throw: the checks, a
// rollback and whatever the session sends next start clear of it
export async function applyPlan(model, P, mprDir, save = () => {}) {
  const m = paced(model, moduleIdsIn(P));
  try { return await applySteps(m, P, mprDir, save); } finally { await m.settle(); }
}
async function applySteps(m, P, mprDir, save) {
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
    } else if (s.kind === "delete") {
      await m.remove(s.unitId);
      const gone = P.snapshot?.find((x) => x.id === s.unitId)?.unit;
      if (gone?.$Type === "Projects$Module") await holdThemesource(m, P, mprDir, gone.name, save);
    }
    P.done.push(s.what); save();
  }
  // the read-back: nothing may still point at a gone or old name
  const all = await m.all();
  const ix = index(all);
  const isModule = !P.target.includes(".") && !P.target.includes("/");
  let gone;
  if (P.action === "delete") gone = [...P.report.deleted.filter((n) => n.includes(".")), ...P.report.deletedAlong, ...(P.report.deletedEvents ?? [])];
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

// P.undoOutcome (SPB-128): "undoing" while it runs, then "undone" or "undo-incomplete"; ageOutHolds keeps the hold of
// a plan whose undo is running or stopped short, so a retried undo still finds it
export async function undoPlan(model, P, save = () => {}) {
  const m = paced(model, moduleIdsIn(P));
  P.undoOutcome = "undoing"; save();
  try { const n = await undoSteps(m, P, save); P.undoOutcome = "undone"; save(); return n; }
  catch (e) { P.undoOutcome = "undo-incomplete"; save(); throw e; }
  finally { await m.settle(); }
}
async function undoSteps(m, P, save) {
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
  // 4. a deleted module's themesource folder comes back (SPB-098)
  restoreThemesource(P, save);
  const back = new Set((await m.all()).map((u) => u.$ID));
  const missing = P.snapshot.filter((s) => !back.has(recreated.get(s.id) ?? s.id));
  if (missing.length) throw new Error(`UNDO INCOMPLETE: ${missing.map((s) => s.unit.name ?? s.id).join(", ")} not back; put the rest back from the restore point`);
  return P.snapshot.length;
}

// The connection can't check a snippet (11.12.6: "No API registered for unit type 'Pages$Snippet'") or the app settings
// (SPB-040): those go to mx check, which checks the whole app.
const connectionChecks = (entries) => entries.filter((e) => !e.startsWith("Pages$Snippet:"));
const needsMx = (entries, units) => entries.some((e) => e.startsWith("Pages$Snippet:")) || units.some((u) => u?.$Type === "Settings$ProjectSettings");

// apply, then prove it (SPB-041). Ends one of four ways, in P.outcome (P.why says what was found):
//   clean             every touched document checked clean, nothing points at a gone name, mx check has no new error
//   kept-unconfirmed  nothing was wrong, but a check couldn't answer (stale, unknown, no connection, mx didn't run):
//                     the change stays and Josh is told which to check (his call, 2026-11-17)
//   rolled-back       apply failed partway, a reference to a gone name was left, a document has errors, or mx check
//                     has an error it didn't have before: undone by itself, the app is as it was
//   undo-incomplete   the undo failed too: put the rest back from the restore point
// Before anything changes, the documents the plan will edit (and the ones a move copies) are checked: if one already has
// errors, it refuses (it couldn't tell those from errors it made). mx check is compared with its own run before apply
// instead, since it reads the whole app.
// checks: { check(entries) -> { errors: [entry], unsure: [entry], detail }, mx() -> ["[error] ..."] (throws if mx didn't run) }
export async function applyChecked(m, P, mprDir, save = () => {}, { check, mx }) {
  // a plan file is applied once: an undo leaves its progress counters in it, and a second apply would undo the wrong way
  if (P.done || P.outcome) throw new Error(`REFUSED: this plan file was applied before (${P.outcome ?? "partly"}); make a fresh plan with restructure.mjs plan`);
  if (P.report.stops.length) throw new Error(`REFUSED: the plan has STOP lines; Josh decides those first:\n  ${P.report.stops.join("\n  ")}`);
  const before = await m.all();
  const byId = new Map(before.map((u) => [u.$ID, u]));
  const touched = P.steps.flatMap((s) => (s.kind === "ops" ? [byId.get(s.unitId)] : s.kind === "copy" ? [byId.get(s.from)] : []));
  const entries = [...new Set(touched.filter((u) => u?.$QualifiedName).map((u) => `${u.$Type}:${u.$QualifiedName}`))];
  P.why = [];
  // the connection can't check a snippet; a snippet that already has an mx error can't be told from one the change made
  // either, but mx reads the whole app: its before-run is compared instead (newMxErrors)
  const conn = connectionChecks(entries);
  if (conn.length) {
    const pre = await check(conn);
    if (pre.errors.length)
      throw new Error(`REFUSED: these already have errors before the change, so errors it made couldn't be told apart; nothing was changed. Fix them first:\n  ${pre.errors.join("\n  ")}${pre.detail ? `\n${pre.detail}` : ""}`);
    if (pre.unsure.length) P.why.push(`before the change, the error check couldn't answer for: ${pre.unsure.join(", ")}${pre.detail ? `\n${pre.detail}` : ""}`);
  }
  let mxBefore = null;
  if (needsMx(entries, touched)) {
    try { mxBefore = await mx(); } catch (e) { P.why.push(`mx check before the change didn't run (${e.message}), so it can't be compared after`); }
  }
  const finish = async (outcome) => {
    if (outcome === "rolled-back") {
      try { await undoPlan(m, P, save); }
      catch (e) { P.why.push(e.message); outcome = "undo-incomplete"; }
    }
    P.outcome = outcome; P.finishedAt = new Date().toISOString(); save();
    return P;
  };
  try { await applyPlan(m, P, mprDir, save); }
  catch (e) {
    // refused at the first write (the build not approved, a refusal from the service): nothing recorded as written. The undo still
    // runs (it only puts back what is missing), and then it is a refusal, not a rollback
    const wrote = P.done?.length || P.created?.length || P.createdFolders?.length || P.undo?.length;
    if (!wrote) {
      try { await undoPlan(m, P, save); } catch (u) { P.why.push(`apply stopped at its first write: ${e.message}`, u.message); return finish("undo-incomplete"); }
      delete P.done; delete P.undoOutcome; save(); // nothing applied: the plan can be applied again
      throw new Error(`REFUSED at the first write; nothing was changed: ${e.message}`);
    }
    P.why.push(`apply stopped partway: ${e.message}`);
    return finish("rolled-back");
  }
  if (P.left.length) { P.why.push(`left pointing at a gone name:\n  ${P.left.join("\n  ")}`); return finish("rolled-back"); }
  // the menu (Navigation) can't be named to the error check: the read-back above is its check (Josh, 2026-11-17)
  if (touched.some((u) => u && !u.$QualifiedName && u.$Type === "Navigation$NavigationDocument"))
    P.why.push("the menu changed: checked by the read-back for references to a gone name only (the error check can't be pointed at it)");
  let unsure = false;
  const after = connectionChecks(P.check);
  if (after.length) {
    let r;
    try { r = await check(after); } catch (e) { r = { errors: [], unsure: after, detail: e.message }; }
    if (r.errors.length) { P.why.push(`not clean after the change: ${r.errors.join(", ")}${r.detail ? `\n${r.detail}` : ""}`); return finish("rolled-back"); }
    if (r.unsure.length) { P.why.push(`the error check couldn't answer for: ${r.unsure.join(", ")}${r.detail ? `\n${r.detail}` : ""}`); unsure = true; }
  }
  if (P.mxCheck || mxBefore) {
    if (!mxBefore) unsure = true;
    else {
      try {
        const added = newMxErrors(mxBefore, await mx(), P.report);
        if (added.length) { P.why.push(`mx check has new errors:\n  ${added.join("\n  ")}`); return finish("rolled-back"); }
      } catch (e) { P.why.push(`mx check after the change didn't run (${e.message})`); unsure = true; }
    }
  }
  return finish(unsure ? "kept-unconfirmed" : "clean");
}

// mx check's error lines after the change that weren't there before. A line names its document, so the before-lines are
// read with each renamed or moved name changed to its new one; a line that comes more often than before counts too.
export function newMxErrors(before, after, report = {}) {
  const names = [...(report.renamed ?? []), ...(report.moved ?? [])].map((x) => {
    const [from, to] = x.split(" -> ");
    const parts = to.split("/");
    return [from, to.includes("/") ? `${parts[0]}.${parts.at(-1)}` : to.includes(".") ? to : `${from.split(".")[0]}.${to}`];
  });
  const left = new Map();
  // mx quotes names ('A.Snip'), so not replaceName, which leaves '...' literals alone: a whole-name replace
  const swap = (x, f, t) => x.replace(new RegExp(`(?<![\\w.])${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`, "g"), t);
  for (const l of before) { const k = names.reduce((x, [f, t]) => swap(x, f, t), l); left.set(k, (left.get(k) ?? 0) + 1); }
  return after.filter((l) => { const n = left.get(l) ?? 0; if (n) { left.set(l, n - 1); return false; } return true; });
}

export function printReport(r) {
  const list = (h, xs) => xs.length && console.log(`${h}\n${xs.map((x) => `  ${x}`).join("\n")}`);
  list("DELETED", r.deleted); list("DELETED ALONG WITH IT (nothing else used it)", r.deletedAlong);
  list("SCHEDULED EVENTS DELETED (they ran what is deleted)", r.deletedEvents ?? []);
  list("RENAMED", r.renamed); list("MOVED", r.moved); list("KEPT, REFERENCE FIXED", r.fixed);
  list("ACCESS CHANGES (Josh approves these)", r.access); list("STOP (Josh decides; apply refuses until these are gone)", r.stops);
}

const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

// what check-all.mjs said about each entry: its JSON summary, or (timed out, crashed) the per-document lines it printed
export function readCheckAll(out, entries) {
  const last = out.trim().split(/\r?\n/).pop();
  let s; try { s = JSON.parse(last); } catch {}
  if (!Array.isArray(s?.results)) {
    const status = (e) => out.split(/\r?\n/).map((l) => /^(ERRORS \d+|CLEAN)\s+(\S+)/.exec(l)).find((x) => x?.[2] === e)?.[1];
    return { errors: entries.filter((e) => status(e)?.startsWith("ERRORS")), unsure: entries.filter((e) => !status(e)), detail: out.trim().slice(-600) };
  }
  const by = (st) => s.results.filter((r) => st.includes(r.status)).map((r) => r.doc);
  return { errors: by(["ERRORS"]), unsure: [...by(["STALE", "UNKNOWN"]), ...entries.filter((e) => !s.results.some((r) => r.doc === e))],
    detail: out.trim().split(/\r?\n/).slice(0, -1).join("\n") };
}

// the command's checks: check-all.mjs over MCP in the workspace, and mx check on the saved .mpr
export function cliChecks(cfg) {
  const checkAll = fileURLToPath(new URL("../../studio-pro-authoring/scripts/check-all.mjs", import.meta.url));
  return {
    async check(entries) {
      await wait(4); // the checker can answer for the model before the last write; check-all retries a stale answer too
      let out;
      try { out = execFileSync(process.execPath, [checkAll, "--docs", entries.join(",")], { cwd: cfg.workspace, encoding: "utf8", timeout: 300000 }); }
      catch (e) { out = `${e.stdout ?? ""}`; if (e.signal) out += `\ncheck-all.mjs stopped: ${e.signal}`; }
      return readCheckAll(out, entries);
    },
    async mx() {
      await wait(6); // Studio Pro writes the .mpr a few seconds after a change
      let text;
      // mx exits non-zero when the app has errors; a missing exe, a time-out or a crash means it didn't check
      if (cfg.mxMissing) throw new Error(`mx check didn't run: ${cfg.mxMissing}`);
      try { text = execFileSync(cfg.mx, ["check", cfg.mpr], { encoding: "utf8", timeout: 300000 }); }
      catch (e) { if (e.code === "ENOENT" || e.signal) throw new Error(`mx check didn't run: ${e.code ?? e.signal}`); text = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
      if (!/Checking app for errors/.test(text)) throw new Error(`mx check didn't check the app: ${text.slice(-300)}`);
      return text.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\[error\]/.test(l));
    },
  };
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
    if (cmd === "plan" || cmd === "apply") {
      try { for (const r of ageOutHolds({ stateDir: path.join(cfg.workspace, ".claude", "state") })) console.log(`hold folder removed: ${r}`); }
      catch (e) { console.log(`note: old hold folders weren't checked (${e.message})`); }
    }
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
      P.holdDir = path.resolve(P.holdDir ?? `${planFile}.held`);
      if (P.app !== app) throw new Error(`the plan is for ${P.app}, not ${app}`);
      if (cmd === "undo") {
        console.log(`UNDONE: ${await undoPlan(m, P, () => fs.writeFileSync(planFile, JSON.stringify(P, null, 1)))} unit(s) back as they were`);
        for (const a of P.setAside ?? []) console.log(`SET ASIDE: ${a.from} had files the module's own folder hasn't (${a.files.join(", ")}); that folder is now ${a.to}`);
        process.exit(0);
      }
      await applyChecked(m, P, mprDir, () => fs.writeFileSync(planFile, JSON.stringify(P, null, 1)), cliChecks(cfg));
      for (const d of P.done ?? []) console.log(`done: ${d}`);
      for (const w of P.why) console.log(w);
      const said = {
        "clean": ["APPLIED and checked clean.", 0],
        "kept-unconfirmed": [`APPLIED, NOT CONFIRMED: nothing was found wrong, but a check couldn't answer (above). Kept; tell Josh which to check. To take it back: undo --plan ${planFile}`, 3],
        "rolled-back": ["ROLLED BACK: the change left what is above, so it was undone by itself. The app is as it was.", 1],
        "undo-incomplete": [`UNDO INCOMPLETE: put the rest back from the restore point (close Studio Pro, discard the checkout's changes, reopen). Plan: ${planFile}`, 4],
      }[P.outcome];
      console.log(said[0]);
      process.exit(said[1]);
    }
    throw new Error("Usage: see the header of restructure.mjs");
  } catch (e) { console.error(e.message); process.exit(2); }
}
