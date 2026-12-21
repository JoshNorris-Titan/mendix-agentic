// SPB-075: on 11.12.x the whole-app error check outside Gate 5 (the starter's setup, turning on OQL v2, the release
// runbook) is `mx check` on the saved model through studio-pro-authoring/scripts/mx-check.mjs, not a sweep of every
// document over the connection (which timed out on Titan Time). These check the script's reading of mx's output, its
// refusal of an unsaved model, the script end to end against a stand-in mx, and that the docs point at it.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(PLUGIN, "skills", "studio-pro-authoring", "scripts", "mx-check.mjs");
const { parseMxCheck, savedState, settleSeconds, STEP_FOR } = await import(pathToFileURL(SCRIPT).href);
const read = (rel) => fs.readFileSync(path.join(PLUGIN, rel), "utf8");
const await_lib = await import(new URL("../hooks/lib.mjs", import.meta.url).href);

// mx 11.12.6's own output, captured on a copy of the throwaway (planning/reviews/SPB-075-evidence/)
const HEAD = "Checking your app for issues...\nChecking the version of the mpr file.\nThe mpr file version is '11.12.6'.\nLoading the mpr file.\nThe mpr file version is '11.12.6'.\nChecking app for errors...\n";
const CLEAN = `${HEAD}The app contains: 0 errors.\n`;
const BROKEN = `${HEAD}[error] [CE1613] "The selected microflow 'MyFirstModule.MF_SPB021_Target' no longer exists." at Call microflow activity 'MF_SPB021_Target'\nThe app contains: 1 errors.\n`;
const WIDGET = `${HEAD}[error] [CE0463] "The definition of this widget has changed. Update this widget by right-clicking it and selecting 'Update widget', or select 'Update all widgets' to update all widgets in the app." at Badge 'badge1'\n[error] [CE0463] "The definition of this widget has changed." at Badge 'badge2'\r\nThe app contains: 2 errors.\r\n`;
const SECURITY = `${HEAD}[error] [CE0066] "Entity access is out of date. Please update security by clicking the 'Update security' button in the domain model editor." at Domain model of module 'Main'\nThe app contains: 1 errors.\n`;

test("parseMxCheck: clean only with exit 0 and the 0-errors line; errors listed with their codes and Josh's step", () => {
  assert.deepEqual(parseMxCheck(CLEAN, 0), { status: "CLEAN", errors: 0, lines: [], codes: [], steps: [] });
  const b = parseMxCheck(BROKEN, 1);
  assert.equal(b.status, "ERRORS");
  assert.equal(b.errors, 1);
  assert.deepEqual(b.codes, ["CE1613"]);
  assert.match(b.lines[0], /^\[error\] \[CE1613\] "The selected microflow/);
  assert.deepEqual(b.steps, []);
  const w = parseMxCheck(WIDGET, 1);
  assert.equal(w.errors, 2);
  assert.equal(w.lines.length, 2);
  assert.deepEqual(w.codes, ["CE0463"]);
  assert.deepEqual(w.steps, [STEP_FOR.CE0463]);
  assert.match(STEP_FOR.CE0463, /^UPDATE ALL WIDGETS/);
  assert.deepEqual(parseMxCheck(SECURITY, 1).steps, [STEP_FOR.CE0066]);
  assert.match(STEP_FOR.CE0066, /^UPDATE SECURITY/);
  // never a pass: no count line, a 0 count with a failing exit, nothing at all
  assert.equal(parseMxCheck(HEAD, 0).status, "UNKNOWN");
  assert.equal(parseMxCheck(CLEAN, 1).status, "UNKNOWN");
  assert.equal(parseMxCheck("", null).status, "UNKNOWN");
  assert.equal(parseMxCheck(undefined, 0).status, "UNKNOWN");
  // a 0 count with an error listed is not clean (review of 4d9ad7fd)
  assert.equal(parseMxCheck(`${HEAD}[error] [CE1613] "x" at y\nThe app contains: 0 errors.\n`, 0).status, "UNKNOWN");
});

test("settleSeconds: a number from 0 to 60, 8 by default; anything else is BAD SETTLE", () => {
  assert.deepEqual(settleSeconds(undefined), { secs: 8 });
  assert.deepEqual(settleSeconds("0"), { secs: 0 });
  assert.deepEqual(settleSeconds("12.5"), { secs: 12.5 });
  assert.deepEqual(settleSeconds("60"), { secs: 60 });
  for (const v of [true, "", "abc", "NaN", "-1", "61", "Infinity"]) assert.match(settleSeconds(v).error ?? "", /^BAD SETTLE: --settle takes a number of seconds from 0 to 60/, String(v));
  assert.match(settleSeconds(true).error, /\(got no value\)$/);
});

test("savedState: 11.12.2 refuses unsaved writes; every version gets a NOTE that only the saved model was checked", () => {
  for (const v of ["11.12.6", "11.15.0", "11.17.0"]) {
    const r = savedState(v, ["Main.ACT_X"]);
    assert.equal(r.ok, true, v);
    assert.match(r.note, new RegExp(`^NOTE: this checked the saved model only: on ${v.replace(/\./g, "\\.")} every connection write is on disk, but an edit not yet saved in Studio Pro \\(Josh's own included\\) isn't in it\\. Save everything first`), v);
  }
  const r = savedState("11.12.2", ["Main.ACT_X", "Main.Order_Edit"]);
  assert.equal(r.ok, false);
  assert.match(r.note, /^NOT SAVED: Main\.ACT_X, Main\.Order_Edit written since the last save; on 11\.12\.2 .*save-app\.ps1/);
  for (const unsaved of [[], null]) {
    const n = savedState("11.12.2", unsaved);
    assert.equal(n.ok, true);
    assert.match(n.note, /^NOTE: this checked the saved model only: on 11\.12\.2 a connection write can wait for a save, the guard sees only the writes the hooks recorded, and an edit not yet saved/);
  }
  assert.match(savedState(undefined, null).note, /on a version not set/);
});

// a workspace at `version` with an .mpr, and a stand-in mx: node.exe run in a folder holding a script named `check`,
// so `mx check <mpr>` runs that script, which prints `out` and exits `code`
function setup(version, out, code) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-check-ws-"));
  fs.mkdirSync(path.join(ws, "main"));
  fs.writeFileSync(path.join(ws, "main", "App.mpr"), "");
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "T", checkout: "main", mcpPort: 7799, studioProVersion: version }));
  const fake = path.join(ws, "fake-mx");
  fs.mkdirSync(fake);
  fs.writeFileSync(path.join(fake, "check"), `process.stdout.write(${JSON.stringify(out)}); if (!process.argv[2].endsWith("App.mpr")) process.exit(9); process.exit(${code});\n`);
  const run = (env = { MENDIX_MX: process.execPath }, args = []) => {
    const e = { ...process.env, CLAUDE_PROJECT_DIR: ws, ...env };
    if (!("MENDIX_MX" in env)) delete e.MENDIX_MX;
    return spawnSync(process.execPath, [SCRIPT, "--settle", "0", ...args], { cwd: fake, encoding: "utf8", env: e });
  };
  return { ws, run, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

test("mx-check.mjs end to end: CLEAN exit 0, ERRORS exit 1 with Josh's step, UNKNOWN and a missing mx exit 2", () => {
  let s = setup("11.12.6", CLEAN, 0);
  try {
    const r = s.run();
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^MX {8}.+ \(MENDIX_MX\) check ".*App\.mpr"$/m);
    assert.match(r.stdout, /^CLEAN {5}0 errors \(mx check, \d+ s\)$/m);
    assert.match(r.stdout, /^NOTE: this checked the saved model only: on 11\.12\.6/m, "the note on every version");
    // a bad --settle is refused before anything runs
    for (const args of [["--settle"], ["--settle", "soon"]]) {
      const b = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: path.join(s.ws, "fake-mx"), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: s.ws, MENDIX_MX: process.execPath } });
      assert.equal(b.status, 2, args.join(" "));
      assert.match(b.stdout, /^BAD SETTLE: /m);
      assert.doesNotMatch(b.stdout, /^MX {8}/m, "mx never ran");
    }
    // mx can't run: named, exit 2, nothing claimed
    const m = s.run({ MENDIX_MX: path.join(s.ws, "nothing.exe") });
    assert.equal(m.status, 2);
    assert.match(m.stdout, /^MX MISSING: MENDIX_MX is set to .*nothing\.exe, which points at nothing$/m);
    // not set: the project version's install folder (only run where that mx isn't installed, so no real mx runs)
    if (!fs.existsSync("C:/Program Files/Mendix/11.12.6/modeler/mx.exe")) {
      const i = s.run({});
      assert.equal(i.status, 2);
      assert.match(i.stdout, /^MX MISSING: C:\/Program Files\/Mendix\/11\.12\.6\/modeler\/mx\.exe isn't there/m);
    }
  } finally { s.done(); }
  s = setup("11.12.6", WIDGET, 1);
  try {
    const r = s.run();
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^ERRORS 2 \(mx check, \d+ s\)$/m);
    assert.equal(r.stdout.match(/^ {2}\[error\] \[CE0463\]/gm).length, 2);
    assert.match(r.stdout, /^UPDATE ALL WIDGETS: /m);
  } finally { s.done(); }
  s = setup("11.12.2", HEAD, 0);
  try {
    const r = s.run();
    assert.equal(r.status, 2);
    assert.match(r.stdout, /^UNKNOWN {3}mx check exited 0 without a clean "The app contains: 0 errors\."; not a pass/m);
    assert.match(r.stdout, /^NOTE: this checked the saved model only: on 11\.12\.2/m);
  } finally { s.done(); }
});

test("mx-check.mjs UNKNOWN shows mx's ERROR line (an unsupported .mpr version)", () => {
  const s = setup("11.12.6", "Checking your app for issues...\nERROR: The version '11.12.6' of the mpr file is not supported by this version of mx.\nline a\nline b\nline c\nline d\nline e\n", 1);
  try {
    const r = s.run();
    assert.equal(r.status, 2);
    assert.match(r.stdout, /^UNKNOWN /m);
    assert.match(r.stdout, /^ {2}ERROR: The version '11\.12\.6' of the mpr file is not supported/m);
    assert.doesNotMatch(r.stdout, /^CLEAN/m);
  } finally { s.done(); }
});

// review of 4d9ad7fd: the unsaved guard goes through the hooks' ledger, and a failed save-app.ps1 attempt (saved: false)
// doesn't count as a save here (hooks/lib.mjs summary() does count it, for the after-write note)
test("mx-check.mjs on 11.12.2: an unsaved write is NOT SAVED, still after a failed save attempt; a real save runs", () => {
  const s = setup("11.12.2", CLEAN, 0);
  try {
    const mpr = path.join(s.ws, "main", "App.mpr");
    const now = Date.now();
    fs.utimesSync(mpr, new Date(now - 60000), new Date(now - 60000));
    const state = path.join(s.ws, ".claude", "state");
    fs.mkdirSync(state, { recursive: true });
    fs.writeFileSync(path.join(state, "ledger.json"), JSON.stringify({ pending: {}, parked: {}, writes: [{ at: now - 30000, name: "Main.ACT_Save", toolUseId: "t1" }] }));
    let r = s.run();
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stdout, /^NOT SAVED: Main\.ACT_Save written since the last save; on 11\.12\.2/m);
    assert.doesNotMatch(r.stdout, /^MX {8}/m, "mx never ran");
    // a save attempt that didn't save (save-app.ps1 exit 2 writes saved: false): still not saved
    fs.writeFileSync(path.join(state, "save-attempt.json"), "\uFEFF" + JSON.stringify({ at: now - 10000, saved: false }));
    r = s.run();
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stdout, /^NOT SAVED: Main\.ACT_Save/m);
    // the hooks' own summary() treats that attempt as covering the write (so the after-write note stops): the guard here doesn't
    const { summary } = await_lib;
    assert.deepEqual(summary(s.ws, { checkoutDir: path.join(s.ws, "main"), studioProVersion: "11.12.2" }).unsavedNames, []);
    // a save attempt that saved: it runs
    fs.writeFileSync(path.join(state, "save-attempt.json"), JSON.stringify({ at: now - 10000, saved: true }));
    r = s.run();
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /^CLEAN /m);
    // and with no attempt, a .mpr written after the write (a save by hand): it runs
    fs.rmSync(path.join(state, "save-attempt.json"));
    fs.utimesSync(mpr, new Date(now), new Date(now));
    assert.equal(s.run().status, 0);
  } finally { s.done(); }
});

test("mx-check.mjs refuses with no workspace or no .mpr", () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "mx-check-none-"));
  try {
    const r = spawnSync(process.execPath, [SCRIPT, "--settle", "0"], { cwd: empty, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: empty } });
    assert.equal(r.status, 2);
    assert.match(r.stdout, /^NO WORKSPACE/m);
    fs.mkdirSync(path.join(empty, ".claude"));
    fs.writeFileSync(path.join(empty, ".claude", "mendix-project.json"), JSON.stringify({ name: "T", checkout: ".", studioProVersion: "11.12.6" }));
    const n = spawnSync(process.execPath, [SCRIPT, "--settle", "0"], { cwd: empty, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: empty } });
    assert.equal(n.status, 2);
    assert.match(n.stdout, /^NO MPR: /m);
  } finally { fs.rmSync(empty, { recursive: true, force: true }); }
});

test("the 11.12.x whole-app check outside Gate 5 is mx-check.mjs, with the sweep only as its fallback", () => {
  const ref = read("skills/studio-pro-authoring/reference/expressions-and-errors.md");
  const sect = ref.slice(ref.indexOf("**The whole-app check on 11.12.x**"), ref.indexOf("**Gate 5 doesn't use this sweep.**"));
  assert.match(sect, /is `mx check` on the saved model/);
  assert.match(sect, /scripts\/mx-check\.mjs"/);
  assert.ok(sect.indexOf("mx-check.mjs") < sect.indexOf("read-unit.mjs"), "mx-check.mjs comes before the sweep");
  assert.match(sect, /\*\*Only when `mx-check\.mjs` can't run\*\* \(it says `MX MISSING` or `MX FAILED`, or the installed suite doesn't have it\s+yet: from the starter, `suite\.mjs` answers `REFUSED`\)/);
  assert.match(sect, /`CLEAN` \(exit 0\) is the whole \*\*saved\*\* model clean, nothing more/);
  assert.match(sect, /Josh's own unsaved hand edits included, on 11\.12\.6\s+too/);
  assert.match(read("skills/studio-pro-authoring/reference/view-entities-oql.md"), /on 11\.12\.x, `mx check` on the saved model through\s+`scripts\/mx-check\.mjs`, not a sweep of every document/);
  const runbook = read("skills/release-runbook/SKILL.md");
  assert.match(runbook, /on 11\.12\.x, which has no\s+whole-app form over the connection, `mx check` on the checkout instead/);
  assert.match(runbook, /\| Whole-app error check \| `ped_check_errors` \(11\.15\.x\) or `mx-check\.mjs` \(11\.12\.x\)/);
  assert.doesNotMatch(runbook, /^- `ped_check_errors` over the whole app\.$/m);
  assert.match(read("skills/release-runbook/reference/runbook-data.md"), /`mx-check\.mjs` on 11\.12\.x\): any\s+error is a step/);
  assert.match(read("skills/studio-pro-authoring/reference/scripts.md"), /^## mx-check\.mjs: the whole-app error check from disk$/m);
  // the outputs the docs name are ones the script prints
  const script = fs.readFileSync(SCRIPT, "utf8");
  for (const tag of ["MX MISSING", "MX FAILED", "NOT SAVED", "NO MPR", "NO WORKSPACE", "BAD SETTLE"]) {
    assert.match(script, new RegExp("`" + tag + ":|\"" + tag + ":|" + tag + ": "), tag);
    assert.ok(read("skills/studio-pro-authoring/reference/scripts.md").includes(tag), `scripts.md names ${tag}`);
  }
  // it runs mx through lib/mx-path.mjs and the install folder launch.mjs names, never a path of its own
  assert.match(script, /mxPath\(\{ installed: `\$\{installDir\(project\)\}\/modeler\/mx\.exe` \}\)/);
  assert.doesNotMatch(script.replace(/^\/\/.*$/gm, ""), /Program Files/);
});
