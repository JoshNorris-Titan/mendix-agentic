// Who can see each widget: before the page writes vs the build after Josh saved and ran.
// Most "only these roles see this button" checks are not stored on the button; Mendix derives
// them from the security of what the button runs, so a write that drops or retargets an action
// changes who sees it, silently. Only the compiled build shows it, so this is a verify-step
// check: it needs a save and a run first.
//
// Before every page write the suite records the page's gates from the last build
// (hooks/model-preflight.mjs). This compares those with the build now.
//
//   node role-visibility.mjs check [--since <ISO date>] [--allow-stale]
//        every page written since the checkout's last commit (or --since), oldest record per page. Pages changed with
//        ped_update_document have no record, so they aren't in it: take a snapshot before such a write and compare it
//   node role-visibility.mjs snapshot <file> [Module.Page ...]     the build's gates now
//   node role-visibility.mjs compare <file> [--allow-stale]        a snapshot vs the build now
//   node role-visibility.mjs self-test                             proves it can go red
//
// Exit 0 nothing changed, 1 a change (or a stale build, or a failed self-test), 2 nothing to compare
// or a written page that could not be compared.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { findWorkspace, readProject, parseArgs } from "./lib/workspace.mjs";
import { scanGates, compareGates, buildTime, selfTest, pagesDir } from "./lib/role-gates.mjs";
import { lockOwner } from "./lib/app-identity.mjs";

const { opts, rest } = parseArgs(process.argv.slice(2), ["allow-stale"]);
const [cmd, arg] = rest;
const root = findWorkspace();
if (!root) { console.error("No .claude/mendix-project.json found from here up."); process.exit(2); }
const project = readProject(root);
const checkoutDir = project.checkoutDir;
const built = buildTime(checkoutDir);

function mprTime() {
  try {
    const mpr = project.mpr ? path.join(checkoutDir, project.mpr) : path.join(checkoutDir, fs.readdirSync(checkoutDir).find((f) => f.toLowerCase().endsWith(".mpr")));
    return fs.statSync(mpr).mtimeMs;
  } catch { return null; }
}

// A build older than the model reports the state before the change: refuse unless told.
function staleGuard(latestWrite) {
  if (!built) { console.log(`NO BUILD: ${pagesDir(checkoutDir)} is missing. Josh runs the app (F5) first.`); process.exit(1); }
  const mt = Math.max(mprTime() || 0, latestWrite || 0);
  if (built < mt && !opts["allow-stale"]) {
    console.log(`STALE BUILD: the last build (${new Date(built).toISOString()}) is older than the model (${new Date(mt).toISOString()}).`);
    console.log("It would report the state before the change. Save (skills/autonomous/scripts/save-app.ps1) and run the app first, or pass --allow-stale.");
    process.exit(1);
  }
}

function report(before, after) {
  const { findings, notes } = compareGates(before, after);
  for (const n of notes) console.log(`  --    ${n}`);
  for (const f of findings) console.log(`  ${f}`);
  if (findings.length) console.log(`\n${findings.length} change(s) in who can see a widget. Each must be intended; a lost or changed gate is a blocker until Josh says otherwise.`);
  else if (notes.length) console.log(`\nNOT COMPARED: ${notes.length} page(s) above. No change found in the rest; this is not a pass for those.`);
  else console.log("\nNo change in who can see any widget.");
  // Exit 1 on any change, 2 when a written page could not be compared (never a pass).
  process.exit(findings.length ? 1 : notes.length ? 2 : 0);
}

if (cmd === "self-test") {
  const fails = selfTest(scanGates(checkoutDir));
  if (!fails.length) console.log("  SELF-TEST OK   a dropped gate, an emptied role list and a changed condition are reported; an unchanged build is quiet");
  for (const f of fails) console.log(`  ${f}`);
  process.exit(fails.length ? 1 : 0);
}

if (cmd === "snapshot" && arg) {
  const pages = rest.slice(2);
  const gates = scanGates(checkoutDir, pages);
  fs.writeFileSync(arg, JSON.stringify({ at: new Date().toISOString(), build: built ? new Date(built).toISOString() : null, gates }, null, 1));
  const n = Object.values(gates).filter(Boolean).reduce((s, p) => s + Object.keys(p).length, 0);
  console.log(`snapshot: ${n} gated widget(s) on ${Object.keys(gates).length} page(s) -> ${arg}`);
  process.exit(0);
}

if (cmd === "compare" && arg) {
  const snap = JSON.parse(fs.readFileSync(arg, "utf8"));
  staleGuard(Date.parse(snap.at));
  report(snap.gates, scanGates(checkoutDir, Object.keys(snap.gates)));
}

if (cmd === "check") {
  let since = opts.since ? Date.parse(opts.since) : 0;
  if (!opts.since) { try { since = Number(execFileSync("git", ["-C", checkoutDir, "log", "-1", "--format=%ct"], { encoding: "utf8" }).trim()) * 1000; } catch {} }
  const dir = path.join(root, ".claude", "state", "pages");
  const before = {};
  let latest = 0;
  const noBuild = [];
  if (fs.existsSync(dir)) {
    for (const page of fs.readdirSync(dir)) {
      const recs = fs.readdirSync(path.join(dir, page)).filter((f) => f.endsWith(".json") && !f.endsWith(".after.json")).sort();
      for (const f of recs) {
        const r = JSON.parse(fs.readFileSync(path.join(dir, page, f), "utf8"));
        const at = Date.parse(r.at);
        if (at < since) continue;
        latest = Math.max(latest, at);
        if (before[page] !== undefined) continue; // oldest record since `since` wins
        if (!r.build || !r.build.at) { noBuild.push(page); before[page] = null; continue; }
        // A build without this page: the page is new, so every gate it has now is ADDED.
        before[page] = r.build.gates ?? {};
      }
    }
  }
  const pages = Object.keys(before);
  if (!pages.length) { console.log(`No page written since ${new Date(since).toISOString()}. A page changed with ped_update_document isn't seen here: compare a snapshot taken before it.`); process.exit(2); }
  for (const p of noBuild) console.log(`  --    ${p}: there was no build when it was first written, so who could see what before is unknown`);
  staleGuard(latest);
  if (lockOwner(checkoutDir, project.mpr) == null) console.log("  --    the app is not open in Studio Pro; reading the build on disk");
  console.log(`== pages written since ${new Date(since).toISOString()}: ${pages.join(", ")}`);
  report(before, scanGates(checkoutDir, pages));
}

console.error("usage: role-visibility.mjs check [--since ISO] [--allow-stale] | snapshot <file> [pages] | compare <file> | self-test");
process.exit(2);
