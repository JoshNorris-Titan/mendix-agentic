// SPB-106: a hands-off run parks at Gate 5 when the unit tests couldn't run and the change has logic; a change with
// no logic (wording or styling only) passes with "unit tests not run" and the reason in its record.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const U = await import(pathToFileURL(path.join(SCRIPTS, "unit-gate.mjs")).href);
const read = (...p) => fs.readFileSync(path.join(PLUGIN, ...p), "utf8");

const ran = (at, extra = {}) => ({ at, exit: 0, ran: true, expectRed: false, ...extra });
const noPw = (at) => ({ at, exit: 2, ran: false, why: "NO-PASSWORD: set MX_UNITTEST_PASSWORD or write .claude/state/unittest-password (scaffold-verification step 3).", expectRed: false });

test("the plan's review tier is read from its Tier line", () => {
  assert.equal(U.planTier("# T\n\n**Tier:** cosmetic — captions only\n"), "cosmetic");
  assert.equal(U.planTier("**Tier:** logic - a microflow"), "logic");
  assert.equal(U.planTier("**Tier:** risk surface — access rules"), "risk surface");
  assert.equal(U.planTier("**Tier:** cosmetic | logic | risk surface — {{why}}"), "cosmetic | logic | risk surface");
  assert.equal(U.planTier("# no tier here"), null);
});

test("unit tests that ran after Gate 4 pass, whatever the change", () => {
  assert.deepEqual(U.unitTestVerdict({ record: ran("2026-12-10T10:05:00Z"), since: "2026-12-10T10:00:00Z", tier: "logic" }), { ok: true });
  // a failed run still ran: its failures are judged by the gate skill, not parked here
  assert.equal(U.unitTestVerdict({ record: ran("2026-12-10T10:05:00Z", { exit: 1 }), since: "2026-12-10T10:00:00Z", tier: "logic" }).ok, true);
});

test("unit tests that couldn't run park a change with logic", () => {
  const since = "2026-12-10T10:00:00Z";
  for (const [record, why] of [
    [null, /no unit-test run was recorded/],
    [noPw("2026-12-10T10:05:00Z"), /NO-PASSWORD/],
    [{ at: "2026-12-10T10:05:00Z", exit: 1, ran: false, why: "TIMEOUT: not completed after 900s." }, /TIMEOUT/],
    [ran("2026-12-10T09:00:00Z"), /from before Gate 4's result/],
    [ran("2026-12-10T10:05:00Z", { expectRed: true }), /--expect-red run/],
  ]) {
    const v = U.unitTestVerdict({ record, since, tier: "logic" });
    assert.equal(v.ok, false, JSON.stringify(record));
    assert.match(v.reason, why);
    assert.match(v.reason, /the change has logic \(rules\/logic-or-wording\.md\); park/);
  }
});

test("a change with no logic passes with the reason noted; --no-logic is refused unless the plan's tier is cosmetic", () => {
  const base = { record: noPw("2026-12-10T10:05:00Z"), since: "2026-12-10T10:00:00Z" };
  const ok = U.unitTestVerdict({ ...base, tier: "cosmetic", noLogic: "captions and a style class only" });
  assert.equal(ok.ok, true);
  assert.match(ok.note, /^unit tests not run: NO-PASSWORD.*; no logic: captions and a style class only$/);
  assert.match(U.unitTestVerdict({ ...base, tier: "logic", noLogic: "x" }).reason, /tier is "logic", not cosmetic/);
  assert.match(U.unitTestVerdict({ ...base, tier: "risk surface", noLogic: "x" }).reason, /not cosmetic/);
  assert.match(U.unitTestVerdict({ ...base, tier: "cosmetic | logic | risk surface", noLogic: "x" }).reason, /not cosmetic/);
  assert.match(U.unitTestVerdict({ ...base, tier: null, noLogic: "x" }).reason, /no review tier line/);
  assert.match(U.unitTestVerdict({ ...base, tier: "cosmetic", noLogic: "  " }).reason, /needs its reason/);
  // a project with no unit tests by its own choice isn't parked
  assert.deepEqual(U.unitTestVerdict({ unitOff: true }), { ok: true, note: "unit tests: none (this project has no unit tests)" });
});

// a hands-off run's workspace with a git checkout, a plan of the given tier and Gate 4 recorded green
function workspace(tier, settings = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-unitgate-"));
  const app = path.join(ws, "main");
  fs.mkdirSync(app);
  fs.writeFileSync(path.join(app, "App.mpr"), "");
  fs.mkdirSync(path.join(ws, ".claude", "state", "autonomous"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Run", mcpPort: 7799, studioProVersion: "11.12.6", autonomous: { app: "run", reviewPort: 8898 }, ...settings }));
  fs.mkdirSync(path.join(ws, "work", "plans"), { recursive: true });
  fs.writeFileSync(path.join(ws, "work", "plans", "T-1.md"), `# T-1 — a title\n\n## Review\n\n**Tier:** ${tier} — why\n`);
  fs.writeFileSync(path.join(ws, ".claude", "state", "autonomous", "current-ticket"), "T-1");
  for (const a of [["init", "-q", "-b", "main"], ["config", "user.email", "t@example.com"], ["config", "user.name", "T"], ["add", "-A"], ["commit", "-q", "-m", "init"]]) execFileSync("git", ["-C", app, ...a]);
  const r = gateResult(ws, "4", "green");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return ws;
}
const gateResult = (ws, ...args) => spawnSync(process.execPath, [path.join(SCRIPTS, "gate-result.mjs"), ...args], { cwd: ws, encoding: "utf8", env: { ...process.env, MENDIX_WORKSPACE: ws } });
const gates = (ws) => JSON.parse(fs.readFileSync(path.join(ws, ".claude", "state", "autonomous", "tickets", "T-1-gates.json"), "utf8"));

// run-unit-tests.mjs in a workspace with no password: exit 2, and the record says the tests didn't run
function runUnitTests(ws) {
  const script = path.join(PLUGIN, "skills", "studio-pro-authoring", "scripts", "run-unit-tests.mjs");
  const env = { ...process.env, CLAUDE_PROJECT_DIR: ws };
  delete env.MX_UNITTEST_PASSWORD;
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [script, "--url", "http://127.0.0.1:9"], { cwd: ws, env });
    let out = "";
    p.stdout.on("data", (c) => (out += c));
    p.stderr.on("data", (c) => (out += c));
    p.on("close", (status) => resolve({ status, out }));
  });
}

test("run-unit-tests.mjs leaves a record of every run; NO-PASSWORD is a run that didn't happen", async () => {
  const ws = workspace("logic");
  try {
    const r = await runUnitTests(ws);
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /^NO-PASSWORD/m);
    const rec = U.readRecord(ws);
    assert.equal(rec.exit, 2);
    assert.equal(rec.ran, false);
    assert.match(rec.why, /^NO-PASSWORD/);
    assert.equal(rec.expectRed, false);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("gate-result.mjs 5 green: unit tests that couldn't run and a change with logic make Gate 5 red", async () => {
  const ws = workspace("logic");
  try {
    await runUnitTests(ws);
    const r = gateResult(ws, "5", "green");
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /T-1 Gate 5: red: the unit tests didn't run \(NO-PASSWORD/);
    assert.match(gates(ws)["5"], /^red: the unit tests didn't run \(NO-PASSWORD.*the change has logic/);
    // --no-logic can't pass a plan whose tier is logic
    const nl = gateResult(ws, "5", "green", "--no-logic", "only a caption");
    assert.equal(nl.status, 1);
    assert.match(gates(ws)["5"], /--no-logic is refused: the plan's review tier is "logic"/);
    // and it goes only with 5 green
    const bad = gateResult(ws, "4", "green", "--no-logic", "x");
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /--no-logic goes only with gate-result\.mjs 5 green/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("gate-result.mjs 5 green --no-logic: a cosmetic change gets past the unit-test rule with the reason noted", async () => {
  // a Studio Pro version that isn't installed, so mx check ends at once rather than checking an empty model
  const ws = workspace("cosmetic", { studioProVersion: "11.99.9" });
  try {
    await runUnitTests(ws);
    // the unit-test rule passes; what follows (project-checks, mx check) is the gate's usual work, not this test's
    const r = gateResult(ws, "5", "green", "--no-logic", "two captions changed");
    assert.match(r.stdout, /^unit tests not run: NO-PASSWORD.*; no logic: two captions changed$/m);
    const g = gates(ws);
    // past the unit-test rule to mx check, which this machine can't run at that version
    assert.match(g["5"], /^red: mx check failed/, r.stdout + r.stderr);
    assert.match(g["5_note"], /^unit tests not run: NO-PASSWORD.*; no logic: two captions changed$/);
    // a Gate 5 recorded again without the note loses it
    gateResult(ws, "5", "red", "something else");
    assert.equal(gates(ws)["5_note"], undefined);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("the gate skill and the hands-off reference say when unit tests that can't run park the run", () => {
  const prove = read("skills", "gate-5-prove", "SKILL.md");
  const step2 = prove.slice(prove.indexOf("## 2. Unit tests"), prove.indexOf("## 3."));
  assert.match(step2, /\*\*In a hands-off run, unit tests that can't run park a change with logic\.\*\*/);
  assert.match(step2, /`rules\/logic-or-wording\.md`/);
  assert.match(step2, /`gate-result\.mjs 5 green --no-logic "<what it touched, and why none of it is logic>"`/);
  assert.match(prove, /^UNIT TESTS {3}.*NOT RUN: <why>; <the change has logic \| no logic: why>/m);
  const run = read("skills", "autonomous", "reference", "run.md");
  assert.match(run, /\*\*Unit tests that couldn't run\*\*[\s\S]*`gate-result\.mjs 5 green --no-logic "<why>"`/);
  const rule = read("rules", "logic-or-wording.md");
  assert.match(rule, /^## Logic$/m);
  assert.match(rule, /^## Not logic: wording and styling$/m);
  assert.match(rule, /\*\*When in doubt, it's logic\.\*\*/);
});
