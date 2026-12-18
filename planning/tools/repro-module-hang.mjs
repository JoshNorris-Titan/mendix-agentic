// SPB-042 spike: does a model-service module create or delete hang Studio Pro, and under what conditions? Runs rounds
// of "create module ZZ042_M, <between>, delete it" through Studio Pro's model service and times every call. <between>
// is one of the conditions earlier stalls were seen after (SPB-040, SPB-041):
//   plain   nothing
//   doc     create a microflow in the new module (the module then holds a document when it is deleted)
//   mcp     a second client: check-all.mjs on a document over the MCP connection (what restructure's apply runs)
//   mx      `mx check` on the .mpr (a second process reading the file Studio Pro writes)
//   burst   create a second module straight after the first, no pause (fixture setup's ZZ_RA then ZZ_RB)
//   settings  add and remove a run-configuration constant value on the project settings unit (--constant, default
//           MyFirstModule.MaxOpenItems), as prove-restructure's fixture setup does
// A call that takes longer than --stall seconds (default 90) is a stall: the script records the call, then what still
// answers (model-service read, MCP ping), Studio Pro's open windows (a modal dialog would explain a stuck save) and the
// tail of Studio Pro's log, and stops: a stuck Studio Pro has to be restarted. Throwaway only, never a real checkout.
// Every model-service write goes through the suite's own pacing (restructure.mjs paced(), SPB-128): --gap S is its gap,
// so a write waits until S seconds after the last module create or delete (default 0: no wait, to reproduce the hang;
// 15 is what the suite uses). So --gap doesn't mean what it did before SPB-128, and evidence from before isn't like for
// like. Before: a fixed S-second pause after the create, another after <between>, and in burst one more before delete2;
// between one mode or round and the next only the 2 s pause. Now, with --gap S, every write waits until S s have passed
// since the last module create or delete: <between> starts S s after the create; the delete follows <between> at once
// unless a module call is less than S s back (so no pause after a doc, mcp, mx or settings step; in burst <between> is
// the second create, so the delete waits S s after it, and delete2 S s after the delete); and every create, in each
// mode and each round, waits S s after the delete before it, i.e. S - 2 s on top of the 2 s pause (13 s more with
// --gap 15). Its log says pacing: "...paced()".
// The probe modules' themesource folders this run made are removed at the end (not after a stall: the model can't say
// then whether the module is gone); one that was there before the run is left.
//   node planning/tools/repro-module-hang.mjs <app key in apps.json> [--modes plain,doc,mcp,mx,burst] [--rounds N]
//        [--gap S] [--stall S] [--mpr <path>] [--mcp-port P] [--constant <Module.Const>] [--evidence <dir>] [--tag <label>]
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";
import { modulePace, paced } from "../../plugins/mendix-agentic/skills/autonomous/scripts/restructure.mjs";
import { removeProbeThemesource, themesourceBefore } from "./probe-themesource.mjs";
import { loadApps, planToken } from "./apps.mjs";

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const evidence = flag("evidence", "spb-042-evidence");
const modes = flag("modes", "plain,doc,mcp,mx,burst").split(",");
const rounds = Number(flag("rounds", "3"));
const stallS = Number(flag("stall", "90"));
const tag = flag("tag", "");
const CONSTANT = flag("constant", "MyFirstModule.MaxOpenItems");
const gap = Number(flag("gap", "0")); // seconds between a module call and the next write (does a pause avoid the stall?)
modulePace.gapMs = gap * 1000;
const mprFlag = flag("mpr");
const mcpPortFlag = flag("mcp-port");
const [app] = argv;
if (!app) { console.error("usage: node repro-module-hang.mjs <app> [--modes ...] [--rounds N]"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const apps = loadApps();
const A = { ...apps.apps[app] };
if (mprFlag) A.mpr = mprFlag;
const mcpPort = Number(mcpPortFlag ?? A.port);
const version = A.version ?? apps.version;
const mprDir = path.dirname(A.mpr);
const mxExe = `C:/Program Files/Mendix/${version}/modeler/mx.exe`;
const checkAll = path.join(here, "..", "..", "plugins", "mendix-agentic", "skills", "studio-pro-authoring", "scripts", "check-all.mjs");
const mcpPing = path.join(here, "mcp-ping.mjs");
const [port, token] = planToken(app);

class Stall extends Error {}
async function ms(method, p, body, limit = stallS) {
  const t0 = Date.now();
  let r, text;
  try {
    r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(limit * 1000) });
    text = await r.text();
  } catch (e) {
    if (e.name === "TimeoutError") throw new Stall(`${method} ${p}${body?.unitJson ? ` (${body.unitJson.$Type} ${body.unitJson.name ?? ""})` : ""}: no answer in ${limit} s`);
    throw e;
  }
  if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 400)}`);
  return { ms: Date.now() - t0, body: (() => { try { return JSON.parse(text); } catch { return text; } })() };
}
const list = async (t) => (await ms("GET", `/model/units?documentType=${encodeURIComponent(t)}`)).body;
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const timed = (fn) => async (...a) => { const t0 = Date.now(); const v = await fn(...a); return { ms: Date.now() - t0, v }; };

// the model service as restructure.mjs sees it; each call's own time is still timed by ms() (the paced wait isn't in it)
const raw = {
  list,
  remove: (id) => ms("DELETE", `/model/unit/by-id/${id}`),
  createAs: (unitJson, containerId) => ms("POST", "/model/units", { unitJson, containerId }),
  ops: async () => { throw new Error("not used"); },
};
const pm = paced(raw);
const removeModule = (id) => paced(raw, [id]).remove(id);
const projectId = (await list("Projects$Project"))[0].$ID;
const fx = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "spb051-flows-11.12.6.json"), "utf8"));
const NAMES = ["ZZ042_M", "ZZ042_N"];
const themesourceAtStart = themesourceBefore(mprDir, NAMES);
async function drop() { for (const u of (await list("Projects$Module")).filter((x) => NAMES.includes(x.name))) await removeModule(u.$ID); }
const createModule = async (name) => pm.createAs({ $ID: crypto.randomUUID(), $Type: "Projects$Module", name }, projectId);
async function moduleIdOf(name) { const u = (await list("Projects$Module")).find((x) => x.name === name); if (!u) throw new Error(`module ${name} not there after create`); return u.$ID; }

function between(mode) {
  if (mode === "doc") return async () => { const id = await moduleIdOf("ZZ042_M"); return (await pm.createAs(freshIds({ ...fx.MF_SPB021_Target, name: "ZZ042_Flow" }), id)).ms; };
  if (mode === "mcp") return async () => {
    const t0 = Date.now();
    // a second MCP client, as restructure's apply runs it: check-all.mjs from the app's workspace
    try { execFileSync(process.execPath, [checkAll, "--docs", "Microflow:MyFirstModule.MF_SPB021_Caller,MyFirstModule", "--mcp-port", String(mcpPort)], { cwd: mprDir, encoding: "utf8", timeout: stallS * 1000 }); }
    catch (e) { if (e.signal) throw new Stall(`check-all.mjs: no answer in ${stallS} s`); }
    return Date.now() - t0;
  };
  if (mode === "mx") return async () => { const t0 = Date.now(); try { execFileSync(mxExe, ["check", A.mpr], { encoding: "utf8", timeout: 300000 }); } catch { /* errors are fine here */ } return Date.now() - t0; };
  if (mode === "burst") return async () => (await createModule("ZZ042_N")).ms;
  if (mode === "settings") return async () => {
    // what prove-restructure's fixture setup does before its module creates (tidyConstValues / addConstValue): add a
    // run-configuration value for --constant to the project settings unit, then take it out again
    const t0 = Date.now();
    const ps = (await list("Settings$ProjectSettings"))[0];
    const conf = ps.settingsParts.find((p) => p.$Type === "Settings$ConfigurationSettings").configurations[0];
    const cv = { $ID: crypto.randomUUID(), $Type: "Settings$ConstantValue", constant: CONSTANT, sharedOrPrivateValue: { $ID: crypto.randomUUID(), $Type: "Settings$SharedValue", value: "spb-042" } };
    const op = async (operations) => { const contextId = crypto.randomUUID(); await ms("POST", "/model/operations", { contextId, operations }); await ms("PUT", `/model/unit/by-id/${ps.$ID}`, { contextId }); };
    await op([{ type: "createElement", element: cv }, { type: "insertElement", unitId: ps.$ID, targetId: conf.$ID, propertyName: "constantValues", index: conf.constantValues.length, elementId: cv.$ID }]);
    await op([{ type: "removeElement", unitId: ps.$ID, elementId: cv.$ID }]);
    return Date.now() - t0;
  };
  return async () => 0;
}

const log = { app, version, tag, gapSeconds: gap, pacing: "restructure.mjs paced() (SPB-128)", at: new Date().toISOString(), host: os.hostname(), stallSeconds: stallS, modes, rounds, calls: [], stall: null };
const out = path.join(here, "..", "reviews", evidence, `module-hang-${app}${tag ? `-${tag}` : ""}-${Date.now()}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
const save = () => fs.writeFileSync(out, JSON.stringify(log, null, 1));

async function diagnose(stall) {
  const d = { call: stall.message, at: new Date().toISOString() };
  try { d.modelRead = `${(await ms("GET", "/model/units?documentType=Projects%24Module", undefined, 20)).ms} ms`; } catch (e) { d.modelRead = `failed: ${e.message}`; }
  try { d.mcpPing = execFileSync(process.execPath, [mcpPing, String(mcpPort)], { encoding: "utf8", timeout: 60000 }).trim(); } catch (e) { d.mcpPing = `failed: ${(e.stdout ?? "").trim() || e.message}`; }
  try {
    const ps = `Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; $AE=[Windows.Automation.AutomationElement]; $l=Get-Content -LiteralPath '${A.mpr}.lock' -Raw | ConvertFrom-Json; $p=Get-Process -Id $l.ProcessId; "pid $($p.Id) responding=$($p.Responding) title=$($p.MainWindowTitle)"; $AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children, (New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty, $p.Id))) | % { "window: $($_.Current.Name)" }`;
    d.windows = execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8", timeout: 60000 }).trim().split(/\r?\n/);
  } catch (e) { d.windows = `failed: ${e.message}`; }
  try { const lf = path.join(process.env.LOCALAPPDATA, "Mendix", "log", version, "log.txt"); d.logTail = fs.readFileSync(lf, "utf8").split(/\r?\n/).slice(-60); } catch (e) { d.logTail = `unreadable: ${e.message}`; }
  return d;
}

let n = 0;
try {
  await drop();
  for (let r = 1; r <= rounds; r++) {
    for (const mode of modes) {
      n++;
      const rec = { n, round: r, mode, at: new Date().toISOString() };
      log.calls.push(rec);
      rec.create = (await createModule("ZZ042_M")).ms;
      await pm.settle(); // <between> (MCP, mx, settings) is clear of the create too
      rec.between = await between(mode)();
      rec.delete = (await removeModule(await moduleIdOf("ZZ042_M"))).ms;
      if (mode === "burst") rec.delete2 = (await removeModule(await moduleIdOf("ZZ042_N"))).ms;
      console.log(`${String(n).padStart(3)} ${mode.padEnd(5)} create ${rec.create} ms, between ${rec.between} ms, delete ${rec.delete} ms${rec.delete2 !== undefined ? `, delete2 ${rec.delete2} ms` : ""}`);
      save();
      await wait(2);
    }
  }
  await drop();
} catch (e) {
  if (!(e instanceof Stall)) { log.error = e.message; console.log(`error: ${e.message}`); }
  else { log.stall = await diagnose(e); log.calls.at(-1).stalled = e.message; console.log(`STALL after ${n} rounds: ${e.message}\n${JSON.stringify(log.stall, null, 1).slice(0, 4000)}`); }
}
if (!log.stall) {
  try { log.themesourceRemoved = removeProbeThemesource(mprDir, NAMES, themesourceAtStart, (await list("Projects$Module")).map((u) => u.name)); }
  catch (e) { log.themesourceRemoved = `NOT DONE: ${e.message}`; }
} else log.themesourceRemoved = "NOT DONE: stalled (the model can't say whether the modules are gone)";
log.done = n; save();
console.log(`${log.stall ? "STALLED" : log.error ? "ERROR" : "NO STALL"} in ${n} round(s); evidence: ${out}`);
process.exit(log.stall ? 3 : log.error ? 1 : 0);
