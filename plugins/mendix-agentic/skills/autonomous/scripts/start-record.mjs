// What each start of the app did to its Java and JavaScript action files, kept for the ticket (SPB-299). Starting an app
// can make Studio Pro write javasource|javascriptsource/<module>/actions/* again, and afterwards nothing in a file says
// who wrote it. So a hands-off run's two ways to start the app (run-app.ps1 and studio-pro-authoring's app-run.mjs) call
// this right before Studio Pro is told to run and again however that start ends; set-aside.mjs judges by the record alone.
// <state>/tickets/<ticket>-starts.json:
//   { version, open, files: { <file>: { from, left, lost, kept, putBack } } }   only files a start changed
//   from     the git blob the file equalled in the last commit before the start(s), or null: it already differed
//   left     sha256 of what the last start that changed it left, or "gone"
//   lost     the text outside the USER CODE and EXTRA CODE marks that those starts dropped
//   kept     where the file as it was before the start is kept, when no commit has it (<ticket>-starts/)
//   putBack  set-aside.mjs has put it back for a commit
//   open     what `before` saw, until `after`: a start that was killed leaves it, and then nobody knows who changed what
//   cut      { <file>: { left, lost, kept } }: what differed when a later start found such an `open`, only to name lost text
// A start never changes the code between the marks, so where that changed too, somebody edited the file meanwhile and
// `from` is null. An edit outside the marks made during a start can't be told from the start's own: don't edit then.
// Written whole or not at all (a temporary file, renamed). A record that can't be read is moved aside, never guessed at.
// In a session Josh drives, those two note their starts too, in <state>/session-starts.json (the same shape, no ticket), and
// say nothing when that fails. No commit goes by that one: it only lets start.mjs and merge.mjs tell a file a start wrote
// from an edit, together with what changed in it (set-aside.mjs sessionWrote; SPB-307). A start by hand in Studio Pro isn't on record anywhere.
// After a start, what such a session left (copies, entries of its record) that is over 90 days old and nobody needs any more is
// removed (old-copies.mjs, SPB-324); an entry's `at` is that script's.
// Usage: node start-record.mjs before|after    silent when it worked, but for a note when old copies couldn't be looked through
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeShared } from "../../../lib/shared-file.mjs";

export const ACTION = /^(javasource|javascriptsource)\/([^/]+)\/actions\/([^/]+)\.(java|js)$/i;
export const git = (dir, args, opts = {}) => execFileSync("git", ["-C", dir, "--literal-pathspecs", "-c", "core.quotepath=off", ...args], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "pipe"], ...opts });
const list = (s) => s.split("\0").filter(Boolean);
// Tracked action files that differ from the last commit. Read for real, through an index of their own: git's usual one trusts a
// file's size and time, so a file it could never call unchanged (committed with other line ends than .gitattributes asks
// for) would count as unchanged now and as changed once a start had written it.
const readFresh = (checkout, read) => {
  const index = path.join(os.tmpdir(), `mx-actions-${process.pid}-${randomUUID()}`), env = { ...process.env, GIT_INDEX_FILE: index };
  try {
    git(checkout, ["read-tree", "HEAD"], { env });
    return list(git(checkout, [...read, "--", "javasource", "javascriptsource"], { env })).filter((f) => ACTION.test(f));
  } finally { for (const f of [index, `${index}.lock`]) fs.rmSync(f, { force: true }); }
};
export const changedFiles = (checkout) => readFresh(checkout, ["diff", "--relative", "--no-renames", "--name-only", "-z", "HEAD"]);
// the action files the last commit doesn't have, git add'ed or not; ignored ones aren't in a commit either
export const newFiles = (checkout) => readFresh(checkout, ["ls-files", "--others", "--exclude-standard", "-z"]);
// a commit's action files: Map file -> blob
export const committed = (checkout, rev = "HEAD") => new Map(list(git(checkout, ["ls-tree", "-r", "-z", rev, "--", "javasource", "javascriptsource"])).map((l) => l.match(/^\d+ blob ([0-9a-f]+)\t([\s\S]+)$/)).filter((m) => m && ACTION.test(m[2])).map((m) => [m[2], m[1]]));
// blobs' texts: Map id -> text
export function blobTexts(checkout, ids) {
  const want = [...new Set(ids)], out = new Map(); if (!want.length) return out;
  const b = Buffer.from(git(checkout, ["cat-file", "--batch"], { encoding: "latin1", input: `${want.join("\n")}\n` }), "latin1");
  for (let at = 0, i = 0; i < want.length; i++) { const nl = b.indexOf(10, at), n = Number(b.toString("latin1", at, nl).split(" ")[2]); if (!Number.isInteger(n)) throw new Error(`git has no ${want[i]}`); out.set(want[i], b.toString("utf8", nl + 1, nl + 1 + n)); at = nl + n + 2; }
  return out;
}
export const hash = (checkout, f) => { try { return createHash("sha256").update(fs.readFileSync(path.join(checkout, f))).digest("hex"); } catch (e) { if (e.code === "ENOENT") return "gone"; throw e; } };
// every action file on disk -> its hash, by the name git has for it where the two differ only in case, or one file would be two
function scan(checkout, blobs) {
  const files = {}, inGit = new Map([...blobs.keys()].map((f) => [f.toLowerCase(), f])), dirs = (d) => { try { return fs.readdirSync(path.join(checkout, d), { withFileTypes: true }); } catch (e) { if (e.code === "ENOENT") return []; throw e; } };
  for (const top of ["javasource", "javascriptsource"]) for (const m of dirs(top)) if (m.isDirectory()) for (const x of dirs(`${top}/${m.name}/actions`)) { const f = `${top}/${m.name}/actions/${x.name}`; if (x.isFile() && ACTION.test(f)) { const g = inGit.get(f.toLowerCase()); files[g && !blobs.has(f) && fs.existsSync(path.join(checkout, g)) ? g : f] = hash(checkout, f); } }
  return files;
}

// ---- text, read as latin1 so that no byte is lost whatever a file's encoding ----
const BLOCK = /^[ \t]*\/\/ BEGIN (USER|EXTRA) CODE[ \t]*\n([\s\S]*?)^[ \t]*\/\/ END \1 CODE[ \t]*$/gm;
const lf = (t) => t.replace(/\r\n/g, "\n");
const code = (t) => [...lf(t).matchAll(BLOCK)].map((m) => [m[1], m[2]]).filter(([, x]) => x.trim()).sort(([a], [b]) => (a < b ? -1 : 1));
// a line as its words and signs, so that only the layout may differ; what is in quotes counts as it is
const words = (l) => (l.match(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|[\w$\x80-\xff]+|[^\s]/g) ?? []).join(" ");
// the lines outside the marks of `was` that `now` no longer has outside them
export function dropped(was, now) {
  const out = (t) => lf(t).replace(BLOCK, ""), text = ` ${words(out(now))} `, need = new Map(), gone = [];
  for (const l of out(was).split("\n")) {
    const w = words(l); if (!/[\w\x80-\xff]/.test(w)) continue;
    const n = (need.get(w) ?? 0) + 1; need.set(w, n);
    if (text.split(` ${w} `).length - 1 < n) gone.push(l.trim());
  }
  return gone;
}

// ---- the record ----
export const recordFile = (cfg, ticket) => path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}-starts.json`);
export const sessionFile = (cfg) => path.join(path.dirname(cfg.currentTicketFile), "session-starts.json");
const str = (x) => typeof x === "string", map = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const sound = (r) => map(r) && r.version === 1 && map(r.files) && (r.open === null || (map(r.open) && ["files", "from", "kept"].every((k) => map(r.open[k])))) &&
  (r.cut === undefined || (map(r.cut) && Object.values(r.cut).every((e) => map(e) && str(e.left) && Array.isArray(e.lost) && e.lost.every(str)))) &&
  Object.entries(r.files).every(([f, e]) => ACTION.test(f) && map(e) && (e.from === null || str(e.from)) && str(e.left) && Array.isArray(e.lost) && e.lost.every(str));
// -> { rec } or { rec: null, why }
export function readRecord(file) {
  let t; try { t = fs.readFileSync(file, "utf8"); } catch (e) { return { rec: null, why: e.code === "ENOENT" ? "no start of the app was recorded" : `the record of the starts can't be read: ${e.message}` }; }
  try { const rec = JSON.parse(t); if (sound(rec)) return { rec, why: null }; } catch {}
  return { rec: null, why: `the record of the starts is damaged (${file})` };
}
export function writeWhole(file, data) { fs.mkdirSync(path.dirname(file), { recursive: true }); writeShared(file, `${JSON.stringify(data, null, 1)}\n`); }
// a copy of the file as it is, by its path; one already kept with the same bytes is enough, and counts as kept now
// (old-copies.mjs goes by that date). -> where
export function keepCopy(from, to) {
  const bytes = fs.readFileSync(from); fs.mkdirSync(path.dirname(to), { recursive: true });
  for (let i = 1; ; i++) {
    const at = i === 1 ? to : `${to}.${i}`;
    if (!fs.existsSync(at)) { fs.writeFileSync(at, bytes); return at; }
    if (fs.readFileSync(at).equals(bytes)) try { const now = new Date(); fs.utimesSync(at, now, now); return at; } catch { /* its date can't be set: a new copy */ }
  }
}
// What changed since a start that never ended began, and what is gone from it outside the marks: that start's doing or an
// edit since, so it decides nothing about a file; { file: { from: null, left, lost, kept } }
export function cutShort(checkout, rec) {
  const all = { ...rec.cut }, o = rec.open; if (!o) return all;
  const now = scan(checkout, committed(checkout));
  for (const f of Object.keys(o.files)) {
    const left = now[f] ?? "gone"; if (o.files[f] === left) continue;
    let lost; try { const was = o.from[f] ? git(checkout, ["cat-file", "blob", o.from[f]], { encoding: "latin1" }) : fs.readFileSync(o.kept[f], "latin1"); lost = left === "gone" ? [] : dropped(was, fs.readFileSync(path.join(checkout, f), "latin1")); }
    catch { lost = ["(its text before that start can't be read)"]; }
    const kept = o.kept[f] ?? all[f]?.kept; all[f] = { from: null, left, lost: [...new Set([...(all[f]?.lost ?? []), ...lost])], ...(kept ? { kept } : {}) };
  }
  return all;
}
export function before(checkout, file) {
  const { rec, why } = readRecord(file);
  if (!rec && fs.existsSync(file)) fs.renameSync(file, `${file}.damaged-${Date.now()}`);
  const blobs = committed(checkout), differ = new Set(changedFiles(checkout)), files = scan(checkout, blobs), from = {}, kept = {};
  for (const f of Object.keys(files)) if (blobs.has(f) && !differ.has(f)) from[f] = blobs.get(f); else kept[f] = keepCopy(path.join(checkout, f), path.join(file.replace(/\.json$/, ""), f));
  writeWhole(file, { version: 1, files: rec?.files ?? {}, cut: rec ? cutShort(checkout, rec) : {}, open: { at: new Date().toISOString(), files, from, kept } });
  return why;
}
export function after(checkout, file) {
  const { rec, why } = readRecord(file); if (!rec) throw new Error(why);
  const o = rec.open; if (!o) return;
  const now = scan(checkout, committed(checkout));
  for (const f of new Set([...Object.keys(o.files), ...Object.keys(now)])) {
    const left = now[f] ?? "gone"; if (o.files[f] === left) continue;
    if (!o.files[f]) { rec.files[f] = { from: null, left, lost: [] }; continue; } // a new file: the ticket's action, or one that had none
    const prior = rec.files[f]?.left === o.files[f] ? rec.files[f] : null; // one start after another, nobody in between
    const was = o.from[f] ? git(checkout, ["cat-file", "blob", o.from[f]], { encoding: "latin1" }) : fs.readFileSync(o.kept[f], "latin1");
    const is = left === "gone" ? "" : fs.readFileSync(path.join(checkout, f), "latin1");
    const edited = left !== "gone" && JSON.stringify(code(was)) !== JSON.stringify(code(is)), kept = o.kept[f] ?? prior?.kept;
    rec.files[f] = { from: edited ? null : prior ? prior.from : o.from[f] ?? null, left, lost: left === "gone" ? [] : [...new Set([...(rec.files[f]?.lost ?? []), ...dropped(was, is)])], ...(kept ? { kept } : {}) };
  }
  writeWhole(file, { ...rec, open: null });
}

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const step = process.argv[2], hands = !!process.env.MENDIX_AUTONOMOUS_RUN;
  try {
    if (!["before", "after"].includes(step)) throw new Error("usage: node start-record.mjs before|after");
    const { cfg, currentTicket } = await import("./approvals.mjs"), ticket = currentTicket();
    const file = hands ? ticket && recordFile(cfg, ticket) : sessionFile(cfg);
    if (file) (step === "before" ? before : after)(cfg.checkout, file);
    // none removed, or not all, is no fault of this start: it is said, and the next one looks again. Not awaited: it loads this file, which would wait for itself
    if (step === "after") import("./old-copies.mjs").then((m) => m.removeOldCopies(cfg)).catch((e) => console.error(`note: the old copies of action files (session-starts, session-set-aside) stay, for ${String(e.message).split("\n")[0]}. The start isn't affected; put that right or remove it, and the next start removes them`));
  } catch (e) { if (hands) console.error(`warn: what this start does to the action files isn't recorded (${String(e.message).split("\n")[0]}); any it writes are committed whole and named`); process.exit(1); }
}
