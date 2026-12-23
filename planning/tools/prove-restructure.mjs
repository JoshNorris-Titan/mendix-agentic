// SPB-037 proof: delete, rename and move through the suite's restructure.mjs (its library, the same code the command
// runs) on a throwaway or a proof copy only, never a real checkout. The app must be open with open-app.ps1 (it starts
// the model service). Each case: build its fixtures, plan, apply, check the plan's report is what the case expects, read
// back (nothing left pointing at a gone name), error-check every touched document over MCP, undo, and check every unit
// the plan touched is back exactly as it was. Evidence: planning/reviews/<--evidence, default spb-037-evidence>/<app>.json.
// SPB-040 added nanoflows, snippets, enumerations and constants (cases nf-*, sn-*, en-*, co-*) and `mx check` after
// apply and after undo (no error the app didn't already have): the connection can't check snippets or app settings.
//   node planning/tools/prove-restructure.mjs <app key in apps.json> [--evidence <dir>] [case | prefix* ...]
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makePlan, applyPlan, applyChecked, cliChecks, dropEmptyHold, paced, undoPlan } from "../../plugins/mendix-agentic/skills/autonomous/scripts/restructure.mjs";
import { asWritten } from "../../plugins/mendix-agentic/skills/autonomous/scripts/restructure-core.mjs";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";
import { errorCheckShape } from "../../plugins/mendix-agentic/hooks/lib.mjs";
import { connect, resultText } from "../../plugins/mendix-agentic/lib/mcp-rpc.mjs";
import { loadApps, planToken } from "./apps.mjs";
import { removeProbeThemesource, themesourceBefore } from "./probe-themesource.mjs";

const argv = process.argv.slice(2);
const evAt = argv.indexOf("--evidence");
const evidence = evAt >= 0 ? argv.splice(evAt, 2)[1] : "spb-037-evidence";
const [app, ...only] = argv;
const want = (name) => !only.length || only.some((o) => (o.endsWith("*") ? name.startsWith(o.slice(0, -1)) : o === name));
if (!app) { console.error("usage: node prove-restructure.mjs <app> [case ...]"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const apps = loadApps();
const A = apps.apps[app];
const version = A.version ?? apps.version;
const mprDir = path.dirname(A.mpr);
const [port, token] = planToken(app);
async function ms(method, p, body) {
  let r;
  // a stalled save names its call (SPB-042 looks for the cause)
  try { r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) }); }
  catch (e) { throw new Error(`${method} ${p}${body?.unitJson ? ` (${body.unitJson.$Type} ${body.unitJson.name ?? ""})` : ""}: ${e.message}`); }
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 400)}`);
  try { return JSON.parse(text); } catch { return text; }
}
// raw: the model service as it is, for restructure's library (it paces its own module calls); m: the same through
// restructure's paced(), for this script's own fixture writes, so every write waits out the 15 s after a module create
// or delete (SPB-042, SPB-128), the library's included: both are paced on raw, so they share one clock
const raw = {
  all: () => ms("GET", "/model/units"),
  list: (t) => ms("GET", `/model/units?documentType=${encodeURIComponent(t)}`),
  get: (id) => ms("GET", `/model/unit/by-id/${id}`),
  async ops(unitId, operations) { const contextId = crypto.randomUUID(); await ms("POST", "/model/operations", { contextId, operations }); await ms("PUT", `/model/unit/by-id/${unitId}`, { contextId }); },
  remove: (id) => ms("DELETE", `/model/unit/by-id/${id}`),
  createAs: (unitJson, containerId) => ms("POST", "/model/units", { unitJson, containerId }),
  async moduleId(name) { const x = (await raw.list("Projects$Module")).find((u) => u.name === name); if (!x) throw new Error(`no module ${name}`); return x.$ID; },
};
const m = paced(raw);
const removeModule = (id) => paced(raw, [id]).remove(id);
// the probe modules' themesource folders that are there before this run are left; the ones it makes go at the end
const PROBES = ["ZZ_RA", "ZZ_RB", "ZZ_RC"];
const themesourceAtStart = themesourceBefore(mprDir, PROBES);
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

// ---- error check over MCP, shape by version, a stale/odd answer retried ----
const shape = errorCheckShape(version);
if (!["filters", "documents"].includes(shape)) throw new Error(`Studio Pro ${version}: this proof checks errors with ped_check_errors, whose arguments aren't known there (lib/studio-pro-versions.mjs)`);
const { rpc } = await connect(A.port);
async function errorCheck(entries) {
  const out = {};
  for (const e of entries) {
    const [type, name] = e.split(/:(?=[^:]+$)/);
    // 11.12.6: "No API registered for unit type 'Pages$Snippet'" (SPB-040); mx check covers it
    if (type === "Pages$Snippet" && shape !== "filters") { out[e] = "MX CHECK ONLY"; continue; }
    let text = "";
    for (let i = 0; i < 4; i++) {
      await wait(i ? 6 : 4);
      const args = shape === "filters" ? { filters: { documentType: type, documentNamePrefix: name } } : { documents: [{ documentType: type, documentName: name }] };
      { const r = await rpc("tools/call", { name: "ped_check_errors", arguments: args }); text = (r.content ?? []).map((c) => c.text ?? JSON.stringify(c)).join("\n"); }
      if (/No errors found\./.test(text)) break;
    }
    const cid = /Check ID: (\d+)/.exec(text)?.[1];
    if (cid && !/No errors found\./.test(text)) {
      const r = await rpc("tools/call", { name: "ped_check_errors", arguments: { pagination: { checkId: Number(cid), offset: 0, size: 20 } } });
      text += "\n" + (r.content ?? []).map((c) => c.text ?? JSON.stringify(c)).join("\n");
    }
    out[e] = /No errors found\./.test(text) ? "CLEAN" : text.slice(0, 3000);
  }
  return out;
}
// whole-app check on the saved .mpr (it lands a few seconds after a write): the error lines
const mxExe = `C:/Program Files/Mendix/${version}/modeler/mx.exe`;
async function mxErrors() {
  await wait(6);
  let text;
  // mx exits non-zero when the app has errors; a missing exe, a time-out or a crash is a failure, not a clean app
  try { text = execFileSync(mxExe, ["check", A.mpr], { encoding: "utf8", timeout: 300000 }); }
  catch (e) { if (e.code === "ENOENT" || e.signal) throw new Error(`mx check didn't run: ${e.code ?? e.signal}`); text = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  if (!/Checking app for errors/.test(text)) throw new Error(`mx check didn't check the app: ${text.slice(-300)}`);
  return text.split(/\r?\n/).filter((l) => /^\[error\]/.test(l.trim())).map((l) => l.trim());
}
let mxBaseline = null;
const mxNew = async () => (await mxErrors()).filter((l) => !mxBaseline.includes(l));

// ---- fixtures: flows built from the app's own units (start -> calls -> end) ----
const all0 = await m.all();
const userModule = all0.find((u) => u.$Type === "Projects$Module" && !u.fromAppStore && u.name !== "System" && all0.some((x) => x.$ModuleName === u.name && x.$Type === "Microflows$Microflow")).name;
const templ = all0.find((u) => u.$Type === "Microflows$Microflow" && u.flows?.length === 1 && u.microflowReturnType?.$Type === "DataTypes$VoidType" && !u.objectCollection.objects.some((o) => o.returnValue));
const callAct = all0.flatMap((u) => u.objectCollection?.objects ?? []).find((o) => o.action?.$Type === "Microflows$MicroflowCallAction");
if (!templ || !callAct) throw new Error("the app has no simple microflow or call activity to build fixtures from");
// start -> the given activities -> end, from template `t` (a microflow or a nanoflow)
function chainFlow(t, name, acts) {
  const u = freshIds(t); u.name = name; u.documentation = "";
  if (u.$Type === "Microflows$Nanoflow") u.allowedModuleRoles = []; // its module's roles don't exist in the fixture module
  const objs = u.objectCollection.objects.filter((o) => ["Microflows$StartEvent", "Microflows$EndEvent"].includes(o.$Type));
  const start = objs.find((o) => o.$Type === "Microflows$StartEvent"), end = objs.find((o) => o.$Type === "Microflows$EndEvent");
  const chain = [start];
  acts.forEach((a, i) => { a.relativeMiddlePoint = { x: start.relativeMiddlePoint.x + 150 * (i + 1), y: start.relativeMiddlePoint.y }; objs.push(a); chain.push(a); });
  end.relativeMiddlePoint = { x: start.relativeMiddlePoint.x + 150 * (acts.length + 1), y: start.relativeMiddlePoint.y }; chain.push(end);
  const ft = (t.flows ?? [])[0] ?? templ.flows[0]; u.objectCollection.objects = objs; u.flows = [];
  for (let i = 0; i < chain.length - 1; i++) { const f = freshIds(ft); f.origin = chain[i].$ID; f.destination = chain[i + 1].$ID; u.flows.push(f); }
  return u;
}
const mfCall = (q) => { const a = freshIds(callAct); a.action.microflowCall.microflow = q; a.action.microflowCall.parameterMappings = []; a.action.useReturnVariable = false; a.action.outputVariableName = ""; a.caption = q; a.autoGenerateCaption = false; return a; };
const flow = (name, calls = []) => chainFlow(templ, name, calls.map(mfCall));
const mk = async (mod, name, calls) => m.createAs(flow(name, calls), await m.moduleId(mod));

// SPB-040 fixtures: a nanoflow, a snippet, an enumeration, a constant, each copied from the app's own
const need = (x, what) => { if (!x) throw new Error(`the app has no ${what} to build SPB-040 fixtures from`); return x; };
const objectsOf = (type) => all0.flatMap((u) => u.objectCollection?.objects ?? []).find((o) => o.action?.$Type === type);
const smallest = (xs) => xs.sort((a, b) => JSON.stringify(a).length - JSON.stringify(b).length)[0];
const nfTempl = smallest(all0.filter((u) => u.$Type === "Microflows$Nanoflow" && u.microflowReturnType?.$Type === "DataTypes$VoidType" && u.flows?.length && !u.objectCollection.objects.some((o) => o.$Type === "Microflows$MicroflowParameterObject")));
const nfCallAct = objectsOf("Microflows$NanoflowCallAction");
const logAct = objectsOf("Microflows$LogMessageAction");
const snTempl = smallest(all0.filter((u) => u.$Type === "Pages$Snippet" && !u.parameters?.length && !u.entity));
const snCallW = (() => { let w; const f = (v) => { if (w || !v || typeof v !== "object") return; if (v.$Type === "Pages$SnippetCallWidget") { w = v; return; } Object.values(v).forEach(f); }; all0.forEach(f); return w; })();
const enTempl = smallest(all0.filter((u) => u.$Type === "Enumerations$Enumeration" && u.$ModuleName !== "System" && u.values?.length));
const coTempl = smallest(all0.filter((u) => u.$Type === "Constants$Constant" && u.type?.$Type === "DataTypes$StringType"));
const pageTempl = all0.find((u) => u.$Type === "Pages$Page" && u.$ModuleName === userModule);
const nfCall = (q) => { const a = freshIds(need(nfCallAct, "nanoflow call")); a.action.nanoflowCall.nanoflow = q; a.action.nanoflowCall.parameterMappings = []; a.action.useReturnVariable = false; a.action.outputVariableName = ""; a.caption = q; a.autoGenerateCaption = false; return a; };
const logWith = (expr) => { const a = freshIds(need(logAct, "log activity")); a.action.node = expr; if (a.action.messageTemplate) { a.action.messageTemplate.text = "SPB-040"; a.action.messageTemplate.arguments = []; } return a; };
const mkNf = async (mod, name, calls = []) => m.createAs(chainFlow(need(nfTempl, "simple nanoflow"), name, calls.map(nfCall)), await m.moduleId(mod));
const mkLog = async (mod, name, expr) => m.createAs(chainFlow(templ, name, [logWith(expr)]), await m.moduleId(mod));
const mkDoc = async (t, mod, name, what) => { const u = freshIds(need(t, what)); u.name = name; if ("documentation" in u) u.documentation = ""; return m.createAs(u, await m.moduleId(mod)); };
async function mkHost(mod, name, snippet) {
  const t = freshIds(need(pageTempl, "page")); t.name = name;
  if ("allowedRoles" in t) t.allowedRoles = [];
  let arr; const f = (v) => { if (arr || !v || typeof v !== "object") return; if (Array.isArray(v.widgets)) { arr = v.widgets; return; } Object.values(v).forEach(f); }; f(t);
  const w = freshIds(need(snCallW, "snippet call widget")); w.name = "zzSnippetCall"; w.snippetCall.snippet = snippet; w.snippetCall.parameterMappings = [];
  need(arr, "page with a widget list").push(w);
  return m.createAs(t, await m.moduleId(mod));
}
// run-configuration values for constants: added to the first configuration, tidied by name
const settingsUnit = async () => (await m.list("Settings$ProjectSettings"))[0];
const confOf = (ps) => ps.settingsParts.find((p) => p.$Type === "Settings$ConfigurationSettings").configurations[0];
async function addConstValue(constant) {
  const ps = await settingsUnit(); const cv = { $ID: crypto.randomUUID(), $Type: "Settings$ConstantValue", constant, sharedOrPrivateValue: { $ID: crypto.randomUUID(), $Type: "Settings$SharedValue", value: "spb-040" } };
  await m.ops(ps.$ID, [{ type: "createElement", element: cv }, { type: "insertElement", unitId: ps.$ID, targetId: confOf(ps).$ID, propertyName: "constantValues", index: confOf(ps).constantValues.length, elementId: cv.$ID }]);
}
async function tidyConstValues() {
  const ps = await settingsUnit(); const rm = confOf(ps).constantValues.filter((v) => /^ZZ_/.test(v.constant));
  if (rm.length) await m.ops(ps.$ID, rm.map((v) => ({ type: "removeElement", unitId: ps.$ID, elementId: v.$ID })));
}
const constValues = async () => confOf(await settingsUnit()).constantValues.map((v) => v.constant);
const nfCallsOf = async (id) => (await m.get(id)).objectCollection.objects.filter((o) => o.action?.nanoflowCall).map((o) => o.action.nanoflowCall.nanoflow);
const logNodeOf = async (id) => (await m.get(id)).objectCollection.objects.find((o) => o.action?.$Type === "Microflows$LogMessageAction")?.action.node;
const snippetsOn = async (id) => { const r = []; const f = (v) => { if (!v || typeof v !== "object") return; if (v.$Type === "Pages$SnippetCall") r.push(v.snippet); Object.values(v).forEach(f); }; f(await m.get(id)); return r; };
const has = async (type, name) => (await m.list(type)).some((u) => u.$QualifiedName === name);
async function module(name) {
  const old = (await m.list("Projects$Module")).find((u) => u.name === name);
  if (old) await removeModule(old.$ID);
  return m.createAs({ $ID: crypto.randomUUID(), $Type: "Projects$Module", name }, (await m.list("Projects$Project"))[0].$ID);
}
const qn = async (id) => (await m.get(id)).$QualifiedName;
const callsOf = async (id) => (await m.get(id)).objectCollection.objects.filter((o) => o.action?.microflowCall).map((o) => o.action.microflowCall.microflow);

function firstDiff(a, b, p) {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = firstDiff(a[k], b[k], `${p}.${k}`); if (d) return d; }
  }
  return `${p}: ${JSON.stringify(a)?.slice(0, 120)} -> ${JSON.stringify(b)?.slice(0, 120)}`;
}
// ---- one case: plan, apply, expectations, read-back, error check, undo, compare ----
const log = { app, version, at: new Date().toISOString(), cases: [] };
let ok = true;
// evidence is written after every case too, so a stall in the clean-up afterwards doesn't lose it
function saveLog() {
  const dir = path.join(here, "..", "reviews", evidence);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, only.length ? `${app}-${only.join("_").replace(/[^\w.-]+/g, "")}.json` : `${app}.json`), JSON.stringify(log, null, 1));
}
async function run(name, setup, opts, expect) {
  if (!want(name)) return;
  const c = { name, opts };
  try {
    const fx = await setup();
    await wait(6); // the .mpr (folders) lands a few seconds after a write
    const o = typeof opts === "function" ? opts(fx) : opts;
    c.opts = o;
    const P = await makePlan(raw, mprDir, o);
    c.report = P.report;
    if (P.report.stops.length) throw new Error(`STOP in plan: ${P.report.stops.join("; ")}`);
    await applyPlan(raw, P, mprDir);
    c.left = P.left;
    c.expect = await expect(fx, P);
    c.errorCheck = await errorCheck(P.check);
    c.mxNewErrors = await mxNew();
    // undo, then every unit the plan touched must be back exactly as it was
    c.undone = await undoPlan(raw, P);
    c.holdLeft = !dropEmptyHold(P.holdDir); // its hold in the temp folder, empty once the undo put everything back
    const now = new Map((await m.all()).map((u) => [u.$ID, u]));
    // a module made again has new ids on its domain model, security and settings: compared without the unit's own id;
    // its sortIndex isn't put back (saving it hangs Studio Pro), so that isn't compared either
    const same = (s) => { const id = P.recreated?.[s.id]; const u = asWritten(now.get(id ?? s.id) ?? {}); if (id) { u.$ID = s.unit.$ID; if (s.unit.$Type === "Projects$Module") u.sortIndex = s.unit.sortIndex; } return JSON.stringify(u) === JSON.stringify(s.unit); };
    const noIds = (v) => JSON.stringify(v, (k, x) => (k === "$ID" ? undefined : x));
    // Studio Pro gives some elements inside a custom widget's values new ids when a page is created: same content
    c.undoIdsRegenerated = P.snapshot.filter((s) => !same(s) && noIds(asWritten(now.get(P.recreated?.[s.id] ?? s.id) ?? {})) === noIds(s.unit)).map((s) => s.unit.name ?? s.id);
    c.undoDiffers = P.snapshot.filter((s) => !same(s) && !c.undoIdsRegenerated.includes(s.unit.name ?? s.id)).map((s) => { const u = asWritten(now.get(P.recreated?.[s.id] ?? s.id) ?? {}); return `${s.unit.$Type} ${s.unit.name ?? s.id}: ${Object.keys(s.unit).filter((k) => k !== "$ID" && JSON.stringify(u[k]) !== JSON.stringify(s.unit[k])).map((k) => `${k}: ${firstDiff(s.unit[k], u[k], k)}`).join("; ")}`; });
    c.undoErrorCheck = await errorCheck(P.check.filter((e) => P.snapshot.some((s) => s.unit.name && e.endsWith("." + s.unit.name))));
    c.undoMxNewErrors = await mxNew();
    c.ok = !c.left.length && Object.values(c.expect).every((v) => v === true) && Object.values(c.errorCheck).every((v) => v === "CLEAN" || v === "MX CHECK ONLY") && !c.undoDiffers.length
      && !c.mxNewErrors.length && !c.undoMxNewErrors.length;
  } catch (e) { c.error = e.message; c.ok = false; }
  ok &&= c.ok;
  log.cases.push(c);
  saveLog();
  console.log(`${c.ok ? "PASS" : "FAIL"} ${name}${c.error ? ` - ${c.error}` : ""}`);
  if (!c.ok) console.log(JSON.stringify(c, null, 1).slice(0, 3000));
}

// fixtures live in two probe modules, ZZ_RA and ZZ_RB, made fresh for each case
// (run-configuration values naming a ZZ_ constant go first: a deleted module would leave them pointing at nothing)
// 15 s between module creates and deletes (paced): back to back, the second hung 11.15.0 (SPB-045) as SPB-042 found on
// 11.12.6, where a 15 s gap never stalled
const fresh = async () => { await tidyConstValues(); await module("ZZ_RA"); await module("ZZ_RB"); };
const dropProbeModules = async () => { for (const x of (await m.list("Projects$Module")).filter((u) => PROBES.includes(u.name))) await removeModule(x.$ID); };
// the app's own errors before any case, from a state with no probe modules: a case may add none
await tidyConstValues(); await dropProbeModules();
mxBaseline = await mxErrors();
log.mxBaseline = mxBaseline;
console.log(`mx check baseline: ${mxBaseline.length} error(s)`);

await run("delete-with-dependents", async () => {
  await fresh();
  await mk("ZZ_RA", "SUB_Only", []);
  await mk("ZZ_RA", "SUB_Shared", []);
  await mk("ZZ_RA", "SUB_Target", ["ZZ_RA.SUB_Only", "ZZ_RA.SUB_Shared"]);
  const caller = await mk("ZZ_RB", "ACT_Caller", ["ZZ_RA.SUB_Target", "ZZ_RA.SUB_Shared"]);
  const other = await mk("ZZ_RB", "ACT_Other", ["ZZ_RA.SUB_Shared"]);
  return { caller: caller.$ID, other: other.$ID };
}, { action: "delete", target: "ZZ_RA.SUB_Target" }, async (fx, P) => ({
  orphanDeletedAlong: JSON.stringify(P.report.deletedAlong) === JSON.stringify(["ZZ_RA.SUB_Only"]),
  sharedKept: (await m.list("Microflows$Microflow")).some((u) => u.$QualifiedName === "ZZ_RA.SUB_Shared"),
  callerSplicedKeepsOtherCall: JSON.stringify(await callsOf(fx.caller)) === JSON.stringify(["ZZ_RA.SUB_Shared"]),
  otherUntouched: JSON.stringify(await callsOf(fx.other)) === JSON.stringify(["ZZ_RA.SUB_Shared"]),
}));

await run("delete-replace-with", async () => {
  await fresh();
  await mk("ZZ_RA", "SUB_Old", []); await mk("ZZ_RA", "SUB_New", []);
  return { caller: (await mk("ZZ_RB", "ACT_Caller", ["ZZ_RA.SUB_Old"])).$ID };
}, { action: "delete", target: "ZZ_RA.SUB_Old", replaceWith: "ZZ_RA.SUB_New" }, async (fx) => ({
  repointed: JSON.stringify(await callsOf(fx.caller)) === JSON.stringify(["ZZ_RA.SUB_New"]),
}));

await run("rename-document", async () => {
  await fresh();
  await mk("ZZ_RA", "SUB_Name", []);
  return { caller: (await mk("ZZ_RB", "ACT_Caller", ["ZZ_RA.SUB_Name"])).$ID };
}, { action: "rename", target: "ZZ_RA.SUB_Name", to: "SUB_NewName" }, async (fx) => ({
  callerFollows: JSON.stringify(await callsOf(fx.caller)) === JSON.stringify(["ZZ_RA.SUB_NewName"]),
}));

await run("move-across-modules", async () => {
  await fresh();
  const s = await mk("ZZ_RA", "SUB_Mover", []);
  return { caller: (await mk("ZZ_RB", "ACT_Caller", ["ZZ_RA.SUB_Mover"])).$ID, s: s.$ID };
}, { action: "move", target: "ZZ_RA.SUB_Mover", to: "ZZ_RB/Moved/Deeper" }, async (fx) => ({
  callerFollows: JSON.stringify(await callsOf(fx.caller)) === JSON.stringify(["ZZ_RB.SUB_Mover"]),
  oldGone: !(await m.list("Microflows$Microflow")).some((u) => u.$QualifiedName === "ZZ_RA.SUB_Mover"),
  newThere: (await m.list("Microflows$Microflow")).some((u) => u.$QualifiedName === "ZZ_RB.SUB_Mover"),
}));

await run("delete-module-called-from-another", async () => {
  await fresh();
  await mk("ZZ_RA", "SUB_InModule", []);
  return { caller: (await mk("ZZ_RB", "ACT_Caller", ["ZZ_RA.SUB_InModule"])).$ID };
}, { action: "delete", target: "ZZ_RA" }, async (fx) => ({
  moduleGone: !(await m.list("Projects$Module")).some((u) => u.name === "ZZ_RA"),
  callerSpliced: (await callsOf(fx.caller)).length === 0,
}));

await run("delete-page-in-menu-and-button", async () => {
  await fresh();
  const all = await m.all();
  const page = all.find((u) => u.$Type === "Pages$Page" && u.$ModuleName === userModule);
  const t = freshIds(page); t.name = "ZZ_TargetPage";
  if ("allowedRoles" in t) t.allowedRoles = []; // its module's roles don't exist in ZZ_RA (CE0148 once undo brings it back)
  await m.createAs(t, await m.moduleId("ZZ_RA"));
  const flowFx = await mk("ZZ_RA", "ACT_ForButton", []);
  // point the app's own menu item and a page button at the fixtures (undo of the plan's touched units puts them back;
  // the setup's own changes are put back at the end from the before-copies kept here)
  const nav = all.find((u) => u.$Type === "Navigation$NavigationDocument");
  const ref = (u, pred) => { const r = []; const w = (v) => { if (Array.isArray(v)) v.forEach(w); else if (v && typeof v === "object") { if (pred(v)) r.push(v); Object.values(v).forEach(w); } }; w(u); return r; };
  const ps = ref(nav, (v) => v.$Type === "Pages$PageSettings" && v.page)[0];
  const btnPage = all.find((u) => u.$Type === "Pages$Page" && ref(u, (v) => v.$Type === "Pages$MicroflowSettings" && v.microflow).length && ref(u, (v) => v.$Type === "Pages$ActionButton").length);
  const ms_ = ref(btnPage, (v) => v.$Type === "Pages$MicroflowSettings" && v.microflow)[0];
  const before = { nav: { id: nav.$ID, page: ps.page, el: ps.$ID }, btn: { id: btnPage.$ID, mf: ms_.microflow, el: ms_.$ID } };
  await m.ops(nav.$ID, [{ type: "setProperty", unitId: nav.$ID, targetId: ps.$ID, propertyName: "page", value: "ZZ_RA.ZZ_TargetPage" }]);
  await m.ops(btnPage.$ID, [{ type: "setProperty", unitId: btnPage.$ID, targetId: ms_.$ID, propertyName: "microflow", value: flowFx.$QualifiedName ?? "ZZ_RA.ACT_ForButton" }]);
  log.restoreAfterPageCase = before;
  return before;
}, { action: "delete", target: "ZZ_RA" }, async (fx, P) => ({
  menuItemRemoved: P.report.fixed.some((f) => f.startsWith("remove the menu item")),
  buttonRemoved: P.report.fixed.some((f) => f.startsWith("remove the button")),
}));
// put the menu item and the button back the way the app had them (undo restored them to the fixture's pointing)
if (log.restoreAfterPageCase) {
  const b = log.restoreAfterPageCase;
  await m.ops(b.nav.id, [{ type: "setProperty", unitId: b.nav.id, targetId: b.nav.el, propertyName: "page", value: b.nav.page }]);
  await m.ops(b.btn.id, [{ type: "setProperty", unitId: b.btn.id, targetId: b.btn.el, propertyName: "microflow", value: b.btn.mf }]);
}

await run("delete-folder", async () => {
  await fresh();
  const f = await m.createAs({ $ID: crypto.randomUUID(), $Type: "Projects$Folder", name: "Gone" }, await m.moduleId("ZZ_RA"));
  await m.createAs(flow("SUB_InFolder", []), f.$ID);
  return { caller: (await mk("ZZ_RB", "ACT_Caller", ["ZZ_RA.SUB_InFolder"])).$ID };
}, { action: "delete", target: "ZZ_RA/Gone" }, async (fx) => ({
  callerSpliced: (await callsOf(fx.caller)).length === 0,
  docGone: !(await m.list("Microflows$Microflow")).some((u) => u.$QualifiedName === "ZZ_RA.SUB_InFolder"),
}));

// ---- SPB-040: nanoflows ----
await run("nf-delete-with-dependents", async () => {
  await fresh();
  await mkNf("ZZ_RA", "NF_Only"); await mkNf("ZZ_RA", "NF_Shared");
  await mkNf("ZZ_RA", "NF_Target", ["ZZ_RA.NF_Only", "ZZ_RA.NF_Shared"]);
  return { caller: (await mkNf("ZZ_RB", "NF_Caller", ["ZZ_RA.NF_Target", "ZZ_RA.NF_Shared"])).$ID };
}, { action: "delete", target: "ZZ_RA.NF_Target" }, async (fx, P) => ({
  orphanDeletedAlong: JSON.stringify(P.report.deletedAlong) === JSON.stringify(["ZZ_RA.NF_Only"]),
  sharedKept: await has("Microflows$Nanoflow", "ZZ_RA.NF_Shared"),
  callerSplicedKeepsOtherCall: JSON.stringify(await nfCallsOf(fx.caller)) === JSON.stringify(["ZZ_RA.NF_Shared"]),
}));
await run("nf-rename", async () => {
  await fresh(); await mkNf("ZZ_RA", "NF_Name");
  return { caller: (await mkNf("ZZ_RB", "NF_Caller", ["ZZ_RA.NF_Name"])).$ID };
}, { action: "rename", target: "ZZ_RA.NF_Name", to: "NF_NewName" }, async (fx) => ({
  callerFollows: JSON.stringify(await nfCallsOf(fx.caller)) === JSON.stringify(["ZZ_RA.NF_NewName"]),
}));
await run("nf-move-across-modules", async () => {
  await fresh(); await mkNf("ZZ_RA", "NF_Mover");
  return { caller: (await mkNf("ZZ_RB", "NF_Caller", ["ZZ_RA.NF_Mover"])).$ID };
}, { action: "move", target: "ZZ_RA.NF_Mover", to: "ZZ_RB/Moved" }, async (fx) => ({
  callerFollows: JSON.stringify(await nfCallsOf(fx.caller)) === JSON.stringify(["ZZ_RB.NF_Mover"]),
  oldGone: !(await has("Microflows$Nanoflow", "ZZ_RA.NF_Mover")),
  newThere: await has("Microflows$Nanoflow", "ZZ_RB.NF_Mover"),
}));

// ---- snippets ----
await run("sn-delete-on-kept-page", async () => {
  await fresh(); await mkDoc(snTempl, "ZZ_RA", "SN_Target", "snippet without parameters");
  return { host: (await mkHost("ZZ_RB", "ZZ_Host", "ZZ_RA.SN_Target")).$ID };
}, { action: "delete", target: "ZZ_RA.SN_Target" }, async (fx, P) => ({
  takenOffPage: (await snippetsOn(fx.host)).length === 0,
  reported: P.report.fixed.some((f) => f.startsWith("take the snippet ZZ_RA.SN_Target off ZZ_RB.ZZ_Host")),
  snippetGone: !(await has("Pages$Snippet", "ZZ_RA.SN_Target")),
}));
await run("sn-rename", async () => {
  await fresh(); await mkDoc(snTempl, "ZZ_RA", "SN_Name", "snippet without parameters");
  return { host: (await mkHost("ZZ_RB", "ZZ_Host", "ZZ_RA.SN_Name")).$ID };
}, { action: "rename", target: "ZZ_RA.SN_Name", to: "SN_NewName" }, async (fx) => ({
  pageFollows: JSON.stringify(await snippetsOn(fx.host)) === JSON.stringify(["ZZ_RA.SN_NewName"]),
}));
await run("sn-move-across-modules", async () => {
  await fresh(); await mkDoc(snTempl, "ZZ_RA", "SN_Mover", "snippet without parameters");
  return { host: (await mkHost("ZZ_RB", "ZZ_Host", "ZZ_RA.SN_Mover")).$ID };
}, { action: "move", target: "ZZ_RA.SN_Mover", to: "ZZ_RB" }, async (fx) => ({
  pageFollows: JSON.stringify(await snippetsOn(fx.host)) === JSON.stringify(["ZZ_RB.SN_Mover"]),
  newThere: await has("Pages$Snippet", "ZZ_RB.SN_Mover"),
}));

// ---- enumerations (used inside an expression: a log node getKey(Enum.Value)) ----
const enVal = enTempl?.values?.[0]?.name;
await run("en-delete-replace-with", async () => {
  await fresh(); await mkDoc(enTempl, "ZZ_RA", "EN_Old", "enumeration"); await mkDoc(enTempl, "ZZ_RA", "EN_New", "enumeration");
  return { log: (await mkLog("ZZ_RB", "ACT_Log", `getKey(ZZ_RA.EN_Old.${enVal})`)).$ID };
}, { action: "delete", target: "ZZ_RA.EN_Old", replaceWith: "ZZ_RA.EN_New" }, async (fx) => ({
  expressionRewritten: (await logNodeOf(fx.log)) === `getKey(ZZ_RA.EN_New.${enVal})`,
  oldGone: !(await has("Enumerations$Enumeration", "ZZ_RA.EN_Old")),
}));
await run("en-rename", async () => {
  await fresh(); await mkDoc(enTempl, "ZZ_RA", "EN_Name", "enumeration");
  return { log: (await mkLog("ZZ_RB", "ACT_Log", `getKey(ZZ_RA.EN_Name.${enVal})`)).$ID };
}, { action: "rename", target: "ZZ_RA.EN_Name", to: "EN_NewName" }, async (fx) => ({
  expressionFollows: (await logNodeOf(fx.log)) === `getKey(ZZ_RA.EN_NewName.${enVal})`,
}));
await run("en-move-across-modules", async () => {
  await fresh(); await mkDoc(enTempl, "ZZ_RA", "EN_Mover", "enumeration");
  return { log: (await mkLog("ZZ_RB", "ACT_Log", `getKey(ZZ_RA.EN_Mover.${enVal})`)).$ID };
}, { action: "move", target: "ZZ_RA.EN_Mover", to: "ZZ_RB" }, async (fx) => ({
  expressionFollows: (await logNodeOf(fx.log)) === `getKey(ZZ_RB.EN_Mover.${enVal})`,
  newThere: await has("Enumerations$Enumeration", "ZZ_RB.EN_Mover"),
}));

// ---- constants (a run-configuration value, and @Const inside an expression) ----
await run("co-delete-with-config-value", async () => {
  await fresh(); await mkDoc(coTempl, "ZZ_RA", "CO_Target", "string constant"); await addConstValue("ZZ_RA.CO_Target");
  return {};
}, { action: "delete", target: "ZZ_RA.CO_Target" }, async (fx, P) => ({
  valueRemoved: !(await constValues()).includes("ZZ_RA.CO_Target"),
  reported: P.report.fixed.some((f) => /run configuration/.test(f)),
  constantGone: !(await has("Constants$Constant", "ZZ_RA.CO_Target")),
}));
await run("co-rename", async () => {
  await fresh(); await mkDoc(coTempl, "ZZ_RA", "CO_Name", "string constant"); await addConstValue("ZZ_RA.CO_Name");
  return { log: (await mkLog("ZZ_RB", "ACT_Log", "@ZZ_RA.CO_Name")).$ID };
}, { action: "rename", target: "ZZ_RA.CO_Name", to: "CO_NewName" }, async (fx) => ({
  expressionFollows: (await logNodeOf(fx.log)) === "@ZZ_RA.CO_NewName",
  configFollows: (await constValues()).includes("ZZ_RA.CO_NewName"),
}));
await run("co-move-across-modules", async () => {
  await fresh(); await mkDoc(coTempl, "ZZ_RA", "CO_Mover", "string constant"); await addConstValue("ZZ_RA.CO_Mover");
  return { log: (await mkLog("ZZ_RB", "ACT_Log", "@ZZ_RA.CO_Mover")).$ID };
}, { action: "move", target: "ZZ_RA.CO_Mover", to: "ZZ_RB" }, async (fx) => ({
  expressionFollows: (await logNodeOf(fx.log)) === "@ZZ_RB.CO_Mover",
  configFollows: (await constValues()).includes("ZZ_RB.CO_Mover"),
}));

// ---- SPB-041: apply proves its own change (applyChecked, with the command's own checks: check-all.mjs in the app's
// workspace, mx check) and undoes itself when it left an error ----
async function runChecked(name, setup, o, expect) {
  if (!want(name)) return;
  const c = { name, opts: o };
  try {
    const fx = await setup();
    await wait(6);
    const before = new Map((await m.all()).map((u) => [u.$ID, JSON.stringify(asWritten(u))]));
    const P = await makePlan(raw, mprDir, o);
    c.report = P.report;
    let refused = null;
    try { await applyChecked(raw, P, mprDir, () => {}, cliChecks({ workspace: mprDir, mx: mxExe, mpr: A.mpr })); }
    catch (e) { refused = e.message; }
    c.outcome = refused ? "refused" : P.outcome; c.why = refused ?? P.why; c.exit = refused ? 2 : { "clean": 0, "rolled-back": 1, "kept-unconfirmed": 3, "undo-incomplete": 4 }[P.outcome];
    // the app as it was: every unit the plan touched, compared whole (a unit that differs is named)
    const after = new Map((await m.all()).map((u) => [u.$ID, JSON.stringify(asWritten(u))]));
    c.changed = P.snapshot.filter((s) => before.get(s.id) !== after.get(s.id)).map((s) => s.unit.name ?? s.id);
    c.extra = [...after.keys()].filter((k) => !before.has(k));
    c.expect = await expect(fx, P, c);
    c.ok = Object.values(c.expect).every((v) => v === true);
  } catch (e) { c.error = e.message; c.ok = false; }
  ok &&= c.ok;
  log.cases.push(c); saveLog();
  console.log(`${c.ok ? "PASS" : "FAIL"} ${name}${c.error ? ` - ${c.error}` : ""}`);
  if (!c.ok) console.log(JSON.stringify(c, null, 1).slice(0, 3000));
}

// a slip that leaves an error: the replacement isn't a microflow, so the repointed call names something that isn't one
await runChecked("rollback-wrong-replacement", async () => {
  await fresh();
  await mk("ZZ_RA", "SUB_Old", []);
  await mkDoc(enTempl, "ZZ_RA", "EN_NotAFlow", "enumeration");
  return { caller: (await mk("ZZ_RB", "ACT_Caller", ["ZZ_RA.SUB_Old"])).$ID };
}, { action: "delete", target: "ZZ_RA.SUB_Old", replaceWith: "ZZ_RA.EN_NotAFlow" }, async (fx, P, c) => ({
  rolledBack: c.outcome === "rolled-back",
  exitsNonZero: c.exit === 1,
  errorNamed: c.why.some((w) => /not clean after the change: .*ZZ_RB\.ACT_Caller/.test(w)),
  appAsBefore: !c.changed.length && !c.extra.length,
  oldBack: await has("Microflows$Microflow", "ZZ_RA.SUB_Old"),
  callerAsBefore: JSON.stringify(await callsOf(fx.caller)) === JSON.stringify(["ZZ_RA.SUB_Old"]),
}));

// a caller already broken before the change: refused, nothing written
await runChecked("refuse-already-broken", async () => {
  await fresh();
  await mk("ZZ_RA", "SUB_Old", []); await mk("ZZ_RA", "SUB_New", []); await mk("ZZ_RA", "SUB_Missing", []);
  const caller = await mk("ZZ_RB", "ACT_Caller", ["ZZ_RA.SUB_Old", "ZZ_RA.SUB_Missing"]);
  await m.remove((await m.list("Microflows$Microflow")).find((u) => u.$QualifiedName === "ZZ_RA.SUB_Missing").$ID);
  return { caller: caller.$ID };
}, { action: "delete", target: "ZZ_RA.SUB_Old", replaceWith: "ZZ_RA.SUB_New" }, async (fx, P, c) => ({
  refused: c.outcome === "refused" && /already have errors/.test(c.why),
  nothingChanged: !c.changed.length && !c.extra.length,
}));

// the clean path through the same checks
await runChecked("checked-clean", async () => {
  await fresh();
  await mk("ZZ_RA", "SUB_Old", []); await mk("ZZ_RA", "SUB_New", []);
  return { caller: (await mk("ZZ_RB", "ACT_Caller", ["ZZ_RA.SUB_Old"])).$ID };
}, { action: "delete", target: "ZZ_RA.SUB_Old", replaceWith: "ZZ_RA.SUB_New" }, async (fx, P, c) => ({
  clean: c.outcome === "clean" && c.exit === 0,
  repointed: JSON.stringify(await callsOf(fx.caller)) === JSON.stringify(["ZZ_RA.SUB_New"]),
}));

// ---- SPB-040 STOPs (plan only, nothing written): the use can't be taken out without changing the logic ----
if (want("stops-040")) {
  const stops = {};
  const expectStop = async (k, o, re) => { try { const P = await makePlan(raw, mprDir, o); stops[k] = P.report.stops.some((s) => re.test(s)) ? "stop" : `NO STOP: ${JSON.stringify(P.report)}`.slice(0, 400); } catch (e) { stops[k] = e.message.slice(0, 300); } };
  await fresh();
  await mkDoc(enTempl, "ZZ_RA", "EN_Used", "enumeration"); await mkLog("ZZ_RB", "ACT_LogEn", `getKey(ZZ_RA.EN_Used.${enVal})`);
  await mkDoc(coTempl, "ZZ_RA", "CO_Used", "string constant"); await mkLog("ZZ_RB", "ACT_LogCo", "@ZZ_RA.CO_Used");
  await wait(6);
  await expectStop("delete an enumeration used in an expression", { action: "delete", target: "ZZ_RA.EN_Used" }, /inside an expression/);
  await expectStop("delete a constant used in an expression", { action: "delete", target: "ZZ_RA.CO_Used" }, /inside an expression/);
  // a snippet a layout shows (the app's own; plan only)
  const laySnippet = (() => { const l = all0.find((u) => u.$Type === "Pages$Layout" && JSON.stringify(u).includes('"Pages$SnippetCall"')); if (!l) return null; let s; const f = (v) => { if (s || !v || typeof v !== "object") return; if (v.$Type === "Pages$SnippetCall") { s = v.snippet; return; } Object.values(v).forEach(f); }; f(l); return s; })();
  if (laySnippet) await expectStop(`delete ${laySnippet}, shown by a layout`, { action: "delete", target: laySnippet, allowModule: [laySnippet.split(".")[0]] }, /layout/);
  log.stops040 = stops;
  ok &&= Object.values(stops).every((v) => v === "stop");
  console.log("SPB-040 stops", JSON.stringify(stops));
}

// refusals (no write): a Marketplace module, and System
const refusals = {};
const market = (await m.list("Projects$Module")).find((u) => u.fromAppStore)?.name;
try { await fresh(); } catch (e) { log.refusalSetup = e.message; } // a stall here is recorded; the rename refusal then names it
for (const [k, o] of [[`delete ${market}`, { action: "delete", target: market }], ["delete System", { action: "delete", target: "System" }], ["rename module ZZ_RA", { action: "rename", target: "ZZ_RA", to: "ZZ_RC" }]]) {
  try { await makePlan(raw, mprDir, o); refusals[k] = "NOT REFUSED"; } catch (e) { refusals[k] = /REFUSED/.test(e.message) ? "refused" : e.message; }
}
log.refusals = refusals;
ok &&= Object.values(refusals).every((v) => v === "refused");
console.log("refusals", JSON.stringify(refusals));

// tidy: the probe modules and their run-configuration values go (a stall here is recorded; the app is a copy)
try { await tidyConstValues(); await dropProbeModules(); } catch (e) { log.tidy = `INCOMPLETE: ${e.message}`; console.log(`tidy incomplete: ${e.message}`); }
// the probe modules' themesource folders this run made (the model service leaves them): only those whose module is gone
try {
  log.themesourceRemoved = removeProbeThemesource(mprDir, PROBES, themesourceAtStart, (await m.list("Projects$Module")).map((u) => u.name));
  console.log(`themesource folders removed: ${log.themesourceRemoved.length ? log.themesourceRemoved.join(", ") : "none"}`);
} catch (e) { log.themesourceRemoved = `NOT DONE: ${e.message}`; console.log(`themesource clean-up not done: ${e.message}`); }
saveLog();
console.log(ok ? "ALL PASS" : "SOME FAILED");
process.exit(ok ? 0 : 1);
