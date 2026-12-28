// Removes what a session Josh drives leaves behind and nobody needs any more (SPB-324): old copies in <state>/session-starts/
// (action files as they were before a start of the app, start-record.mjs) and <state>/session-set-aside/ (generated files put back
// before a ticket or a merge), old entries of that session's record (<state>/session-starts.json) and old damaged records moved aside
// (session-starts.json.damaged-*). Nothing else ever took one away. Run after every start on record, by start-record.mjs.
// A copy can be the only one left of somebody's edit, so a thing goes only when all of this holds:
//   - it is over KEEP_DAYS days old: a copy from when it was last kept (keepCopy), an entry from when it was last written (`at`,
//     set here; one from before that has its copy's date, or today's), a damaged record from when it was moved aside
//   - it isn't as new as a ticket that isn't finished (from a day before that ticket's start)
//   - for a copy or an entry: its file has no uncommitted change now. start.mjs and merge.mjs go by an entry only for such a file
//     (their sessionWrote), so what they decide stays the same
//   - for a copy: no such ticket's record, start still open or entry that stays names it; it has the path and name such a copy
//     gets, is a plain file, and no folder on the way to it is a link
// The record isn't touched while a start in it is open. A ticket is finished when its run ended as done or, with no run and not
// parked, when the commit commit.mjs made is on a remote branch. One parked since, by park.mjs or merge.mjs, or whose run was picked
// up again isn't; nor are stopped and abandoned ones, whatever their age, so one of those keeps everything newer than its start.
// What can't be read keeps everything, and the error names the file. The tickets' own files stay, those start.mjs renamed to
// *.earlier-* too: among them are copies of a ticket's edits.
import fs from "node:fs";
import path from "node:path";
import { ACTION, changedFiles, git, newFiles, readRecord, sessionFile, writeWhole } from "./start-record.mjs";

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
const lower = (x) => (typeof x === "string" ? x.toLowerCase() : null);
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { throw new Error(`${f} can't be read (${e.message})`); } };
const pushed = (checkout, sha) => { try { return git(checkout, ["branch", "-r", "--contains", sha]).trim() !== ""; } catch { return false; } };
// the tickets that aren't finished -> { since: when the first of them started, less a day, needs: the copies their records name }
function unfinished({ checkout }, state, now) {
  const dir = path.join(state, "tickets"), all = fs.existsSync(dir) ? fs.readdirSync(dir) : [], needs = new Set(), names = new Set(all.map(lower)), has = (f) => names.has(lower(f)); let since = Infinity;
  try { const f = path.join(state, "current-ticket"), t = fs.readFileSync(f, "utf8").trim(); if (t && !has(`${t}.json`)) since = fs.statSync(f).mtimeMs - DAY; } catch (e) { if (e.code !== "ENOENT") throw e; }
  for (const f of all.filter((x) => x.endsWith(".json"))) {
    const t = f.slice(0, -".json".length), other = /-(?:run|gates|starts|commit|parked)$/i.test(t);
    let start; try { start = json(path.join(dir, f)); } catch (e) { if (!other) throw e; }   // a ticket's other file: read below, if it matters
    if (lower(start?.ticket) !== lower(t)) { if (other) continue; throw new Error(`${path.join(dir, f)} isn't what start.mjs writes`); }
    // a start in the future (the clock was ahead then) says nothing about what is older than it: everything stays
    const at = Date.parse(start.startedAt ?? ""), from = Number.isNaN(at) ? fs.statSync(path.join(dir, f)).mtimeMs : at, ahead = from > now;
    // only what came after this start counts: an earlier try's run and parking stay on disk
    const its = (x, when) => { const r = has(`${t}-${x}.json`) ? json(path.join(dir, `${t}-${x}.json`)) : null; return r && !(Date.parse(r[when] ?? "") < from) ? r : null; };
    const run = its("run", "endedAt"), parked = its("parked", "parkedAt"), end = Date.parse(run?.endedAt ?? ""), later = (x) => !(Date.parse(x ?? "") <= end);
    // a run picked up again keeps the outcome it had until it ends: then a phase or a wait of it began after that end
    const done = run && /^done\b/.test(run.outcome ?? "") && !(parked && later(parked.parkedAt)) && ![...(run.phases ?? []), ...(run.waits ?? [])].some((x) => later(x.start));
    const sha = run || parked ? null : its("commit", "")?.sha;
    if (!ahead && !/^parked\b/.test(its("gates", "")?.merge ?? "") && (done || (typeof sha === "string" && pushed(checkout, sha)))) continue;
    since = ahead ? -Infinity : Math.min(since, from - DAY);
    // its record, and those of its earlier tries (start.mjs --restart)
    for (const x of all.filter((n) => lower(n) === lower(`${t}-starts.json`) || lower(n).startsWith(lower(`${t}-starts.json.earlier-`)))) {
      const { rec, why } = readRecord(path.join(dir, x)); if (!rec) throw new Error(why);
      for (const c of named(rec)) needs.add(c);
    }
  }
  return { since, needs };
}
const named = (rec) => [...Object.values(rec.files), ...Object.values(rec.cut ?? {})].map((e) => e.kept).concat(Object.values(rec.open?.kept ?? {})).filter((k) => typeof k === "string").map(same);

// -> what was removed: the copies and damaged records by path, the entries as "<file> in the record"
export function removeOldCopies(cfg, now = Date.now()) {
  const state = path.dirname(cfg.currentTicketFile), old = now - KEEP_DAYS * DAY, record = sessionFile(cfg), gone = [];
  const content = () => { try { return fs.readFileSync(record, "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; } };
  const age = (f) => fs.lstatSync(f).mtimeMs, text = content(), { rec, why } = readRecord(record);
  if (text !== null && !rec) throw new Error(why);
  // false: another start is writing it right now, so this look is over, and that start's own comes after it
  const write = () => { if (content() !== text) return false; writeWhole(record, rec); return true; };
  let dated = false; const entries = rec && !rec.open ? [rec.files, rec.cut ?? {}].flatMap((m) => Object.keys(m).map((f) => ({ m, f, e: m[f] }))) : [];
  for (const { e } of entries) {
    const there = typeof e.kept === "string" && plain(e.kept, "isFile");
    if (Number.isNaN(Date.parse(e.at ?? ""))) { e.at = new Date(there ? age(e.kept) : now).toISOString(); dated = true; }
    if (e.kept !== undefined && !there) { delete e.kept; dated = true; }   // it named a copy that is gone
  }
  const found = ["session-starts", "session-set-aside"].flatMap((d) => copiesIn(path.join(state, d)).map((rel) => ({ root: path.join(state, d), rel, at: path.join(state, d, rel) }))).filter((c) => age(c.at) < old);
  const bad = (fs.existsSync(state) ? fs.readdirSync(state) : []).map((f) => ({ at: path.join(state, f), when: Number(f.match(/^session-starts\.json\.damaged-(\d+)$/)?.[1] ?? NaN) })).filter((x) => x.when < old && plain(x.at, "isFile"));
  const oldEntries = entries.filter(({ e }) => Date.parse(e.at) < old);
  if (!found.length && !bad.length && !oldEntries.length) { if (dated) write(); return gone; }
  let since, needs; try { ({ since, needs } = unfinished(cfg, state, now)); } catch (e) { if (dated) write(); throw e; }
  const limit = Math.min(old, since), changing = new Set([...changedFiles(cfg.checkout), ...newFiles(cfg.checkout)].map((f) => f.toLowerCase()));
  // the record first, so that no entry in it ever names a copy that has gone
  const out = oldEntries.filter(({ f, e }) => Date.parse(e.at) < limit && !changing.has(f.toLowerCase()));
  for (const { m, f } of out) { delete m[f]; gone.push(`${f} in the record`); }
  if ((dated || out.length) && !write()) return [];
  if (rec) for (const k of named(rec)) needs.add(k);
  for (const { root, rel, at } of found) {
    if (needs.has(same(at)) || changing.has(ofFile(rel).toLowerCase())) continue;
    // looked at once more right before: still that old, and still where it seems to be
    if (!plain(at, "isFile") || age(at) >= limit || slash(path.relative(fs.realpathSync(root), fs.realpathSync(at))).toLowerCase() !== rel.toLowerCase()) continue;
    try { fs.rmSync(at); gone.push(at); } catch { /* in use: the next start's */ }
  }
  for (const { at, when } of bad) if (when < limit) try { fs.rmSync(at); gone.push(at); } catch { /* the same */ }
  return gone;
}
