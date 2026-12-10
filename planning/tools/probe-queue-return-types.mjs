// SPB-053 probe: which called things may run on a task queue? Studio Pro answered CE7038 ("A Java action used for
// background execution must have a return type of 'Nothing'") for a queued call to a String-returning Java action.
// This makes, in --module: a Java action returning Nothing (ZZ053_JA_Void, no parameters; through the model service,
// the connection refuses Java actions), a microflow returning Boolean (ZZ053_MfBool) and a caller of each with
// queueSettings on a queue ZZ053_Q, `mx check` after each, and leaves ZZ053_JA_Void for prove-queue-commands.mjs
// --java-action unless --cleanup. Throwaway only.
//   node planning/tools/probe-queue-return-types.mjs <app> [--module M] [--mpr <.mpr>] [--cleanup] [--evidence <dir>]
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const cleanupOnly = argv.includes("--cleanup"); if (cleanupOnly) argv.splice(argv.indexOf("--cleanup"), 1);
const MOD = flag("module", "MyFirstModule"), evidence = flag("evidence", "spb-053-evidence"), mprFlag = flag("mpr");
const [app] = argv;
const here = path.dirname(fileURLToPath(import.meta.url));
const apps = JSON.parse(fs.readFileSync(path.join(here, "apps.json"), "utf8"));
const A = { ...apps.apps[app] }; if (mprFlag) A.mpr = mprFlag;
const version = A.version ?? apps.version;
const [port, token] = fs.readFileSync(path.join(process.env.LOCALAPPDATA, "spb-box", `${app}.model-token`), "utf8").trim().split(" ");
async function ms(method, p, body) {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 400)}`);
  try { return JSON.parse(text); } catch { return text; }
}
const list = (t) => ms("GET", `/model/units?documentType=${encodeURIComponent(t)}`);
const byName = async (t, q) => { const u = (await list(t)).find((x) => x.$QualifiedName === q); return u && ms("GET", `/model/unit/by-id/${u.$ID}`); };
const modId = (await list("Projects$Module")).find((u) => u.name === MOD).$ID;
const create = (unitJson) => ms("POST", "/model/units", { unitJson: freshIds(unitJson), containerId: modId });
const mxExe = `C:/Program Files/Mendix/${version}/modeler/mx.exe`;
async function mx() {
  await new Promise((r) => setTimeout(r, 6000));
  let text; try { text = execFileSync(mxExe, ["check", A.mpr], { encoding: "utf8", timeout: 300000 }); } catch (e) { text = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  return { errors: text.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\[error\]/.test(l)), summary: (text.match(/The app contains: .*/) ?? ["?"])[0] };
}
const NAMES = [["Microflows$Microflow", "ZZ053_CallMfBool"], ["Microflows$Microflow", "ZZ053_CallJaVoid"], ["Microflows$Microflow", "ZZ053_MfBool"], ["Queues$Queue", "ZZ053_Q"], ["JavaActions$JavaAction", "ZZ053_JA_Void"]];
async function cleanup(keepJa) { for (const [t, n] of NAMES) { if (keepJa && n === "ZZ053_JA_Void") continue; const u = await byName(t, `${MOD}.${n}`); if (u) await ms("DELETE", `/model/unit/by-id/${u.$ID}`); } }
if (cleanupOnly) { await cleanup(false); console.log("cleaned:", (await mx()).summary); process.exit(0); }

const steps = [];
const record = async (what) => { const c = await mx(); steps.push({ what, mx: c.summary, errors: c.errors }); console.log(`${what} | ${c.summary}${c.errors.length ? "\n  " + c.errors.join("\n  ") : ""}`); };
await cleanup(false);
steps.push({ what: "baseline", ...(await mx()) });
console.log("baseline", steps[0].summary);
const fx = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "spb051-flows-11.12.6.json"), "utf8"));

// a Java action with no parameters that returns Nothing, shaped like the app's own (FeedbackModule.XSS_Sanitizer)
const tmpl = await byName("JavaActions$JavaAction", "FeedbackModule.XSS_Sanitizer");
const ja = { $ID: crypto.randomUUID(), $Type: "JavaActions$JavaAction", name: "ZZ053_JA_Void", documentation: "SPB-053 probe", excluded: false, exportLevel: tmpl.exportLevel,
  actionTypeParameters: [], actionParameters: [], modelerActionInfo: null, actionDefaultReturnName: "ReturnValueName", actionReturnType: { $ID: crypto.randomUUID(), $Type: "CodeActions$VoidType" } };
try { await create(ja); await record("create Java action ZZ053_JA_Void (returns Nothing) through the model service"); }
catch (e) { steps.push({ what: "create Java action", refused: e.message }); console.log(`Java action create refused: ${e.message}`); }

await ms("POST", "/model/units", { unitJson: { $ID: crypto.randomUUID(), $Type: "Queues$Queue", name: "ZZ053_Q", documentation: "", excluded: false, config: { $ID: crypto.randomUUID(), $Type: "Queues$BasicQueueConfig", parallelismExpression: "1", clusterWide: false } }, containerId: modId });
const qs = () => ({ $ID: crypto.randomUUID(), $Type: "Queues$QueueSettings", queue: `${MOD}.ZZ053_Q`, retry: null });
const callerWith = (name, action) => { const c = structuredClone(fx.MF_SPB021_Caller); c.name = name; c.objectCollection.objects.find((o) => o.action?.$Type === "Microflows$MicroflowCallAction").action = action; return c; };

if (await byName("JavaActions$JavaAction", `${MOD}.ZZ053_JA_Void`)) {
  await create(callerWith("ZZ053_CallJaVoid", { $ID: crypto.randomUUID(), $Type: "Microflows$JavaActionCallAction", queueSettings: qs(), errorHandlingType: "Rollback", javaAction: `${MOD}.ZZ053_JA_Void`, useReturnVariable: false, outputVariableName: "", parameterMappings: [] }));
  await record("a queued call to the Nothing-returning Java action");
}
// a microflow that returns a Boolean, called on a queue
const mfb = structuredClone(fx.MF_SPB021_Target); mfb.name = "ZZ053_MfBool";
mfb.microflowReturnType = { $ID: crypto.randomUUID(), $Type: "DataTypes$BooleanType" };
for (const o of mfb.objectCollection.objects) if (o.$Type === "Microflows$EndEvent") o.returnValue = "true";
await create(mfb);
await record("a microflow returning Boolean (not queued yet)");
const call = structuredClone(fx.MF_SPB021_Caller.objectCollection.objects.find((o) => o.action?.$Type === "Microflows$MicroflowCallAction").action);
call.microflowCall.microflow = `${MOD}.ZZ053_MfBool`; call.microflowCall.queueSettings = qs();
await create(callerWith("ZZ053_CallMfBool", call));
await record("a queued call to the Boolean-returning microflow");

await cleanup(true);
await record("cleanup (ZZ053_JA_Void kept for prove-queue-commands.mjs)");
const out = path.join(here, "..", "reviews", evidence, `queue-return-types-${app}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ app, version, module: MOD, at: new Date().toISOString(), steps }, null, 1));
console.log(`evidence: ${out}`);
