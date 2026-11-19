// SPB-051 proof: the task queue commands themselves (jobs.mjs's runJobs, the code the command line runs), each step
// followed by `mx check`. Rename and delete go through restructure.mjs's library with the command's own checks
// (makePlan + applyChecked + cliChecks), as the command line does. Throwaway or a proof copy only, never a real
// checkout; open it with open-app.ps1 first. Fixtures are ZZ051_* in --module and removed at the end.
//   node planning/tools/prove-queue-commands.mjs <app key in apps.json> [--module <writable module>] [--evidence <dir>]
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
const evidence = flag("evidence", "spb-051-evidence");
const MOD = flag("module", "MyFirstModule");
const [app] = argv;
if (!app) { console.error("usage: node prove-queue-commands.mjs <app> [--module M]"); process.exit(2); }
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
const callSettings = async () => {
  const c = await m.byName("Microflows$Microflow", `${MOD}.ZZ051_Caller`);
  const act = c.objectCollection.objects.find((o) => o.action?.$Type === "Microflows$MicroflowCallAction");
  const qs = act.action.microflowCall.queueSettings;
  return qs && { queue: qs.queue, retry: qs.retry && Object.fromEntries(Object.entries(qs.retry).filter(([k]) => !k.startsWith("$") || k === "$Type")) };
};

const log = [];
let ok = true;
// one command, then its check: `want` reads the model and says whether it is what the command should have left
async function step(args, want, { refuse } = {}) {
  const rec = { command: `jobs.mjs ${args.join(" ")}`, output: [] };
  try {
    rec.exit = await runJobs(m, args, { restructure, log: (l) => rec.output.push(l) });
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

const base = await mx();
console.log(`${app} (${version}) baseline: ${base.summary}`);
if (base.errors.length) { console.error("the app has errors before the proof; stop"); process.exit(1); }
const fx = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "spb051-flows-11.12.6.json"), "utf8"));
const callIn = (u) => u.objectCollection.objects.find((o) => o.action?.$Type === "Microflows$MicroflowCallAction").action.microflowCall;
await m.create({ ...fx.MF_SPB021_Target, name: "ZZ051_Target" }, MOD);
const cal = structuredClone(fx.MF_SPB021_Caller); cal.name = "ZZ051_Caller"; callIn(cal).microflow = `${MOD}.ZZ051_Target`;
await m.create(cal, MOD);
const Q = `${MOD}.ZZ051_Q`, Q2 = `${MOD}.ZZ051_Q2`, OTHER = `${MOD}.ZZ051_Other`, CALLER = `${MOD}.ZZ051_Caller`, TARGET = `${MOD}.ZZ051_Target`;
const queueState = async (q) => { const u = await m.byName("Queues$Queue", q); return { parallelism: u.config.parallelismExpression, clusterWide: u.config.clusterWide, documentation: u.documentation, excluded: u.excluded }; };
const exists = async (t, q) => (await m.list(t)).some((u) => u.$QualifiedName === q);

await step(["queue-new", Q, "--parallel", "2", "--doc", "SPB-051 proof"], async () => { const s = await queueState(Q); return { ...s, ok: s.parallelism === "2" && !s.clusterWide && s.documentation === "SPB-051 proof" }; });
await step(["queue-set", Q, "--parallel", "4", "--cluster-wide", "true", "--doc", "changed"], async () => { const s = await queueState(Q); return { ...s, ok: s.parallelism === "4" && s.clusterWide && s.documentation === "changed" }; });
await step(["queue-set", Q, "--excluded", "true"], async () => { const s = await queueState(Q); return { ...s, ok: s.excluded === true }; });
await step(["queue-set", Q, "--excluded", "false"], async () => { const s = await queueState(Q); return { ...s, ok: s.excluded === false }; });
await step(["queue-use", CALLER, "--call", TARGET, "--queue", Q, "--retry", "fixed", "--retries", "5", "--interval", "30"], async () => { const s = await callSettings(); return { ...s, ok: s?.queue === Q && s.retry?.$Type === "Queues$QueueFixedRetry" && s.retry.retries === 5 && s.retry.interval === 30 }; });
await step(["queue-use", CALLER, "--call", TARGET, "--queue", Q, "--retry", "exponential", "--retries", "4", "--initial", "2", "--max", "60", "--unit", "minutes"], async () => { const s = await callSettings(); return { ...s, ok: s?.retry?.$Type === "Queues$QueueExponentialRetry" && s.retry.maximumInterval === 60 && s.retry.intervalType === "Minutes" }; });
await step(["queue-use", CALLER, "--call", TARGET, "--queue", `${MOD}.ZZ051_Missing`], null, { refuse: /no Queues\$Queue named/ });
await step(["rename", "queue", Q, "--to", "ZZ051_Q2"], async () => { const s = await callSettings(); return { ...s, ok: s?.queue === Q2 && !(await exists("Queues$Queue", Q)) && (await exists("Queues$Queue", Q2)) }; });
await step(["queue-new", OTHER], async () => ({ ok: await exists("Queues$Queue", OTHER) }));
await step(["delete", "queue", Q2, "--replace-with", OTHER], async () => { const s = await callSettings(); return { ...s, ok: s?.queue === OTHER && !(await exists("Queues$Queue", Q2)) }; });
await step(["delete", "queue", OTHER], async () => { const s = await callSettings(); return { settings: s, ok: s === null && !(await exists("Queues$Queue", OTHER)) && (await exists("Microflows$Microflow", CALLER)) && (await exists("Microflows$Microflow", TARGET)) }; });
await step(["queue-new", Q], async () => ({ ok: await exists("Queues$Queue", Q) }));
await step(["queue-use", CALLER, "--call", TARGET, "--queue", Q], async () => { const s = await callSettings(); return { ...s, ok: s?.queue === Q && s.retry === null }; });
await step(["queue-off", CALLER, "--call", TARGET], async () => { const s = await callSettings(); return { settings: s, ok: s === null }; });
await step(["queue-off", CALLER, "--call", TARGET], null, { refuse: /isn't on a queue/ });

for (const [t, n] of [["Microflows$Microflow", CALLER], ["Microflows$Microflow", TARGET], ["Queues$Queue", Q]]) if (await exists(t, n)) await m.remove((await m.byName(t, n)).$ID);
const end = await mx();
console.log(`cleaned up: ${end.summary}`);
ok &&= !end.errors.length;

const out = path.join(here, "..", "reviews", evidence, `queue-commands-${app}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ app, version, at: new Date().toISOString(), baseline: base.summary, steps: log, restructurePlans: plans, cleanedUp: end.summary, ok }, null, 1));
console.log(`${ok ? "ALL PASS" : "SOMETHING FAILED"}; evidence: ${out}`);
process.exit(ok ? 0 : 1);
