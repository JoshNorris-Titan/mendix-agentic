// SPB-051 spike: task queues through the model service, each step checked with `mx check`. Throwaway or a proof copy
// only, never a real checkout; open it with open-app.ps1 first (that starts the model service). Every fixture is named
// ZZ051_* in --module (default MyFirstModule) and removed at the end.
// The flows come from fixtures/spb051-flows-11.12.6.json (the throwaway's SPB-021 pair: start -> call -> end), so any
// app with a writable module works.
//   node planning/tools/prove-queues.mjs <app key in apps.json> [--module <writable module>] [--evidence <dir>]
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";

const argv = process.argv.slice(2);
const evAt = argv.indexOf("--evidence");
const evidence = evAt >= 0 ? argv.splice(evAt, 2)[1] : "spb-051-evidence";
const modAt = argv.indexOf("--module");
const MOD = modAt >= 0 ? argv.splice(modAt, 2)[1] : "MyFirstModule";
const [app] = argv;
if (!app) { console.error("usage: node prove-queues.mjs <app>"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const apps = JSON.parse(fs.readFileSync(path.join(here, "apps.json"), "utf8"));
const A = apps.apps[app];
const version = A.version ?? apps.version;
const [port, token] = fs.readFileSync(path.join(process.env.LOCALAPPDATA, "spb-box", `${app}.model-token`), "utf8").trim().split(" ");
async function ms(method, p, body) {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 400)}`);
  try { return JSON.parse(text); } catch { return text; }
}
const m = {
  list: (t) => ms("GET", `/model/units?documentType=${encodeURIComponent(t)}`),
  get: (id) => ms("GET", `/model/unit/by-id/${id}`),
  async byName(t, q) { const u = (await m.list(t)).find((x) => x.$QualifiedName === q); if (!u) throw new Error(`no ${t} ${q}`); return m.get(u.$ID); },
  async ops(unitId, operations) { const contextId = crypto.randomUUID(); await ms("POST", "/model/operations", { contextId, operations }); await ms("PUT", `/model/unit/by-id/${unitId}`, { contextId }); return m.get(unitId); },
  remove: (id) => ms("DELETE", `/model/unit/by-id/${id}`),
  create: (unitJson, containerId) => ms("POST", "/model/units", { unitJson: freshIds(unitJson), containerId }),
  async moduleId(name) { const x = (await m.list("Projects$Module")).find((u) => u.name === name); return x.$ID; },
};
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const id = () => crypto.randomUUID();
const mxExe = `C:/Program Files/Mendix/${version}/modeler/mx.exe`;
async function mx() {
  await wait(6);
  let text;
  try { text = execFileSync(mxExe, ["check", A.mpr], { encoding: "utf8", timeout: 300000 }); }
  catch (e) { if (e.code === "ENOENT" || e.signal) throw new Error(`mx check didn't run: ${e.code ?? e.signal}`); text = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  if (!/Checking app for errors/.test(text)) throw new Error(`mx check didn't check the app: ${text.slice(-300)}`);
  return { errors: text.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\[error\]/.test(l)), summary: (text.match(/The app contains: .*/) ?? ["?"])[0] };
}
const strip = (v) => Array.isArray(v) ? v.map(strip) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith("$") || k === "$Type").map(([k, x]) => [k, strip(x)])) : v;
const callIn = (mf) => mf.objectCollection.objects.find((o) => o.action?.$Type === "Microflows$MicroflowCallAction").action.microflowCall;

const log = [];
let failed = false;
async function step(name, fn, { expectErrors = false } = {}) {
  const rec = { step: name };
  try { rec.result = await fn(); } catch (e) { rec.error = e.message; failed = true; }
  const c = await mx();
  rec.mx = c.summary; if (c.errors.length) rec.mxErrors = c.errors;
  if (!rec.error && !expectErrors && c.errors.length) failed = true;
  console.log(`${rec.error ? "FAIL" : c.errors.length ? "MX  " : "ok  "} ${name} — ${rec.error ?? JSON.stringify(rec.result)} | ${c.summary}${c.errors.length ? "\n      " + c.errors.join("\n      ") : ""}`);
  log.push(rec);
  return rec;
}

const base = await mx();
console.log(`${app} (${version}) baseline: ${base.summary}`);
if (base.errors.length) { console.error("the app has errors before the spike; stop"); process.exit(1); }
const modId = await m.moduleId(MOD);
const Q = `${MOD}.ZZ051_Queue`;

// fixtures: a target and a caller copied from the SPB-021 pair (start -> call -> end)
const fx = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "spb051-flows-11.12.6.json"), "utf8"));
const tgt0 = fx.MF_SPB021_Target, cal0 = fx.MF_SPB021_Caller;
await m.create({ ...tgt0, name: "ZZ051_Target" }, modId);
const cal1 = structuredClone(cal0); cal1.name = "ZZ051_Caller"; callIn(cal1).microflow = `${MOD}.ZZ051_Target`;
await m.create(cal1, modId);

await step("queue created (parallelism 1)", async () => {
  await m.create({ $ID: id(), $Type: "Queues$Queue", name: "ZZ051_Queue", documentation: "", excluded: false,
    config: { $ID: id(), $Type: "Queues$BasicQueueConfig", parallelismExpression: "1", clusterWide: false } }, modId);
  return strip((await m.byName("Queues$Queue", Q)).config);
});
await step("queue edited: parallelism 3, cluster-wide, documentation", async () => {
  const q = await m.byName("Queues$Queue", Q);
  const after = await m.ops(q.$ID, [
    { type: "setProperty", unitId: q.$ID, targetId: q.config.$ID, propertyName: "parallelismExpression", value: "3" },
    { type: "setProperty", unitId: q.$ID, targetId: q.config.$ID, propertyName: "clusterWide", value: true },
    { type: "setProperty", unitId: q.$ID, targetId: q.$ID, propertyName: "documentation", value: "SPB-051 spike" }]);
  return { config: strip(after.config), documentation: after.documentation };
});
await step("caller's call put on the queue with a fixed retry", async () => {
  const c = await m.byName("Microflows$Microflow", `${MOD}.ZZ051_Caller`);
  const call = callIn(c);
  const qs = { $ID: id(), $Type: "Queues$QueueSettings", queue: Q, retry: { $ID: id(), $Type: "Queues$QueueFixedRetry", retries: 5, interval: 30, intervalType: "Seconds" } };
  const after = await m.ops(c.$ID, [{ type: "createElement", element: qs }, { type: "setProperty", unitId: c.$ID, targetId: call.$ID, propertyName: "queueSettings", value: qs.$ID }]);
  return strip(callIn(after).queueSettings);
});
await step("retry switched to exponential", async () => {
  const c = await m.byName("Microflows$Microflow", `${MOD}.ZZ051_Caller`);
  const qs = callIn(c).queueSettings;
  const r = { $ID: id(), $Type: "Queues$QueueExponentialRetry", retries: 4, initialInterval: 2, maximumInterval: 3600, intervalType: "Seconds" };
  const after = await m.ops(c.$ID, [{ type: "createElement", element: r }, { type: "setProperty", unitId: c.$ID, targetId: qs.$ID, propertyName: "retry", value: r.$ID }]);
  return strip(callIn(after).queueSettings);
});
await step("retry taken off (queue kept)", async () => {
  const c = await m.byName("Microflows$Microflow", `${MOD}.ZZ051_Caller`);
  const qs = callIn(c).queueSettings;
  const after = await m.ops(c.$ID, [{ type: "setProperty", unitId: c.$ID, targetId: qs.$ID, propertyName: "retry", value: null }]);
  return strip(callIn(after).queueSettings);
});
await step("queue setting taken off the call (setProperty null)", async () => {
  const c = await m.byName("Microflows$Microflow", `${MOD}.ZZ051_Caller`);
  const call = callIn(c);
  const after = await m.ops(c.$ID, [{ type: "setProperty", unitId: c.$ID, targetId: call.$ID, propertyName: "queueSettings", value: null }]);
  return { queueSettings: callIn(after).queueSettings };
});
// negative control: mx check must see these writes, so a call pointed at a queue that doesn't exist has to fail it
const control = await step("CONTROL: call pointed at a missing queue (mx check must report it)", async () => {
  const c = await m.byName("Microflows$Microflow", `${MOD}.ZZ051_Caller`);
  const qs = { $ID: id(), $Type: "Queues$QueueSettings", queue: `${MOD}.ZZ051_Missing`, retry: null };
  const after = await m.ops(c.$ID, [{ type: "createElement", element: qs }, { type: "setProperty", unitId: c.$ID, targetId: callIn(c).$ID, propertyName: "queueSettings", value: qs.$ID }]);
  return strip(callIn(after).queueSettings);
}, { expectErrors: true });
if (!control.mxErrors?.length) { failed = true; console.log("FAIL the control left mx check clean: it isn't seeing the writes"); }
await step("control undone", async () => {
  const c = await m.byName("Microflows$Microflow", `${MOD}.ZZ051_Caller`);
  const after = await m.ops(c.$ID, [{ type: "setProperty", unitId: c.$ID, targetId: callIn(c).$ID, propertyName: "queueSettings", value: null }]);
  return { queueSettings: callIn(after).queueSettings };
});
await step("queue renamed while unused", async () => {
  const q = await m.byName("Queues$Queue", Q);
  const after = await m.ops(q.$ID, [{ type: "setProperty", unitId: q.$ID, targetId: q.$ID, propertyName: "name", value: "ZZ051_Queue2" }]);
  const back = await m.ops(q.$ID, [{ type: "setProperty", unitId: q.$ID, targetId: q.$ID, propertyName: "name", value: "ZZ051_Queue" }]);
  return { renamed: after.name, back: back.name };
});
await step("queue excluded", async () => {
  const q = await m.byName("Queues$Queue", Q);
  const after = await m.ops(q.$ID, [{ type: "setProperty", unitId: q.$ID, targetId: q.$ID, propertyName: "excluded", value: true }]);
  return { excluded: after.excluded };
});
await step("clean up: fixtures and queue deleted", async () => {
  for (const [t, n] of [["Microflows$Microflow", `${MOD}.ZZ051_Caller`], ["Microflows$Microflow", `${MOD}.ZZ051_Target`], ["Queues$Queue", Q]]) await m.remove((await m.byName(t, n)).$ID);
  return "removed";
});

const out = path.join(here, "..", "reviews", evidence, `queues-spike-${app}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ app, version, at: new Date().toISOString(), baseline: base.summary, steps: log }, null, 1));
console.log(`evidence: ${out}`);
process.exit(failed ? 1 : 0);
