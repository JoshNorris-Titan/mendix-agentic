// SPB-056 proof: every mf-build.mjs step kind, and a non-Void return, sent over the MCP connection the way a session
// sends them (ped_create_document with the outline, then each ped_update_document in order), saved with save-app.ps1
// where writes don't save themselves, then `mx check` and mf-build's own --compare. Also SPB-099 live: mf-build refuses
// a queued call to a microflow that returns a value, before writing. Throwaway or a proof copy only; open it with
// open-app.ps1 first. Everything is ZZ056_* in --module (entities, association, queue, flows) and is removed at the end,
// except the entities and association, which stay until the copy's checkout is restored (git) after Studio Pro closes.
// When the app has no UnitTesting module, a stand-in one is made (ReportStep, AssertUsingExpression), 20 s apart from
// the next call, and removed at the end with its themesource/javasource/javascriptsource folders. A marker file
// (%LOCALAPPDATA%\mendix-agentic\zz056-standin-<app>.json, naming the module's id) tells a later run that a UnitTesting
// module it finds is a stand-in left behind, so that run removes it too.
// Clean-up runs in a finally (paced), so a failure part way leaves nothing of the proof's own behind but the entities;
// the evidence file is written then too. An apps.json entry that names a "workspace" is a real project checkout and is
// refused unless --allow-real-checkout.
//   node planning/tools/prove-mf-build-steps.mjs <app key in apps.json> [--module <writable module>] [--evidence <dir>] [--keep] [--allow-real-checkout]
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect, resultText } from "../../plugins/mendix-agentic/lib/mcp-rpc.mjs";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";
import { fact } from "../../plugins/mendix-agentic/lib/studio-pro-versions.mjs";
import { writesSaveThemselves } from "../../plugins/mendix-agentic/hooks/lib.mjs";
import { themesourceDir } from "../../plugins/mendix-agentic/skills/autonomous/scripts/restructure.mjs";
import { loadApps, planToken } from "./apps.mjs";

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const evidence = flag("evidence", "SPB-056-evidence");
const tag = flag("tag", ""); // the evidence file is mf-build-steps-<app>[-<tag>].json
// ZZ056_FAIL=throw: a forced error after the sends (the finally cleans up); =crash: exit there with no clean-up, leaving
// the flows, the queue and a stand-in UnitTesting module with its marker for the next run to find. Proof runs only.
const forced = process.env.ZZ056_FAIL;
const MOD = flag("module", "MyFirstModule");
const has = (n) => argv.includes(`--${n}`) && !!argv.splice(argv.indexOf(`--${n}`), 1);
const keep = has("keep");
const allowReal = has("allow-real-checkout");
const [app] = argv;
if (!app) { console.error("usage: node prove-mf-build-steps.mjs <app> [--module M] [--evidence dir] [--keep] [--allow-real-checkout]"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const MF_BUILD = path.join(here, "../../plugins/mendix-agentic/skills/studio-pro-authoring/scripts/mf-build.mjs");
const SAVE = path.join(here, "../../plugins/mendix-agentic/skills/autonomous/scripts/save-app.ps1");
const apps = loadApps();
const A = apps.apps[app];
if (!A) { console.error(`no app '${app}' in apps.json`); process.exit(2); }
// a real project's checkout (an entry naming its workspace, e.g. brookfield) is never a proof's target unless asked
if (A.workspace && !allowReal) { console.error(`REFUSED: '${app}' is a real project checkout (apps.json names its workspace). Prove on the throwaway or a proof copy, or pass --allow-real-checkout.`); process.exit(2); }
const version = A.version ?? apps.version;
const [port, token] = planToken(app);
const outDir = path.join(here, "..", "reviews", evidence);
fs.mkdirSync(outDir, { recursive: true });
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

async function ms(method, p, body) {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 400)}`);
  try { return JSON.parse(text); } catch { return text; }
}
const list = (t) => ms("GET", `/model/units?documentType=${encodeURIComponent(t)}`);
const find = async (t, q) => (await list(t)).find((u) => u.$QualifiedName === q);

async function mx() {
  await wait(6);
  let text;
  try { text = execFileSync(`C:/Program Files/Mendix/${version}/modeler/mx.exe`, ["check", A.mpr], { encoding: "utf8", timeout: 300000 }); }
  catch (e) { if (e.code === "ENOENT" || e.signal) throw new Error(`mx check didn't run: ${e.code ?? e.signal}`); text = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  if (!/Checking app for errors/.test(text)) throw new Error(`mx check didn't check the app: ${text.slice(-300)}`);
  return { errors: text.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\[error\]/.test(l)), summary: (text.match(/The app contains: .*/) ?? ["?"])[0] };
}
function save(rec) {
  if (writesSaveThemselves(version) === true) return;
  const s = execFileSync("powershell", ["-NoProfile", "-File", SAVE, "-Mpr", A.mpr], { encoding: "utf8" }).trim();
  (rec.saves ||= []).push(s);
  console.log(s);
}

const rec = { app, version, module: MOD, at: new Date().toISOString(), steps: [] };
const log = (what, detail) => { rec.steps.push({ what, ...detail }); console.log(`${detail.ok === false ? "FAIL" : "ok  "} ${what}${detail.note ? `: ${detail.note}` : ""}`); };
const M = MOD;
const MARKER = path.join(process.env.LOCALAPPDATA, "mendix-agentic", `zz056-standin-${app}.json`);
const readMarker = () => { try { return JSON.parse(fs.readFileSync(MARKER, "utf8")); } catch { return null; } };
let standIn = false;
// the folders a UnitTesting module brings; only those that weren't there before the stand-in are ever removed
const standInDirs = (mprDir) => [themesourceDir(mprDir, "UnitTesting"), path.resolve(mprDir, "javasource", "unittesting"), path.resolve(mprDir, "javascriptsource", "unittesting")];
const flows = [];
try {
rec.baseline = (await mx()).summary;
console.log(`${app} (${version}) baseline: ${rec.baseline}`);

const { rpc } = await connect(A.port);
// 11.12.x answers a refused create or update with isError false and the refusal in the text (SPB-055)
async function call(name, args) {
  const r = await rpc("tools/call", { name, arguments: args });
  const t = resultText(r);
  if (r.isError || /^ERROR:|failed \(\d+ of \d+\)|Validation errors/m.test(t)) throw new Error(`${name}: ${t.slice(0, 600)}`);
  return t;
}
// one property of a document, read by path (11.12.x refuses depth; a list's items come back one level deep)
const readPath = async (documentType, documentName, p) => JSON.parse(await call("ped_read_document", { documentType, documentName, paths: [p] })).results[0].result;

// ---- fixtures: entities, association, queue ------------------------------------------------------------------------
const dm = { documentType: "DomainModels$DomainModel", documentName: MOD };
const entityIndex = async (name) => ((await readPath(dm.documentType, MOD, "/entities")) || []).findIndex((e) => e.name === name);
async function addEntity(name, attrs) {
  if ((await entityIndex(name)) >= 0) return;
  await call("ped_update_document", { ...dm, operations: [{ path: "/entities", operation: { type: "add", value: { $Type: "DomainModels$Entity", name, attributes: attrs.map(([n, t]) => ({ name: n, type: t })) } } }] });
}
await addEntity("ZZ056_Item", [["Name", "String"], ["Qty", "Integer"]]);
await addEntity("ZZ056_Tag", [["Label", "String"]]);
const assocs = (await readPath(dm.documentType, MOD, "/associations")) || [];
if (!assocs.some((a) => a.name === "ZZ056_Tag_Item")) {
  await call("ped_update_document", { ...dm, operations: [{ path: "/associations", operation: { type: "add", value: { $Type: "DomainModels$Association", name: "ZZ056_Tag_Item", parentEntity: `$id(/entities/${await entityIndex("ZZ056_Tag")})`, childEntity: `$id(/entities/${await entityIndex("ZZ056_Item")})` } } }] });
}
log("fixture entities ZZ056_Item, ZZ056_Tag and association ZZ056_Tag_Item", { ok: true });
const modId = (await list("Projects$Module")).find((u) => u.name === MOD).$ID;
if (!(await find("Queues$Queue", `${MOD}.ZZ056_Q`))) await ms("POST", "/model/units", { unitJson: freshIds({ $ID: "q", $Type: "Queues$Queue", name: "ZZ056_Q", documentation: "", excluded: false, config: { $ID: "qc", $Type: "Queues$BasicQueueConfig", parallelismExpression: "1", clusterWide: false } }), containerId: modId });
log("fixture queue ZZ056_Q (model service)", { ok: true });

// a UnitTesting module for report and assert: the app's own, a stand-in an earlier run left (the marker names its id),
// or a stand-in made here
const unitTesting = (await list("Projects$Module")).find((u) => u.name === "UnitTesting");
if (unitTesting && readMarker()?.moduleId === unitTesting.$ID) {
  standIn = true;
  log("stand-in module UnitTesting left by an earlier run (marker), reused and removed at the end", { ok: true });
} else if (!unitTesting) {
  const mprDir = path.dirname(A.mpr);
  const before = standInDirs(mprDir).filter((d) => !fs.existsSync(d));
  const project = (await list("Projects$Project"))[0]?.$ID;
  const id = crypto.randomUUID();
  await ms("POST", "/model/units", { unitJson: { $ID: id, $Type: "Projects$Module", name: "UnitTesting" }, containerId: project });
  const made = (await list("Projects$Module")).find((u) => u.name === "UnitTesting");
  fs.mkdirSync(path.dirname(MARKER), { recursive: true });
  fs.writeFileSync(MARKER, JSON.stringify({ moduleId: made?.$ID ?? id, app, mpr: A.mpr, at: new Date().toISOString(), folders: before.map((d) => path.relative(mprDir, d)) }));
  standIn = true;
  await wait(20); // module creates are paced (SPB-098)
  log("stand-in module UnitTesting (the app has none)", { ok: true });
}

// ---- build and send with mf-build -----------------------------------------------------------------------------------
function mfBuild(spec, extra = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spb056-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
  const r = spawnSync(process.execPath, [MF_BUILD, "--spec", path.join(dir, "spec.json"), "--version", version, "--mcp-port", String(A.port), ...extra, ...(extra.includes("--compare") ? [] : ["--out", path.join(dir, "out")])], { encoding: "utf8" });
  return { status: r.status, stdout: r.stdout.trim(), stderr: r.stderr.trim(), dir: path.join(dir, "out") };
}
async function send(spec, kinds) {
  const name = `${spec.module}.${spec.name}`;
  const existing = await find("Microflows$Microflow", name);
  if (existing) await ms("DELETE", `/model/unit/by-id/${existing.$ID}`);
  const b = mfBuild(spec);
  if (b.status !== 0) { log(`build ${name}`, { ok: false, note: b.stdout }); return false; }
  const outline = JSON.parse(fs.readFileSync(path.join(b.dir, "outline.json"), "utf8"));
  const ops = JSON.parse(fs.readFileSync(path.join(b.dir, "ops.json"), "utf8"));
  fs.writeFileSync(path.join(outDir, `${spec.name}-${app}.payloads.json`), JSON.stringify({ spec, outline, ops }, null, 1));
  const replies = [];
  try {
    replies.push((await call("ped_create_document", outline)).slice(0, 300));
    for (const o of ops) replies.push((await call("ped_update_document", o)).slice(0, 300));
  } catch (e) { log(`send ${name} (${kinds})`, { ok: false, note: e.message, replies }); return false; }
  log(`send ${name} (${kinds})`, { ok: true, note: `create + ${ops.length} update call(s)`, replies });
  return true;
}

const Item = `${M}.ZZ056_Item`, Tag = `${M}.ZZ056_Tag`;
if (standIn) {
  flows.push({ spec: { name: "ReportStep", module: "UnitTesting", params: [{ name: "Message", type: "String" }], steps: [{ kind: "log", node: "'UnitTesting'", text: "{1}", args: ["$Message"] }] }, kinds: "stand-in: String parameter, log" });
  flows.push({ spec: { name: "AssertUsingExpression", module: "UnitTesting", params: [{ name: "Name", type: "String" }, { name: "Expression", type: "Boolean" }, { name: "FailureMessage", type: "String" }, { name: "StopOnFailure", type: "Boolean" }], steps: [{ kind: "log", node: "'UnitTesting'", text: "{1}", args: ["$Name"] }] }, kinds: "stand-in: four parameters, log" });
}
flows.push({ spec: { name: "ZZ056_Void", module: M, documentation: "SPB-056: queued target, returns Nothing", steps: [{ kind: "log", node: "'ZZ056'", text: "queued" }] }, kinds: "Void return, log with no arguments, documentation" });
flows.push({ spec: { name: "ZZ056_Helper", module: M, params: [{ name: "Value", type: "Integer" }], returnType: "Integer", steps: [{ kind: "end", value: "$Value + 1" }] }, kinds: "Integer parameter, Integer return, end with a value" });
const all = {
  name: "ZZ056_All", module: M, documentation: "SPB-056: every step kind. \"double\" and 'single' quotes.",
  params: [{ name: "Start", type: "Integer" }, { name: "Seed", type: "Object", entity: Item }],
  returnType: "Boolean", returnValue: "$Counter > 1", roles: [],
  steps: [
    { kind: "var", name: "Counter", type: "Integer", value: "$Start" },
    { kind: "var", name: "Label", type: "String", value: "'zz'" },
    { kind: "create", entity: Item, out: "NewItem", commit: "No", items: { Name: "$Label", Qty: "$Counter" } },
    { kind: "change", variable: "NewItem", entity: Item, items: { Qty: "$Counter + 2" }, refresh: true },
    { kind: "commit", variable: "NewItem" },
    { kind: "commit", variable: "Seed", events: false },
    { kind: "create", entity: Tag, out: "NewTag", items: { Label: "'t'" } },
    { kind: "retrieve", entity: Item, xpath: "[Qty > 0]", out: "Items", range: { offset: 0, limit: 10 }, sort: [{ attribute: "Name" }, { attribute: "Qty", order: "Descending" }] },
    { kind: "retrieve", entity: Item, out: "FirstItem", first: true },
    { kind: "retrieve", from: "NewTag", association: `${M}.ZZ056_Tag_Item`, out: "TagItem" },
    { kind: "count", list: "Items", out: "ItemCount" },
    { kind: "log", level: "Warning", node: "'ZZ056'", text: "{1} items, counter {2}", args: ["toString($ItemCount)", "toString($Counter)"] },
    { kind: "call", microflow: `${M}.ZZ056_Helper`, args: { Value: "$ItemCount" }, out: "Plus" },
    { kind: "set", variable: "Counter", value: "$Plus" },
    { kind: "call", microflow: `${M}.ZZ056_Void`, queue: `${M}.ZZ056_Q`, retry: { kind: "fixed", retries: 2, interval: 5, unit: "minutes" } },
    { kind: "report", message: "Counter is set" },
    { kind: "assert", name: "Counter positive", expression: "$Counter > 0", failure: "'Counter was not positive'" },
    { kind: "split", expression: "$Counter > 100", caption: "Too big?", then: [{ kind: "end", value: "false" }], else: [] },
    { kind: "split", expression: "$Counter > 0", caption: "Positive?", then: [{ kind: "delete", variable: "NewItem" }], else: [{ kind: "set", variable: "Counter", value: "0" }] },
  ],
};
// 11.12.2's connection can't set a retrieve's range, so mf-build refuses one there (SPB-134): prove the refusal, then
// send the flow without the range
const noRange = fact(version, "retrieveRange") === false;
if (noRange) {
  const r = mfBuild(all);
  const ok = r.status === 2 && /CAN'T BUILD on [\d.]+: the retrieve into \$Items has a range/.test(r.stdout) && !fs.existsSync(r.dir);
  rec.rangeRefused = { status: r.status, stdout: r.stdout };
  log("SPB-134: on 11.12.2 mf-build refuses ZZ056_All's ranged retrieve, nothing written", { ok, note: r.stdout.split("\n")[0] });
  delete all.steps.find((s) => s.range).range;
}
flows.push({ spec: all, kinds: `every step kind: var, create, change (refresh), commit (with and without events), retrieve (xpath, ${noRange ? "no range there" : "range"}, two sorts; first; by association), count, log (level, two arguments), call with out, set, queued call (fixed retry), report, assert, split ending in an end, split merging, delete; Integer and Object parameters; Boolean return` });

const sent = {};
for (const f of flows) sent[f.spec.name] = await send(f.spec, f.kinds);
save(rec);
if (forced === "throw") throw new Error("ZZ056_FAIL=throw: a forced failure after the sends");
if (forced === "crash") {
  rec.crashed = "ZZ056_FAIL=crash: exit after the sends, no clean-up";
  fs.writeFileSync(path.join(outDir, `mf-build-steps-${app}${tag ? `-${tag}` : ""}.json`), JSON.stringify(rec, null, 1));
  console.log(rec.crashed);
  process.exit(3);
}

// ---- SPB-099 live: a queued call to a value-returning microflow is refused before anything is written -------------
{
  const bad = { name: "ZZ056_Bad", module: M, steps: [{ kind: "call", microflow: `${M}.ZZ056_Helper`, args: { Value: "1" }, queue: `${M}.ZZ056_Q` }] };
  const r = mfBuild(bad);
  const wrote = fs.existsSync(r.dir);
  const ok = r.status === 2 && /REFUSED .*ZZ056_Helper returns an? Integer.*CE7033/.test(r.stdout) && !wrote;
  rec.spb099 = { refused: { status: r.status, stdout: r.stdout, wrote } };
  log("SPB-099: mf-build refuses a queued call to ZZ056_Helper (Integer), nothing written", { ok, note: r.stdout.split("\n")[0] });
  const good = mfBuild({ name: "ZZ056_Good", module: M, steps: [{ kind: "call", microflow: `${M}.ZZ056_Void`, queue: `${M}.ZZ056_Q` }] });
  rec.spb099.accepted = { status: good.status, wrote: fs.existsSync(good.dir) };
  log("SPB-099: mf-build accepts a queued call to ZZ056_Void (Nothing), payloads written", { ok: good.status === 0 && fs.existsSync(good.dir), note: good.stdout.split("\n")[0] });
}

// ---- mx check, and mf-build --compare on every flow ------------------------------------------------------------------
const after = await mx();
rec.mx = after.summary; rec.mxErrors = after.errors;
log("mx check after every flow", { ok: !after.errors.length, note: `${after.summary}${after.errors.length ? `\n  ${after.errors.join("\n  ")}` : ""}` });
for (const f of flows) {
  if (!sent[f.spec.name]) continue;
  const c = mfBuild(f.spec, ["--compare"]);
  log(`compare ${f.spec.module}.${f.spec.name}`, { ok: c.status === 0, note: c.stdout.split("\n").filter((l) => /^(READ|DIFFERENT|RESULT)/.test(l)).join(" | ") });
}

} catch (e) {
  log("the proof stopped", { ok: false, note: e.stack ?? e.message });
} finally {
  // ---- clean up, whatever happened (paced: 20 s either side of the module delete) --------------------------------
  if (!keep) {
    const done = [], failed = [];
    const attempt = async (what, fn) => { try { if (await fn()) done.push(what); } catch (e) { failed.push(`${what}: ${e.message}`); } };
    const del = async (t, q) => { const u = await find(t, q); if (!u) return false; await ms("DELETE", `/model/unit/by-id/${u.$ID}`); return true; };
    const names = [`${M}.ZZ056_All`, `${M}.ZZ056_Helper`, `${M}.ZZ056_Void`, ...(standIn ? ["UnitTesting.AssertUsingExpression", "UnitTesting.ReportStep"] : [])];
    for (const n of names) await attempt(n, () => del("Microflows$Microflow", n));
    await attempt(`${M}.ZZ056_Q`, () => del("Queues$Queue", `${M}.ZZ056_Q`));
    if (standIn) {
      await wait(20);
      const marker = readMarker();
      await attempt("stand-in module UnitTesting", async () => {
        const u = (await list("Projects$Module")).find((x) => x.name === "UnitTesting" && x.$ID === marker?.moduleId);
        if (!u) throw new Error(`no UnitTesting module with the marker's id ${marker?.moduleId ?? "(no marker)"}; the marker is kept`);
        await ms("DELETE", `/model/unit/by-id/${u.$ID}`);
        return true;
      });
      await wait(20);
      const moduleGone = !failed.some((x) => x.startsWith("stand-in module"));
      // Studio Pro leaves the deleted module's folders behind (SPB-098): remove the ones the stand-in brought, and only
      // once the module is gone
      const mprDir = path.dirname(A.mpr);
      if (moduleGone) for (const rel of marker?.folders ?? []) {
        const dir = path.resolve(mprDir, rel);
        await attempt(rel, () => { if (!fs.existsSync(dir)) return false; fs.rmSync(dir, { recursive: true, force: true }); return true; });
      }
      if (moduleGone) fs.rmSync(MARKER, { force: true });
    }
    rec.cleanedUp = { removed: done, failed, kept: "the entities ZZ056_Item, ZZ056_Tag and their association stay until the checkout is restored" };
    if (failed.length) log("clean-up", { ok: false, note: failed.join("; ") });
    try { const m = await mx(); rec.afterCleanup = m.summary; if (m.errors.length) log("mx check after clean-up", { ok: false, note: m.errors.join("; ") }); }
    catch (e) { log("mx check after clean-up", { ok: false, note: e.message }); }
    rec.standInMarkerLeft = fs.existsSync(MARKER);
  }
  rec.ok = rec.steps.every((s) => s.ok !== false);
  const out = path.join(outDir, `mf-build-steps-${app}${tag ? `-${tag}` : ""}.json`);
  fs.writeFileSync(out, JSON.stringify(rec, null, 1));
  console.log(`${rec.ok ? "ALL PASS" : "FAILURES"}; evidence: ${out}`);
}
process.exit(rec.ok ? 0 : 1);
