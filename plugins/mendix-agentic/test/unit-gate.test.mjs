// SPB-106: a hands-off run parks at QA when the unit tests couldn't run and the change has logic; a change with
// no logic (wording or styling only) passes with "unit tests not run" and the reason in its record.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const U = await import(pathToFileURL(path.join(SCRIPTS, "unit-gate.mjs")).href);
const read = (...p) => fs.readFileSync(path.join(PLUGIN, ...p), "utf8");


const ran = (at, extra = {}) => ({ at, exit: 0, ran: true, expectRed: false, tests: 4, failures: 0, ...extra });
const noPw = (at) => ({ at, exit: 2, ran: false, why: "NO-PASSWORD: set MX_UNITTEST_PASSWORD or write .claude/state/unittest-password (scaffold-verification step 3).", expectRed: false });
const SINCE = "2026-12-10T10:00:00Z";
const AFTER = "2026-12-10T10:05:00Z";
const DEC = "work/autonomous/T-1-decisions.md";
const dec = (text) => ({ from: DEC, text });
// a cosmetic change as a hands-off run records it: the plan's tier, and the Developer's line in the decisions file
const cosmetic = { planTiers: ["cosmetic"], decisions: dec("Level 1.\n**Tier:** cosmetic — captions only\n") };

test("review tiers are read from any Tier line; only the word cosmetic right after it counts as cosmetic", () => {
  assert.equal(U.planTier("# T\n\n**Tier:** cosmetic — captions only\n"), "cosmetic");
  assert.equal(U.planTier("**Tier:** logic - a microflow"), "logic");
  assert.equal(U.planTier("**Tier:** risk surface — access rules"), "risk surface");
  assert.equal(U.planTier("# no tier here"), null);
  assert.deepEqual(U.tiers([
    "**Tier:** cosmetic — a", "  **Tier:** logic — re-tiered", "- **Tier:** cosmetic — bullet", "**Tier**: cosmetic — b",
    "TIER   logic — the reviewer's", "1. **Tier:** logic — numbered", "> TIER   logic — quoted", "Tier: logic — plain",
    "**TIER:** logic", "TIER   cosmetic (no logic: captions only)",
  ].join("\n")), ["cosmetic", "logic", "cosmetic", "cosmetic", "logic", "logic", "logic", "logic", "logic", "cosmetic (no logic: captions only)"]);
  for (const t of ["cosmetic", "Cosmetic", "cosmetic (captions only)", "cosmetic: captions only", "cosmetic, two captions", "cosmetic (chronological order label, asterisk on required fields)"]) assert.equal(U.isCosmetic(t), true, t);
  for (const t of ["logic", "risk surface", "cosmetic | logic | risk surface", "cosmetic-ish", "cosmetics", "", "— why only", null,
    // SPB-112: any mention of logic or risk after the word, a denial included
    "cosmetic / logic", "cosmetic, then logic after the fix", "cosmetic + risk surface", "Cosmetic (LOGIC after the fix)", "cosmetic: no logic touched", "cosmetic (no logic: captions only)"]) assert.equal(U.isCosmetic(t), false, String(t));
  assert.equal(U.isCosmetic(U.planTier("**Tier:** cosmetic-ish - x")), false);
  // the decisions file fails closed: any line naming a logic or risk tier is a suspect unless it is a cosmetic tier line
  assert.deepEqual(U.decisionTiers("Level: 3 — tier logic, a microflow\nTIER   cosmetic (captions only)\n").suspect, ["Level: 3 — tier logic, a microflow"]);
  // the why after the dash counts too, and comes back with the tier so a refusal can show it; otherwise it is left out
  assert.deepEqual(U.tiers("**Tier:** cosmetic — captions, then logic after the fix\n**Tier:** cosmetic — captions\n**Tier:** logic — risk"), ["cosmetic — captions, then logic after the fix", "cosmetic", "logic"]);
});

test("a clean unit-test run after the review passes, whatever the change; exit 3 passes, noted, when tests were counted", () => {
  assert.deepEqual(U.unitTestVerdict({ record: ran(AFTER), since: SINCE, planTiers: ["logic"] }), { ok: true });
  const unproven = U.unitTestVerdict({ record: ran(AFTER, { exit: 3, tests: 3 }), since: SINCE, planTiers: ["logic"] });
  assert.equal(unproven.ok, true);
  assert.match(unproven.note, /unit tests ran \(3 by the module's count\), but which tests ran is unproven \(run-unit-tests\.mjs exit 3/);
  // --no-logic when the tests ran clean is ignored, and says so
  assert.deepEqual(U.unitTestVerdict({ record: ran(AFTER), since: SINCE, planTiers: ["logic"], noLogic: "x" }), { ok: true, info: "--no-logic ignored: the unit tests ran" });
});

test("no clean unit-test run parks a change with logic", () => {
  for (const [record, why, since = SINCE] of [
    [null, /no unit-test run was recorded/],
    [noPw(AFTER), /NO-PASSWORD/],
    [{ at: AFTER, exit: 1, ran: false, why: "TIMEOUT: not completed after 900s." }, /TIMEOUT/],
    [{ at: AFTER, exit: 1, ran: false, why: "the run never completed (exit 1)" }, /never completed/],
    [ran(AFTER, { exit: 1 }), /a unit test failed or didn't run \(run-unit-tests\.mjs exit 1\)/],
    [ran("2026-12-10T09:00:00Z"), /from before the review's result/],
    [{ exit: 0, ran: true, tests: 1 }, /\(no time\) is from before the review's result/],
    [ran(AFTER), /no review result is recorded/, null],
    [ran("2020-01-01T00:00:00Z"), /no review result is recorded/, null],
    [ran(AFTER), /from before the review's result \(garbage\)/, "garbage"],
    [ran(AFTER, { expectRed: true }), /--expect-red run/],
    [{ at: AFTER, exit: 2 }, /the record doesn't say the tests ran/],
    [{ unreadable: "Unexpected token" }, /the unit-test record is unreadable \(Unexpected token\)/],
    [[], /the unit-test record is unreadable \(not a record\)/],
    ["x", /the unit-test record is unreadable \(not a record\)/],
    // nothing shown to have run: exit 3 or 0 with no tests counted
    [ran(AFTER, { exit: 3, tests: 0 }), /no tests can be shown to have run \(run-unit-tests\.mjs exit 3, 0 tests\)/],
    [ran(AFTER, { exit: 3, tests: undefined }), /no tests can be shown to have run \(run-unit-tests\.mjs exit 3, no test count recorded\)/],
    [ran(AFTER, { tests: 0 }), /no tests can be shown to have run \(run-unit-tests\.mjs exit 0, 0 tests\)/],
  ]) {
    const v = U.unitTestVerdict({ record, since, planTiers: ["logic"] });
    assert.equal(v.ok, false, JSON.stringify(record));
    assert.match(v.reason, why);
    assert.match(v.reason, /^no clean unit-test run since the review \(.*\) and the change has logic \(rules\/logic-or-wording\.md\); park/);
    assert.doesNotMatch(v.reason, /native code/);
  }
});

test("a change with no logic passes with the reason noted; --no-logic is refused unless every recorded tier is cosmetic", () => {
  const base = { record: noPw(AFTER), since: SINCE };
  const ok = U.unitTestVerdict({ ...base, ...cosmetic, noLogic: "captions and a style class only" });
  assert.equal(ok.ok, true);
  assert.match(ok.note, /^unit tests not run clean: NO-PASSWORD.*; no logic: captions and a style class only$/);
  // a failing run on a cosmetic change passes the same way, noted
  assert.match(U.unitTestVerdict({ ...base, ...cosmetic, record: ran(AFTER, { exit: 1 }), noLogic: "x" }).note, /exit 1\); no logic: x$/);
  // a tier line with a note that names neither logic nor risk is still cosmetic, in the plan and in the decisions file
  assert.equal(U.unitTestVerdict({ ...base, planTiers: U.tiers("**Tier:** cosmetic (captions only) — two labels"), decisions: dec("**Tier:** cosmetic — a\nTIER   cosmetic (captions only)\n"), noLogic: "x" }).ok, true);
  const refused = (extra, re) => {
    const v = U.unitTestVerdict({ ...base, ...cosmetic, ...extra, noLogic: "captions" });
    assert.equal(v.ok, false, JSON.stringify(extra));
    assert.match(v.reason, /, and --no-logic is refused: /);
    assert.match(v.reason, re);
  };
  refused({ planTiers: ["logic"] }, /the plan records the review tier "logic", not cosmetic/);
  refused({ planTiers: ["risk surface"] }, /not cosmetic/);
  refused({ planTiers: ["cosmetic | logic | risk surface"] }, /not cosmetic/);
  refused({ planTiers: [] }, /the plan has no review tier line/);
  // SPB-112 review: full-width letters are read as plain ones; tiered, retier and re-tiered name a tier
  for (const tier of ["cosmetic (ＬＯＧＩＣ after the fix)", "ｃｏｓｍｅｔｉｃ — ｌｏｇｉｃ too", "cosmetic — riskless", "cosmetic — at-risk banner"]) {
    refused({ planTiers: U.tiers(`**Tier:** ${tier}`) }, /not cosmetic\. A cosmetic tier line can't use any word that starts with logic or risk \("logical", "riskless" and "at-risk" count too\)/);
  }
  for (const line of ["Tiered: logic", "Retier: logic", "the Developer re-tiered to logic", "Re-tiered to risk surface", "Tiers: logic", "the Developer re-tiered to ＬＯＧＩＣ"]) {
    refused({ decisions: dec(`**Tier:** cosmetic — captions\n${line}\n`) }, /names a tier that isn't cosmetic/);
  }
  assert.equal(U.unitTestVerdict({ ...base, planTiers: ["cosmetic"], decisions: dec("**Tier:** cosmetic — captions\nTIER   cosmetic — re-tiered from the higher tier: captions only\nFrontier text on the home page\n"), noLogic: "x" }).ok, true, "a re-tier written without the word, and 'frontier', pass");
  // SPB-112 review 2: only a line that states a tier counts; an app's own tiers or risk scores in an honest note don't
  for (const line of ["Captions on the pricing tier page; logical order kept", "Gold tier label renamed; the Risk Score caption too",
    "Renamed 'Tiers' caption, risk column header moved", "multi-tier layout; logic untouched", "Tiered pricing banner text; no logic"]) {
    assert.deepEqual(U.decisionTiers(line).suspect, [], line);
    assert.equal(U.unitTestVerdict({ ...base, ...cosmetic, decisions: dec(`**Tier:** cosmetic — captions\n${line}\n`), noLogic: "x" }).ok, true, line);
  }
  for (const line of ["Level: 3 — tier logic, a microflow", "Re‑tiered to logic", "re tiered to logic", "Tier2 logic", "- Tiers: risk surface", "Tiered as logic after the review", "Retier → logic"]) {
    refused({ decisions: dec(`**Tier:** cosmetic — captions\n${line}\n`) }, /names a tier that isn't cosmetic/);
  }
  // SPB-112: a mixed tier line, in the plan or in the decisions file, before or after the dash; "no logic" refuses too
  for (const tier of ["cosmetic / logic", "cosmetic, then logic after the fix", "cosmetic — captions, then logic after the fix", "cosmetic / risk surface", "cosmetic: no logic touched"]) {
    refused({ planTiers: U.tiers(`**Tier:** ${tier}`) }, /the plan records the review tier "cosmetic.*", not cosmetic\. A cosmetic tier line can't use any word that starts with logic or risk/);
    for (const line of [`**Tier:** ${tier}`, `TIER   ${tier}`]) refused({ decisions: dec(`**Tier:** cosmetic — captions\n${line}\n`) }, /T-1-decisions\.md names a tier that isn't cosmetic: ".*"\. A cosmetic tier line can't use any word/);
  }
  // the decisions file: missing, no tier line, or any line naming a logic or risk tier, however it is written
  refused({ decisions: null }, /there is no decisions file/);
  refused({ decisions: dec("Level 1, nothing else.\n") }, /T-1-decisions\.md has no tier line \(the Developer writes one/);
  for (const line of [
    "**Tier:** logic — a microflow changed", "TIER   logic — re-tiered: an expression", "1. **Tier:** logic — a microflow changed",
    "> TIER   logic — re-tiered", "Tier: logic — built a microflow", "**TIER:** logic", "Level: 3 — tier logic, a microflow",
    "- **Tier:** risk surface — access rules",
  ]) refused({ decisions: dec(`**Tier:** cosmetic — captions\n${line}\n`) }, new RegExp(`T-1-decisions\\.md names a tier that isn't cosmetic: "${line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  // a reason is always needed, whether or not the tests ran
  assert.match(U.unitTestVerdict({ ...base, ...cosmetic, noLogic: "  " }).reason, /needs its reason/);
  assert.match(U.unitTestVerdict({ record: ran(AFTER), since: SINCE, planTiers: ["logic"], noLogic: "" }).reason, /needs its reason/);
  // a project with no unit tests by its own choice isn't parked
  assert.deepEqual(U.unitTestVerdict({ unitOff: true }), { ok: true, note: "unit tests: none (this project has no unit tests)" });
});

test("readRecord: none is null; bad JSON, a list, a string or null is unreadable", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-rr-"));
  try {
    assert.equal(U.readRecord(ws), null);
    fs.mkdirSync(path.dirname(U.recordFile(ws)), { recursive: true });
    for (const [text, why] of [["{not json", /JSON|Unexpected|Expected/], ["[]", /a list/], ['"x"', /string/], ["null", /null/]]) {
      fs.writeFileSync(U.recordFile(ws), text);
      const r = U.readRecord(ws);
      assert.match(r.unreadable, why, text);
      assert.match(U.unitTestVerdict({ record: r, since: SINCE, planTiers: ["logic"] }).reason, /the unit-test record is unreadable/);
    }
    fs.writeFileSync(U.recordFile(ws), JSON.stringify(ran(AFTER)));
    assert.equal(U.readRecord(ws).exit, 0);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});


// a hands-off run's workspace with a git checkout, a plan of the given tier and the Code Reviewer recorded green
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
  const r = gateResult(ws, "code-reviewer", "green");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return ws;
}
// MENDIX_MX is left out unless a test gives it (SPB-113), so a machine that sets it doesn't change the other tests
const gateResult = (ws, ...args) => gateResultEnv(ws, {}, ...args);
const gateResultEnv = (ws, extra, ...args) => {
  const env = { ...process.env, MENDIX_WORKSPACE: ws, ...extra };
  if (!("MENDIX_MX" in extra)) delete env.MENDIX_MX;
  return spawnSync(process.execPath, [path.join(SCRIPTS, "gate-result.mjs"), ...args], { cwd: ws, encoding: "utf8", env });
};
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


// a fake Unit Testing remote API on localhost that drops the connection at start, or at the first poll after start
function fakeApp(dropAt) {
  let started = false;
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      const json = (code, v) => { res.writeHead(code, { "content-type": "application/json" }); res.end(v === undefined ? "" : JSON.stringify(v)); };
      if (req.url === "/unittests/start") {
        if (dropAt === "start") return req.socket.destroy();
        started = true; return json(204);
      }
      if (req.url === "/unittests/status") {
        if (started && dropAt === "poll") return req.socket.destroy();
        // "stale": the module says completed at once and counts no tests; nothing really ran
        return json(200, { completed: true, tests: dropAt === "stale" ? 0 : 1, failures: 0, failed_tests: [] });
      }
      json(404, { error: "no" });
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}
function runAgainst(ws, url) {
  const script = path.join(PLUGIN, "skills", "studio-pro-authoring", "scripts", "run-unit-tests.mjs");
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [script, "--url", url, "--timeout", "30"], { cwd: ws, env: { ...process.env, CLAUDE_PROJECT_DIR: ws, MX_UNITTEST_PASSWORD: "pw" } });
    let out = "";
    p.stdout.on("data", (c) => (out += c));
    p.stderr.on("data", (c) => (out += c));
    p.on("close", (status) => resolve({ status, out }));
  });
}

test("run-unit-tests.mjs: an app that drops the connection at start or mid-run is a run that didn't happen", async () => {
  for (const [dropAt, line] of [["start", /^START FAILED: .*did not answer/m], ["poll", /^STOPPED ANSWERING: .*failed mid-run/m]]) {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-drop-"));
    fs.mkdirSync(path.join(ws, ".claude"));
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "P", mcpPort: 7799, studioProVersion: "11.12.6" }));
    const s = await fakeApp(dropAt);
    try {
      const r = await runAgainst(ws, `http://127.0.0.1:${s.address().port}`);
      assert.equal(r.status, 2, r.out);
      assert.match(r.out, line);
      const rec = U.readRecord(ws);
      assert.equal(rec.ran, false, JSON.stringify(rec));
      assert.equal(rec.exit, 2);
      assert.match(rec.why, dropAt === "start" ? /^START FAILED/ : /^STOPPED ANSWERING/);
      assert.equal(U.unitTestVerdict({ record: rec, since: "2000-01-01T00:00:00Z", planTiers: ["logic"] }).ok, false);
    } finally { s.close(); s.closeAllConnections?.(); fs.rmSync(ws, { recursive: true, force: true }); }
  }
});

test("run-unit-tests.mjs: a completed run with no proof endpoint and no tests counted is exit 3 that proves nothing", async () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-stale-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "P", mcpPort: 7799, studioProVersion: "11.12.6" }));
  const s = await fakeApp("stale");
  try {
    const r = await runAgainst(ws, `http://127.0.0.1:${s.address().port}`);
    assert.equal(r.status, 3, r.out);
    const rec = U.readRecord(ws);
    assert.equal(rec.ran, true);
    assert.equal(rec.tests, 0);
    assert.equal(rec.failures, 0);
    assert.equal(rec.counted, "the remote API");
    const v = U.unitTestVerdict({ record: rec, since: "2000-01-01T00:00:00Z", planTiers: ["logic"] });
    assert.equal(v.ok, false);
    assert.match(v.reason, /no tests can be shown to have run \(run-unit-tests\.mjs exit 3, 0 tests\)/);
  } finally { s.close(); s.closeAllConnections?.(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("gate-result.mjs qa-tester green --no-logic: refused with no decisions file", async () => {
  const ws = workspace("cosmetic", { studioProVersion: "11.99.9" });
  try {
    await runUnitTests(ws);
    const r = gateResult(ws, "qa-tester", "green", "--no-logic", "captions");
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(gates(ws)["qa-tester"], /--no-logic is refused: there is no decisions file/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("gate-result.mjs qa-tester green: no clean unit-test run and a change with logic make QA red", async () => {
  const ws = workspace("logic");
  try {
    await runUnitTests(ws);
    const r = gateResult(ws, "qa-tester", "green");
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /T-1 QA Tester: red: no clean unit-test run since the review \(NO-PASSWORD/);
    assert.match(gates(ws)["qa-tester"], /^red: no clean unit-test run since the review \(NO-PASSWORD.*the change has logic/);
    // --no-logic can't pass a plan whose tier is logic
    const nl = gateResult(ws, "qa-tester", "green", "--no-logic", "only a caption");
    assert.equal(nl.status, 1);
    assert.match(gates(ws)["qa-tester"], /--no-logic is refused: the plan records the review tier "logic"/);
    // it goes only with 5 green, always with a reason in one quoted argument
    const bad = gateResult(ws, "code-reviewer", "green", "--no-logic", "x");
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /--no-logic goes only with gate-result\.mjs qa-tester green/);
    for (const args of [["qa-tester", "green", "--no-logic"], ["qa-tester", "green", "--no-logic", ""], ["qa-tester", "green", "--no-logic", "--other"], ["qa-tester", "green", "--no-logic", "-x"]]) {
      const m = gateResult(ws, ...args);
      assert.equal(m.status, 1, args.join(" "));
      assert.match(m.stderr, /--no-logic needs its reason, in quotes/);
    }
    const stray = gateResult(ws, "qa-tester", "green", "--no-logic", "two", "captions", "changed");
    assert.equal(stray.status, 1);
    assert.match(stray.stderr, /unexpected words after green: captions changed\. Put the whole --no-logic reason in one pair of quotes/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("gate-result.mjs qa-tester green --no-logic: refused when the Developer re-tiered a cosmetic plan to logic", async () => {
  const ws = workspace("cosmetic", { studioProVersion: "11.99.9" });
  try {
    fs.mkdirSync(path.join(ws, "work", "autonomous"), { recursive: true });
    fs.writeFileSync(path.join(ws, "work", "autonomous", "T-1-decisions.md"), "# Decisions\n\nLevel 2.\n**Tier:** logic — a data source changed\n");
    await runUnitTests(ws);
    const r = gateResult(ws, "qa-tester", "green", "--no-logic", "captions");
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(gates(ws)["qa-tester"], /--no-logic is refused: work\/autonomous\/T-1-decisions\.md names a tier that isn't cosmetic: "\*\*Tier:\*\* logic — a data source changed"/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("gate-result.mjs qa-tester green --no-logic: refused on a mixed tier line, in the plan or the decisions file (SPB-112)", async () => {
  for (const [planTier, decTier] of [["cosmetic / logic", "cosmetic — captions only"], ["cosmetic", "cosmetic, then logic after the fix"]]) {
    const ws = workspace(planTier, { studioProVersion: "11.99.9" });
    try {
      fs.mkdirSync(path.join(ws, "work", "autonomous"), { recursive: true });
      fs.writeFileSync(path.join(ws, "work", "autonomous", "T-1-decisions.md"), `**Tier:** ${decTier}\n`);
      await runUnitTests(ws);
      const r = gateResult(ws, "qa-tester", "green", "--no-logic", "captions only");
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(gates(ws)["qa-tester"], /^red: .*--no-logic is refused: .*"[^"]*cosmetic(?: \/|, then) logic/);
    } finally { fs.rmSync(ws, { recursive: true, force: true }); }
  }
});

test("gate-result.mjs qa-tester green --no-logic: a cosmetic change gets past the unit-test rule with the reason noted", async () => {
  // a Studio Pro version that isn't installed, so mx check ends at once rather than checking an empty model
  const ws = workspace("cosmetic", { studioProVersion: "11.99.9" });
  try {
    fs.mkdirSync(path.join(ws, "work", "autonomous"), { recursive: true });
    fs.writeFileSync(path.join(ws, "work", "autonomous", "T-1-decisions.md"), "**Tier:** cosmetic — captions only\nTIER   cosmetic — two captions\n");
    await runUnitTests(ws);
    // the unit-test rule passes; what follows (project-checks, mx check) is the gate's usual work, not this test's
    const r = gateResult(ws, "qa-tester", "green", "--no-logic", "two captions changed");
    assert.match(r.stdout, /^unit tests not run clean: NO-PASSWORD.*; no logic: two captions changed$/m);
    const g = gates(ws);
    // past the unit-test rule to mx check, which this machine can't run at that version
    assert.match(g["qa-tester"], /^red: mx check failed/, r.stdout + r.stderr);
    assert.match(g["qa-tester_note"], /^unit tests not run clean: NO-PASSWORD.*; no logic: two captions changed$/);
    // a QA recorded again without the note loses it
    gateResult(ws, "qa-tester", "red", "something else");
    assert.equal(gates(ws)["qa-tester_note"], undefined);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("the gate skills and the hands-off reference say when no clean unit-test run parks the run", () => {
  const prove = read("skills", "qa-tester", "SKILL.md");
  const step2 = prove.slice(prove.indexOf("## 2. Unit tests"), prove.indexOf("## 3."));
  assert.match(step2, /\*\*In a hands-off run, a change with logic needs a clean unit-test run\.\*\*/);
  assert.match(step2, /`rules\/logic-or-wording\.md`/);
  assert.match(step2, /Exit 3 \(the tests\s+ran, but which ones can't be proven\) also passes when the module counted at least one test/);
  assert.match(step2, /a test that failed\s+or didn't run \(exit 1\); no tests shown to have run/);
  assert.match(step2, /That\s+file is read failing closed: it must exist and hold a tier line, and any line in it that names a\s+logic or risk tier refuses/);
  assert.match(step2, /`gate-result\.mjs qa-tester green --no-logic "<what it touched, and why none of it is logic>"`/);
  assert.match(step2, /refused\s+unless every review tier recorded for it is cosmetic/);
  assert.match(prove, /^UNIT TESTS {3}.*NOT RUN: <why>; <the change has logic \| no logic: why>/m);
  const run = read("skills", "autonomous", "reference", "run.md");
  assert.match(run, /\*\*No clean unit-test run since the review\*\*[\s\S]*a test that failed or didn't run \(exit 1\), or no tests shown to have run[\s\S]*Exit 3 \(which tests ran\s+unproven\) passes, noted, when the module counted at least one test[\s\S]*`gate-result\.mjs qa-tester green --no-logic "<why>"`/);
  assert.match(read("skills", "developer", "SKILL.md"), /`\*\*Tier:\*\* <cosmetic \| logic \| risk surface> — <why>` \(QA reads it\)/);
  assert.match(read("skills", "code-reviewer", "SKILL.md"), /copy each reviewer's `TIER` line into that file as written/);
  // SPB-112 review: the docs state the rule as QA applies it, and a copied definition of cosmetic can't trip it
  assert.match(step2, /any word that\s+starts with logic or risk[\s\S]{0,120}"logical", "riskless" or "at-risk"/);
  assert.match(step2, /Known limits: letters from another alphabet[\s\S]{0,600}"cosmetic, then a microflow change"/);
  assert.match(read("skills", "developer", "SKILL.md"), /never uses a word that\s+starts with logic or risk \("logical", "riskless" and "at-risk" count too\)/);
  assert.match(read("skills", "solution-architect", "templates", "plan.md"), /for cosmetic, what is touched, with no word that starts with logic or risk/);
  const reviewer = read("agents", "model-reviewer.md");
  assert.match(reviewer, /^TIER .*write a re-tier as "re-tiered from the higher tier">$/m);
  for (const text of [reviewer.match(/^\| cosmetic \|.*$/m)[0], read("skills", "solution-architect", "SKILL.md").match(/\*\*cosmetic\*\* \([^)]*\)/)[0]]) {
    assert.equal(U.isCosmetic(`cosmetic — ${text}`), true, text);
  }
  const rule = read("rules", "logic-or-wording.md");
  assert.match(rule, /^## Logic$/m);
  assert.match(rule, /^## Not logic: wording and styling$/m);
  assert.match(rule, /\*\*When in doubt, it's logic\.\*\*/);
});

// SPB-207: "moved up a tier: logic" puts tier right before the word, so it is read as a tier and refuses; the docs'
// example of a re-tier that isn't read must really be one that isn't
test("a re-tier with tier right before the word refuses; the docs' unread example really isn't read", () => {
  const base = { record: noPw(AFTER), since: SINCE, ...cosmetic, noLogic: "captions" };
  for (const line of ["moved up a tier: logic", "the Developer moved it up a tier: risk surface"]) {
    assert.deepEqual(U.decisionTiers(line).suspect, [line], line);
    const v = U.unitTestVerdict({ ...base, decisions: dec(`**Tier:** cosmetic — captions\n${line}\n`) });
    assert.equal(v.ok, false, line);
    assert.match(v.reason, /names a tier that isn't cosmetic/);
  }
  const unread = (text, where) => {
    const m = /\("([^"]+)"\)\s*(?:\/\/\s*)?isn't\s+(?:\/\/\s*)?read\s+(?:\/\/\s*)?as\s+one/.exec(text.replace(/\r?\n\s*/g, " "));
    assert.ok(m, `${where} names a re-tier that isn't read`);
    assert.deepEqual(U.decisionTiers(m[1]).suspect, [], `${where}'s example "${m[1]}" is in fact read as a tier`);
  };
  unread(read("skills", "qa-tester", "SKILL.md"), "qa-tester/SKILL.md");
  unread(read("skills", "autonomous", "scripts", "unit-gate.mjs"), "unit-gate.mjs");
});

// SPB-113: MENDIX_MX, when set, is the mx QA runs; one that points at nothing is said plainly and QA is red
test("gate-result.mjs qa-tester green: MENDIX_MX wins over the install folder's mx, and one pointing at nothing is red, said plainly", async () => {
  // a version that isn't installed: without MENDIX_MX, mx is missing
  const ws = workspace("cosmetic", { studioProVersion: "11.99.9" });
  try {
    fs.mkdirSync(path.join(ws, "work", "autonomous"), { recursive: true });
    fs.writeFileSync(path.join(ws, "work", "autonomous", "T-1-decisions.md"), "**Tier:** cosmetic — captions only\nTIER   cosmetic — two captions\n");
    await runUnitTests(ws);
    const green = (extra) => gateResultEnv(ws, extra, "qa-tester", "green", "--no-logic", "two captions changed");
    // unset (or blank): the install folder's mx, which isn't there at 11.99.9; the message points at MENDIX_MX
    for (const extra of [{}, { MENDIX_MX: "  " }]) {
      const r = green(extra);
      assert.equal(r.status, 1);
      assert.doesNotMatch(r.stdout, /from MENDIX_MX/);
      assert.match(gates(ws)["qa-tester"], /^red: mx check failed \(exit null\): .*11\.99\.9.*mx\.exe isn't there \(is Studio Pro installed at this version\? set MENDIX_MX to the full path of mx\.exe\)$/);
    }
    // set to a file: that file is what runs (here node itself, which can't find a script called "check": it ran)
    let r = green({ MENDIX_MX: process.execPath });
    assert.equal(r.status, 1);
    assert.match(r.stdout, new RegExp(`^mx: ${process.execPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\(from MENDIX_MX\\)$`, "m"));
    assert.match(gates(ws)["qa-tester"], /^red: mx check failed \(exit 1\): /);
    assert.doesNotMatch(gates(ws)["qa-tester"], /isn't there|points at nothing/);
    // quoted, as a Windows user may set it: the quotes are not part of the path
    r = green({ MENDIX_MX: `"${process.execPath}"` });
    assert.match(r.stdout, /\(from MENDIX_MX\)$/m);
    assert.match(gates(ws)["qa-tester"], /^red: mx check failed \(exit 1\): /);
    // set to nothing that exists, or to a folder: red, saying so, and nothing run
    const nowhere = path.join(ws, "no-such-folder", "mx.exe");
    r = green({ MENDIX_MX: nowhere });
    assert.equal(r.status, 1);
    assert.match(gates(ws)["qa-tester"], new RegExp(`^red: mx check failed \\(exit null\\): MENDIX_MX is set to ${nowhere.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}, which points at nothing$`));
    r = green({ MENDIX_MX: ws });
    assert.match(gates(ws)["qa-tester"], /, which isn't a file$/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});
