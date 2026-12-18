// Josh's approval, recorded in the ticket's plan file (<workspace>/work/plans/<ticket>.md) under "## Approvals".
// Only serve.mjs writes it, when the Approve button on the plan's review page is pressed. The gates read it.
//   plan    approves the plan file's text, pinned by its hash: editing the plan afterwards voids the approval
// The plan page carries the hash of what it shows (data-hash); an approval is recorded only when that matches what is
// there now, so Josh can't approve a version he didn't see.
// Gate 3 (build in the app) needs a valid plan approval. Until 2026-11-13 a run also had a mirror approval between the
// plan and the build; the mirror was retired then. Only "**plan**" lines are left out of the plan's hash: any
// other line, an old "**mirror**" one included, is part of what Josh approved, so adding one voids the approval (a plan
// approved with a mirror line before the change is asked for again; the approval hook only refuses plan lines).
// The approval hook (the plugin's hooks/require-approval.mjs) refuses any tool call that writes an approval line itself.
// Model writes (writeGate, at the bottom) also pass in a session Josh drives on his Gate 1 approval, and in a new app's
// setup, before any ticket work, on setup's own approval (setupGate, setup-approval.mjs; SPB-097).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// the workspace's settings (config.mjs)
import { cfg, cfgPath } from "./config.mjs";
export { cfg, cfgPath };
export const validTicket = (t) => typeof t === "string" && /^[A-Za-z0-9._-]+$/.test(t);
export const planPath = (ticket) => path.join(cfg.workspace, "work", "plans", `${ticket}.md`);
// Exactly the line record() writes, and nothing more: the whole line is matched, so text added after the hash or the
// browser name is not an approval line and counts in the plan's hash. (`from` is "browser: <user agent>", which
// serve.mjs strips of backticks, line breaks and "·" and cuts to 120 characters.)
export const APPROVAL_LINE = /^- \*\*plan\*\* approved (\d{4}-\d\d-\d\dT[\d:.]+Z) on the review page · sha256 `([0-9a-f]{16})` · browser: [^`\n·]{0,120}$/;
export const APPROVALS_HEADING = "## Approvals";
const sha = (data) => crypto.createHash("sha256").update(data).digest("hex").slice(0, 16);

// The final "## Approvals" section: [heading index, end index) in the lines, or null. Only that section's approval
// lines are left out of the hash: an approval-shaped line, an extra heading or a blank line anywhere else counts.
function approvalsSection(lines) {
  const at = lines.lastIndexOf(APPROVALS_HEADING);
  if (at < 0) return null;
  let end = at + 1;
  while (end < lines.length && !/^## /.test(lines[end])) end++;
  return [at, end];
}

// The plan without its final Approvals section's heading, approval lines and blank lines, so recording an approval
// doesn't change what was approved. Anything else in that section, and everything outside it, is part of the hash.
export function planBody(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const sec = approvalsSection(lines);
  const kept = sec ? lines.filter((l, i) => i < sec[0] || i >= sec[1] || (i !== sec[0] && l !== "" && !APPROVAL_LINE.test(l))) : lines;
  return kept.join("\n").trimEnd() + "\n";
}
function approvals(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const sec = approvalsSection(lines);
  if (!sec) return [];
  return lines.slice(sec[0] + 1, sec[1]).map((l) => APPROVAL_LINE.exec(l)).filter(Boolean)
    .map(([, at, hash]) => ({ gate: "plan", at, hash }));
}
export const planTextHash = (text) => sha(planBody(text));
export const planHash = (ticket) => planTextHash(fs.readFileSync(planPath(ticket), "utf8"));

export function record(ticket, gate, seen, from) {
  if (!validTicket(ticket) || gate !== "plan") throw new Error("bad ticket or gate");
  const file = planPath(ticket);
  if (!fs.existsSync(file)) throw new Error(`no plan file for ${ticket}`);
  const now = planHash(ticket);
  if (seen !== now) { const e = new Error(`the ${gate} has changed since this page was made; reload it and look again`); e.code = 409; throw e; }
  const at = new Date().toISOString();
  const browser = String(from ?? "").replace(/^browser:\s*/, "").replace(/[`\n\r·]/g, "").slice(0, 120);
  const line = `- **${gate}** approved ${at} on the review page · sha256 \`${now}\` · browser: ${browser}`;
  if (!APPROVAL_LINE.test(line)) throw new Error("the approval line didn't come out in its own shape");
  const lines = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").split("\n");
  const sec = approvalsSection(lines);
  let text;
  if (sec) {
    // into the final Approvals section, after its last non-blank line
    let end = sec[1];
    while (end > sec[0] + 1 && lines[end - 1] === "") end--;
    lines.splice(end, 0, line);
    text = lines.join("\n").trimEnd() + "\n";
  } else text = lines.join("\n").trimEnd() + "\n\n" + APPROVALS_HEADING + "\n\n" + line + "\n";
  fs.writeFileSync(file, text);
  return { gate, at };
}

// the latest approval for a gate, and whether it still matches what's there now
export function status(ticket, gate) {
  const file = planPath(ticket);
  if (!fs.existsSync(file)) return { ok: false, reason: `no plan file at ${file}` };
  const latest = approvals(fs.readFileSync(file, "utf8")).filter((a) => a.gate === gate).pop();
  if (!latest) return { ok: false, reason: `the ${gate} hasn't been approved` };
  let now;
  try { now = planHash(ticket); } catch { return { ok: false, reason: `the ${gate} page is missing` }; }
  if (now !== latest.hash) return { ok: false, reason: `the ${gate} changed after it was approved at ${latest.at}`, at: latest.at };
  return { ok: true, at: latest.at };
}

// Gate 3, the build, may start once the plan is approved and still the approved text.
export function checkGate(ticket, gate) {
  if (!validTicket(ticket)) return { ok: false, reason: "no current ticket" };
  if (gate !== 3) return { ok: false, reason: `unknown gate ${gate}` };
  const plan = status(ticket, "plan");
  return plan.ok ? plan : { ok: false, reason: `Gate 3 needs the plan approved: ${plan.reason}` };
}

export function currentTicket() {
  try { return fs.readFileSync(cfg.currentTicketFile, "utf8").trim(); } catch { return ""; }
}

// ---- a session Josh drives by hand (no MENDIX_AUTONOMOUS_RUN) ----
// It runs on the project's own gates (require-approval.mjs binds only a run), so its go-ahead for a model write is
// Josh's Gate 1 approval: work/gate-1/<ticket>.json carries an "approval" for its latest round (the record Gate 2
// reads, gate-2-plan), and the plan is written (work/plans/<ticket>.md, or <ticket>-<date>.md for work with no ticket).
// The ticket: MENDIX_TICKET when set, else the work in progress: of every Gate 1 record, approved or not, the one
// whose record or plan changed last. So an older ticket's approval left behind never opens the gate for newer work
// whose Gate 1 is still open (SPB-057 review).
// A run's review-page approval passes a hand session only for that same ticket: the work in progress is the run's
// current ticket (no Gate 1 record, or its record is the newest), never an older run's ticket left behind.
const GATE1_ANSWERS = new Set(["approved", "approved-auto-approve"]);
const gate1Dir = () => path.join(cfg.workspace, "work", "gate-1");
const plansDir = () => path.join(cfg.workspace, "work", "plans");

// the plan file for a hand session's ticket, or null: <ticket>.md first, else the latest <ticket>-YYYY-MM-DD.md
function handPlan(ticket) {
  const exact = planPath(ticket);
  if (fs.existsSync(exact)) return exact;
  let names = [];
  try { names = fs.readdirSync(plansDir()); } catch { return null; }
  const dated = names.filter((n) => n.startsWith(`${ticket}-`) && /^\d{4}-\d\d-\d\d\.md$/.test(n.slice(ticket.length + 1))).sort();
  return dated.length ? path.join(plansDir(), dated.at(-1)) : null;
}

// Gate 1's recorded approval for a ticket: { ok, at } or { ok: false, reason }
export function gate1Status(ticket) {
  if (!validTicket(ticket)) return { ok: false, reason: `"${ticket}" isn't a ticket name` };
  const file = path.join(gate1Dir(), `${ticket}.json`);
  let page;
  try { page = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { return { ok: false, reason: e.code === "ENOENT" ? `no Gate 1 record for ${ticket} (work/gate-1/${ticket}.json)` : `work/gate-1/${ticket}.json doesn't read (${e.message})` }; }
  const round = Number.isInteger(page?.round) && page.round > 0 ? page.round : 1;
  const ap = page?.approval;
  if (!ap) return { ok: false, reason: `Gate 1 for ${ticket} isn't approved yet` };
  if (!GATE1_ANSWERS.has(ap.answer) || !Number.isInteger(ap.round) || typeof ap.at !== "string" || !ap.at) return { ok: false, reason: `work/gate-1/${ticket}.json's approval isn't in its own shape` };
  if (ap.round !== round) return { ok: false, reason: `Gate 1 for ${ticket} was approved in round ${ap.round} but is now on round ${round}` };
  return { ok: true, at: ap.at };
}

// a hand session's go-ahead for one ticket
export function handGate(ticket) {
  const g1 = gate1Status(ticket);
  if (!g1.ok) return g1;
  const plan = handPlan(ticket);
  if (!plan) return { ok: false, reason: `Gate 1 for ${ticket} is approved, but there's no plan for it in work/plans yet` };
  return { ok: true, at: g1.at, ticket, plan };
}

// the hand session's ticket: MENDIX_TICKET, else the ticket whose Gate 1 record or plan changed last, approved or not
export function handTicket() {
  if (process.env.MENDIX_TICKET) return process.env.MENDIX_TICKET.trim();
  let names = [];
  try { names = fs.readdirSync(gate1Dir()).filter((n) => n.endsWith(".json")); } catch { return ""; }
  let best = "", bestTime = -1;
  for (const n of names) {
    const t = n.slice(0, -5);
    // a ticket's own record only: not <ticket>.build-notes.json or another file kept beside it (design-options)
    if (!validTicket(t) || t.includes(".")) continue;
    const plan = handPlan(t);
    const time = Math.max(fs.statSync(path.join(gate1Dir(), n)).mtimeMs, plan ? fs.statSync(plan).mtimeMs : -1);
    if (time > bestTime) { best = t; bestTime = time; }
  }
  return best;
}

export const handsOffRun = () => !!process.env.MENDIX_AUTONOMOUS_RUN;

// ---- a new app's setup (mendix-starter's new-mendix-project; SPB-097) ----
// Setup skips the gates: Josh starting /new-mendix-project approves its steps. Its model writes (the scheduled events
// through jobs.mjs, the moves through restructure.mjs) go through the model service like any other, so setup records
// that approval with setup-approval.mjs start, and ends it with setup-approval.mjs end after its final pass. It is
// narrow on purpose: it only counts in a session Josh drives (never a hands-off run), only for the workspace's own app
// (model.mjs's gate), only while work/setup.md exists and no ticket work has started (no Gate 1 record, no plan, no
// current ticket, no MENDIX_TICKET: setup comes before any ticket, and from the first ticket on, the ticket's own
// gates are the only way in), for at most SETUP_HOURS from its start, and never after end. Like the Gate 1 record, it
// is a file a session could write by hand: it stops slips, not a determined session.
// start also needs setup to be under way here (SPB-132): the starter's own begin marker, which scaffold-workspace makes
// once (setup-approval.mjs begin) and end removes, or, for a setup an older starter began before begin existed, the
// approval record its last start wrote (this app's, not ended, run out at most LEGACY_GRACE_DAYS ago). A ledger alone
// (a finished setup that kept it, a copy of one, a workspace the starter never made) isn't enough. begin itself only
// marks a workspace that is evidently new: its own git repo (scaffold-workspace's step 5 makes it before check 3 runs
// begin) with no commits yet, or a history that starts at most BEGIN_FRESH_HOURS ago. Anything else (a setup resumed
// on another machine or copy, one stopped before begin ran and picked up later) is Josh's call: begin --josh, which
// skips only the freshness check and refuses inside Claude Code (CLAUDECODE set), so he runs it in his own terminal.
export const SETUP_HOURS = 24;
export const setupApprovalFile = () => path.join(cfg.workspace, ".claude", "state", "setup-approval.json");
const setupLedger = () => path.join(cfg.workspace, "work", "setup.md");
// The end marker: made once by end (created exclusively, never removed by any script), honoured by start and the gate
// before the record is even read, so an end that races a start still wins for good (review round 3).
export const setupEndFile = () => path.join(cfg.workspace, ".claude", "state", "setup-approval.ended");
const endMarked = () => fs.existsSync(setupEndFile());
// The begin marker (SPB-132): { scope: "setup", app, begun }, made by begin in the starter's first step, removed by end.
export const setupBegunFile = () => path.join(cfg.workspace, ".claude", "state", "setup-approval.begun");
const BEGUN = ".claude/state/setup-approval.begun";
export const BEGIN_FRESH_HOURS = 24;
export const LEGACY_GRACE_DAYS = 3;
// a minute's leeway for clocks; a time further ahead than that counts for nothing
const SKEW_MS = 60000;
// { m } (an object), { missing: true }, or { unreadable: "<why>" } (a folder, not JSON, not one record)
function readBegun() {
  let text;
  try { text = fs.readFileSync(setupBegunFile(), "utf8"); }
  catch (e) { return e.code === "ENOENT" ? { missing: true } : { unreadable: e.code || e.message }; }
  let m;
  try { m = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { return { unreadable: "not JSON" }; }
  return m && typeof m === "object" && !Array.isArray(m) ? { m } : { unreadable: "not one record" };
}
// why a begin marker that is there isn't this app's good one ("" when it is)
function begunProblem(read, now) {
  if (read.unreadable) return `${BEGUN} is there but doesn't read (${read.unreadable})`;
  const m = read.m;
  if (m.scope !== "setup" || m.app !== cfg.app) return `${BEGUN} isn't this app's (${cfg.app}) begin marker`;
  if (!FULL_TIME.test(m.begun ?? "")) return `${BEGUN} has no full begin time`;
  if (Date.parse(m.begun) > now + SKEW_MS) return `${BEGUN} is dated in the future (${m.begun})`;
  return "";
}
// Whether this workspace's setup is under way: "" when it is, else why not.
export function setupUnderWay(now = Date.now()) {
  const b = readBegun();
  if (!b.missing) { const p = begunProblem(b, now); return p ? `${p}, so it counts for nothing` : ""; }
  // an older starter's setup (begun before begin existed): its last start's record, this app's, not ended, recent
  const prev = readSetupApproval().rec;
  if (prev && !isEnded(prev) && prev.scope === "setup" && prev.app === cfg.app && FULL_TIME.test(prev.at ?? "") && FULL_TIME.test(prev.until ?? "")
    && Date.parse(prev.at) <= now + SKEW_MS && now - Date.parse(prev.until) <= LEGACY_GRACE_DAYS * 86400000) return "";
  return `setup isn't under way here: no begin marker (${BEGUN}, which only the starter's first step makes) and no setup approval that ran out in the last ${LEGACY_GRACE_DAYS} days`;
}
// What to do when a setup really is still under way but can't show it: Josh's call, in his own terminal.
const SETUP_APPROVAL_CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "setup-approval.mjs");
export const joshBeginLine = () => `If this really is a new app's setup still under way (resumed on another machine or a copy, or stopped before its first step marked it), that is Josh's call: he runs, from the workspace root in a terminal of his own (not through Claude), node "${SETUP_APPROVAL_CLI}" begin --josh`;
// Whether the workspace is evidently new, as the starter's step 1 leaves it: "" when it is, else why not.
export function workspaceFresh(now = Date.now()) {
  const git = (...a) => spawnSync("git", ["-C", cfg.workspace, ...a], { encoding: "utf8", windowsHide: true });
  const top = git("rev-parse", "--show-toplevel");
  if (top.error) return `git can't be run here (${top.error.code || top.error.message})`;
  if (top.status !== 0) return "the workspace isn't a git repository (the starter's step 1 makes it one before it begins setup)";
  const real = (p) => { try { return fs.realpathSync.native(p).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
  if (real(top.stdout.trim()) !== real(cfg.workspace)) return `the workspace is inside another git repository (${top.stdout.trim()})`;
  if (git("rev-parse", "--verify", "-q", "HEAD").status !== 0) return "";
  const roots = git("log", "--max-parents=0", "--format=%ct", "HEAD");
  const times = roots.status === 0 ? roots.stdout.trim().split(/\s+/).map(Number).filter(Number.isFinite) : [];
  if (!times.length) return `the workspace's git history doesn't read (${(roots.stderr || "").trim() || "no first commit"})`;
  const first = Math.min(...times) * 1000;
  if (now - first > BEGIN_FRESH_HOURS * 3600000) return `the workspace's git history starts ${new Date(first).toISOString()}, more than ${BEGIN_FRESH_HOURS} hours ago: setup has evidently run here already, or this is a copy of a workspace made earlier`;
  return "";
}
// the ledger must be a file: a folder named setup.md is not a setup
const hasLedger = () => { try { return fs.statSync(setupLedger()).isFile(); } catch { return false; } };
// a full UTC time as toISOString writes it; a date alone or a number in a string isn't one
const FULL_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/;

// The ticket work that ends setup's approval, as a list of reasons (empty: none yet).
export function ticketWork() {
  const found = [];
  // blank or spaces is no ticket (handTicket trims it the same way)
  if (process.env.MENDIX_TICKET?.trim()) found.push(`MENDIX_TICKET is set (${process.env.MENDIX_TICKET.trim()})`);
  if (currentTicket()) found.push(`a current ticket (${currentTicket()})`);
  const names = (dir, ok) => { try { return fs.readdirSync(dir).filter(ok); } catch { return []; } };
  const records = names(gate1Dir(), (n) => n.toLowerCase().endsWith(".json"));
  if (records.length) found.push(`a Gate 1 record (work/gate-1/${records[0]})`);
  const plans = names(plansDir(), (n) => n.toLowerCase().endsWith(".md"));
  if (plans.length) found.push(`a plan (work/plans/${plans[0]})`);
  return found;
}

// The setup approval as recorded: { rec } (an object), { missing: true }, or { unreadable: "<why>" } for a file that is
// there but doesn't read as one record (truncated, not JSON, not an object): never taken for "no approval yet", since it
// may be an ended one.
export function readSetupApproval() {
  let text;
  try { text = fs.readFileSync(setupApprovalFile(), "utf8"); }
  catch (e) { return e.code === "ENOENT" ? { missing: true } : { unreadable: e.message }; }
  let rec;
  try { rec = JSON.parse(text.replace(/^\uFEFF/, "")); } catch (e) { return { unreadable: e.message }; }
  return rec && typeof rec === "object" && !Array.isArray(rec) ? { rec } : { unreadable: "not one record" };
}
// any "ended" key counts, whatever its value ("", false, 0, null): the safety switch can't be half off
const isEnded = (rec) => Object.prototype.hasOwnProperty.call(rec, "ended");
// written whole or not at all: a temporary file beside it, then renamed over it. Windows refuses a rename for a moment
// while another process (an editor, a virus scan, another start or end) has the file open: tried again a few times.
const RENAME_TRIES = 5;
const pauseMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function writeSetupRecord(rec) {
  const file = setupApprovalFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(rec, null, 2) + "\n");
    for (let i = 1; ; i++) {
      try { fs.renameSync(tmp, file); break; }
      catch (e) { if (i >= RENAME_TRIES || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e; pauseMs(100 * i); }
    }
  } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch {} throw e; }
}

// Whether setup's approval opens the gate now: { ok, at, until } or { ok: false, reason }.
export function setupGate(now = Date.now()) {
  if (handsOffRun()) return { ok: false, reason: "a hands-off run never takes setup's approval" };
  if (endMarked()) return { ok: false, reason: "setup's approval ended (.claude/state/setup-approval.ended)" };
  const read = readSetupApproval();
  if (read.missing) return { ok: false, reason: "no setup approval (.claude/state/setup-approval.json)" };
  if (read.unreadable) return { ok: false, reason: `.claude/state/setup-approval.json doesn't read (${read.unreadable}), so it counts for nothing` };
  const rec = read.rec;
  if (isEnded(rec)) return { ok: false, reason: `setup's approval ended at ${rec.ended}` };
  const at = FULL_TIME.test(rec.at ?? "") ? Date.parse(rec.at) : NaN, until = FULL_TIME.test(rec.until ?? "") ? Date.parse(rec.until) : NaN;
  if (rec.scope !== "setup" || rec.app !== cfg.app || !Number.isFinite(at) || !Number.isFinite(until) || until <= at || until - at > SETUP_HOURS * 3600000) {
    return { ok: false, reason: "the setup approval isn't in its own shape (or is for another app)" };
  }
  if (now < at) return { ok: false, reason: `the setup approval is dated in the future (${rec.at}), so it counts for nothing` };
  if (now >= until) return { ok: false, reason: `setup's approval ran out at ${rec.until}` };
  if (!hasLedger()) return { ok: false, reason: "no setup ledger (work/setup.md, a file)" };
  const work = ticketWork();
  if (work.length) return { ok: false, reason: `setup's approval ends where ticket work starts: ${work.join(", ")}` };
  return { ok: true, at: rec.at, until: rec.until };
}

// setup-approval.mjs begin (SPB-132): marks this workspace's setup as under way, once, in the starter's first step
// (scaffold-workspace), so start can tell a setup in progress from a workspace that only has a ledger. Refused in a
// hands-off run, without work/setup.md, once ticket work exists, after end, over a record that doesn't read, over a
// marker that isn't this app's good one (never written over), and in a workspace that isn't evidently new
// (workspaceFresh). josh (begin --josh, Josh in his own terminal) skips only that last check. Run again, it keeps the
// first marker. An end that comes while it writes wins: the marker is taken away again.
export function beginSetup(now = Date.now(), { josh = false } = {}) {
  if (handsOffRun()) throw new Error("REFUSED: a hands-off run can't begin a new app's setup");
  if (josh && process.env.CLAUDECODE) throw new Error("REFUSED: begin --josh is Josh's own step, run in a terminal of his own; it can't run inside Claude Code");
  if (!hasLedger()) throw new Error("REFUSED: no work/setup.md (a file); the starter's scaffold-workspace writes the ledger first");
  const work = ticketWork();
  if (work.length) throw new Error(`REFUSED: ticket work has started (${work.join(", ")}); this isn't a new app's setup`);
  if (endMarked()) throw new Error("REFUSED: setup's approval ended (.claude/state/setup-approval.ended); setup isn't begun again");
  const prev = readSetupApproval();
  if (prev.unreadable) throw new Error(`REFUSED: .claude/state/setup-approval.json is there but doesn't read (${prev.unreadable}); it may be an ended approval, so setup isn't begun over it. Look at it, and remove it by hand only if setup really hasn't ended`);
  if (prev.rec && isEnded(prev.rec)) throw new Error(`REFUSED: setup's approval ended at ${prev.rec.ended}; setup isn't begun again`);
  const old = readBegun();
  if (!old.missing) {
    const p = begunProblem(old, now);
    if (!p) return { ...old.m, kept: true };
    throw new Error(`REFUSED: ${p}; it isn't written over. Look at it, and remove it by hand only if it really isn't this setup's`);
  }
  if (!josh) {
    const stale = workspaceFresh(now);
    if (stale) throw new Error(`REFUSED: ${stale}. ${joshBeginLine()}`);
  }
  const m = { scope: "setup", app: cfg.app, begun: new Date(now).toISOString(), ...(josh ? { by: "josh" } : {}) };
  const file = setupBegunFile();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // made only if it isn't there: a begin running beside this one keeps its own
    fs.writeFileSync(file, JSON.stringify(m, null, 2) + "\n", { flag: "wx" });
  } catch (e) {
    if (e.code === "EEXIST") return beginSetup(now, { josh });
    throw new Error(`REFUSED: ${BEGUN} couldn't be made (${e.code || e.message})`);
  }
  if (endMarked()) {
    try { fs.rmSync(file, { force: true }); } catch {}
    throw new Error("REFUSED: setup's approval was ended while this begin ran; setup isn't begun again");
  }
  return m;
}

// setup-approval.mjs start: records (or renews) setup's approval. Refused in a hands-off run, without work/setup.md,
// once ticket work exists, after end, and where setup isn't under way (setupUnderWay).
export function startSetupApproval(now = Date.now()) {
  if (handsOffRun()) throw new Error("REFUSED: a hands-off run can't approve setup; its writes need the review page");
  if (!hasLedger()) throw new Error("REFUSED: no work/setup.md (a file); only a new app's setup (mendix-starter's new-mendix-project) records this approval");
  const work = ticketWork();
  if (work.length) throw new Error(`REFUSED: ticket work has started (${work.join(", ")}); model writes now wait for the ticket's own approval`);
  if (endMarked()) throw new Error("REFUSED: setup's approval ended (.claude/state/setup-approval.ended); it isn't started again");
  const prev = readSetupApproval();
  if (prev.unreadable) throw new Error(`REFUSED: .claude/state/setup-approval.json is there but doesn't read (${prev.unreadable}); it may be an ended approval, so no new one is written over it. Look at it, and remove it by hand only if setup really hasn't ended`);
  if (prev.rec && isEnded(prev.rec)) throw new Error(`REFUSED: setup's approval ended at ${prev.rec.ended}; it isn't started again`);
  const why = setupUnderWay(now);
  if (why) throw new Error(`REFUSED: ${why}. Only a new app's setup (mendix-starter's new-mendix-project) records this approval, once its first step has marked it. ${joshBeginLine()}`);
  const rec = { scope: "setup", app: cfg.app, at: new Date(now).toISOString(), until: new Date(now + SETUP_HOURS * 3600000).toISOString() };
  writeSetupRecord(rec);
  // an end that came while this was writing: its marker stands, and the record says so too
  if (endMarked()) {
    try { writeSetupRecord({ ...rec, ended: new Date().toISOString() }); } catch {}
    throw new Error("REFUSED: setup's approval was ended while this start ran; it isn't started again");
  }
  return rec;
}

// setup-approval.mjs end: marks it ended for good (kept, so start can't renew it).
export function endSetupApproval(now = Date.now()) {
  const ended = new Date(now).toISOString();
  // the marker first: once it exists, start and the gate refuse whatever the record says
  const marker = setupEndFile();
  try {
    fs.mkdirSync(path.dirname(marker), { recursive: true });
    fs.writeFileSync(marker, ended + "\n", { flag: "wx" });
  } catch (e) {
    // EEXIST only counts when it is the marker that exists (not a file where its folder should be)
    if (e.code !== "EEXIST" || !endMarked()) throw new Error(`setup's approval is NOT ended: ${marker} couldn't be made (${e.code || e.message}). Make that file by hand (any content), or delete .claude/state/setup-approval.json, then run setup-approval.mjs status: it must say closed`);
  }
  // the record too, so it reads as ended; a record that doesn't read is replaced by an ended one
  // a second end keeps the first one's time
  const old = readSetupApproval().rec ?? { scope: "setup", app: cfg.app };
  const rec = { ...old, ended: old.ended ?? ended };
  try { writeSetupRecord(rec); } catch (e) { rec.recordNotUpdated = `${e.code || e.message}`; }
  // setup is over: its begin marker goes (the end marker is what counts, so a marker that can't go is only reported)
  try { fs.rmSync(setupBegunFile(), { force: true }); } catch (e) { rec.begunNotRemoved = `${e.code || e.message}`; }
  return rec;
}

// The gate every model write checks (model.mjs, convert.mjs, gate.mjs with no ticket): a run's approval on the
// review page in a hands-off run; in a hand session that, or Gate 1's approval with the plan written, or, before any
// ticket work, a new app's setup approval (setupGate). The setup hints are given only where setup is under way (or ended).
export function writeGate() {
  const r = ticketWriteGate();
  if (r.ok || handsOffRun()) return r;
  const s = setupGate();
  if (s.ok) return { ...s, ticket: "setup" };
  // in a new app's setup (its ledger there, no ticket work yet), say what setup's own approval lacks
  if (hasLedger() && !ticketWork().length && (!setupUnderWay() || endMarked() || readSetupApproval().rec?.ended)) {
    // once ended, it never opens again: say what applies now
    if (endMarked() || readSetupApproval().rec?.ended) return { ok: false, ticket: "setup", reason: s.reason, fix: "Setup's approval has ended for good (setup-approval.mjs start refuses now); model writes now wait for a ticket's Gate 1 approval and its plan" };
    return { ok: false, ticket: "setup", reason: s.reason, fix: "In a new app's setup, model writes wait for setup's approval: setup-approval.mjs start (new-mendix-project); outside setup, for Gate 1's approval and the plan" };
  }
  return r;
}

function ticketWriteGate() {
  const current = currentTicket();
  if (handsOffRun()) {
    const run = checkGate(current, 3);
    return run.ok ? { ...run, ticket: current } : { ...run, ticket: current, fix: "Model writes wait for Josh's approval on the review page." };
  }
  const ticket = handTicket() || current;
  if (ticket && ticket === current) {
    const run = checkGate(current, 3);
    if (run.ok) return { ...run, ticket: current };
  }
  if (!ticket) return { ok: false, reason: "no Gate 1 record in work/gate-1", fix: "In a session Josh drives, model writes wait for his Gate 1 approval (recorded in work/gate-1/<ticket>.json) and the plan (work/plans/<ticket>.md); set MENDIX_TICKET to name the ticket." };
  const r = handGate(ticket);
  const named = process.env.MENDIX_TICKET ? "" : ` (${ticket} is the work in progress: its Gate 1 record or plan changed last; set MENDIX_TICKET to name another)`;
  return r.ok ? r : { ...r, ticket, fix: `In a session Josh drives, model writes wait for his Gate 1 approval (recorded in work/gate-1/<ticket>.json) and the plan (work/plans/<ticket>.md)${named}.` };
}
