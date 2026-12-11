// SPB-098 proof: restructure.mjs's library deletes a module, waits 15 s after the module call before the next model
// call, moves the module's leftover themesource folder out of the checkout, and undo brings both back. Throwaway only,
// never a real checkout; the app must be open with open-app.ps1 (it starts the model service).
//   1. fixture: module ZZ098_M with one microflow, made with 20 s between the module create and the next call; a file of
//      its own written into themesource/zz098_m/web so the undo can be told from Studio Pro's default folder
//   2. plan delete ZZ098_M, applyChecked: every model call is timed; the themesource folder must be gone and held
//   3. undoPlan: the module and microflow are back, the call after the module create came 15 s or more after it, and
//      themesource/zz098_m holds the file of its own again
//   4. clean-up: the fixture is deleted again (20 s apart) and its folder removed
//   node planning/tools/prove-module-pace.mjs <app key in apps.json> [--mpr <path>] [--evidence <dir>]
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makePlan, applyChecked, cliChecks, undoPlan, themesourceDir } from "../../plugins/mendix-agentic/skills/autonomous/scripts/restructure.mjs";
import { freshIds } from "../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs";

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const evidence = flag("evidence", "spb-098-evidence");
const mprFlag = flag("mpr");
const [app] = argv;
if (!app) { console.error("usage: node prove-module-pace.mjs <app> [--mpr <path>] [--evidence <dir>]"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const apps = JSON.parse(fs.readFileSync(path.join(here, "apps.json"), "utf8"));
const A = { ...apps.apps[app], ...(mprFlag && { mpr: mprFlag }) };
const version = A.version ?? apps.version;
const mprDir = path.dirname(A.mpr);
const [port, token] = fs.readFileSync(path.join(process.env.LOCALAPPDATA, "spb-box", `${app}.model-token`), "utf8").trim().split(" ");

const log = { app, version, at: new Date().toISOString(), calls: [], steps: {} };
const out = path.join(here, "..", "reviews", evidence, `module-pace-${app}-${Date.now()}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
const save = () => fs.writeFileSync(out, JSON.stringify(log, null, 1));

async function ms(method, p, body) {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 400)}`);
  try { return JSON.parse(text); } catch { return text; }
}
// every write is logged with its start and end, so the gaps can be read from the evidence
const timed = (what, fn) => async (...a) => {
  const rec = { what: what(...a), start: Date.now() };
  log.calls.push(rec);
  try { return await fn(...a); } finally { rec.end = Date.now(); }
};
const m = {
  all: () => ms("GET", "/model/units"),
  list: (t) => ms("GET", `/model/units?documentType=${encodeURIComponent(t)}`),
  get: (id) => ms("GET", `/model/unit/by-id/${id}`),
  ops: timed((id) => `ops ${id}`, async (unitId, operations) => { const contextId = crypto.randomUUID(); await ms("POST", "/model/operations", { contextId, operations }); await ms("PUT", `/model/unit/by-id/${unitId}`, { contextId }); }),
  remove: timed((id) => `remove ${id}`, (id) => ms("DELETE", `/model/unit/by-id/${id}`)),
  createAs: timed((u) => `create ${u.$Type} ${u.name}`, (unitJson, containerId) => ms("POST", "/model/units", { unitJson, containerId })),
  async moduleId(name) { const x = (await m.list("Projects$Module")).find((u) => u.name === name); if (!x) throw new Error(`no module ${name}`); return x.$ID; },
};
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const MOD = "ZZ098_M";
const theme = themesourceDir(mprDir, MOD);
const OWN = path.join(theme, "web", "zz098-own.scss");
const listing = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map(String).sort() : null);
const sourceFolders = () => Object.fromEntries(["themesource", "javasource", "javascriptsource"].map((f) => [f, fs.existsSync(path.join(mprDir, f, MOD.toLowerCase()))]));

let ok = true;
const expect = (name, cond, detail) => { log.steps[name] = { pass: !!cond, ...(detail !== undefined && { detail }) }; if (!cond) ok = false; console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail !== undefined ? `: ${JSON.stringify(detail)}` : ""}`); save(); };
async function cleanup() {
  for (const u of (await m.list("Projects$Module")).filter((x) => x.name === MOD)) { await wait(20); await m.remove(u.$ID); }
  await wait(5);
  fs.rmSync(theme, { recursive: true, force: true });
}

try {
  const project = (await m.list("Projects$Project"))[0].$ID;
  if ((await m.list("Projects$Module")).some((x) => x.name === MOD)) { console.log(`${MOD} is left from an earlier run: removing it first`); await cleanup(); }
  fs.rmSync(theme, { recursive: true, force: true });
  // 1. fixture
  const made = await m.createAs({ $ID: crypto.randomUUID(), $Type: "Projects$Module", name: MOD }, project);
  await wait(20);
  const fx = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "spb051-flows-11.12.6.json"), "utf8"));
  await m.createAs(freshIds({ ...fx.MF_SPB021_Target, name: "ZZ098_Flow" }), made.$ID);
  for (let i = 0; i < 30 && !fs.existsSync(theme); i++) await wait(1);
  log.steps.foldersAfterCreate = sourceFolders();
  log.steps.defaultThemesource = listing(theme);
  fs.mkdirSync(path.dirname(OWN), { recursive: true });
  fs.writeFileSync(OWN, "// ZZ098_M's own styles (SPB-098 proof)\n");
  await wait(20); // the .mpr has the folder layout, and the fixture's module call is well behind
  log.calls.length = 0;

  // 2. plan and apply
  const P = { app, ...(await makePlan(m, mprDir, { action: "delete", target: MOD })) };
  P.holdDir = path.join(os.tmpdir(), `spb098-hold-${Date.now()}`);
  log.plan = { steps: P.steps.map((s) => s.what), snapshot: P.snapshot.map((s) => `${s.unit.$Type} ${s.unit.name ?? s.id}`) };
  const t0 = Date.now();
  await applyChecked(m, P, mprDir, () => {}, cliChecks({ workspace: mprDir, mx: `C:/Program Files/Mendix/${version}/modeler/mx.exe`, mpr: A.mpr }));
  log.apply = { outcome: P.outcome, why: P.why, held: P.held, ms: Date.now() - t0, calls: log.calls.map((c) => ({ ...c })) };
  expect("apply outcome clean", P.outcome === "clean", P.outcome);
  const modDel = log.calls.find((c) => c.what.startsWith("remove") && P.snapshot.some((s) => s.unit.$Type === "Projects$Module" && c.what === `remove ${s.id}`));
  expect("apply returned 15 s or more after the module delete answered", modDel && t0 + log.apply.ms - modDel.end >= 15000, modDel && { deleteAnswered: new Date(modDel.end).toISOString(), applyReturnedAfterMs: t0 + log.apply.ms - modDel.end });
  expect("module gone", !(await m.list("Projects$Module")).some((x) => x.name === MOD));
  await wait(3);
  expect("themesource/zz098_m gone from the checkout", !fs.existsSync(theme), listing(theme));
  expect("held with its own file", fs.existsSync(path.join(P.holdDir, "themesource", MOD.toLowerCase(), "web", "zz098-own.scss")), P.held);

  // 3. undo
  log.calls.length = 0;
  await undoPlan(m, P, () => {});
  log.undo = { calls: log.calls.map((c) => ({ ...c })), held: P.held };
  const modMade = log.calls.find((c) => c.what === `create Projects$Module ${MOD}`);
  const next = log.calls[log.calls.indexOf(modMade) + 1];
  expect("undo: the call after the module create started 15 s or more after it answered", modMade && next && next.start - modMade.end >= 15000, next && { next: next.what, gapMs: next.start - modMade.end });
  const back = (await m.list("Projects$Module")).find((x) => x.name === MOD);
  expect("undo: module back", !!back);
  expect("undo: microflow back", (await m.list("Microflows$Microflow")).some((x) => x.$QualifiedName === `${MOD}.ZZ098_Flow`));
  await wait(5);
  expect("undo: themesource/zz098_m holds its own file again", fs.existsSync(OWN), listing(theme));
  log.steps.foldersAfterUndo = sourceFolders();
  log.steps.themesourceAfterUndo = listing(theme);
} catch (e) { ok = false; log.error = e.stack ?? e.message; console.log(`error: ${e.message}`); }
try { await cleanup(); log.cleanedUp = true; } catch (e) { log.cleanupError = e.message; }
log.ok = ok; save();
console.log(`${ok ? "PROVEN" : "NOT PROVEN"}; evidence: ${out}`);
process.exit(ok ? 0 : 1);
