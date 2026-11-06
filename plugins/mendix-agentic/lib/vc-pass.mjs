// The pass guard-vc.mjs issues when Josh's latest message asks for a version-control step (SPB-240). vc.mjs takes it
// before doing anything and refuses without one, so a command the guard never saw (a wildcard path, a renamed copy,
// a path built at run time) gets no pass and does nothing. A pass names its step (and branch), lasts 90 seconds and is
// used once; a refusal by the guard clears any pass still waiting. SPB-243: it also carries `combine` ("rebase" or
// "merge", else null): whether Josh's message covers putting his work together with newer server work, and how.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const PASS_TTL_MS = 90_000;
export const passFile = () => path.join(process.env.MENDIX_VC_PASS_DIR || os.tmpdir(), "mendix-agentic-vc-pass.json");

export function issuePass(step, name, combine = null, now = Date.now()) {
  fs.writeFileSync(passFile(), JSON.stringify({ step, name: name ?? null, combine: combine ?? null, at: now }));
}

export function clearPass() {
  try { fs.unlinkSync(passFile()); } catch {}
}

// { error } when the pass doesn't fit, else { combine }. Always clears it: a pass is used once.
export function takePass(step, name, now = Date.now()) {
  let p;
  try { p = JSON.parse(fs.readFileSync(passFile(), "utf8")); } catch { return { error: "no pass from the version-control guard" }; }
  clearPass();
  if (p.step !== step) return { error: `the guard's pass is for ${p.step}, not ${step}` };
  if ((p.name ?? null) !== (name ?? null)) return { error: `the guard's pass is for branch ${p.name}, not ${name}` };
  if (!(now - p.at >= 0 && now - p.at <= PASS_TTL_MS)) return { error: "the guard's pass has expired" };
  return { combine: p.combine === "rebase" || p.combine === "merge" ? p.combine : null };
}
