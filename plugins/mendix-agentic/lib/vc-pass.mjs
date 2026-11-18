// The pass guard-vc.mjs issues for a version-control step: a commit, push or pull with no ask, a switch or new branch
// when Josh's latest message asks for it. vc.mjs takes it
// before doing anything and refuses without one, so a command the guard never saw (a wildcard path, a renamed copy,
// a path built at run time) gets no pass and does nothing. A pass names its step (and branch), lasts 90 seconds and is
// used once; a refusal by the guard clears the pass waiting for that command's workspace. It also carries `combine` ("rebase" or
// "merge" for a commit or pull, else null): how to put his work together with newer server work.
// Since the confirm box was taken out (for a branch change his message is the only go-ahead):
//   * a pass belongs to one workspace: it is kept in that workspace's own file, and vc.mjs reads only the file for the
//     workspace it runs in, so a pass given for one project can't be spent by a run for another, and two projects'
//     sessions don't overwrite each other's pass;
//   * a branch change's pass names the message it was given for (a commit, push or pull's names none and spends
//     nothing), and one message allows each step once: vc.mjs records the step against
//     the message as soon as it takes the pass (spend) and gives it back (unspend) if it ends without success before
//     acting, so a refusal or a failure then doesn't use up Josh's ask; the guard refuses a step the message has had.
//     A workspace holds one pass at a time, so two calls can't both start. The record is shared and kept under a lock.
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

// `target`: a branch his message names as where the step goes ("commit to main"), else null; vc.mjs refuses when the
// checkout is on another branch
export function issuePass(step, name, combine = null, workspace = null, message = null, target = null, now = Date.now()) {
  fs.writeFileSync(passFile(workspace), JSON.stringify({ step, name: name ?? null, combine: combine ?? null, workspace: samePlace(workspace), message, target, at: now }));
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
  return { combine: p.combine === "rebase" || p.combine === "merge" ? p.combine : null, message: p.message ?? null, target: p.target ?? null };
}

// Steps already run per message, for the last 50 messages across every session (one shared record, keyed by message).
export const spentFile = () => path.join(dir(), "mendix-agentic-vc-spent.json");
const readSpent = () => { try { const s = JSON.parse(fs.readFileSync(spentFile(), "utf8")); return Array.isArray(s) ? s : []; } catch { return []; } };
export function wasSpent(message, step) {
  return !!message && readSpent().some((e) => e.message === message && e.steps?.includes(step));
}
// read, change and write the record under a lock file, written whole by rename, so two sessions don't lose each
// other's entry. A lock older than 10 s is a crashed writer's and is taken over; after 3 s of waiting, go ahead.
function updateSpent(change) {
  const lock = `${spentFile()}.lock`;
  const wait = new Int32Array(new SharedArrayBuffer(4));
  let held = false;
  for (const until = Date.now() + 3000; Date.now() < until; Atomics.wait(wait, 0, 0, 25)) {
    try { fs.closeSync(fs.openSync(lock, "wx")); held = true; break; } catch {
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 10_000) fs.unlinkSync(lock); } catch {}
    }
  }
  try {
    const next = change(readSpent()).slice(0, 50);
    const tmp = `${spentFile()}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next));
    fs.renameSync(tmp, spentFile());
  } finally { if (held) try { fs.unlinkSync(lock); } catch {} }
}
export function spend(message, step) {
  if (!message) return;
  updateSpent((all) => {
    const mine = all.find((e) => e.message === message) ?? { message, steps: [] };
    if (!mine.steps.includes(step)) mine.steps.push(step);
    return [mine, ...all.filter((e) => e.message !== message)];
  });
}
// a step that failed but changed nothing (the branch, or the server's branch for a push, is where it
// was, no rebase or merge is left open, and it wasn't a clash Studio Pro backed out) gives back any ask it spent (a
// branch change's; a commit, push or pull spends none), so the session can put right what stopped it and try again
// without him asking twice. Unknown positions count as changed.
// A failure that may not be over (a window still open, a wait that ran out) isn't settled: Studio Pro could still
// commit, or Josh may be in its window, so the ask stays spent.
export const UNSETTLED = /\bwithin \d+ ?s\b|still open|didn't finish|in time|no result|Commit window/i;
export function untouched({ before, after, open = false, clash = false, failed = "" }) {
  return !open && !clash && !UNSETTLED.test(String(failed)) && typeof before === "string" && before !== "" && before === after;
}
export function unspend(message, step) {
  if (!message) return;
  updateSpent((all) => all.map((e) => (e.message === message ? { ...e, steps: (e.steps ?? []).filter((s) => s !== step) } : e)));
}
