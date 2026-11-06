// The pass guard-vc.mjs issues when Josh's latest message asks for a version-control step (SPB-240). vc.mjs takes it
// before doing anything and refuses without one, so a command the guard never saw (a wildcard path, a renamed copy,
// a path built at run time) gets no pass and does nothing. A pass names its step (and branch), lasts 90 seconds and is
// used once; a refusal by the guard clears any pass still waiting. SPB-243: it also carries `combine` ("rebase" or
// "merge", else null): whether Josh's message covers putting his work together with newer server work, and how.
// SPB-245 (no confirm box any more, so his message is the only go-ahead):
//   * a pass belongs to one workspace: it is kept in that workspace's own file, and vc.mjs reads only the file for the
//     workspace it runs in, so a pass given for one project can't be spent by a run for another, and two projects'
//     sessions don't overwrite each other's pass;
//   * it names the message it was given for, and one message allows each step once: vc.mjs records the step against
//     the message when it starts acting (spend), and the guard refuses that step again on the same message. A run
//     refused before it acts spends nothing, so Josh's ask isn't lost to a refusal.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const PASS_TTL_MS = 90_000;
const dir = () => process.env.MENDIX_VC_PASS_DIR || os.tmpdir();

// one spelling of a folder, so C:\X\ and c:/x name the same workspace
export const samePlace = (p) => (p ? path.resolve(p).replace(/[\\/]+$/, "").toLowerCase() : null);
export const passName = (workspace) =>
  `mendix-agentic-vc-pass-${crypto.createHash("sha256").update(String(samePlace(workspace))).digest("hex").slice(0, 16)}.json`;
export const passFile = (workspace) => path.join(dir(), passName(workspace));

export function issuePass(step, name, combine = null, workspace = null, message = null, now = Date.now()) {
  fs.writeFileSync(passFile(workspace), JSON.stringify({ step, name: name ?? null, combine: combine ?? null, workspace: samePlace(workspace), message, at: now }));
}

export function clearPass(workspace) {
  try { fs.unlinkSync(passFile(workspace)); } catch {}
}

// { error } when the pass doesn't fit, else { combine, message }. Always clears it: a pass is used once.
export function takePass(step, name, workspace, now = Date.now()) {
  let p;
  try { p = JSON.parse(fs.readFileSync(passFile(workspace), "utf8")); } catch { return { error: "no pass from the version-control guard" }; }
  clearPass(workspace);
  if (p.step !== step) return { error: `the guard's pass is for ${p.step}, not ${step}` };
  if ((p.name ?? null) !== (name ?? null)) return { error: `the guard's pass is for branch ${p.name}, not ${name}` };
  if (!(now - p.at >= 0 && now - p.at <= PASS_TTL_MS)) return { error: "the guard's pass has expired" };
  if (!p.workspace || p.workspace !== samePlace(workspace)) return { error: `the guard's pass is for workspace ${p.workspace ?? "(none)"}, not ${samePlace(workspace)}` };
  return { combine: p.combine === "rebase" || p.combine === "merge" ? p.combine : null, message: p.message ?? null };
}

// Steps already run per message, for the last 50 messages across every session (one shared record, keyed by message).
export const spentFile = () => path.join(dir(), "mendix-agentic-vc-spent.json");
const readSpent = () => { try { const s = JSON.parse(fs.readFileSync(spentFile(), "utf8")); return Array.isArray(s) ? s : []; } catch { return []; } };
export function wasSpent(message, step) {
  return !!message && readSpent().some((e) => e.message === message && e.steps?.includes(step));
}
export function spend(message, step) {
  if (!message) return;
  const all = readSpent();
  const mine = all.find((e) => e.message === message) ?? { message, steps: [] };
  if (!mine.steps.includes(step)) mine.steps.push(step);
  fs.writeFileSync(spentFile(), JSON.stringify([mine, ...all.filter((e) => e.message !== message)].slice(0, 50)));
}
