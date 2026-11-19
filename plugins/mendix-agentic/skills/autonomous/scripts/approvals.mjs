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
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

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

// The gate every model write checks (model.mjs, convert.mjs, gate.mjs with no ticket): a run's approval on the
// review page in a hands-off run; in a hand session that, or Gate 1's approval with the plan written.
export function writeGate() {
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
