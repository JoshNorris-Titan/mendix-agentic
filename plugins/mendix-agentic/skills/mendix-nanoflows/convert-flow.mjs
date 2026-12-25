// Converts a microflow to a nanoflow or back in an interactive session, with Studio Pro's own Convert command, so
// the agent never asks Josh to right-click. The hands-off twin is autonomous/scripts/convert.mjs; this one needs no
// hands-off settings: it finds Studio Pro by the .mpr's lock and reads the model from disk (mprcontents) after saving.
//   1. saves Studio Pro (save-app.ps1): the convert deletes the original, so the saved model is the restore point
//   2. reads the saved model: the flow must exist as the other kind, and the new name must be free in its module
//   3. to a microflow: runs scan-nanoflows.py on it; a nanoflow-only activity refuses (the skill's Path C)
//   4. runs convert-ui.ps1 -Mpr; Studio Pro's "usages can't be replaced" warning is never answered with Convert:
//      its Show usages is pressed, the usages are printed as "USAGE: ..." and this exits 3 with nothing converted
//   5. saves again and reads back: a new flow of the new kind with the new name, the old one gone, and no other flow
//      appeared or gone (otherFlowChanges)
// A flow in a Marketplace module converts too where Studio Pro offers it (SPB-034; convert-ui.ps1 searches the App Explorer,
// which opens the collapsed "Marketplace modules" group); 11.18.0 didn't for the three tried, all in FeedbackModule, and
// then this fails, saying what the menu offered (SPB-258). A WARNING line says the change is lost when the module is updated.
// When pressing Convert fails or times out it may still have happened: the read-back is made all the same and settles it.
// Exit 0 converted and confirmed · 1 refused or failed (the message says which, and whether the model changed)
// · 3 usages warning (nothing converted). Studio Pro swaps an MF_/NF_ prefix; any other name is kept.
// Usage: node convert-flow.mjs --app-dir <app folder> <Module.Flow> microflow|nanoflow
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decode, containers } from "../studio-pro-authoring/scripts/lib/bson.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const AUTO = path.join(here, "..", "autonomous", "scripts");
export const TYPE = { microflow: "Microflows$Microflow", nanoflow: "Microflows$Nanoflow" };

export function parseArgs(argv) {
  const a = [...argv];
  const i = a.indexOf("--app-dir");
  const dir = i >= 0 ? a.splice(i, 2)[1] : null;
  const [qname, to] = a;
  if (!dir || !qname || !TYPE[to] || !/^[^.]+\.[^.]+$/.test(qname)) throw new Error("Usage: node convert-flow.mjs --app-dir <app folder> <Module.Flow> microflow|nanoflow");
  return { dir: path.resolve(dir), qname, to };
}

// the name Studio Pro gives the converted flow
export const newNameFor = (name, to) => (/^(MF|NF)_/.test(name) ? (to === "nanoflow" ? "NF_" : "MF_") + name.slice(3) : name);

// what may be converted, from the flows on disk ([{ id, type, module, name }]); throws a REFUSED reason
export function plan(flows, qname, to) {
  const [module, name] = qname.split(".");
  const from = to === "nanoflow" ? "microflow" : "nanoflow";
  const src = flows.find((f) => f.module === module && f.name === name && f.type === TYPE[from]);
  if (!src) {
    const other = flows.find((f) => f.module === module && f.name === name);
    throw new Error(other ? `REFUSED: ${qname} is already a ${to}` : `REFUSED: no ${from} ${qname} in the saved model`);
  }
  const newName = newNameFor(name, to);
  if (newName !== name && flows.some((f) => f.module === module && f.name === newName))
    throw new Error(`REFUSED: ${module}.${newName} already exists, so Studio Pro would pick another name`);
  return { src, module, name, newName, from };
}

// The warning printed before and after converting a flow in a Marketplace module (SPB-034): the module's own copy
// changes, and updating the module from the Marketplace replaces its documents, undoing it. null for any other module.
export function marketplaceWarning(module, marketplace) {
  if (!marketplace || !Object.hasOwn(marketplace, module)) return null;
  const v = marketplace[module];
  return `WARNING: ${module} is a Marketplace module${v ? ` (version ${v})` : ""}: this conversion changes the module's own copy, ` +
    `and updating ${module} from the Marketplace replaces its documents with the published ones, undoing it. Record the change so it can be redone after an update.`;
}

// the Marketplace modules among decoded units, { name: version }: a module unit with FromAppStore set
export function marketplaceModules(units) {
  const out = {};
  for (const u of units) if ((u.$Type === "Projects$ModuleImpl" || u.$Type === "Projects$Module") && u.FromAppStore) out[u.Name] = u.AppStoreVersion || "";
  return out;
}

// What went wrong, from a PowerShell script's stderr: the message lines before the error record's "At <file>:<line>" line
// (or "At line:<n>"). The lines after it are the record's context, and a long message comes back wrapped in its
// CategoryInfo, which used to be kept as a second line ("... group) sit in a collapsed group)", SPB-034's evidence). A
// message that itself starts with "At " ("At least one ...") is kept: only an "At" followed by a path or "line:" is the
// context. With no message before the context line, the lines that aren't context, as before.
const PS_CONTEXT = /^(At ([A-Za-z]:\\|\\\\|line:\d)|\+ |char:\d|[A-Za-z]:\\)/;
export function psErrorText(stderr) {
  const lines = String(stderr ?? "").trim().split("\n").map((l) => l.trim());
  const at = lines.findIndex((l) => /^At ([A-Za-z]:\\|\\\\|line:\d)/.test(l));
  const msg = at > 0 ? lines.slice(0, at) : lines.filter((l) => !PS_CONTEXT.test(l));
  return msg.filter(Boolean).slice(0, 2).join(" ");
}

// The flows other than the one converted that disappeared or appeared across the convert (another row converted, say):
// "<Module.Name> (<kind>) is gone" / "... appeared". before, after: [{ id, type, module, name }]; srcId: the flow
// converted (expected gone), madeId: the new one (expected new).
export function otherFlowChanges(before, after, srcId, madeId) {
  const label = (f) => `${f.module}.${f.name} (${f.type === TYPE.nanoflow ? "nanoflow" : "microflow"})`;
  const mine = (f) => f.id === srcId || f.id === madeId; // the read-back's own to judge
  const b = new Map(before.filter((f) => !mine(f)).map((f) => [f.id, f]));
  const a = new Map(after.filter((f) => !mine(f)).map((f) => [f.id, f]));
  return [...[...b.values()].filter((f) => !a.has(f.id)).map((f) => `${label(f)} is gone`),
    ...[...a.values()].filter((f) => !b.has(f.id)).map((f) => `${label(f)} appeared`)];
}

// Whether convert-ui.ps1 got as far as pressing Convert, from what it printed: from there on it may have happened
export const pressBegan = (out) => /^(pressing|invoked) '/m.test(out);
// What the read-back says, { ok, text }. err: what convert-ui.ps1 failed with once the press had begun, or ''. A press that
// failed though the model shows the convert is a success; a failure after it ("invoked", then a question nobody answered) isn't.
export function verdict({ err = "", out = "", to, from, qname, newQname, made, gone, others }) {
  const also = others.length ? `; other flows changed too: ${others.join(", ")} (check the model)` : "";
  if (made && gone && !others.length) {
    const text = `read back: ${newQname} is a new ${to} (${made.id}); the ${from} ${qname} is gone; no other flow changed`;
    if (!err) return { ok: true, text };
    return /^invoked '/m.test(out) ? { ok: false, text: `${err} (but the flow was converted: ${text})` } : { ok: true, text: `pressing Convert didn't end cleanly (${err}), but it went through\n${text}` };
  }
  if (err && !made && !gone && !others.length) return { ok: false, text: `${err} (Convert was pressed; the model still has the ${from} ${qname} and no new ${to}, so it hasn't been converted so far. Look at Studio Pro and the model before retrying)` };
  return { ok: false, text: `${err ? `${err}; ` : ""}after the convert: a new ${to} ${newQname} ${made ? "exists" : "is MISSING"}; the old ${from} ${gone ? "is gone" : "is STILL THERE"}${also}` };
}

// convert-ui.ps1's arguments for a planned convert: the ids are how it tells the flow's row, and its module's, from ones
// that only look like them on 11.17 (SPB-292)
export const uiArgs = (mpr, p, to, modules, moduleIds) => ["-Mpr", mpr, "-Module", p.module, "-Name", p.name, "-To", to, "-Modules", modules.join(","),
  "-DocId", p.src.id, "-ModuleId", moduleIds[p.module] ?? ""];

// every microflow and nanoflow in the saved model, with its module, plus the module names, their ids and the Marketplace
// modules (marketplaceModules)
export async function readFlows(dir) {
  const root = path.join(dir, "mprcontents");
  if (!fs.existsSync(root)) throw new Error(`${dir} has no mprcontents folder: not an MPR v2 app folder`);
  const parents = await containers(dir);
  if (!parents) throw new Error(`could not read the .mpr in ${dir}, so modules are unknown`);
  const units = new Map();
  for (const f of fs.readdirSync(root, { recursive: true })) {
    if (!String(f).endsWith(".mxunit")) continue;
    try { units.set(path.basename(String(f), ".mxunit"), decode(fs.readFileSync(path.join(root, String(f))))); } catch {}
  }
  const moduleOf = (id) => {
    const seen = new Set();
    for (let c = parents.get(id); c && !seen.has(c); c = parents.get(c)) {
      seen.add(c);
      const u = units.get(c);
      if (u && (u.$Type === "Projects$ModuleImpl" || u.$Type === "Projects$Module")) return u.Name;
    }
    return null;
  };
  const flows = [], modules = [], moduleIds = {};
  for (const [id, u] of units) {
    if (u.$Type === TYPE.microflow || u.$Type === TYPE.nanoflow) flows.push({ id, type: u.$Type, module: moduleOf(id), name: u.Name });
    else if (u.$Type === "Projects$ModuleImpl" || u.$Type === "Projects$Module") { modules.push(u.Name); moduleIds[u.Name] = id; }
  }
  return { flows, modules, moduleIds, marketplace: marketplaceModules(units.values()) };
}

function findMpr(dir) {
  const m = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".mpr"));
  if (m.length !== 1) throw new Error(`expected one .mpr in ${dir}, found ${m.length}`);
  return path.join(dir, m[0]);
}

function save(mpr) {
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(AUTO, "save-app.ps1"), "-Mpr", mpr], { encoding: "utf8" });
  // 2 with a document Studio Pro may still hold unsaved isn't a restore point (SPB-301)
  if ((r.status !== 0 && r.status !== 2) || /^NOT SAVED|couldn't be found out/m.test(r.stdout ?? "")) throw new Error(`saving failed: ${(r.stderr || r.stdout || "").trim().split("\n")[0]}`);
  return r.status === 2 ? "saved: nothing was unsaved" : (r.stdout || "").trim(); // 2: the .mpr didn't change, so nothing was unsaved
}

async function main() {
  const { dir, qname, to } = parseArgs(process.argv.slice(2));
  const mpr = findMpr(dir);
  console.log(save(mpr));
  const { flows, modules, moduleIds, marketplace } = await readFlows(dir);
  const p = plan(flows, qname, to);
  const warning = marketplaceWarning(p.module, marketplace);
  if (to === "microflow") {
    // the scan matches by name only, so judge just this flow's own unit (a same-named nanoflow in another module must not refuse it)
    const r = spawnSync("python", [path.join(here, "scan-nanoflows.py"), "--project", dir, "--name", p.name, "--json"], { encoding: "utf8" });
    if (r.status !== 0 && r.status !== 1) throw new Error(`scan-nanoflows.py failed: ${(r.stderr || r.stdout).trim()}`);
    const mine = JSON.parse(r.stdout).find((x) => String(x.unit).includes(p.src.id));
    if (!mine) throw new Error(`scan-nanoflows.py didn't report ${qname} (${p.src.id}); not converting unchecked`);
    if (mine.blockers?.length) throw new Error(`REFUSED: ${qname} holds a nanoflow-only activity (${mine.blockers.join(", ")}); use the skill's Path C`);
  }
  if (warning) console.log(warning);
  const before = new Set(flows.map((f) => f.id));
  const ui = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(AUTO, "convert-ui.ps1"), ...uiArgs(mpr, p, to, modules, moduleIds)], { encoding: "utf8" });
  const out = (ui.stdout || "").trim();
  if (out) console.log(out);
  if (ui.status === 3) { console.log(`NOT CONVERTED: Studio Pro warned that the usages above can't be re-pointed to a ${to}. Ask Josh how to handle them.`); process.exit(3); }
  const err = ui.status === 0 ? "" : psErrorText(ui.stderr) || `exit ${ui.status}`;
  if (err && !pressBegan(out)) throw new Error(`${err} (nothing was converted)`);
  // read back from disk, saving and retrying while Studio Pro finishes
  let made, gone, now;
  for (let i = 0; i < 5; i++) {
    try { save(mpr); } catch (e) { if (!err) throw e; throw new Error(`${err} (Convert was pressed, and whether it went through isn't known: ${e.message}. Look at Studio Pro and the model before retrying)`); }
    now = (await readFlows(dir)).flows;
    made = now.find((f) => f.module === p.module && f.name === p.newName && f.type === TYPE[to] && !before.has(f.id));
    gone = !now.some((f) => f.id === p.src.id);
    if (made && gone) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  // no other flow may have appeared or gone (another row converted instead of, or as well as, this one)
  const v = verdict({ err, out, to, from: p.from, qname, newQname: `${p.module}.${p.newName}`, made, gone, others: otherFlowChanges(flows, now, p.src.id, made?.id) });
  if (!v.ok) throw new Error(v.text);
  console.log(v.text);
  if (warning) console.log(warning);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
