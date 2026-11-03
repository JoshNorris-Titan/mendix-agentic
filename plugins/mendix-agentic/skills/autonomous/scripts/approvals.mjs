// Josh's approvals, recorded in the ticket's plan file (<workspace>/work/plans/<ticket>.md) under "## Approvals".
// Only serve.mjs writes them, when the Approve button on a review page is pressed. The gates read them.
//   plan    approves the plan file's text, pinned by its hash: editing the plan afterwards voids the approval
//   mirror  approves the mirror page and its pictures as served, pinned by one hash over all of them
// Each page carries the hash of what it shows (data-hash); an approval is recorded only when that matches what is
// there now, so Josh can't approve a version he didn't see.
// Gate 3 (build in the mirror) needs a valid plan approval. Gate 4 (build in the app) needs that and a valid mirror
// approval, or a plan approval whose approved text has the line "**Mirror:** skipped" (Gate 3 skipped, and Josh saw that).
// The approval hook (the plugin's hooks/require-approval.mjs) refuses any tool call that writes an approval line itself.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// the workspace's settings (config.mjs)
import { cfg, cfgPath } from "./config.mjs";
export { cfg, cfgPath };
export const validTicket = (t) => typeof t === "string" && /^[A-Za-z0-9._-]+$/.test(t);
export const planPath = (ticket) => path.join(cfg.workspace, "work", "plans", `${ticket}.md`);
export const mirrorPagePath = (ticket) => path.join(cfg.servedDir, ticket, "mirror.html");
export const APPROVAL_LINE = /^- \*\*(plan|mirror)\*\* approved \S+ on the review page · sha256 `[0-9a-f]{16}`/;
const sha = (data) => crypto.createHash("sha256").update(data).digest("hex").slice(0, 16);

// the plan without the approval lines and their heading, so recording an approval doesn't change what was approved.
// Only those lines are left out: anything else, even text added under the Approvals heading, is part of the hash.
function planBody(text) {
  return text.replace(/\r\n/g, "\n").split("\n")
    .filter((l) => l !== "## Approvals" && !APPROVAL_LINE.test(l))
    .join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}
function approvals(text) {
  const sec = text.replace(/\r\n/g, "\n").match(/\n## Approvals\n([\s\S]*?)(?=\n## |$)/);
  return [...(sec?.[1] ?? "").matchAll(/^- \*\*(plan|mirror)\*\* approved (\S+) .*?sha256 `([0-9a-f]{16})`/gm)]
    .map(([, gate, at, hash]) => ({ gate, at, hash }));
}
export const planTextHash = (text) => sha(planBody(text));
export const planHash = (ticket) => planTextHash(fs.readFileSync(planPath(ticket), "utf8"));
// the mirror page (with its own data-hash blanked, since the page carries this hash) and every picture beside it
export function mirrorHash(ticket, pageText) {
  const dir = path.join(cfg.servedDir, ticket);
  const page = (pageText ?? fs.readFileSync(mirrorPagePath(ticket), "utf8")).replace(/data-hash="[0-9a-f]*"/, 'data-hash=""');
  const h = crypto.createHash("sha256").update(page);
  for (const f of fs.readdirSync(dir).filter((f) => /^(before|after)-\d+\.\w+$/.test(f)).sort()) h.update(`\n${f}\n`).update(fs.readFileSync(path.join(dir, f)));
  return h.digest("hex").slice(0, 16);
}
const hashOf = (ticket, gate) => (gate === "plan" ? planHash(ticket) : mirrorHash(ticket));

export function record(ticket, gate, seen, from) {
  if (!validTicket(ticket) || !["plan", "mirror"].includes(gate)) throw new Error("bad ticket or gate");
  const file = planPath(ticket);
  if (!fs.existsSync(file)) throw new Error(`no plan file for ${ticket}`);
  if (gate === "mirror" && !fs.existsSync(mirrorPagePath(ticket))) throw new Error(`no mirror page for ${ticket}`);
  const now = hashOf(ticket, gate);
  if (seen !== now) { const e = new Error(`the ${gate} has changed since this page was made; reload it and look again`); e.code = 409; throw e; }
  const at = new Date().toISOString();
  const line = `- **${gate}** approved ${at} on the review page · sha256 \`${now}\` · ${from}`;
  let text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  if (/\n## Approvals\n/.test(text)) text = text.replace(/(\n## Approvals\n[\s\S]*?)(?=\n## |$)/, (s) => s.trimEnd() + "\n" + line + "\n");
  else text = text.trimEnd() + "\n\n## Approvals\n\n" + line + "\n";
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
  try { now = hashOf(ticket, gate); } catch { return { ok: false, reason: `the ${gate} page is missing` }; }
  if (now !== latest.hash) return { ok: false, reason: `the ${gate} changed after it was approved at ${latest.at}`, at: latest.at };
  return { ok: true, at: latest.at };
}

export function checkGate(ticket, gate) {
  if (!validTicket(ticket)) return { ok: false, reason: "no current ticket" };
  const plan = status(ticket, "plan");
  if (gate === 3) return plan.ok ? plan : { ok: false, reason: `Gate 3 needs the plan approved: ${plan.reason}` };
  if (gate === 4) {
    // the plan must still be the approved one too: a plan changed after the mirror was approved isn't what Josh saw
    if (!plan.ok) return { ok: false, reason: `Gate 4 needs the plan approved: ${plan.reason}` };
    const mirror = status(ticket, "mirror");
    if (mirror.ok) return mirror;
    if (/^\*\*Mirror:\*\* skipped/m.test(planBody(fs.readFileSync(planPath(ticket), "utf8")))) return plan;
    return { ok: false, reason: `Gate 4 needs the mirror approved: ${mirror.reason}` };
  }
  return { ok: false, reason: `unknown gate ${gate}` };
}

export function currentTicket() {
  try { return fs.readFileSync(cfg.currentTicketFile, "utf8").trim(); } catch { return ""; }
}
