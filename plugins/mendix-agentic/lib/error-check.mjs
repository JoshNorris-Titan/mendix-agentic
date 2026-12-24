// What the error check's clean answers are worth after Studio Pro opens (SPB-293), for hooks/after-tool.mjs,
// check-all.mjs and access-rules.mjs. Two things go wrong there:
//   - Until its checker has looked at the app, Studio Pro answers "no errors" whatever is wrong (seconds as a rule, past
//     85 s once), and its first look can be from before the last change. No answer of its own tells the two apart from a
//     real clean one. So until its checker is known to keep up, a clean answer counts only when Studio Pro's command-line
//     check (mx check, about 10 s) finds nothing in that document in the saved app, and the same check is clean when it
//     is asked again. No time limit ever stands in for that.
//   - It numbers its checks from 1 again each time it opens. So a number is only compared within one Studio Pro.
// "Keeps up" (steady) is known once the number is two past the one seen after the first mx check: the next one can still
// belong to a change made before it, the one after that can't.
// 11.12's check has no numbers; there only the first clean answer is compared with an mx check.
// What is known is in .claude/state/last-check.json, by Studio Pro: { seenAt, id, at (the last check number, and when it
// was first seen), steady, number (after the first mx check), mx: { from, errors, why }, running: { pid, at } }.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fact } from "./studio-pro-versions.mjs";

const UNKNOWN_MS = 10 * 60 * 1000, KEEP = 5, STILL_MS = 5000, NO_CHANGE_MS = 20000, MX_MS = 240000;
export const BUSY = /checking is taking longer than usual/i;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

// Which Studio Pro has the project's app open, as "<pid>@<when it opened the app>": the .mpr.lock's process and the
// file's time (Studio Pro writes it once, as it opens the app). "unknown" when there is no lock, or its process is gone.
// `port`: the connection really asked; on another port than the project's, the lock says nothing about it.
export function studioProNow(project, port = null) {
  if (port && project?.mcpPort && port !== project.mcpPort) return `unknown:${port}`;
  try {
    const lock = `${project.mprPath}.lock`, pid = Number(JSON.parse(fs.readFileSync(lock, "utf8").replace(/^\uFEFF/, "")).ProcessId);
    return pid && alive(pid) ? `${pid}@${Math.round(fs.statSync(lock).mtimeMs)}` : "unknown";
  } catch { return "unknown"; }
}

// ---- what is known of one Studio Pro ----
const fileOf = (stateDir) => path.join(stateDir, "last-check.json");
const all = (stateDir) => { const r = stateDir && read(fileOf(stateDir)); return r && typeof r === "object" && !Array.isArray(r) ? r : {}; };
// One that can't be told apart from the next is only believed for ten minutes. A time in the future (the clock was put
// back) is no time at all.
export function known(stateDir, studioPro, now = Date.now()) {
  const r = all(stateDir)[studioPro];
  if (!r || typeof r !== "object" || (studioPro.startsWith("unknown") && !(now - r.seenAt < UNKNOWN_MS && r.seenAt <= now + 1000))) return {};
  return { ...r, ...(r.at > now ? { at: 0 } : {}), ...(r.mx?.from > now ? { mx: undefined } : {}) };
}
export function learn(stateDir, studioPro, what) {
  if (!stateDir) return;
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    const now = Date.now(), entries = Object.entries({ ...all(stateDir), [studioPro]: { ...known(stateDir, studioPro), ...what, seenAt: now } }).filter(([, r]) => r && typeof r === "object");
    entries.sort(([, a], [, b]) => (b.seenAt ?? 0) - (a.seenAt ?? 0));
    const f = fileOf(stateDir), tmp = `${f}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(entries.slice(0, KEEP))));
    // Windows refuses it while another hook has the file open
    for (let n = 0; ; n++) try { fs.renameSync(tmp, f); break; } catch (e) { if (n === 20) { fs.rmSync(tmp, { force: true }); throw e; } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); }
  } catch {}
}
// A check number just seen: is it stale (the same one as before, though the model was written since it was first seen)?
export function sawNumber(stateDir, studioPro, id, project) {
  const k = known(stateDir, studioPro);
  if (k.id === id) return k.at > 0 && changedAt(stateDir, project, 3000) > k.at;
  learn(stateDir, studioPro, { id, at: Date.now() });
  return false;
}

// ---- the saved app ----
// When the model was last changed: by a write the hooks recorded, or on disk (the scripts that write through the model
// service aren't in that record). lag: a write reaches the disk a moment after it, so that much is taken off its time.
const looked = {};
function onDisk(project) {
  const c = looked[project.mprPath]; if (c && Math.abs(Date.now() - c.at) < 500) return c.newest;
  let newest = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else newest = Math.max(newest, fs.statSync(p).mtimeMs); } };
  try { walk(path.join(path.dirname(project.mprPath), "mprcontents")); } catch {}
  if (!newest) try { newest = fs.statSync(project.mprPath).mtimeMs; } catch {}
  looked[project.mprPath] = { at: Date.now(), newest };
  return newest;
}
const lastWrite = (stateDir) => { const w = stateDir && read(path.join(stateDir, "ledger.json"))?.writes; return Math.max(0, ...(Array.isArray(w) ? w : []).filter((x) => x && !x.failed && x.at <= Date.now()).map((x) => x.at)); };
const changedAt = (stateDir, project, lag = 0) => Math.max(lastWrite(stateDir), project?.mprPath ? onDisk(project) - lag : 0);

// mx's errors that are in one of `names` ("Module.Doc", "Module" for its domain model and security, anything else the
// whole app). wide: a name is a prefix, and a module's name means everything in it, as 11.15's and 11.17's checks take it.
export function errorsIn(errors, names, wide = false) {
  return errors.filter((e) => names.some((n) => {
    const [, m, d] = String(n).toLowerCase().match(/^([\w]+)(?:\.([\w]+))?$/) ?? [];
    if (!m) return true;
    if (e.module?.toLowerCase() !== m) return false;
    const doc = e.doc?.toLowerCase();
    return d ? !!doc && (wide ? doc.startsWith(d) : doc === d) : wide || !doc;
  }));
}
export function mxErrors(json) {
  return json.errors.flatMap((e) => (e.locations?.length ? e.locations : [{}]).map((l) => ({
    module: l["module-name"] || null, doc: String(l["document-name"] ?? "").match(/'([^']+)'\s*$/)?.[1] ?? null,
    text: `[${e.code}] ${e.message}${l["document-name"] ? ` (${[l["module-name"], l["document-name"], l["element-name"]].filter(Boolean).join(", ")})` : ""}`.slice(0, 240) })));
}
// mx check on the app as saved once its last change is on disk: { from, errors } or { from, why }. from: it covers
// every change before then.
async function mxCheck(root, stateDir, project) {
  const { mxPath } = await import("./mx-path.mjs"), { installDir } = await import("../skills/open-studio-pro/scripts/launch.mjs");
  const { unsavedWrites } = await import("../skills/studio-pro-authoring/scripts/mx-check.mjs");
  const why = (t) => ({ from: Date.now(), why: t });
  const mx = mxPath({ installed: `${installDir(project)}/modeler/mx.exe` });
  if (mx.missing) return why(`mx check can't run: ${mx.missing}`);
  if (fact(project.studioProVersion, "savesWrites") !== true && unsavedWrites(root).length) return why(`mx check reads the saved app, and a write on ${project.studioProVersion || "this version"} can wait for a save. Save first (skills/autonomous/scripts/save-app.ps1 -Mpr "${project.mprPath}" -StateDir "${stateDir}")`);
  // the change is on disk (or, 20 s after it was sent, it changed nothing there), and the disk is still
  for (const t0 = Date.now(); Date.now() - t0 < 60000; await pause(1000)) { const d = onDisk(project), w = lastWrite(stateDir), now = Date.now(); if (now - d >= STILL_MS && (d >= w || now - w >= NO_CHANGE_MS)) break; }
  const from = Date.now(), out = path.join(stateDir, `mx-check-${process.pid}.json`);
  try {
    let said = "";
    try { said = await new Promise((ok, no) => { const p = spawn(mx.mx, ["check", "-j", out, project.mprPath], { windowsHide: true, timeout: MX_MS }); let t = ""; p.stdout.on("data", (d) => (t += d)); p.stderr.on("data", (d) => (t += d)); p.on("error", no); p.on("close", (code, signal) => (signal ? no(new Error(`stopped after ${MX_MS / 1000} s`)) : ok(t))); }); }
    catch (e) { return { from, why: `mx check didn't finish: ${e.message}` }; }
    const json = read(out) ?? (() => { try { return JSON.parse(fs.readFileSync(out, "utf8").replace(/^\uFEFF/, "")); } catch { return null; } })();
    return Array.isArray(json?.errors) ? { from, errors: mxErrors(json) } : { from, why: `mx check gave no result (is studioProVersion the version that last saved the app?): ${(said.match(/^ERROR.*$/m)?.[0] ?? said.trim()).trim().slice(0, 300)}` };
  } finally { fs.rmSync(out, { force: true }); }
}

// ---- is a clean answer to be believed? ----
// The number of the checker's last run, from a list of problems of every severity (nearly every app has a warning
// somewhere); null when there is none, or for any answer that isn't such a list.
export async function runNumber(kind, ask) {
  if (kind !== "script" && kind !== "filters") return null;
  try {
    const t = String(kind === "script" ? await ask("lisp_run_script", { script: "(check-errors :severities (error warning deprecation))" }) : await ask("ped_check_errors", { filters: { severities: ["error", "warning", "deprecation"] } }));
    return Number(t.match(/^\s*Listing problems[\s\S]*?Check ID:\s*(\d+)/)?.[1] ?? t.match(/\(problems[\s\S]*:check\s+(\d+)/)?.[1]) || null;
  } catch { return null; }
}
const covers = (stateDir, project, mx) => !!mx && mx.from > changedAt(stateDir, project);
// { ok: true } yes; { errors } mx check finds these in it; { why } mx check can't tell; {} not known yet
export function believed(stateDir, studioPro, project, names, wide) {
  const k = known(stateDir, studioPro);
  if (k.steady) return { ok: true };
  if (!covers(stateDir, project, k.mx)) return {};
  if (!k.mx.errors) return { why: k.mx.why ?? "mx check gave no result" };
  const errors = errorsIn(k.mx.errors, names, wide);
  return errors.length ? { errors } : { ok: true };
}
// Finds out, for the model as it is now: sees whether the checker keeps up, else runs mx check (or waits for the one
// that is running, until `until`). Afterwards believed() has an answer, unless the time ran out.
// 11.12 on a version whose writes wait for a save (11.12.2): neither numbers nor an app on disk to go by. Its first check
// has only been seen to wait for the checker, not to answer for it, so there the check is just asked again.
export async function findOut({ root, stateDir, project, studioPro, kind, ask, until = Infinity }) {
  if (studioPro.startsWith("unknown")) return;
  const saves = fact(project.studioProVersion, "savesWrites") === true;
  if (kind === "documents" && !saves) { await pause(STILL_MS); learn(stateDir, studioPro, { steady: true }); return; }
  for (;;) {
    const k = known(stateDir, studioPro);
    if (k.steady || covers(stateDir, project, k.mx) && !k.mx.why) return;
    if (k.running && k.running.pid !== process.pid && alive(k.running.pid) && Date.now() - k.running.at < MX_MS + 90000) { if (Date.now() >= until) return; await pause(500); continue; }
    // 11.12 has no numbers: a change made after its first mx check is left to Studio Pro's own answer, asked again
    if (kind === "documents" && k.mx?.errors) { learn(stateDir, studioPro, { steady: true }); return; }
    const n = k.number ? await runNumber(kind, ask) : null;
    if (n && n >= k.number + 2) { learn(stateDir, studioPro, { steady: true }); return; }
    learn(stateDir, studioPro, { running: { pid: process.pid, at: Date.now() } });
    const mx = await mxCheck(root, stateDir, project);
    learn(stateDir, studioPro, { running: null, mx, number: k.number ?? await runNumber(kind, ask) });
    return;
  }
}
// For a script with time to spare. { ok: true, again } believed (again: it was found out just now, so ask again first);
// { errors: [text] } mx check's, in the saved app; { why } can't be known, and what to do.
export async function cleanCounts(o) {
  const look = () => believed(o.stateDir, o.studioPro, o.project, o.names, o.wide);
  let b = look(), again = false;
  if (!b.ok && !b.errors && !o.studioPro.startsWith("unknown")) { await findOut(o); b = look(); again = true; }
  return b.ok ? { ok: true, again } : b.errors ? { errors: b.errors.map((e) => e.text) } : { why: whyNot(o, b) };
}
export const whyNot = ({ studioPro, project }, b) => studioPro.startsWith("unknown:")
  ? `the connection asked is on port ${studioPro.slice(8)}, not this project's ${project?.mcpPort ?? "(no mcpPort set)"}, so there is no saved app to compare it with. Run it from that app's own workspace`
  : studioPro === "unknown" ? `no running Studio Pro is named in ${project?.mprPath ? `${project.mprPath}.lock` : "the app's .mpr.lock"}, so there is no knowing which app answered. Open the app with the open-studio-pro skill, then check again`
  : `${b.why ?? "the app was still being changed while mx check ran. Check again once the writes are done"}`;

// Starts findOut in a process of its own: a hook has 30 s, and mx check on a large app takes longer.
export function findOutInBackground(root, port, kind) {
  spawn(process.execPath, [fileURLToPath(new URL("./error-check-run.mjs", import.meta.url)), root, String(port ?? ""), kind], { detached: true, stdio: "ignore", windowsHide: true }).unref();
}
