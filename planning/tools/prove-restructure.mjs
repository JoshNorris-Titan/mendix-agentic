// SPB-037 proof: delete, rename and move through the suite's restructure.mjs (its library, the same code the command
// runs) on a throwaway or a proof copy only, never a real checkout. The app must be open with open-app.ps1 (it starts
// the model service). Each case: build its fixtures, plan, apply, check the plan's report is what the case expects, read
// back (nothing left pointing at a gone name), error-check every touched document over MCP, undo, and check every unit
// the plan touched is back exactly as it was. Evidence: planning/reviews/spb-037-evidence/<app>.json.
//   node planning/tools/prove-restructure.mjs <app key in apps.json> [case ...]
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makePlan, applyPlan, undoPlan } from "../../plugins/mendix-agentic/skills/autonomous/scripts/restructure.mjs";
import { asWritten } from "../../plugins/mendix-agentic/skills/autonomous/scripts/restructure-core.mjs";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";
import { connect, resultText } from "../../plugins/mendix-agentic/lib/mcp-rpc.mjs";

const [app, ...only] = process.argv.slice(2);
if (!app) { console.error("usage: node prove-restructure.mjs <app> [case ...]"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const apps = JSON.parse(fs.readFileSync(path.join(here, "apps.json"), "utf8"));
const A = apps.apps[app];
const version = A.version ?? apps.version;
const mprDir = path.dirname(A.mpr);
const [port, token] = fs.readFileSync(path.join(process.env.LOCALAPPDATA, "spb-box", `${app}.model-token`), "utf8").trim().split(" ");
async function ms(method, p, body) {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 400)}`);
  try { return JSON.parse(text); } catch { return text; }
}
const m = {
  all: () => ms("GET", "/model/units"),
  list: (t) => ms("GET", `/model/units?documentType=${encodeURIComponent(t)}`),
  get: (id) => ms("GET", `/model/unit/by-id/${id}`),
  async ops(unitId, operations) { const contextId = crypto.randomUUID(); await ms("POST", "/model/operations", { contextId, operations }); await ms("PUT", `/model/unit/by-id/${unitId}`, { contextId }); },
  remove: (id) => ms("DELETE", `/model/unit/by-id/${id}`),
  createAs: (unitJson, containerId) => ms("POST", "/model/units", { unitJson, containerId }),
  async moduleId(name) { const x = (await m.list("Projects$Module")).find((u) => u.name === name); if (!x) throw new Error(`no module ${name}`); return x.$ID; },
};
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

// ---- error check over MCP, shape by version, a stale/odd answer retried ----
const { rpc } = await connect(A.port);
async function errorCheck(entries) {
  const out = {};
  for (const e of entries) {
    const [type, name] = e.split(/:(?=[^:]+$)/);
    let text = "";
    for (let i = 0; i < 4; i++) {
      await wait(i ? 6 : 4);
      const args = version.startsWith("11.15") ? { filters: { documentType: type, documentNamePrefix: name } } : { documents: [{ documentType: type, documentName: name }] };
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

// ---- fixtures: flows built from the app's own units (start -> calls -> end) ----
const all0 = await m.all();
const userModule = all0.find((u) => u.$Type === "Projects$Module" && !u.fromAppStore && u.name !== "System" && all0.some((x) => x.$ModuleName === u.name && x.$Type === "Microflows$Microflow")).name;
const templ = all0.find((u) => u.$Type === "Microflows$Microflow" && u.flows?.length === 1 && u.microflowReturnType?.$Type === "DataTypes$VoidType" && !u.objectCollection.objects.some((o) => o.returnValue));
const callAct = all0.flatMap((u) => u.objectCollection?.objects ?? []).find((o) => o.action?.$Type === "Microflows$MicroflowCallAction");
if (!templ || !callAct) throw new Error("the app has no simple microflow or call activity to build fixtures from");
function flow(name, calls = []) {
  const u = freshIds(templ); u.name = name; u.documentation = "";
  const objs = u.objectCollection.objects.filter((o) => ["Microflows$StartEvent", "Microflows$EndEvent"].includes(o.$Type));
  const start = objs.find((o) => o.$Type === "Microflows$StartEvent"), end = objs.find((o) => o.$Type === "Microflows$EndEvent");
  const chain = [start];
  calls.forEach((q, i) => { const a = freshIds(callAct); a.action.microflowCall.microflow = q; a.action.microflowCall.parameterMappings = []; a.action.useReturnVariable = false; a.action.outputVariableName = ""; a.caption = q; a.autoGenerateCaption = false; a.relativeMiddlePoint = { x: start.relativeMiddlePoint.x + 150 * (i + 1), y: start.relativeMiddlePoint.y }; objs.push(a); chain.push(a); });
  end.relativeMiddlePoint = { x: start.relativeMiddlePoint.x + 150 * (calls.length + 1), y: start.relativeMiddlePoint.y }; chain.push(end);
  const ft = u.flows[0]; u.objectCollection.objects = objs; u.flows = [];
  for (let i = 0; i < chain.length - 1; i++) { const f = freshIds(ft); f.origin = chain[i].$ID; f.destination = chain[i + 1].$ID; u.flows.push(f); }
  return u;
}
const mk = async (mod, name, calls) => m.createAs(flow(name, calls), await m.moduleId(mod));
async function module(name) {
  const old = (await m.list("Projects$Module")).find((u) => u.name === name);
  if (old) await m.remove(old.$ID);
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
async function run(name, setup, opts, expect) {
  if (only.length && !only.includes(name)) return;
  const c = { name, opts };
  try {
    const fx = await setup();
    await wait(6); // the .mpr (folders) lands a few seconds after a write
    const o = typeof opts === "function" ? opts(fx) : opts;
    c.opts = o;
    const P = await makePlan(m, mprDir, o);
    c.report = P.report;
    if (P.report.stops.length) throw new Error(`STOP in plan: ${P.report.stops.join("; ")}`);
    await applyPlan(m, P, mprDir);
    c.left = P.left;
    c.expect = await expect(fx, P);
    c.errorCheck = await errorCheck(P.check);
    // undo, then every unit the plan touched must be back exactly as it was
    c.undone = await undoPlan(m, P);
    const now = new Map((await m.all()).map((u) => [u.$ID, u]));
    // a module made again has new ids on its domain model, security and settings: compared without the unit's own id;
    // its sortIndex isn't put back (saving it hangs Studio Pro), so that isn't compared either
    const same = (s) => { const id = P.recreated?.[s.id]; const u = asWritten(now.get(id ?? s.id) ?? {}); if (id) { u.$ID = s.unit.$ID; if (s.unit.$Type === "Projects$Module") u.sortIndex = s.unit.sortIndex; } return JSON.stringify(u) === JSON.stringify(s.unit); };
    const noIds = (v) => JSON.stringify(v, (k, x) => (k === "$ID" ? undefined : x));
    // Studio Pro gives some elements inside a custom widget's values new ids when a page is created: same content
    c.undoIdsRegenerated = P.snapshot.filter((s) => !same(s) && noIds(asWritten(now.get(P.recreated?.[s.id] ?? s.id) ?? {})) === noIds(s.unit)).map((s) => s.unit.name ?? s.id);
    c.undoDiffers = P.snapshot.filter((s) => !same(s) && !c.undoIdsRegenerated.includes(s.unit.name ?? s.id)).map((s) => { const u = asWritten(now.get(P.recreated?.[s.id] ?? s.id) ?? {}); return `${s.unit.$Type} ${s.unit.name ?? s.id}: ${Object.keys(s.unit).filter((k) => k !== "$ID" && JSON.stringify(u[k]) !== JSON.stringify(s.unit[k])).map((k) => `${k}: ${firstDiff(s.unit[k], u[k], k)}`).join("; ")}`; });
    c.undoErrorCheck = await errorCheck(P.check.filter((e) => P.snapshot.some((s) => s.unit.name && e.endsWith("." + s.unit.name))));
    c.ok = !c.left.length && Object.values(c.expect).every((v) => v === true) && Object.values(c.errorCheck).every((v) => v === "CLEAN") && !c.undoDiffers.length;
  } catch (e) { c.error = e.message; c.ok = false; }
  ok &&= c.ok;
  log.cases.push(c);
  console.log(`${c.ok ? "PASS" : "FAIL"} ${name}${c.error ? ` - ${c.error}` : ""}`);
  if (!c.ok) console.log(JSON.stringify(c, null, 1).slice(0, 3000));
}

// fixtures live in two probe modules, ZZ_RA and ZZ_RB, made fresh for each case
const fresh = async () => { await module("ZZ_RA"); await module("ZZ_RB"); };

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

// refusals (no write): a Marketplace module, and System
const refusals = {};
const market = (await m.list("Projects$Module")).find((u) => u.fromAppStore)?.name;
await fresh();
for (const [k, o] of [[`delete ${market}`, { action: "delete", target: market }], ["delete System", { action: "delete", target: "System" }], ["rename module ZZ_RA", { action: "rename", target: "ZZ_RA", to: "ZZ_RC" }]]) {
  try { await makePlan(m, mprDir, o); refusals[k] = "NOT REFUSED"; } catch (e) { refusals[k] = /REFUSED/.test(e.message) ? "refused" : e.message; }
}
log.refusals = refusals;
ok &&= Object.values(refusals).every((v) => v === "refused");
console.log("refusals", JSON.stringify(refusals));

// tidy: the probe modules go
for (const n of ["ZZ_RA", "ZZ_RB", "ZZ_RC"]) { const x = (await m.list("Projects$Module")).find((u) => u.name === n); if (x) await m.remove(x.$ID); }
const dir = path.join(here, "..", "reviews", "spb-037-evidence");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, only.length ? `${app}-${only.join("_")}.json` : `${app}.json`), JSON.stringify(log, null, 1));
console.log(ok ? "ALL PASS" : "SOME FAILED");
process.exit(ok ? 0 : 1);
