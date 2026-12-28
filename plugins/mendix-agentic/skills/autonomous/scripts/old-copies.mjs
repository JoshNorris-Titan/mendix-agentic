// Removes old copies from the two folders a session Josh drives fills (SPB-324): <state>/session-starts/ (action files as they
// were before a start of the app, start-record.mjs) and <state>/session-set-aside/ (generated files put back before a ticket or
// a merge). Nothing else ever took one away. Run after every start on record, by start-record.mjs.
// A copy can be the only one left of somebody's edit, so one goes only when all of this holds:
//   - it was last kept over KEEP_DAYS days ago (a copy kept again as it is counts from then, keepCopy)
//   - it has the path and name such a copy gets, is a plain file, and no folder on the way to it is a link
//   - it isn't as new as a ticket in progress (from a day before that ticket's start), nor named in its record
//   - no start still open needs it, and the file it is of has no uncommitted change now
// What can't be read keeps them all. A ticket is in progress when it is the current one and its run hasn't ended as done, or
// when something of it was written in the last KEEP_DAYS days. The records themselves, the tickets' own folders and emptied
// folders stay.
import fs from "node:fs";
import path from "node:path";
import { ACTION, changedFiles, newFiles, readRecord, sessionFile } from "./start-record.mjs";

export const KEEP_DAYS = 90;
const DAY = 86400000, slash = (f) => f.replaceAll("\\", "/"), same = (f) => path.resolve(f).toLowerCase();
const plain = (f, kind) => { try { const s = fs.lstatSync(f); return !s.isSymbolicLink() && s[kind](); } catch { return false; } };
const ofFile = (rel) => rel.replace(/(\.(java|js))\.\d+$/i, "$1");

// the copies in a folder, by path in it; a link (a junction too) is neither followed nor listed
function copiesIn(root, rel = "") {
  if (!plain(path.join(root, rel), "isDirectory")) return [];
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).flatMap((x) => {
    const at = rel ? `${rel}/${x.name}` : x.name;
    return x.isDirectory() ? copiesIn(root, at) : x.isFile() && ACTION.test(ofFile(at)) ? [at] : [];
  });
}
// the tickets in progress -> { since: when the first of them started, less a day, needs: the copies their records name }
function inProgress(state, old) {
  const dir = path.join(state, "tickets"), all = fs.existsSync(dir) ? fs.readdirSync(dir) : [], needs = new Set(); let since = Infinity, current = "", picked = 0;
  try { current = fs.readFileSync(path.join(state, "current-ticket"), "utf8").trim(); picked = fs.statSync(path.join(state, "current-ticket")).mtimeMs; } catch (e) { if (e.code !== "ENOENT") throw e; }
  if (picked >= old) since = picked - DAY;
  for (const f of all.filter((x) => x.endsWith(".json"))) {
    const t = f.slice(0, -".json".length), start = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    if (start?.ticket !== t) continue;   // start.mjs's own file, not a run's or a gate's
    const run = all.includes(`${t}-run.json`) ? JSON.parse(fs.readFileSync(path.join(dir, `${t}-run.json`), "utf8")) : null, its = all.filter((x) => x === f || x.startsWith(`${t}-`));
    if (!(t === current && !/^done\b/.test(run?.outcome ?? "")) && !its.some((x) => fs.statSync(path.join(dir, x)).mtimeMs >= old)) continue;
    const at = Date.parse(start.startedAt ?? ""); since = Math.min(since, (Number.isNaN(at) ? fs.statSync(path.join(dir, f)).mtimeMs : at) - DAY);
    if (!all.includes(`${t}-starts.json`)) continue;
    const { rec, why } = readRecord(path.join(dir, `${t}-starts.json`)); if (!rec) throw new Error(why);
    for (const c of named(rec)) needs.add(c);
  }
  return { since, needs };
}
const named = (rec) => [...Object.values(rec.files), ...Object.values(rec.cut ?? {})].map((e) => e.kept).concat(Object.values(rec.open?.kept ?? {})).filter((k) => typeof k === "string").map(same);

// -> the copies removed
export function removeOldCopies(cfg, now = Date.now()) {
  const state = path.dirname(cfg.currentTicketFile), old = now - KEEP_DAYS * DAY, record = sessionFile(cfg), gone = [];
  const age = (f) => fs.lstatSync(f).mtimeMs;
  const found = ["session-starts", "session-set-aside"].flatMap((d) => copiesIn(path.join(state, d)).map((rel) => ({ root: path.join(state, d), rel, at: path.join(state, d, rel) }))).filter((c) => age(c.at) < old);
  if (!found.length) return gone;
  const { since, needs } = inProgress(state, old), { rec, why } = readRecord(record);
  if (!rec && fs.existsSync(record)) throw new Error(why);
  for (const k of Object.values(rec?.open?.kept ?? {})) needs.add(same(k));
  const changing = new Set([...changedFiles(cfg.checkout), ...newFiles(cfg.checkout)].map((f) => f.toLowerCase()));
  for (const { root, rel, at } of found) {
    if (needs.has(same(at)) || changing.has(ofFile(rel).toLowerCase())) continue;
    // looked at once more right before: still that old, and still where it seems to be
    if (!plain(at, "isFile") || age(at) >= Math.min(old, since) || slash(path.relative(fs.realpathSync(root), fs.realpathSync(at))).toLowerCase() !== rel.toLowerCase()) continue;
    try { fs.rmSync(at); gone.push(at); } catch { /* in use: the next start's */ }
  }
  return gone;
}
