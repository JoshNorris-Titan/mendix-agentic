// SPB-052 spike: scheduled events through the model service, each step checked with `mx check`. Throwaway or a proof
// copy only, never a real checkout; open it with open-app.ps1 first (that starts the model service). Every fixture is
// named ZZ052_* in --module (default MyFirstModule) and removed at the end.
// The flow comes from fixtures/spb051-flows-11.12.6.json (the throwaway's SPB-021 target: start -> end).
//   node planning/tools/prove-events.mjs <app key in apps.json> [--module <writable module>] [--evidence <dir>]
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";

const argv = process.argv.slice(2);
const evAt = argv.indexOf("--evidence");
const evidence = evAt >= 0 ? argv.splice(evAt, 2)[1] : "spb-052-evidence";
const modAt = argv.indexOf("--module");
const MOD = modAt >= 0 ? argv.splice(modAt, 2)[1] : "MyFirstModule";
const [app] = argv;
if (!app) { console.error("usage: node prove-events.mjs <app>"); process.exit(2); }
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
const S = "ScheduledEvents$";
const EV = `${MOD}.ZZ052_Event`;
const view = (e) => ({ name: e.name, microflow: e.microflow, enabled: e.enabled, timeZone: e.timeZone, startDateTime: e.startDateTime, onOverlap: e.onOverlap, documentation: e.documentation, interval: e.interval, intervalType: e.intervalType, schedule: strip(e.schedule) });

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
async function setProps(props) {
  const e = await m.byName(`${S}ScheduledEvent`, EV);
  return view(await m.ops(e.$ID, Object.entries(props).map(([k, v]) => ({ type: "setProperty", unitId: e.$ID, targetId: e.$ID, propertyName: k, value: v }))));
}
async function setSchedule(sched) {
  const e = await m.byName(`${S}ScheduledEvent`, EV);
  const el = { $ID: id(), ...sched };
  return view(await m.ops(e.$ID, [{ type: "createElement", element: el }, { type: "setProperty", unitId: e.$ID, targetId: e.$ID, propertyName: "schedule", value: el.$ID }]));
}

const base = await mx();
console.log(`${app} (${version}) baseline: ${base.summary}`);
if (base.errors.length) { console.error("the app has errors before the spike; stop"); process.exit(1); }
const modId = await m.moduleId(MOD);

const fx = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "spb051-flows-11.12.6.json"), "utf8"));
await m.create({ ...fx.MF_SPB021_Target, name: "ZZ052_Target" }, modId);
await m.create({ ...fx.MF_SPB021_Target, name: "ZZ052_Target2" }, modId);

await step("event created: daily 04:00, Server time zone, disabled", async () => {
  await m.create({ $ID: id(), $Type: `${S}ScheduledEvent`, name: "ZZ052_Event", documentation: "", excluded: false,
    startDateTime: new Date().toISOString(), timeZone: "Server", schedule: { $ID: id(), $Type: `${S}DaySchedule`, hourOfDay: 4, minuteOfHour: 0 },
    onOverlap: "SkipNext", interval: 1, intervalType: "Day", microflow: `${MOD}.ZZ052_Target`, enabled: false }, modId);
  return view(await m.byName(`${S}ScheduledEvent`, EV));
});
const kinds = [
  ["every 15 minutes", { $Type: `${S}MinuteSchedule`, multiplier: 15 }],
  ["every 2 hours at :30", { $Type: `${S}HourSchedule`, multiplier: 2, minuteOffset: 30 }],
  ["weekdays 06:15", { $Type: `${S}WeekSchedule`, sunday: false, monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: false, hourOfDay: 6, minuteOfHour: 15 }],
  ["monthly on the 1st at 02:00", { $Type: `${S}MonthDateSchedule`, multiplier: 1, monthOffset: 0, dayOfMonth: 1, hourOfDay: 2, minuteOfHour: 0 }],
  ["every 3 months on the last Friday 23:00", { $Type: `${S}MonthWeekdaySchedule`, multiplier: 3, monthOffset: 1, daySelector: "Last", weekday: "Friday", hourOfDay: 23, minuteOfHour: 0 }],
  ["yearly 31 Dec 22:00", { $Type: `${S}YearDateSchedule`, month: 12, dayOfMonth: 31, hourOfDay: 22, minuteOfHour: 0 }],
  ["yearly first Monday of September 08:00", { $Type: `${S}YearWeekdaySchedule`, month: 9, daySelector: "First", weekday: "Monday", hourOfDay: 8, minuteOfHour: 0 }],
  ["back to daily 04:00", { $Type: `${S}DaySchedule`, hourOfDay: 4, minuteOfHour: 0 }],
];
for (const [label, sched] of kinds) await step(`schedule: ${label}`, () => setSchedule(sched));
await step("microflow changed", () => setProps({ microflow: `${MOD}.ZZ052_Target2` }));
await step("start time, UTC time zone, delay-next overlap, documentation", () => setProps({ startDateTime: "2026-12-01T00:00:00.000Z", timeZone: "UTC", onOverlap: "DelayNext", documentation: "SPB-052 spike" }));
await step("enabled", () => setProps({ enabled: true }));
await step("renamed and back", async () => { const a = await setProps({ name: "ZZ052_Event2" }); const e = (await m.list(`${S}ScheduledEvent`)).find((x) => x.$QualifiedName === `${MOD}.ZZ052_Event2`); const b = view(await m.ops(e.$ID, [{ type: "setProperty", unitId: e.$ID, targetId: e.$ID, propertyName: "name", value: "ZZ052_Event" }])); return { renamed: a.name, back: b.name }; });
// controls: mx check has to see these writes
const c1 = await step("CONTROL: event pointed at a missing microflow (mx check must report it)", () => setProps({ microflow: `${MOD}.ZZ052_Missing` }), { expectErrors: true });
if (!c1.mxErrors?.length) { failed = true; console.log("FAIL the control left mx check clean: it isn't seeing the writes"); }
await step("control undone", () => setProps({ microflow: `${MOD}.ZZ052_Target` }));
const c2 = await step("CONTROL: schedule taken off (the Legacy kind, CE0190 expected)", async () => { const e = await m.byName(`${S}ScheduledEvent`, EV); return view(await m.ops(e.$ID, [{ type: "setProperty", unitId: e.$ID, targetId: e.$ID, propertyName: "schedule", value: null }])); }, { expectErrors: true });
await step("schedule put back", () => setSchedule({ $Type: `${S}DaySchedule`, hourOfDay: 4, minuteOfHour: 0 }));
const c3 = await step("PROBE: an out-of-range time (hourOfDay 25)", () => setSchedule({ $Type: `${S}DaySchedule`, hourOfDay: 25, minuteOfHour: 0 }), { expectErrors: true });
await step("time put back", () => setSchedule({ $Type: `${S}DaySchedule`, hourOfDay: 4, minuteOfHour: 0 }));
await step("event excluded", () => setProps({ excluded: true }).then((v) => ({ ...v, excluded: true })));
await step("clean up: event and fixtures deleted", async () => {
  for (const [t, n] of [[`${S}ScheduledEvent`, EV], ["Microflows$Microflow", `${MOD}.ZZ052_Target`], ["Microflows$Microflow", `${MOD}.ZZ052_Target2`]]) await m.remove((await m.byName(t, n)).$ID);
  return "removed";
});

const out = path.join(here, "..", "reviews", evidence, `events-spike-${app}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ app, version, at: new Date().toISOString(), baseline: base.summary, controls: { missingMicroflow: c1.mxErrors ?? [], noSchedule: c2.mxErrors ?? [], hour25: c3.mxErrors ?? [] }, steps: log }, null, 1));
console.log(`evidence: ${out}`);
process.exit(failed ? 1 : 0);
