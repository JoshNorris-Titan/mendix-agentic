// SPB-051 proof: a queued call (with a retry) built by studio-pro-authoring's mf-build.mjs, sent over the MCP
// connection the way a session sends it (ped_create_document with the outline, then each ped_update_document in
// order), then `mx check`. Throwaway or a proof copy only; open it with open-app.ps1 first. The queue and the called
// microflow are made through the model service; everything is ZZ051_Mfb* in --module and removed at the end.
// --no-retry sends a queued call with no retry (mf-build leaves the retry key out).
//   node planning/tools/prove-mf-build-queue.mjs <app key in apps.json> [--module <writable module>] [--no-retry] [--evidence <dir>]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect, resultText } from "../../plugins/mendix-agentic/lib/mcp-rpc.mjs";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";
import { writesSaveThemselves } from "../../plugins/mendix-agentic/hooks/lib.mjs";

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const evidence = flag("evidence", "spb-051-evidence");
const MOD = flag("module", "MyFirstModule");
const noRetry = argv.includes("--no-retry") && !!argv.splice(argv.indexOf("--no-retry"), 1);
const [app] = argv;
if (!app) { console.error("usage: node prove-mf-build-queue.mjs <app> [--module M]"); process.exit(2); }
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
const list = (t) => ms("GET", `/model/units?documentType=${encodeURIComponent(t)}`);
const find = async (t, q) => (await list(t)).find((u) => u.$QualifiedName === q);
const moduleId = async (n) => (await list("Projects$Module")).find((u) => u.name === n).$ID;
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
async function mx() {
  await wait(6);
  let text;
  try { text = execFileSync(`C:/Program Files/Mendix/${version}/modeler/mx.exe`, ["check", A.mpr], { encoding: "utf8", timeout: 300000 }); }
  catch (e) { if (e.code === "ENOENT" || e.signal) throw new Error(`mx check didn't run: ${e.code ?? e.signal}`); text = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  if (!/Checking app for errors/.test(text)) throw new Error(`mx check didn't check the app: ${text.slice(-300)}`);
  return { errors: text.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\[error\]/.test(l)), summary: (text.match(/The app contains: .*/) ?? ["?"])[0] };
}

const rec = { app, version, at: new Date().toISOString() };
rec.baseline = (await mx()).summary;
console.log(`${app} (${version}) baseline: ${rec.baseline}`);
const fx = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "spb051-flows-11.12.6.json"), "utf8"));
const mod = await moduleId(MOD);
await ms("POST", "/model/units", { unitJson: freshIds({ ...fx.MF_SPB021_Target, name: "ZZ051_MfbTarget" }), containerId: mod });
await ms("POST", "/model/units", { unitJson: freshIds({ $ID: "q", $Type: "Queues$Queue", name: "ZZ051_MfbQ", documentation: "", excluded: false, config: { $ID: "qc", $Type: "Queues$BasicQueueConfig", parallelismExpression: "1", clusterWide: false } }), containerId: mod });

// the payloads, from mf-build itself
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spb051-mfb-"));
const spec = { name: "ZZ051_MfbCaller", module: MOD, steps: [{ kind: "call", microflow: `${MOD}.ZZ051_MfbTarget`, queue: `${MOD}.ZZ051_MfbQ`, ...(noRetry ? {} : { retry: { kind: "exponential", retries: 4, initial: 2, max: 60, unit: "minutes" } }) }] };
fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
execFileSync(process.execPath, [path.join(here, "../../plugins/mendix-agentic/skills/studio-pro-authoring/scripts/mf-build.mjs"), "--spec", path.join(dir, "spec.json"), "--out", dir, "--version", version], { encoding: "utf8" });
const outline = JSON.parse(fs.readFileSync(path.join(dir, "outline.json"), "utf8"));
const ops = JSON.parse(fs.readFileSync(path.join(dir, "ops.json"), "utf8"));
const { rpc } = await connect(A.port);
const call = async (name, args) => { const r = await rpc("tools/call", { name, arguments: args }); const t = resultText(r); // 11.12.2 answers a refused create with isError false and the refusal in the text (SPB-055)
  if (r.isError || /^ERROR:|failed \(\d+ of \d+\)/m.test(t)) throw new Error(`${name}: ${t.slice(0, 400)}`); return t; };
rec.create = (await call("ped_create_document", outline)).slice(0, 400);
rec.updates = [];
for (const o of ops) rec.updates.push((await call("ped_update_document", o)).slice(0, 400));
// On a version whose connection writes don't save themselves (11.12.2: the create reaches disk, the updates don't),
// save the way a session's after-write note does, with save-app.ps1, before mx check reads the disk (SPB-055).
if (writesSaveThemselves(version) !== true) {
  rec.saved = execFileSync("powershell", ["-NoProfile", "-File", path.join(here, "../../plugins/mendix-agentic/skills/autonomous/scripts/save-app.ps1"), "-Mpr", A.mpr], { encoding: "utf8" }).trim();
  console.log(rec.saved);
}

const caller = await ms("GET", `/model/unit/by-id/${(await find("Microflows$Microflow", `${MOD}.ZZ051_MfbCaller`)).$ID}`);
const qs = caller.objectCollection.objects.find((o) => o.action?.$Type === "Microflows$MicroflowCallAction")?.action.microflowCall.queueSettings;
rec.readBack = qs && { queue: qs.queue, retry: qs.retry && { $Type: qs.retry.$Type, retries: qs.retry.retries, initialInterval: qs.retry.initialInterval, maximumInterval: qs.retry.maximumInterval, intervalType: qs.retry.intervalType } };
const after = await mx();
rec.mx = after.summary; rec.mxErrors = after.errors;
rec.noRetry = noRetry;
rec.ok = !after.errors.length && rec.readBack?.queue === `${MOD}.ZZ051_MfbQ` && (noRetry ? !rec.readBack.retry : rec.readBack.retry?.$Type === "Queues$QueueExponentialRetry" && rec.readBack.retry.maximumInterval === 60 && rec.readBack.retry.intervalType === "Minutes");
console.log(`${rec.ok ? "PASS" : "FAIL"} mf-build queued call ${noRetry ? "with no retry" : "with exponential retry"}: ${JSON.stringify(rec.readBack)} | ${after.summary}${after.errors.length ? "\n  " + after.errors.join("\n  ") : ""}`);

for (const [t, n] of [["Microflows$Microflow", "ZZ051_MfbCaller"], ["Microflows$Microflow", "ZZ051_MfbTarget"], ["Queues$Queue", "ZZ051_MfbQ"]]) { const u = await find(t, `${MOD}.${n}`); if (u) await ms("DELETE", `/model/unit/by-id/${u.$ID}`); }
rec.cleanedUp = (await mx()).summary;
console.log(`cleaned up: ${rec.cleanedUp}`);
const out = path.join(here, "..", "reviews", evidence, `mf-build-queue${noRetry ? "-no-retry" : ""}-${app}.json`);
fs.writeFileSync(out, JSON.stringify(rec, null, 1));
console.log(`evidence: ${out}`);
process.exit(rec.ok ? 0 : 1);
