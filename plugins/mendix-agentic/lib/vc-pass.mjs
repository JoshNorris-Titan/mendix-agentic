// The pass guard-vc.mjs issues when Josh's latest message asks for a version-control step (SPB-240). vc.mjs takes it
// before doing anything and refuses without one, so a command the guard never saw (a wildcard path, a renamed copy,
// a path built at run time) gets no pass and does nothing. A pass names its step (and branch), lasts 90 seconds and is
// used once; a refusal by the guard clears any pass still waiting. SPB-243: it also carries `combine` ("rebase" or
// "merge", else null): whether Josh's message covers putting his work together with newer server work, and how.
// SPB-245: it also names the workspace of the session Josh asked in, and vc.mjs refuses it for any other workspace, so
// with no confirm box left a pass can't be spent by a vc.mjs run for another project (another session's, say).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const PASS_TTL_MS = 90_000;
export const passFile = () => path.join(process.env.MENDIX_VC_PASS_DIR || os.tmpdir(), "mendix-agentic-vc-pass.json");

// one spelling of a folder, so C:\X\ and c:/x name the same workspace
export const samePlace = (p) => (p ? path.resolve(p).replace(/[\\/]+$/, "").toLowerCase() : null);

export function issuePass(step, name, combine = null, workspace = null, now = Date.now()) {
  fs.writeFileSync(passFile(), JSON.stringify({ step, name: name ?? null, combine: combine ?? null, workspace: samePlace(workspace), at: now }));
}

export function clearPass() {
  try { fs.unlinkSync(passFile()); } catch {}
}

// { error } when the pass doesn't fit, else { combine }. Always clears it: a pass is used once.
export function takePass(step, name, workspace = null, now = Date.now()) {
  let p;
  try { p = JSON.parse(fs.readFileSync(passFile(), "utf8")); } catch { return { error: "no pass from the version-control guard" }; }
  clearPass();
  if (p.step !== step) return { error: `the guard's pass is for ${p.step}, not ${step}` };
  if ((p.name ?? null) !== (name ?? null)) return { error: `the guard's pass is for branch ${p.name}, not ${name}` };
  if (!(now - p.at >= 0 && now - p.at <= PASS_TTL_MS)) return { error: "the guard's pass has expired" };
  if (!p.workspace || p.workspace !== samePlace(workspace)) return { error: `the guard's pass is for workspace ${p.workspace ?? "(none)"}, not ${samePlace(workspace)}` };
  return { combine: p.combine === "rebase" || p.combine === "merge" ? p.combine : null };
}
