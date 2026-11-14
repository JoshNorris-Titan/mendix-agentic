// Josh's approval, recorded in the ticket's plan file (<workspace>/work/plans/<ticket>.md) under "## Approvals".
// Only serve.mjs writes it, when the Approve button on the plan's review page is pressed. The gates read it.
//   plan    approves the plan file's text, pinned by its hash: editing the plan afterwards voids the approval
// The plan page carries the hash of what it shows (data-hash); an approval is recorded only when that matches what is
// there now, so Josh can't approve a version he didn't see.
// Gate 3 (build in the app) needs a valid plan approval. Until SPB-265 a run also had a mirror approval between the
// plan and the build; the mirror was retired on 2026-11-13. Only "**plan**" lines are left out of the plan's hash: any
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
