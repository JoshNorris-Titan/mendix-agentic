// SPB-054 proof: the starter's own scheduled-event steps, exactly as scaffold-core-module and add-email now run them:
// jobs.mjs event-new for ChangeLog_Prune (daily 04:00, Server) and SendQueuedEmails (every 2 minutes), each moved into
// "<Module>/997. Scheduled Events" with restructure.mjs move, `mx check` after every step. Uses jobs.mjs's runJobs and
// restructure.mjs's makePlan + applyChecked + cliChecks, the code the command lines run. Throwaway or a proof copy only,
// never a real checkout; open it with the model service first (open-app.ps1). The two _Guarded microflows are stand-ins
// (start -> end) made here; everything this makes is removed at the end, the folder too if this made it.
//   node planning/tools/prove-starter-events.mjs <app key in apps.json> [--module <writable module>] [--evidence <dir>]
//        [--mpr <path to the .mpr>]   (--mpr overrides apps.json's path, for a machine where the checkout sits elsewhere)
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runJobs } from "../../plugins/mendix-agentic/skills/autonomous/scripts/jobs.mjs";
import { applyChecked, cliChecks, makePlan } from "../../plugins/mendix-agentic/skills/autonomous/scripts/restructure.mjs";
import { index } from "../../plugins/mendix-agentic/skills/autonomous/scripts/restructure-core.mjs";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";
import { containers } from "../../plugins/mendix-agentic/skills/studio-pro-authoring/scripts/lib/bson.mjs";

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const evidence = flag("evidence", "spb-054-evidence");
const MOD = flag("module", "MyFirstModule");
const mprFlag = flag("mpr");
const [app] = argv;
if (!app) { console.error("usage: node prove-starter-events.mjs <app> [--module M] [--mpr <.mpr>]"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const apps = JSON.parse(fs.readFileSync(path.join(here, "apps.json"), "utf8"));
const A = { ...apps.apps[app] };
if (mprFlag) A.mpr = mprFlag;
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
const EV = "ScheduledEvents$ScheduledEvent", MF = "Microflows$Microflow", FOLDER = "997. Scheduled Events";
const exists = async (t, q) => (await m.list(t)).some((u) => u.$QualifiedName === q);
// where a unit sits: the model service doesn't give containers, so read them from the .mpr on disk (as restructure does)
const ixNow = async () => { await wait(4); return index(await m.all(), (await containers(mprDir)) ?? new Map()); };
const folderOf = async (t, q) => { const ix = await ixNow(); const u = ix.byName.get(q); const p = u ? ix.pathOf(u.$ID) : ""; return p.split("/").slice(1).join("/") || null; };
const ourFolders = async () => { const ix = await ixNow(); return ix.folders.filter((f) => f.name === FOLDER && ix.pathOf(f.$ID) === MOD); };
const evState = async (q) => { const u = await m.byName(EV, q); const s = Object.fromEntries(Object.entries(u.schedule ?? {}).filter(([k]) => !k.startsWith("$") || k === "$Type")); return { microflow: u.microflow, timeZone: u.timeZone, enabled: u.enabled, onOverlap: u.onOverlap, documentation: u.documentation, schedule: s, folder: await folderOf(EV, q) }; };

const log = [];
let ok = true;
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
const jobs = (args, want, o) => step(`jobs.mjs ${args.join(" ")}`, (l) => runJobs(m, args, { restructure, log: l }), want, o);

const PRUNE = `${MOD}.ChangeLog_Prune`, SEND = `${MOD}.SendQueuedEmails`;
const PRUNE_MF = `${MOD}.SCE_ChangeLog_Prune_Guarded`, SEND_MF = `${MOD}.SCE_SendQueuedEmails_Guarded`;
for (const [t, q] of [[EV, PRUNE], [EV, SEND], [MF, PRUNE_MF], [MF, SEND_MF]]) if (await exists(t, q)) { console.error(`${q} already exists in the app; pick another --module`); process.exit(1); }
const hadFolder = (await ourFolders()).length > 0;

const base = await mx();
console.log(`${app} (${version}) baseline: ${base.summary}`);
if (base.errors.length) { console.error("the app has errors before the proof; stop"); process.exit(1); }
const fx = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "spb051-flows-11.12.6.json"), "utf8"));
await m.create({ ...fx.MF_SPB021_Target, name: "SCE_ChangeLog_Prune_Guarded" }, MOD);
await m.create({ ...fx.MF_SPB021_Target, name: "SCE_SendQueuedEmails_Guarded" }, MOD);
const to = `${MOD}/${FOLDER}`;

// the wrappers sit in 997 (scaffold-model-structure makes the folder; a move makes it here when it's missing)
await step(`restructure.mjs move ${PRUNE_MF} --to "${to}"`, () => restructure("move", PRUNE_MF, { to }), async () => { const f = await folderOf(MF, PRUNE_MF); return { folder: f, ok: f === FOLDER }; });
await step(`restructure.mjs move ${SEND_MF} --to "${to}"`, () => restructure("move", SEND_MF, { to }), async () => { const f = await folderOf(MF, SEND_MF); return { folder: f, ok: f === FOLDER }; });
// scaffold-core-module step 6: ChangeLog_Prune, daily 04:00 on the app's scheduled-event time zone, disabled
await jobs(["event-new", PRUNE, PRUNE_MF, "--daily", "04:00", "--doc", "Prunes Core.ChangeLog past CONST_ChangeLogRetentionDays."],
  async () => { const s = await evState(PRUNE); return { ...s, ok: s.timeZone === "Server" && s.enabled === false && s.microflow === PRUNE_MF && s.schedule.$Type === "ScheduledEvents$DaySchedule" && s.schedule.hourOfDay === 4 && s.schedule.minuteOfHour === 0 }; });
await step(`restructure.mjs move ${PRUNE} --to "${to}"`, () => restructure("move", PRUNE, { to }),
  async () => { const s = await evState(PRUNE); return { ...s, ok: s.folder === FOLDER && s.microflow === PRUNE_MF && s.schedule.hourOfDay === 4 && s.enabled === false }; });
// add-email: SendQueuedEmails, every 2 minutes, disabled
await jobs(["event-new", SEND, SEND_MF, "--every-minutes", "2", "--doc", "Sends queued email (Email Connector)."],
  async () => { const s = await evState(SEND); return { ...s, ok: s.timeZone === "Server" && s.enabled === false && s.microflow === SEND_MF && s.schedule.$Type === "ScheduledEvents$MinuteSchedule" && s.schedule.multiplier === 2 }; });
await step(`restructure.mjs move ${SEND} --to "${to}"`, () => restructure("move", SEND, { to }),
  async () => { const s = await evState(SEND); return { ...s, ok: s.folder === FOLDER && s.microflow === SEND_MF && s.schedule.multiplier === 2 && s.enabled === false }; });
// a second run of the setup finds before it creates: event-new refuses a name that's there
await jobs(["event-new", PRUNE, PRUNE_MF, "--daily", "04:00"], null, { refuse: /already exists/ });
// the old Sitting B2 said "enabled": event-new refuses it (a new event starts disabled)
await jobs(["event-new", `${MOD}.ZZ054_Enabled`, PRUNE_MF, "--daily", "04:00", "--enabled", "true"], null, { refuse: /starts disabled/ });
// the read the starter's check uses
await jobs(["show", "event", PRUNE], async () => ({ ok: true }));

for (const [t, n] of [[EV, PRUNE], [EV, SEND], [MF, PRUNE_MF], [MF, SEND_MF]]) if (await exists(t, n)) await m.remove((await m.byName(t, n)).$ID);
if (!hadFolder) for (const f of await ourFolders()) await m.remove(f.$ID);
const end = await mx();
console.log(`cleaned up: ${end.summary}`);
ok &&= !end.errors.length;

const out = path.join(here, "..", "reviews", evidence, `starter-events-${app}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ app, version, module: MOD, folderWasThere: hadFolder, at: new Date().toISOString(), baseline: base.summary, steps: log, restructurePlans: plans, cleanedUp: end.summary, ok }, null, 1));
console.log(`${ok ? "ALL PASS" : "SOMETHING FAILED"}; evidence: ${out}`);
process.exit(ok ? 0 : 1);
