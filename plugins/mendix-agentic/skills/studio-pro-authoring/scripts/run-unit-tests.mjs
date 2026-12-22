#!/usr/bin/env node
// Run the app's unit tests through the Unit Testing module's remote API, on this machine only,
// wait for the run, and prove which tests actually ran.
//
//   node run-unit-tests.mjs [--url http://localhost:8080] [--timeout 900]
//                           [--expect UT_A,UT_B] [--expect-red UT_A] [--mcp-port 7790] [--no-proof]
//
// --url        the local app. Default, in order: <workspace>/.claude/state/app-url (written by
//              studio-pro-authoring/scripts/app-run.mjs), localAppUrl in
//              .claude/mendix-project.json, http://localhost:8080. Studio Pro moves the port when
//              8080 is taken, so run app-run.mjs first. Anything that is not localhost /
//              127.0.0.1 / ::1 is refused.
// --timeout    seconds to wait for the run (default 900).
// --expect     test names that must have run (for example the tests written for this change).
// --expect-red test names that must FAIL this run, because the flow they test has been broken on
//              purpose (a literal changed, a branch removed). Each prints SHOWN RED, or NOT RED when
//              it still passed: a test that cannot fail is not evidence. Put the flow back and run
//              again without it. Other tests that fail this run are listed as the break's own
//              effect and don't change the exit code.
// --mcp-port   also list every UT_/TEST_ microflow in the unit-test folder (tests.unitFolder; default Core -> 995 Unit Tests) over the Studio Pro
//              connection (read-only) and report any the module never discovered.
// --no-proof   run without the test-proof endpoint; the report then says what it cannot prove.
//
// Password: MX_UNITTEST_PASSWORD, else <workspace>/.claude/state/unittest-password. Never printed.
// Exit codes: 0 all ran and passed (with --expect-red: every named test failed as it should);
// 1 a test failed, did not run, or (--expect-red) still passed; 2 refused or not set up;
// 3 the run finished but which tests ran could not be proven (with --expect-red and no proof
// endpoint: the named tests were shown red, but the --expect names are unproven).
// Each run writes its outcome to <workspace>/.claude/state/unit-tests-last.json (exit code, whether the tests ran,
// why not, how many tests ran and failed); a hands-off run's QA reads it (gate-result.mjs).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { findWorkspace, readProject, parseArgs } from "./lib/workspace.mjs";
import { unitTestFolder } from "../../../lib/settings.mjs";
import { connect, listMicroflows } from "./lib/mcp.mjs";

const { opts } = parseArgs(process.argv.slice(2), ["no-proof"]);
const root = findWorkspace();
const project = readProject(root);

// Every run leaves its outcome in <workspace>/.claude/state/unit-tests-last.json, which a hands-off run's
// `gate-result.mjs qa-tester green` reads (SPB-106): tests that couldn't run (exit 2, or a run that never completed)
// park a change with logic. ran: true only once the module said the run COMPLETED, with the exit code; otherwise
// ran: false with why (a refusal, a TIMEOUT, or the app failing mid-run).
let notRunWhy = null;
let completed = false;
const counts = { tests: null, failures: null, from: null };
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
process.on("exit", (code) => {
  if (!root) return;
  try {
    const dir = join(root, ".claude", "state");
    mkdirSync(dir, { recursive: true });
    if (!completed && notRunWhy === null) notRunWhy = `the run never completed (exit ${code})`;
    const ran = completed && notRunWhy === null && code !== 2;
    writeFileSync(join(dir, "unit-tests-last.json"), JSON.stringify({
      at: new Date().toISOString(), exit: code, ran, ...(ran ? {} : { why: notRunWhy || `exit ${code}` }),
      expectRed: Boolean(opts["expect-red"]),
      // how many tests ran and failed: proven from the module's records where it has the proof endpoint, otherwise
      // the remote API's own counts (which can be stale); left out when the run never reported them
      ...(counts.tests !== null ? { tests: counts.tests } : {}), ...(counts.failures !== null ? { failures: counts.failures } : {}),
      ...(counts.from ? { counted: counts.from } : {}),
    }, null, 2) + "\n");
  } catch { /* the record is a convenience for the gate; a run never fails over it */ }
});
function stop(code, msg) {
  if (code === 2 || /^TIMEOUT/.test(msg)) notRunWhy = String(msg).split("\n")[0];
  console.log(msg); process.exit(code);
}

// 1. Which app, and localhost only.
function appUrlFromState() {
  try {
    const f = root ? join(root, ".claude", "state", "app-url") : null;
    return f && existsSync(f) ? readFileSync(f, "utf8").trim() || null : null;
  } catch { return null; }
}
const base = String(opts.url || appUrlFromState() || project.localAppUrl || "http://localhost:8080").replace(/\/+$/, "");
let parsed;
try { parsed = new URL(base); } catch { stop(2, `REFUSED: not a URL: ${base}`); }
const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
if (!["localhost", "127.0.0.1", "::1"].includes(host) || !/^https?:$/.test(parsed.protocol)) {
  stop(2, `REFUSED: ${base} is not this machine. The unit-test runner only talks to localhost.`);
}

// 2. Password.
let password = process.env.MX_UNITTEST_PASSWORD || "";
const pwFile = root ? join(root, ".claude", "state", "unittest-password") : null;
if (!password && pwFile && existsSync(pwFile)) password = readFileSync(pwFile, "utf8").trim();
if (!password) stop(2, "NO-PASSWORD: set MX_UNITTEST_PASSWORD or write .claude/state/unittest-password (scaffold-verification step 3).");

const timeoutS = Number(opts.timeout || 900);
const list = (v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);
const expect = list(opts.expect);
const expectRed = list(opts["expect-red"]);
const short = (n) => String(n).split(".").pop();

async function api(path) {
  const r = await fetch(`${base}/unittests/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
    signal: AbortSignal.timeout(30000),
  });
  const text = await r.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: r.status, body };
}

async function proof() {
  if (opts["no-proof"]) return null;
  try {
    const r = await fetch(`${base}/test-proof/unit-tests`, {
      headers: { "x-test-proof-password": password },
      signal: AbortSignal.timeout(30000),
    });
    if (r.status !== 200) return { unavailable: `HTTP ${r.status}` };
    return await r.json();
  } catch (e) {
    return { unavailable: e.message };
  }
}

// 3. The app must answer, and no run may be in progress.
let before;
try {
  before = await api("status");
} catch (e) {
  stop(2, `NOT RUNNING: ${base} did not answer (${e.message}). Start the app first.`);
}
if (before.status === 404) stop(2, "NO REMOTE API: /unittests/ answered 404. Is UnitTesting.RemoteApiEnabled True in the local configuration, and did the app start with UnitTesting's start-up flow?");
if (before.status === 401 || before.status === 403) stop(2, `REMOTE API REFUSED THE PASSWORD (HTTP ${before.status}).`);
// A runtime that has not run tests since it started answers 400 "No testrun was started yet"
// (Unit Testing module, 11.15.0, seen on Ameristar Orion X): nothing is in progress, so go on.
const noRunYet = before.status === 400 && /no testrun was started/i.test(JSON.stringify(before.body));
if (before.status !== 200 && !noRunYet) stop(2, `REMOTE API ERROR on status: HTTP ${before.status} ${JSON.stringify(before.body)}`);

const proofBefore = await proof();
const proofOk = proofBefore && !proofBefore.unavailable;
const running = proofOk ? (proofBefore.tests || []).filter((t) => /running/i.test(String(t.result))) : [];
if (running.length) stop(2, `REFUSED: a run is in progress (${running.length} test(s) marked running, e.g. ${short(running[0].name)}). Wait for it to finish.`);
if (before.body && before.body.completed === false && Number(before.body.tests) > 0) {
  stop(2, `REFUSED: a run is in progress (status: completed=false, ${before.body.tests} tests). Wait for it to finish.`);
}
const startServerTime = proofOk ? Number(proofBefore.serverTime) : null;

// 4. Start and wait.
const started = Date.now();
let start;
try { start = await api("start"); } catch (e) { stop(2, `START FAILED: ${base}/unittests/start did not answer (${e.message}). Nothing ran.`); }
if (start.status !== 204 && start.status !== 200) stop(2, `START FAILED: HTTP ${start.status} ${JSON.stringify(start.body)}`);
console.log(`STARTED   ${base}/unittests/start -> HTTP ${start.status}`);

let status = null;
for (;;) {
  await new Promise((r) => setTimeout(r, 3000));
  try { status = (await api("status")).body; } catch (e) { stop(2, `STOPPED ANSWERING: ${base} failed mid-run (${e.message}). Which tests ran is unknown; start the app and run again.`); }
  if (status && status.completed === true) break;
  if ((Date.now() - started) / 1000 > timeoutS) stop(1, `TIMEOUT: not completed after ${timeoutS}s. Last status: ${JSON.stringify(status)}`);
}
completed = true;
Object.assign(counts, { tests: num(status.tests), failures: num(status.failures), from: "the remote API" });
console.log(`COMPLETED in ${Math.round((Date.now() - started) / 1000)}s (module runtime ${status.runtime} ms)`);
console.log(`API       tests=${status.tests} failures=${status.failures}  (the tests count can be stale; not used to prove discovery)`);

// 5. Which tests ran, from the module's own records.
let exit = 0;
const failedFromApi = status.failed_tests || [];
const proofAfter = await proof();
if (!proofAfter || proofAfter.unavailable) {
  console.log(`PROOF     NOT AVAILABLE (${proofAfter ? proofAfter.unavailable : "--no-proof"}). Which tests ran is unproven; only the failures below are known.`);
  if (expectRed.length) {
    // Without proof only failures are known: a named test that failed is shown red; one that
    // didn't may have passed (blind) or never run, and which can't be told.
    const failedKeys = new Set(failedFromApi.map((f) => short(f.name).toLowerCase()));
    let allRed = true;
    for (const f of failedFromApi) {
      const red = expectRed.some((n) => short(n).toLowerCase() === short(f.name).toLowerCase());
      console.log(`${red ? "SHOWN RED" : "ALSO FAILED"} ${f.name} -- ${f.error || ""}`);
    }
    for (const n of expectRed) if (!failedKeys.has(short(n).toLowerCase())) { allRed = false; console.log(`NOT RED   ${n} -- it did not fail against the broken flow: blind, or it never ran (no proof endpoint to tell which)`); }
    // --expect names can't be proven to have run without the endpoint.
    const unproven = expect.filter((n) => !failedKeys.has(short(n).toLowerCase()));
    for (const n of unproven) console.log(`UNPROVEN  ${n} -- whether it ran can't be told without the proof endpoint`);
    console.log(allRed ? `RESULT    every named test was shown red${unproven.length ? "; the --expect names are unproven" : ""}; put the flow back and run again without --expect-red` : "RESULT    see the lines above");
    process.exit(!allRed ? 1 : unproven.length ? 3 : 0);
  }
  for (const f of failedFromApi) console.log(`FAILED    ${f.name} -- ${f.error || ""} -- last step: ${f.step || "(none)"}`);
  process.exit(failedFromApi.length ? 1 : 3);
}
if (proofAfter.missingMembers && proofAfter.missingMembers.length) {
  console.log(`PROOF     WARNING: UnitTesting.UnitTest has no member(s) ${proofAfter.missingMembers.join(", ")}; check the module version.`);
}

const tests = proofAfter.tests || [];
const ran = []; const didNotRun = [];
for (const t of tests) {
  const last = t.lastRun == null ? null : Number(t.lastRun);
  if (startServerTime != null && last != null && last >= startServerTime) ran.push(t);
  else didNotRun.push(t);
}
const passed = ran.filter((t) => /success/i.test(String(t.result)));
const failed = ran.filter((t) => !/success/i.test(String(t.result)));
Object.assign(counts, { tests: ran.length, failures: failed.length, from: "the module's records (proven)" });
console.log(`TESTS     ${tests.length} known to the module; ${ran.length} ran this run; ${passed.length} passed; ${failed.length} failed`);
const redKeys = new Set(expectRed.map((n) => short(n).toLowerCase()));
for (const t of failed) {
  const k = short(t.name).toLowerCase();
  if (redKeys.has(k)) continue; // reported below as SHOWN RED
  if (expectRed.length) { console.log(`ALSO FAILED ${t.name} -- ${t.result} (an effect of the deliberate break, or a real failure: check it once the flow is put back)`); continue; }
  console.log(`FAILED    ${t.name} -- ${t.result} -- ${t.message || ""} -- last step: ${t.lastStep || "(none)"}`);
  exit = 1;
}
for (const n of expectRed) {
  const k = short(n).toLowerCase();
  const t = ran.find((x) => short(x.name).toLowerCase() === k);
  if (!t) continue; // reported below as NOT DISCOVERED / EXPECTED BUT DID NOT RUN
  if (/success/i.test(String(t.result))) { console.log(`NOT RED   ${t.name} -- it passed against the broken flow, so it cannot fail: the test is blind`); exit = 1; }
  else console.log(`SHOWN RED ${t.name} -- ${t.result} -- ${t.message || ""}`);
}
for (const t of didNotRun) {
  console.log(`DID NOT RUN ${t.name} (last run ${t.lastRun ? new Date(Number(t.lastRun)).toISOString() : "never"})`);
  exit = 1;
}

// 6. Tests that should exist but the module never discovered.
const known = new Set(tests.map((t) => short(t.name).toLowerCase()));
const ranNames = new Set(ran.map((t) => short(t.name).toLowerCase()));
let expected = expect.concat(expectRed);
if (opts["mcp-port"]) {
  try {
    const client = await connect(Number(opts["mcp-port"]));
    // tests.unitFolder; the starter's layout when it isn't set
    const where = unitTestFolder(project) || { module: "Core", folder: "995. Unit Tests" };
    const flows = await listMicroflows(client, where.module, where.folder);
    const inModel = flows.map((f) => f.name).filter((n) => /^(ut_|test_)/i.test(n));
    console.log(`MODEL     ${inModel.length} UT_/TEST_ microflows in ${where.module} -> ${where.folder}`);
    expected = expected.concat(inModel);
  } catch (e) {
    console.log(`MODEL     could not list tests over the connection: ${e.message}`);
  }
}
for (const n of [...new Set(expected)]) {
  const k = short(n).toLowerCase();
  if (!known.has(k)) { console.log(`NOT DISCOVERED ${n}`); exit = 1; }
  else if (!ranNames.has(k) && (expect.includes(n) || expectRed.includes(n))) { console.log(`EXPECTED BUT DID NOT RUN ${n}`); exit = 1; }
}

if (expectRed.length) console.log(exit === 0 ? "RESULT    every named test was shown red; put the flow back and run again without --expect-red" : "RESULT    see the lines above");
else console.log(exit === 0 ? "RESULT    all tests ran and passed" : "RESULT    see the lines above");
process.exit(exit);
