// SPB-052 proof: the scheduled event commands themselves (jobs.mjs's runJobs, the code the command line runs), each
// step followed by `mx check`. Renames and deletes go through restructure.mjs's library with the command's own checks
// (makePlan + applyChecked + cliChecks), as the command line does. Throwaway or a proof copy only, never a real
// checkout; open it with open-app.ps1 first. Fixtures are ZZ052_* in --module and removed at the end.
//   node planning/tools/prove-event-commands.mjs <app key in apps.json> [--module <writable module>] [--evidence <dir>]
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runJobs } from "../../plugins/mendix-agentic/skills/autonomous/scripts/jobs.mjs";
import { applyChecked, cliChecks, makePlan } from "../../plugins/mendix-agentic/skills/autonomous/scripts/restructure.mjs";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const evidence = flag("evidence", "spb-052-evidence");
const MOD = flag("module", "MyFirstModule");
const [app] = argv;
if (!app) { console.error("usage: node prove-event-commands.mjs <app> [--module M]"); process.exit(2); }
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
// the same surface as model.mjs's model(), on this proof's own connection (no workspace or gate)
const m = {
  all: () => ms("GET", "/model/units"),
  list: (t) => ms("GET", `/model/units?documentType=${encodeURIComponent(t)}`),
  get: (id) => ms("GET", `/model/unit/by-id/${id}`),
  async byName(t, q) { const u = (await m.list(t)).find((x) => x.$QualifiedName === q); if (!u) throw new Error(`no ${t} named ${q}`); return m.get(u.$ID); },
  async ops(unitId, operations) { const contextId = crypto.randomUUID(); await ms("POST", "/model/operations", { contextId, operations }); await ms("PUT", `/model/unit/by-id/${unitId}`, { contextId }); return m.get(unitId); },
  remove: (id) => ms("DELETE", `/model/unit/by-id/${id}`),
  createAs: (unitJson, containerId) => ms("POST", "/model/units", { unitJson, containerId }),
  async moduleId(name) { const x = (await m.list("Projects$Module")).find((u) => u.name === name); if (!x) throw new Error(`no module ${name}`); return x.$ID; },
  async create(unitJson, moduleName) { return ms("POST", "/model/units", { unitJson: freshIds(unitJson), containerId: await m.moduleId(moduleName) }); },
};
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const mxExe = `C:/Program Files/Mendix/${version}/modeler/mx.exe`;
async function mx() {
  await wait(6);
  let text;
  try { text = execFileSync(mxExe, ["check", A.mpr], { encoding: "utf8", timeout: 300000 }); }
  catch (e) { if (e.code === "ENOENT" || e.signal) throw new Error(`mx check didn't run: ${e.code ?? e.signal}`); text = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  if (!/Checking app for errors/.test(text)) throw new Error(`mx check didn't check the app: ${text.slice(-300)}`);
  return { errors: text.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\[error\]/.test(l)), summary: (text.match(/The app contains: .*/) ?? ["?"])[0] };
}

const plans = [];
const restructure = async (action, target, { to, replaceWith }) => {
  const P = await makePlan(m, mprDir, { action, target, to, replaceWith });
  plans.push({ action, target, to, replaceWith, report: P.report });
  if (P.report.stops.length) return 1;
  await applyChecked(m, P, mprDir, () => {}, cliChecks({ workspace: mprDir, mx: mxExe, mpr: A.mpr }));
  plans.at(-1).outcome = P.outcome; plans.at(-1).why = P.why;
  return { "clean": 0, "rolled-back": 1, "kept-unconfirmed": 3, "undo-incomplete": 4 }[P.outcome];
};
const EV = "ScheduledEvents$ScheduledEvent";
const exists = async (t, q) => (await m.list(t)).some((u) => u.$QualifiedName === q);
const evState = async (q) => { const u = await m.byName(EV, q); const s = Object.fromEntries(Object.entries(u.schedule ?? {}).filter(([k]) => !k.startsWith("$") || k === "$Type")); return { microflow: u.microflow, timeZone: u.timeZone, enabled: u.enabled, excluded: u.excluded, onOverlap: u.onOverlap, startDateTime: u.startDateTime, documentation: u.documentation, schedule: s }; };

const log = [];
let ok = true;
// one command (or a restructure of a microflow), then its check: `want` reads the model and says whether it is right
async function step(label, run, want, { refuse } = {}) {
  const rec = { command: label, output: [] };
  try {
    rec.exit = await run((l) => rec.output.push(l));
    if (refuse) { rec.pass = false; rec.note = "expected a refusal"; }
  } catch (e) { rec.refused = e.message; if (!refuse) rec.pass = false; else rec.pass = refuse.test(e.message); }
  if (rec.pass !== false && !refuse) {
    rec.state = await want();
    rec.pass = rec.exit === 0 && rec.state.ok;
  }
  const c = await mx();
  rec.mx = c.summary; if (c.errors.length) { rec.mxErrors = c.errors; rec.pass = false; }
  ok &&= rec.pass;
  log.push(rec);
  console.log(`${rec.pass ? "PASS" : "FAIL"} ${rec.command}\n     ${rec.refused ? `refused: ${rec.refused.split("\n")[0]}` : rec.output.join(" | ")} | ${c.summary}${rec.state ? `\n     ${JSON.stringify(rec.state)}` : ""}${c.errors.length ? "\n     " + c.errors.join("\n     ") : ""}`);
}
const jobs = (args, want, o) => step(`jobs.mjs ${args.join(" ")}`, (log) => runJobs(m, args, { restructure, log }), want, o);

const base = await mx();
console.log(`${app} (${version}) baseline: ${base.summary}`);
if (base.errors.length) { console.error("the app has errors before the proof; stop"); process.exit(1); }
const fx = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "spb051-flows-11.12.6.json"), "utf8"));
await m.create({ ...fx.MF_SPB021_Target, name: "ZZ052_Target" }, MOD);
await m.create({ ...fx.MF_SPB021_Target, name: "ZZ052_Target2" }, MOD);
// a microflow with a String parameter: an event can't run it
const withParam = structuredClone(fx.MF_SPB021_Target); withParam.name = "ZZ052_WithParam";
withParam.objectCollection.objects.push({ $ID: crypto.randomUUID(), $Type: "Microflows$MicroflowParameterObject", variableType: { $ID: crypto.randomUUID(), $Type: "DataTypes$StringType" },
  relativeMiddlePoint: { x: 100, y: 200 }, size: { width: 30, height: 30 }, name: "Text", documentation: "", hasVariableNameBeenChanged: false, isRequired: true, defaultValue: "" });
await m.create(withParam, MOD);
const E = `${MOD}.ZZ052_E`, E2 = `${MOD}.ZZ052_E2`, T = `${MOD}.ZZ052_Target`, T2 = `${MOD}.ZZ052_Target2`, T3 = `${MOD}.ZZ052_Target3`;
const sched = (type, more = {}) => async () => { const s = await evState(E); return { ...s, ok: s.schedule.$Type === `ScheduledEvents$${type}` && Object.entries(more).every(([k, v]) => s.schedule[k] === v) }; };

await jobs(["event-new", E, T, "--daily", "04:00"], async () => { const s = await evState(E); return { ...s, ok: s.timeZone === "Server" && s.enabled === false && s.microflow === T && s.schedule.hourOfDay === 4 }; });
await jobs(["event-set", E, "--every-minutes", "15"], sched("MinuteSchedule", { multiplier: 15 }));
await jobs(["event-set", E, "--hourly", "2", "--at-minute", "30"], sched("HourSchedule", { multiplier: 2, minuteOffset: 30 }));
await jobs(["event-set", E, "--weekly", "mon,wed,fri", "--at", "06:15"], sched("WeekSchedule", { monday: true, tuesday: false, friday: true, hourOfDay: 6, minuteOfHour: 15 }));
await jobs(["event-set", E, "--monthly", "1", "--at", "02:00"], sched("MonthDateSchedule", { dayOfMonth: 1, hourOfDay: 2 }));
await jobs(["event-set", E, "--monthly", "last-friday", "--at", "23:00", "--every-months", "3", "--month-offset", "1"], sched("MonthWeekdaySchedule", { daySelector: "Last", weekday: "Friday", multiplier: 3, monthOffset: 1 }));
await jobs(["event-set", E, "--yearly", "12/31", "--at", "22:00"], sched("YearDateSchedule", { month: 12, dayOfMonth: 31, hourOfDay: 22 }));
await jobs(["event-set", E, "--yearly", "9/first-monday", "--at", "08:00"], sched("YearWeekdaySchedule", { month: 9, daySelector: "First", weekday: "Monday" }));
await jobs(["event-set", E, "--daily", "04:00", "--microflow", T2, "--time-zone", "utc", "--overlap", "delay", "--start", "2026-12-01T04:00:00Z", "--doc", "SPB-052 proof", "--enabled", "true"],
  async () => { const s = await evState(E); return { ...s, ok: s.microflow === T2 && s.timeZone === "UTC" && s.onOverlap === "DelayNext" && Date.parse(s.startDateTime) === Date.parse("2026-12-01T04:00:00Z") && s.documentation === "SPB-052 proof" && s.enabled === true }; });
await jobs(["event-set", E, "--excluded", "true"], async () => { const s = await evState(E); return { ...s, ok: s.excluded === true }; });
await jobs(["event-set", E, "--excluded", "false", "--time-zone", "server"], async () => { const s = await evState(E); return { ...s, ok: s.excluded === false && s.timeZone === "Server" }; });
// refusals: nothing is written
await jobs(["event-new", E2, `${MOD}.ZZ052_WithParam`, "--daily", "04:00"], null, { refuse: /can only run a microflow with no parameters/ });
await jobs(["event-set", E, "--microflow", `${MOD}.ZZ052_Missing`], null, { refuse: /no Microflows\$Microflow named/ });
await jobs(["event-set", E, "--daily", "25:00"], null, { refuse: /hour is a whole number from 0 to 23/ });
await jobs(["event-new", E, T, "--daily", "04:00"], null, { refuse: /already exists/ });
// rename and delete of the event, and of the microflow it runs (restructure.mjs)
await jobs(["rename", "event", E, "--to", "ZZ052_E2"], async () => ({ ok: (await exists(EV, E2)) && !(await exists(EV, E)) }));
await step(`restructure.mjs rename ${T2} --to ZZ052_Target3`, () => restructure("rename", T2, { to: "ZZ052_Target3" }), async () => { const s = await evState(E2); return { microflow: s.microflow, ok: s.microflow === T3 }; });
await step(`restructure.mjs delete ${T3}`, () => restructure("delete", T3, {}), async () => ({ deletedEvents: plans.at(-1).report.deletedEvents, ok: !(await exists(EV, E2)) && !(await exists("Microflows$Microflow", T3)) && plans.at(-1).report.deletedEvents.includes(E2) && plans.at(-1).outcome === "clean" }));
await jobs(["event-new", E, T, "--weekly", "sat", "--at", "01:00"], async () => ({ ok: await exists(EV, E) }));
// placing it in a folder: restructure.mjs move (folders made if missing), the event keeps its schedule and microflow
await step(`restructure.mjs move ${E} --to ${MOD}/ZZ052_Folder`, () => restructure("move", E, { to: `${MOD}/ZZ052_Folder` }),
  async () => { const s = await evState(E); return { ...s, ok: s.microflow === T && s.schedule.$Type === "ScheduledEvents$WeekSchedule" && s.schedule.saturday === true }; });
// the event was the only user of its microflow, so the microflow goes along (SPB-037's rule) and is listed
await jobs(["delete", "event", E], async () => ({ deletedAlong: plans.at(-1).report.deletedAlong, ok: !(await exists(EV, E)) && !(await exists("Microflows$Microflow", T)) && plans.at(-1).report.deletedAlong.includes(T) }));

for (const [t, n] of [[EV, E], [EV, E2], ["Microflows$Microflow", T], ["Microflows$Microflow", T2], ["Microflows$Microflow", T3], ["Microflows$Microflow", `${MOD}.ZZ052_WithParam`]]) if (await exists(t, n)) await m.remove((await m.byName(t, n)).$ID);
for (const f of (await m.list("Projects$Folder")).filter((x) => x.name === "ZZ052_Folder")) await m.remove(f.$ID);
const end = await mx();
console.log(`cleaned up: ${end.summary}`);
ok &&= !end.errors.length;

const out = path.join(here, "..", "reviews", evidence, `event-commands-${app}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ app, version, at: new Date().toISOString(), baseline: base.summary, steps: log, restructurePlans: plans, cleanedUp: end.summary, ok }, null, 1));
console.log(`${ok ? "ALL PASS" : "SOMETHING FAILED"}; evidence: ${out}`);
process.exit(ok ? 0 : 1);
