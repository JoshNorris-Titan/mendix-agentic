#!/usr/bin/env node
// The whole-app error check from disk: `mx check` on the workspace's saved .mpr, with the mx.exe of the project's
// Studio Pro version (lib/mx-path.mjs: MENDIX_MX when it is set). Read-only: it never writes the model, never opens,
// saves or closes Studio Pro.
//
// It stands in for the 11.12.x sweep of every document over the connection (SPB-075): that sweep has no whole-app
// form and timed out on Titan Time (7 batches of 20 at the 30-second limit). `mx check` covers every document in one
// run (layouts, snippets, nanoflows, scheduled events and module security too, which the 11.12.6 connection can't
// check), in about 10 seconds on the throwaway, and works while Studio Pro has the app open (11.12.6, SPB-040).
// It reads the last SAVED model: on 11.12.6 every connection write is on disk, on 11.12.2 an update waits for a save
// (tested-limits.md, "Does a write save itself?"), so on a version whose writes don't save themselves it refuses while
// the hooks' ledger shows a write after the last save (save-app.ps1 first), and says it checked the saved model.
//
//   node mx-check.mjs [--settle <seconds>]
//
// --settle   wait until the .mpr has been still this long before checking (default 8; 0 skips): a write made through
//            Studio Pro reaches the file a few seconds after the call returns (lib/mpr-settle.mjs). At most 60 s.
//
// Output: an `MX` line (which mx.exe and the .mpr), then
//   CLEAN      exit 0 and "The app contains: 0 errors."
//   ERRORS n   n errors, each `[error] [CE....] "..." at ...` line under it. Two codes add a line naming Josh's
//              Studio Pro step: CE0066 (entity access out of date) -> UPDATE SECURITY, CE0463 (a widget's definition
//              changed) -> UPDATE ALL WIDGETS.
//   UNKNOWN    mx ended without the count line: not a pass.
// Exit codes: 0 clean; 1 errors; 2 not run (no workspace, no .mpr, mx can't run, unsaved writes) or unknown.

import { settleMpr } from "../../../lib/mpr-settle.mjs";
import { mxPath, runMx } from "../../../lib/mx-path.mjs";
import { findWorkspace, readProject, parseArgs } from "./lib/workspace.mjs";
import { isMain, summary, writesSaveThemselves } from "../../../hooks/lib.mjs";
import { installDir } from "../../open-studio-pro/scripts/launch.mjs";

// what Josh's Studio Pro step each of these codes asks for (new-mendix-project's Sitting B3 and B4)
export const STEP_FOR = {
  CE0066: "UPDATE SECURITY: entity access is out of date (Studio Pro: the module's domain model -> Update security)",
  CE0463: "UPDATE ALL WIDGETS: a widget's definition changed (Studio Pro: App -> Update all widgets)",
};

// mx check's output and exit code -> { status: CLEAN|ERRORS|UNKNOWN, errors, lines, codes, steps }
export function parseMxCheck(out, exitCode) {
  const text = String(out ?? "");
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\[error\]/i.test(l));
  const codes = [...new Set(lines.map((l) => (l.match(/\[(C[EW]\d{4})\]/) || [])[1]).filter(Boolean))];
  const steps = codes.filter((c) => STEP_FOR[c]).map((c) => STEP_FOR[c]);
  const count = text.match(/The app contains:\s*(\d+)\s+errors?/i);
  if (!count) return { status: "UNKNOWN", errors: lines.length, lines, codes, steps };
  const n = Number(count[1]);
  if (n === 0 && exitCode === 0) return { status: "CLEAN", errors: 0, lines, codes, steps };
  if (n === 0) return { status: "UNKNOWN", errors: 0, lines, codes, steps };
  return { status: "ERRORS", errors: n, lines, codes, steps };
}

// May the saved model stand for the live one? { ok, note } — refused when the ledger shows writes after the last save
// on a version whose writes don't save themselves.
export function savedState(version, unsavedNames) {
  if (writesSaveThemselves(version) === true) return { ok: true, note: null };
  if (unsavedNames && unsavedNames.length) {
    return { ok: false, note: `NOT SAVED: ${unsavedNames.join(", ")} written since the last save; on ${version || "this version"} a write can wait for a save, so mx check would read the old model. Save first (skills/autonomous/scripts/save-app.ps1 -Mpr <the .mpr>), then run this again.` };
  }
  return { ok: true, note: `NOTE: this checked the saved model; on ${version || "a version not set"} an edit not yet saved in Studio Pro isn't in it (save-app.ps1 saves).` };
}

async function main() {
  const { opts } = parseArgs(process.argv.slice(2));
  const stop = (code, msg) => { console.log(msg); process.exit(code); };
  const root = findWorkspace();
  if (!root) stop(2, "NO WORKSPACE: no .claude/mendix-project.json here or above.");
  const project = readProject(root);
  if (!project.mprPath) stop(2, `NO MPR: no .mpr in ${project.checkoutDir} (set "mpr" or "checkout" in .claude/mendix-project.json).`);
  const version = project.studioProVersion;
  const mx = mxPath({ installed: `${installDir(project)}/modeler/mx.exe` });
  if (mx.missing) stop(2, `MX MISSING: ${mx.missing}`);
  const saved = savedState(version, summary(root, project).unsavedNames);
  if (!saved.ok) stop(2, saved.note);
  const settle = Math.min(Math.max(Number(opts.settle ?? 8), 0), 60);
  if (settle > 0) await settleMpr(project.mprPath, { stillMs: settle * 1000, maxMs: 60000 });
  console.log(`MX        ${mx.mx} (${mx.from}) check "${project.mprPath}"`);
  const started = Date.now();
  const r = runMx(mx.mx, ["check", project.mprPath], { timeout: 600000 });
  if (r.error) stop(2, `MX FAILED: ${r.error}`);
  const p = parseMxCheck(r.out, r.status);
  const secs = Math.round((Date.now() - started) / 1000);
  if (saved.note) console.log(saved.note);
  if (p.status === "CLEAN") stop(0, `CLEAN     0 errors (mx check, ${secs} s)`);
  if (p.status === "ERRORS") {
    console.log(`ERRORS ${p.errors} (mx check, ${secs} s)`);
    for (const l of p.lines) console.log(`  ${l}`);
    for (const s of p.steps) console.log(s);
    process.exit(1);
  }
  stop(2, `UNKNOWN   mx check exited ${r.status} without "The app contains: 0 errors."; not a pass. Its last lines:\n${r.out.split(/\r?\n/).slice(-5).join("\n")}`);
}

if (isMain(import.meta.url)) await main();
