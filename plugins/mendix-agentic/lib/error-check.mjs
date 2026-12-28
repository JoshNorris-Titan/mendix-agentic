// What the error check's clean answers are worth after Studio Pro opens (SPB-293), for hooks/after-tool.mjs,
// check-all.mjs and access-rules.mjs. Two things go wrong there:
//   - Until its checker has looked at the app, Studio Pro answers "no errors" whatever is wrong (seconds as a rule, past
//     85 s once), and its first look can be from before the last change. No answer of its own tells the two apart from a
//     real clean one. So until its checker is known to keep up, a clean answer counts only when Studio Pro's command-line
//     check (mx check; 12 to 37 s with the waits) finds nothing in that document in the saved app, and the same check is clean when it
//     is asked again. No time limit ever stands in for that.
//   - It numbers its checks from 1 again each time it opens. So a number is only compared within one Studio Pro.
// Its checker is taken to keep up (steady) once either of these is seen, and no clean answer has been wrong since:
//   - its check number is two past the one after an mx check (the next one can still belong to an earlier change);
//   - a clean answer agreed with an mx check made EARLY_MS or more after the app was opened. This is all there is on
//     11.12, which has no check numbers, and for an app without a single problem or warning, which shows none.
// From then on Studio Pro's own clean answer counts, asked MARGIN_MS or more after the last change; only a document that
// had an error in the last mx check is compared again. A clean answer mx check shows to be wrong starts all of it over.
// What is known is in .claude/state/last-check.json, by Studio Pro: { seenAt, id, at (the last check number, and when it
// was last seen), steady, number (after the first mx check), mx: { from, files, errors, why }, running: { pid, at } }.
// Of two hooks that write it at the same moment one is lost: that costs another mx check, or a missed "stale".
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { liveWrites, loadLedger, loadSent } from "../hooks/lib.mjs";
import { readShared, writeShared } from "./shared-file.mjs";
import { fact } from "./studio-pro-versions.mjs";

const UNKNOWN_MS = 10 * 60 * 1000, KEEP = 5, STILL_MS = 5000, NO_CHANGE_MS = 20000, MX_MS = 240000, EARLY_MS = 5 * 60000;
// measured on 11.15.0 and 11.17.0: right after a change the answer was the old one, 1.0 to 1.5 s later the new one
const MARGIN_MS = 3000;
export const BUSY = /checking is taking longer than usual/i;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (file) => { try { return JSON.parse(readShared(file)); } catch { return null; } };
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
    writeShared(fileOf(stateDir), JSON.stringify(Object.fromEntries(entries.slice(0, KEEP))));
  } catch {}
}
// A check number just seen: is it stale (the same one as when it was last seen, though a write was made since)? Said once
// for a write: one that changed nothing leaves the number as it was for good.
export function sawNumber(stateDir, studioPro, id) {
  const k = known(stateDir, studioPro);
  learn(stateDir, studioPro, { id, at: Date.now() });
  return k.id === id && k.at > 0 && lastWrite(stateDir) > k.at;
}

// ---- the saved app ----
// The .mpr and its unit files: newest, the latest time among them (one ahead of the clock left out), and a mark that
// changes when one is changed, added, deleted or put back. times: those of the last two minutes.
// looksEndBy: a look that is still going then stops, for a hook that has a time limit (after-tool.mjs). The app then counts as
// changed just now, with a mark that fits no mx check, so nothing is believed by it.
const looked = {};
let lookEnd = Infinity;
export const looksEndBy = (at) => { lookEnd = at; };
export function onDisk(project, keepMs = 500) {
  const c = looked[project.mprPath], now = Date.now(); if (c && Math.abs(now - c.at) < keepMs) return c;
  let newest = 0, sum = 0, files = 0, cut = false; const times = [];
  const see = (f) => { try { const t = fs.statSync(f).mtimeMs; files++; sum += t; if (t <= now) { newest = Math.max(newest, t); if (now - t < 120000) times.push(t); } } catch {} };
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if ((cut ||= Date.now() > lookEnd)) return; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else see(p); } };
  see(project.mprPath); try { walk(path.join(path.dirname(project.mprPath), "mprcontents")); } catch {}
  // from the end of the look, which takes seconds on a large app: from its start it was never kept there
  if (cut) newest = Date.now();
  return (looked[project.mprPath] = { at: Date.now(), newest, times, mark: cut ? null : `${files}:${sum}` });
}
// The writes sessions made, one Studio Pro or a hook refused left out: [{ id, at, sent, returned, late }]. at: before the checks a write goes
// through first, which can hold it for a minute. sent: when they let it go; null when that isn't known. returned: null while it
// is out (SPB-323).
function writesMade(stateDir) {
  const dir = path.dirname(path.dirname(stateDir)), w = loadLedger(dir), sent = loadSent(dir), now = Date.now(); if (w.unread) return null;
  return liveWrites(dir, w).filter((x) => x && !x.failed && x.at <= now).map((x) => { const s = sent.get(x.toolUseId), known = s?.sent >= x.at && s.sent <= now; return { id: x.toolUseId, at: x.at, sent: known ? s.sent : null, returned: known ? s.returned : null, late: !!(known && s.late) }; });
}
// when the last write went out; now, when the record of them can't be read
export const lastWrite = (stateDir) => { const all = stateDir ? writesMade(stateDir) : []; return all ? Math.max(0, ...all.map((x) => x.sent ?? x.at)) : Date.now(); };
// The write calls that an answer about the model, asked for at `asked`, can be from before: those still held by the checks before
// them, those that went out after it, and those that were still on their way (not returned) when it was asked for. null when it
// can't be told. All of it is bounded: without a time of its own a call counts as held for as long as those checks can take (after
// that it never went out, or its time is no longer kept), and one whose return was never noted as on its way for CALL_MS and LATE_MS.
// One that timed out can land for LATE_MS after that. One whose end no hook heard is looked up with `ended` (lib/call-end.mjs): one that
// never went out holds nothing up, one that was declined or stopped is as if it timed out then.
// own: the call that asked, whose writes and checks Studio Pro ran in their order.
// Known limit: no hook says when Josh answers a permission prompt, so a write counts as on its way from before the prompt. One that
// waits there longer than CALL_MS and LATE_MS doesn't hold a clean check up any more.
export const HELD_MS = 90000; // pre-write.mjs's limit (hooks/hooks.json)
export const CALL_MS = 30000; // the connection's own limit on a call, after which it can still land
export const LATE_MS = 20000; // for how long after that (lib/mpr-settle.mjs)
export function sentSince(stateDir, asked, own = null, ended = () => new Map()) {
  const all = writesMade(stateDir), now = Date.now(); if (!all) return null;
  const open = (x) => (!x.sent ? now - x.at < HELD_MS : x.sent > asked || (x.returned ? x.returned + (x.late ? LATE_MS : 0) > asked : now - x.sent < CALL_MS + LATE_MS));
  const out = all.filter((x) => x.id && x.id !== own && open(x)), ends = ended([...new Set(out.filter((x) => !x.returned).map((x) => x.id))]);
  return new Set(out.filter((x) => { const e = ends.get(x.id); return x.returned || !e || (e.ran && e.at + LATE_MS > asked); }).map((x) => x.id));
}
// ms until a clean answer can be from after the last change (as sent, or on disk: some scripts write through the model
// service, which isn't in the hooks' record). Only for a Studio Pro that is known, and keeps up.
export function tooSoon(stateDir, studioPro, project) {
  if (studioPro.startsWith("unknown") || !known(stateDir, studioPro).steady) return 0;
  return Math.max(0, Math.max(lastWrite(stateDir), onDisk(project).newest) + MARGIN_MS - Date.now());
}

// Where mx check says an error is: module ("-" for the project's own), kind and doc ("Microflow", "ACT_Save"; doc null for
// a module's "Domain model" or "Security"). placed: false when it isn't said in a form known here.
const OWN = /^(Domain model|Security|Module settings|Settings|Navigation|System texts)$/i;
export function mxErrors(json) {
  return json.errors.flatMap((e) => (Array.isArray(e?.locations) && e.locations.length ? e.locations : [{}]).map((l) => {
    const module = typeof l?.["module-name"] === "string" && l["module-name"] || null, where = String(l?.["document-name"] ?? "").trim(), [, kind, doc] = where.match(/^([\w ]+?) '([^']+)'$/) ?? [];
    const placed = !!module && (module === "-" || !!doc || OWN.test(where)), shown = [module, where, l?.["element-name"]].filter(Boolean).join(", ");
    return { module, kind: kind ?? where, doc: doc ?? null, placed, text: `[${e?.code}] ${e?.message}${shown ? ` (${shown})` : ""}`.slice(0, 240) };
  }));
}
// mx's errors for documents asked about, { name, type }: "Module.Doc"; "Module" for its domain model (by type), what it has
// of its own, or with everything all in it; any other name the whole app. { here, unplaced (can't be told), elsewhere }
const KINDS = ["microflow", "nanoflow", "rule", "page", "snippet", "layout", "enumeration", "constant", "javaaction"];
const kindOf = (s) => String(s ?? "").split("$").pop().replace(/ /g, "").toLowerCase();
export function errorsIn(errors, docs, everything = false) {
  const out = { here: [], unplaced: [], elsewhere: [] };
  const at = (e, { name, type }) => {
    const [, m, d] = String(name).toLowerCase().match(/^(\w+)(?:\.(\w+))?$/) ?? [];
    if (!m) return "here";
    if (!e.module) return "unplaced";
    if (e.module.toLowerCase() !== m) return "elsewhere";
    if (!d && everything && !type) return "here";
    if (!e.placed) return "unplaced";
    if (!d) return !e.doc && (kindOf(type) !== "domainmodel" || kindOf(e.kind) === "domainmodel") ? "here" : "elsewhere";
    const other = KINDS.includes(kindOf(type)) && KINDS.includes(kindOf(e.kind)) && kindOf(type) !== kindOf(e.kind);
    return e.doc?.toLowerCase() === d && !other ? "here" : "elsewhere";
  };
  for (const e of errors) { const where = docs.map((d) => at(e, d)); out[["here", "unplaced", "elsewhere"].find((w) => where.includes(w)) ?? "elsewhere"].push(e); }
  return out;
}
// mx check on the app as saved once its last change is on disk: { from, files, errors } or { from, files, why }. from: it
// covers every change before then.
async function mxCheck(root, stateDir, project) {
  const { mxPath } = await import("./mx-path.mjs"), { installDir } = await import("../skills/open-studio-pro/scripts/launch.mjs");
  const { unsavedWrites } = await import("../skills/studio-pro-authoring/scripts/mx-check.mjs");
  const now = () => ({ from: Date.now(), files: onDisk(project).mark }), why = (t) => ({ ...now(), why: t });
  const mx = mxPath({ installed: `${installDir(project)}/modeler/mx.exe` });
  if (mx.missing) return why(`mx check can't run: ${mx.missing}`);
  // a write Studio Pro saved by itself can stay in the write log as unsaved; save-app.ps1 then finds Save All greyed out
  const tried = read(path.join(stateDir, "save-attempt.json")), nothingLeft = tried?.nothingToSave === true && tried.at > lastWrite(stateDir);
  if (fact(project.studioProVersion, "savesWrites") !== true && !nothingLeft && unsavedWrites(root).length) return why(`mx check reads the saved app, and a write on ${project.studioProVersion || "this version"} can wait for a save. Save first (skills/autonomous/scripts/save-app.ps1 -Mpr "${project.mprPath}" -StateDir "${stateDir}"), then run the same check again`);
  // the change is on disk (or, 20 s after it was sent, it changed nothing there), and the disk is still
  for (const t0 = Date.now(); Date.now() - t0 < 60000; await pause(1000)) { const d = onDisk(project).newest, w = lastWrite(stateDir), t = Date.now(); if (t - d >= STILL_MS && (d >= w || t - w >= NO_CHANGE_MS)) break; }
  const at = now(), out = path.join(stateDir, `mx-check-${process.pid}.json`);
  try {
    let r;
    try { r = await new Promise((ok, no) => { const p = spawn(mx.mx, ["check", "-j", out, project.mprPath], { windowsHide: true, timeout: MX_MS }); let said = ""; p.stdout.on("data", (d) => (said += d)); p.stderr.on("data", (d) => (said += d)); p.on("error", no); p.on("close", (code, signal) => (signal ? no(new Error(`stopped after ${MX_MS / 1000} s`)) : ok({ code, said }))); }); }
    catch (e) { return { ...at, why: `mx check didn't finish: ${e.message}` }; }
    // no errors counts only as mx-check.mjs takes it: exit 0, and no other number of errors said
    const errors = read(out)?.errors, count = Number(r.said.match(/The app contains:\s*(\d+)\s+errors?/i)?.[1] ?? 0);
    if (Array.isArray(errors) && (errors.length || (r.code === 0 && !count))) return { ...at, errors: mxErrors({ errors }) };
    return { ...at, why: `mx check gave no result it can be judged by (exit ${r.code}; is studioProVersion the version that last saved the app?): ${(r.said.match(/^ERROR.*$/m)?.[0] ?? r.said.trim()).trim().slice(0, 300)}` };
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
const covers = (stateDir, project, mx) => !!mx && mx.from > lastWrite(stateDir) && mx.files === onDisk(project).mark;
// What believed() goes by, read once for many documents judged at the same moment: read again for each, 150 of them took a
// hook on a busy machine 6 s (SPB-329). What it learns counts for the ones after it.
export function oneLook(stateDir, studioPro, project) {
  const k = known(stateDir, studioPro); let covered;
  return { k, covers: () => (covered ??= covers(stateDir, project, k.mx)), learn(what) { if (Object.keys(what).some((n) => (k[n] ?? null) !== what[n])) learn(stateDir, studioPro, what); Object.assign(k, what); } };
}
// Studio Pro answered clean for `docs`. { ok: true } believed; { errors } mx check finds these in them; { why } mx check
// can't tell; {} not known yet. elsewhere: mx check's errors in other documents.
export function believed(stateDir, studioPro, project, docs, everything, look = oneLook(stateDir, studioPro, project)) {
  const { k } = look, found = errorsIn(k.mx?.errors ?? [], docs, everything);
  if (k.steady && !found.here.length) return { ok: true };
  if (!look.covers()) return {};
  if (!k.mx.errors) return { why: k.mx.why ?? "mx check gave no result" };
  const elsewhere = found.elsewhere.map((e) => e.text);
  if (found.here.length) { look.learn({ steady: false, number: null }); return { errors: found.here.map((e) => e.text), elsewhere }; }
  if (found.unplaced.length) return { why: `mx check lists ${found.unplaced.length} error(s) without a place it can be told by, so they can be in this document: ${some(found.unplaced.map((e) => e.text))}`, elsewhere };
  if (k.mx.from - Number(studioPro.split("@")[1]) >= EARLY_MS) look.learn({ steady: true });
  return { ok: true, elsewhere };
}
export const some = (list, n = 5) => list.slice(0, n).join("; ") + (list.length > n ? `; and ${list.length - n} more` : "");
// Finds out, for the model as it is now: sees by its number that the checker keeps up, else runs mx check (or waits for
// the one that is running). Afterwards believed() has an answer.
export async function findOut({ root, stateDir, project, studioPro, kind, ask }) {
  if (studioPro.startsWith("unknown")) return;
  for (const was = known(stateDir, studioPro).steady; ;) {
    const k = known(stateDir, studioPro);
    if ((k.steady && !was) || (covers(stateDir, project, k.mx) && !k.mx.why)) return;
    if (k.running && k.running.pid !== process.pid && alive(k.running.pid) && Date.now() - k.running.at < MX_MS + 90000) { await pause(500); continue; }
    const n = k.number ? await runNumber(kind, ask) : null;
    if (!k.steady && n && n >= k.number + 2) { learn(stateDir, studioPro, { steady: true }); return; }
    learn(stateDir, studioPro, { running: { pid: process.pid, at: Date.now() } });
    const mx = await mxCheck(root, stateDir, project);
    learn(stateDir, studioPro, { running: null, mx, number: k.number ?? await runNumber(kind, ask) });
    return;
  }
}
// For a script with time to spare. { ok: true } believed; { again: true } found out, or waited for, just now: ask Studio
// Pro again first; { errors: [text] } mx check's, in the saved app; { why } can't be known, and what to do.
export async function cleanCounts(o) {
  const look = () => believed(o.stateDir, o.studioPro, o.project, o.docs, o.everything);
  let b = look();
  const left = b.ok ? tooSoon(o.stateDir, o.studioPro, o.project) : 0;
  if (left) { await pause(left); return { again: true }; }
  if (!b.ok && !b.errors && !o.studioPro.startsWith("unknown")) { await findOut(o); b = look(); if (b.ok) return { again: true, elsewhere: b.elsewhere }; }
  return b.ok || b.errors ? b : { why: whyNot(o, b), elsewhere: b.elsewhere };
}
export const whyNot = ({ studioPro, project }, b) => `${studioPro.startsWith("unknown:")
  ? `the connection asked is on port ${studioPro.slice(8)}, not this project's ${project?.mcpPort ?? "(no mcpPort set)"}, so there is no saved app to compare it with. Run it from that app's own workspace`
  : studioPro === "unknown" ? `no running Studio Pro is named in ${project?.mprPath ? `${project.mprPath}.lock` : "the app's .mpr.lock"}, so there is no knowing which app answered. Open the app with the open-studio-pro skill, then check again`
  : `${b.why ?? "the app was still being changed while mx check ran. Check again once the writes are done"}`}. If that can't be put right, park the document (skills/studio-pro-authoring/scripts/park.mjs <name> --reason "<why>") and tell Josh`;

// Starts findOut in a process of its own: a hook has 30 s, and mx check on a large app takes longer.
export function findOutInBackground(root, port, kind) {
  spawn(process.execPath, [fileURLToPath(new URL("./error-check-run.mjs", import.meta.url)), root, String(port ?? ""), kind], { detached: true, stdio: "ignore", windowsHide: true }).unref();
}
