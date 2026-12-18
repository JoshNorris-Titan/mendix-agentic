// A new app's setup, marked as under way (SPB-132): setup-approval.mjs begin, and what start checks it by
// (approvals.mjs setupUnderWay). Kept apart from approvals.mjs because begin runs in the starter's step 5.4, before the
// workspace has its .mpr (step 6), so it can't load the workspace's settings (config.mjs); everything here takes the
// workspace folder instead.
//
// The marker, .claude/state/setup-approval.begun, is { scope: "setup", workspace: <the workspace folder>, begun }. It
// counts only for that folder (a file copy elsewhere carries it but it doesn't count there; .claude/state is
// gitignored, so a clone never has it), for at most BEGUN_MAX_DAYS since it was made or setup's approval was last
// renewed, and never after end (which removes it). begin makes it only in a workspace that is evidently new
// (workspaceFresh): its own git repo, not shallow, not inside another repo, with no commit anywhere in its object store
// (reachable or not) whose author or committer date is more than BEGIN_FRESH_HOURS ago. Anything else is Josh's call: begin --josh skips only that
// check, and refuses inside a Claude Code session. That guard, like every setup record, stops slips, not a determined
// session: writing the marker by hand would do the same.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const BEGIN_FRESH_HOURS = 24;
export const BEGUN_MAX_DAYS = 30;
export const LEGACY_GRACE_DAYS = 3;
// a minute's leeway for clocks; a time further ahead than that counts for nothing
export const SKEW_MS = 60000;
// a full UTC time as toISOString writes it; a date alone or a number in a string isn't one
export const FULL_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/;
export const BEGUN = ".claude/state/setup-approval.begun";

const state = (ws) => path.join(ws, ".claude", "state");
export const begunFileAt = (ws) => path.join(state(ws), "setup-approval.begun");
export const recordFileAt = (ws) => path.join(state(ws), "setup-approval.json");
export const endFileAt = (ws) => path.join(state(ws), "setup-approval.ended");
export const handsOffRun = () => !!process.env.MENDIX_AUTONOMOUS_RUN;
// the ledger must be a file: a folder named setup.md is not a setup
export const hasLedgerAt = (ws) => { try { return fs.statSync(path.join(ws, "work", "setup.md")).isFile(); } catch { return false; } };
// any "ended" key counts, whatever its value ("", false, 0, null): the safety switch can't be half off
export const isEnded = (rec) => Object.prototype.hasOwnProperty.call(rec, "ended");
const real = (p) => { try { return fs.realpathSync.native(p).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
export const sameDir = (a, b) => real(a) === real(b);
const time = (t) => (FULL_TIME.test(t ?? "") ? Date.parse(t) : NaN);

// The workspace as config.mjs finds it: MENDIX_WORKSPACE, else the nearest folder up from here with
// .claude/mendix-project.json, else CLAUDE_PROJECT_DIR.
const hasProject = (dir) => dir && fs.existsSync(path.join(dir, ".claude", "mendix-project.json"));
export function findSetupWorkspace() {
  if (hasProject(process.env.MENDIX_WORKSPACE)) return path.resolve(process.env.MENDIX_WORKSPACE);
  for (let dir = process.cwd(); ; dir = path.dirname(dir)) {
    if (hasProject(dir)) return dir;
    if (path.dirname(dir) === dir) break;
  }
  return hasProject(process.env.CLAUDE_PROJECT_DIR) ? path.resolve(process.env.CLAUDE_PROJECT_DIR) : null;
}

// a JSON record file: { rec }, { missing: true }, or { unreadable: "<why>" } (a folder, not JSON, not one record)
function readJson(file) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); }
  catch (e) { return e.code === "ENOENT" ? { missing: true } : { unreadable: e.code || e.message }; }
  let rec;
  try { rec = JSON.parse(text.replace(/^\uFEFF/, "")); } catch (e) { return { unreadable: e.message }; }
  return rec && typeof rec === "object" && !Array.isArray(rec) ? { rec } : { unreadable: "not one record" };
}
export const readRecordAt = (ws) => readJson(recordFileAt(ws));
export function readBegunAt(ws) {
  const r = readJson(begunFileAt(ws));
  return r.unreadable && !/^E[A-Z]+$/.test(r.unreadable) && r.unreadable !== "not one record" ? { unreadable: "not JSON" } : r;
}

// The ticket work that ends setup, as a list of reasons (empty: none yet).
export function ticketWorkAt(ws) {
  const found = [];
  // blank or spaces is no ticket (approvals.mjs handTicket trims it the same way)
  if (process.env.MENDIX_TICKET?.trim()) found.push(`MENDIX_TICKET is set (${process.env.MENDIX_TICKET.trim()})`);
  let current = "";
  try { current = fs.readFileSync(path.join(state(ws), "autonomous", "current-ticket"), "utf8").trim(); } catch {}
  if (current) found.push(`a current ticket (${current})`);
  const names = (dir, ok) => { try { return fs.readdirSync(dir).filter(ok); } catch { return []; } };
  const records = names(path.join(ws, "work", "gate-1"), (n) => n.toLowerCase().endsWith(".json"));
  if (records.length) found.push(`a Gate 1 record (work/gate-1/${records[0]})`);
  const plans = names(path.join(ws, "work", "plans"), (n) => n.toLowerCase().endsWith(".md"));
  if (plans.length) found.push(`a plan (work/plans/${plans[0]})`);
  return found;
}

// When setup's approval for app was last renewed, from its record (NaN when there is none that counts).
function lastRenewal(ws, app, now) {
  const rec = readRecordAt(ws).rec;
  if (!rec || isEnded(rec) || rec.scope !== "setup" || (app !== undefined && rec.app !== app)) return NaN;
  const at = time(rec.at);
  return at <= now + SKEW_MS ? at : NaN;
}

// Why the begin marker that is there doesn't count for this workspace ("" when it does). stale: past BEGUN_MAX_DAYS,
// the only problem begin may write over.
export function begunProblemAt(ws, read, now, app) {
  if (read.unreadable) return { why: `${BEGUN} is there but doesn't read (${read.unreadable})` };
  const m = read.rec;
  if (m.scope !== "setup" || typeof m.workspace !== "string" || !sameDir(m.workspace, ws)) return { why: `${BEGUN} isn't this workspace's begin marker (it names ${typeof m.workspace === "string" ? m.workspace : "no workspace"})` };
  const begun = time(m.begun);
  if (!Number.isFinite(begun)) return { why: `${BEGUN} has no full begin time` };
  if (begun > now + SKEW_MS) return { why: `${BEGUN} is dated in the future (${m.begun})` };
  const renewed = lastRenewal(ws, app, now);
  const since = Number.isFinite(renewed) ? Math.max(begun, renewed) : begun;
  if (now - since > BEGUN_MAX_DAYS * 86400000) return { why: `${BEGUN} is from ${m.begun}, and setup hasn't been renewed in the ${BEGUN_MAX_DAYS} days since ${new Date(since).toISOString()}`, stale: true };
  return { why: "" };
}

// Whether a setup is under way in ws for app: "" when it is, else why not. The begin marker, or, for a setup an older
// starter began before begin existed, the approval record its last start wrote (app's, not ended, run out at most
// LEGACY_GRACE_DAYS ago).
export function setupUnderWayAt(ws, app, now = Date.now()) {
  const b = readBegunAt(ws);
  if (!b.missing) { const p = begunProblemAt(ws, b, now, app).why; return p ? `${p}, so it counts for nothing` : ""; }
  const prev = readRecordAt(ws).rec;
  if (prev && !isEnded(prev) && prev.scope === "setup" && prev.app === app && time(prev.at) <= now + SKEW_MS
    && now - time(prev.until) <= LEGACY_GRACE_DAYS * 86400000) return "";
  return `setup isn't under way here: no begin marker (${BEGUN}, which only the starter's first step makes) and no setup approval that ran out in the last ${LEGACY_GRACE_DAYS} days`;
}

// What to do when a setup really is still under way but can't show it: Josh's call, in his own terminal.
const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "setup-approval.mjs");
export const joshBeginLine = () => `If this really is a new app's setup still under way (resumed on another machine or a copy, stopped before its first step marked it, or paused for more than ${BEGUN_MAX_DAYS} days), that is Josh's call: he runs, from the workspace root in a terminal of his own (not through Claude), node "${CLI}" begin --josh`;

// git with none of the caller's GIT_* settings (GIT_DIR, GIT_WORK_TREE...), which would point it at another repo
function gitIn(dir, ...args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
  return spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", windowsHide: true, env });
}

// Whether ws is evidently new, as the starter's step 5 leaves it: "" when it is, else why not.
export function workspaceFresh(ws, now = Date.now()) {
  const top = gitIn(ws, "rev-parse", "--show-toplevel");
  if (top.error) return `git can't be run here (${top.error.code || top.error.message})`;
  if (top.status !== 0) return "the workspace isn't a git repository (the starter's step 5 makes it one before it begins setup)";
  if (!sameDir(top.stdout.trim(), ws)) return `the workspace is inside another git repository (${top.stdout.trim()})`;
  // its own repo, but itself inside another one (the starter refuses a workspace there)
  const parent = path.dirname(path.resolve(ws));
  if (parent !== path.resolve(ws)) {
    const outer = gitIn(parent, "rev-parse", "--show-toplevel");
    if (outer.status === 0) return `the workspace is inside another git repository (${outer.stdout.trim()})`;
  }
  const shallow = gitIn(ws, "rev-parse", "--is-shallow-repository");
  if (shallow.status !== 0) return `the workspace's git repo doesn't read (${shallow.stderr.trim()})`;
  if (shallow.stdout.trim() === "true") return "the workspace is a shallow clone, so its history can't show it is new";
  // every commit in the repo's object store, reachable or not (an orphan branch, a deleted branch, an amended commit
  // all leave the old ones there), by the older of its author and committer dates
  const all = gitIn(ws, "cat-file", "--batch-all-objects", "--batch-check=%(objecttype) %(objectname)");
  if (all.status !== 0) return `the workspace's git repo doesn't read (${all.stderr.trim()})`;
  const commits = all.stdout.split("\n").filter((l) => l.startsWith("commit ")).map((l) => l.slice(7).trim());
  if (!commits.length) return "";
  const dates = spawnSync("git", ["-C", ws, "log", "--no-walk=unsorted", "--stdin", "--format=%at %ct"], { encoding: "utf8", windowsHide: true, input: commits.join("\n") + "\n", env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k))), maxBuffer: 64 * 1024 * 1024 });
  const times = dates.status === 0 ? dates.stdout.trim().split(/\s+/).map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
  if (!times.length) return `the workspace's git history doesn't read (${(dates.stderr || "").trim() || "no commit dates"})`;
  const first = Math.min(...times) * 1000;
  if (now - first > BEGIN_FRESH_HOURS * 3600000) return `the workspace's git history starts ${new Date(first).toISOString()}, more than ${BEGIN_FRESH_HOURS} hours ago: setup has evidently run here already, or this is a copy of a workspace made earlier`;
  return "";
}

// setup-approval.mjs begin: marks ws's setup as under way. Refused in a hands-off run, without work/setup.md, once
// ticket work exists, after end (the end marker or an ended record), over a record that doesn't read, over a begin
// marker that doesn't count here for any reason but age (never written over), and in a workspace that isn't
// evidently new (workspaceFresh). josh (begin --josh) skips only that last check, and refuses inside a Claude Code
// session. Run again, it keeps the first marker. An end that comes while it writes wins: the marker goes again.
export function beginSetupAt(ws, now = Date.now(), { josh = false } = {}) {
  if (handsOffRun()) throw new Error("REFUSED: a hands-off run can't begin a new app's setup");
  // set at all, even empty, counts as inside a Claude Code session
  if (josh && "CLAUDECODE" in process.env) throw new Error("REFUSED: begin --josh is Josh's own step, run in a terminal of his own; it can't run inside a Claude Code session");
  if (!hasLedgerAt(ws)) throw new Error("REFUSED: no work/setup.md (a file); the starter's scaffold-workspace writes the ledger first");
  const work = ticketWorkAt(ws);
  if (work.length) throw new Error(`REFUSED: ticket work has started (${work.join(", ")}); this isn't a new app's setup`);
  if (fs.existsSync(endFileAt(ws))) throw new Error("REFUSED: setup's approval ended (.claude/state/setup-approval.ended); setup isn't begun again");
  const prev = readRecordAt(ws);
  if (prev.unreadable) throw new Error(`REFUSED: .claude/state/setup-approval.json is there but doesn't read (${prev.unreadable}); it may be an ended approval, so setup isn't begun over it. Look at it, and remove it by hand only if setup really hasn't ended`);
  if (prev.rec && isEnded(prev.rec)) throw new Error(`REFUSED: setup's approval ended at ${prev.rec.ended}; setup isn't begun again`);
  const old = readBegunAt(ws);
  let replace = false;
  if (!old.missing) {
    const p = begunProblemAt(ws, old, now);
    if (!p.why) return { ...old.rec, kept: true };
    if (!p.stale) throw new Error(`REFUSED: ${p.why}; it isn't written over. Look at it, and remove it by hand only if it really isn't this setup's`);
    replace = true;
  }
  if (!josh) {
    const stale = workspaceFresh(ws, now);
    if (stale) throw new Error(`REFUSED: ${stale}. ${joshBeginLine()}`);
  }
  const m = { scope: "setup", workspace: path.resolve(ws), begun: new Date(now).toISOString(), ...(josh ? { by: "josh" } : {}) };
  const file = begunFileAt(ws);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (replace) fs.rmSync(file, { force: true });
    // made only if it isn't there: a begin running beside this one keeps its own
    fs.writeFileSync(file, JSON.stringify(m, null, 2) + "\n", { flag: "wx" });
  } catch (e) {
    if (e.code === "EEXIST") return beginSetupAt(ws, now, { josh });
    throw new Error(`REFUSED: ${BEGUN} couldn't be made (${e.code || e.message})`);
  }
  if (fs.existsSync(endFileAt(ws))) {
    try { fs.rmSync(file, { force: true }); } catch {}
    throw new Error("REFUSED: setup's approval was ended while this begin ran; setup isn't begun again");
  }
  return m;
}
