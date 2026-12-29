// Is Studio Pro showing its version-control sign-in box? (SPB-074)
// Studio Pro asks once per Windows user (and remote) for the version control server's username and password, even
// for a local file:// remote. A commit or push through its connection (vc_commit / vc_push, lib/vc-connection.mjs)
// then waits behind that box until the connection gives up (30 s), and lands only once someone answers it (SPB-069,
// SPB-072). So the connection's commit and push look for the box first and refuse with SIGN_IN_REFUSAL instead of
// timing out; only a person can answer it.
// The look is read-only (sign-in-box.ps1: UI Automation names and texts, never a click, key or focus), so it takes no
// input lock.
//
// findSignInBox(mpr) → { state: "present" | "absent" | "failed", detail, windows? }
//   present  the box is showing in the Studio Pro that has `mpr` open
//   absent   Studio Pro is open on it and shows no such box
//   failed   it couldn't look (not Windows, Studio Pro not open on the .mpr, PowerShell or UI Automation failed, or
//            Windows counts Studio Pro as not responding before or after the look: a busy Studio Pro gives UI
//            Automation empty answers, which would otherwise read as absent; SPB-224)
// A failed look is a warning, never a refusal: the commit goes ahead as it did before this check existed. Why: the
// check only adds an early, clearer stop; refusing whenever it can't look would block commits that work today (a
// machine where UI Automation can't see the desktop, a slow PowerShell start), and the step behind it is already
// safe without it (a connection commit that times out is reported as "may still land; never commit again", and
// both callers check git before saying anything).
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PS = path.join(path.dirname(fileURLToPath(import.meta.url)), "sign-in-box.ps1");
export const SIGN_IN_REFUSAL = "answer Studio Pro's sign-in box first";
export const signInMessage = (step) =>
  `${SIGN_IN_REFUSAL}: Studio Pro is showing its version-control Sign In box (the version control server's username and password), and a ${step} through its connection would wait behind it until the connection gives up. Nothing was sent to Studio Pro. Only Josh can answer it: sign in once in Studio Pro with 'Keep me signed in', then run this again`;

// the probe's one JSON line (and its exit) → the result above
export function parseProbe({ status, stdout, stderr, error } = {}) {
  if (error) return { state: "failed", detail: `PowerShell didn't run: ${error.message || error}` };
  const line = String(stdout ?? "").trim().split(/\r?\n/).filter(Boolean).pop();
  let r;
  try { r = JSON.parse(line); } catch {
    return { state: "failed", detail: `the probe gave no answer (exit ${status})${stderr ? `: ${String(stderr).trim().split(/\r?\n/)[0]}` : ""}` };
  }
  if (!r || r.ok !== true) return { state: "failed", detail: (r && r.error) || "the probe failed" };
  const windows = Array.isArray(r.windows) ? r.windows : r.windows ? [r.windows] : [];
  if (typeof r.signIn !== "boolean") return { state: "failed", detail: `the probe's answer has no yes or no for the box (signIn: ${JSON.stringify(r.signIn)})` };
  return r.signIn === true
    ? { state: "present", detail: `Studio Pro (pid ${r.pid}) shows its Sign In box (found by its ${r.match})`, windows }
    : { state: "absent", detail: `Studio Pro (pid ${r.pid}) shows no sign-in box`, windows };
}

// processName: only the tests change it, for a stand-in window
export function runProbe(mpr, { tree = false, timeoutMs = PROBE_MS, processName = null } = {}) {
  return spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", PS, "-Mpr", mpr, ...(tree ? ["-Tree"] : []), ...(processName ? ["-ProcessName", processName] : [])],
    { encoding: "utf8", timeout: timeoutMs, windowsHide: true });
}

// run: the probe runner, replaced in tests
export const PROBE_MS = 30_000;
export function findSignInBox(mpr, { timeoutMs = PROBE_MS, run = (m) => runProbe(m, { timeoutMs }), platform = process.platform } = {}) {
  if (platform !== "win32") return { state: "failed", detail: "not Windows" };
  if (!mpr) return { state: "failed", detail: "no .mpr to find Studio Pro by" };
  let r;
  try { r = run(mpr); } catch (e) { return { state: "failed", detail: `the probe failed: ${e.message || e}` }; }
  return parseProbe(r);
}

// node sign-in-box.mjs <mpr> [--tree]: the probe's raw answer, for evidence
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2] || process.argv[2].startsWith("-")) { console.error("Usage: node sign-in-box.mjs <full path to the .mpr> [--tree]"); process.exit(2); }
  const r = runProbe(process.argv[2], { tree: process.argv.includes("--tree") });
  process.stdout.write(r.stdout || ""); if (r.stderr) process.stderr.write(r.stderr);
  console.log(JSON.stringify(parseProbe(r)));
}
