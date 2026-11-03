// run-unit-tests.mjs --expect-red (studio-pro-box SPB-103, p2): a passing test counts only once it has been shown able
// to fail. A fake Unit Testing remote API on localhost answers the runner; each test sets which tests pass.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "studio-pro-authoring", "scripts", "run-unit-tests.mjs");

// results: { "Core.UT_A": "_3_Success" | "_2_Failed", ... }
function fakeApp(results) {
  let started = false;
  let serverTime = 1000;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const json = (code, v) => { res.writeHead(code, { "content-type": "application/json" }); res.end(v === undefined ? "" : JSON.stringify(v)); };
      if (req.url === "/unittests/status") {
        const failed = Object.entries(results).filter(([, r]) => !/success/i.test(r)).map(([name]) => ({ name, error: "assertion" }));
        return json(200, { completed: true, tests: Object.keys(results).length, failures: started ? failed.length : 0, runtime: 5, failed_tests: started ? failed : [] });
      }
      if (req.url === "/unittests/start") { started = true; serverTime += 10; return json(204); }
      if (req.url === "/test-proof/unit-tests") {
        const tests = Object.entries(results).map(([name, result]) => ({ name, result: started ? result : "_1_NotRun", lastRun: started ? serverTime : null, message: "" }));
        return json(200, { serverTime: started ? serverTime : 1000, tests });
      }
      json(404, { error: "no" });
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function run(server, ...args) {
  const url = `http://127.0.0.1:${server.address().port}`;
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [SCRIPT, "--url", url, ...args], { env: { ...process.env, MX_UNITTEST_PASSWORD: "pw", CLAUDE_PROJECT_DIR: path.dirname(SCRIPT) } });
    let out = "";
    p.stdout.on("data", (c) => (out += c));
    p.stderr.on("data", (c) => (out += c));
    p.on("close", (status) => resolve({ status, out }));
  });
}

test("--expect-red: a test that fails against the broken flow is SHOWN RED; collateral failures don't count", async () => {
  const s = await fakeApp({ "Core.UT_Total_AddsVat": "_2_Failed", "Core.UT_Total_Rounds": "_2_Failed", "Core.UT_Other": "_3_Success" });
  try {
    const r = await run(s, "--expect-red", "UT_Total_AddsVat");
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /SHOWN RED Core\.UT_Total_AddsVat/);
    assert.match(r.out, /ALSO FAILED Core\.UT_Total_Rounds/);
    assert.match(r.out, /every named test was shown red/);
  } finally { s.close(); }
});

test("--expect-red: a test that still passes against the broken flow is NOT RED (blind)", async () => {
  const s = await fakeApp({ "Core.UT_Total_AddsVat": "_3_Success" });
  try {
    const r = await run(s, "--expect-red", "UT_Total_AddsVat");
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /NOT RED   Core\.UT_Total_AddsVat -- it passed against the broken flow/);
  } finally { s.close(); }
});

test("--expect-red: a named test the module doesn't know is NOT DISCOVERED", async () => {
  const s = await fakeApp({ "Core.UT_Other": "_2_Failed" });
  try {
    const r = await run(s, "--expect-red", "UT_Missing");
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /NOT DISCOVERED UT_Missing/);
  } finally { s.close(); }
});

test("without --expect-red a failure still fails the run", async () => {
  const s = await fakeApp({ "Core.UT_A": "_2_Failed", "Core.UT_B": "_3_Success" });
  try {
    const r = await run(s, "--expect", "UT_B");
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /FAILED    Core\.UT_A/);
  } finally { s.close(); }
});

test("--expect-red with no proof endpoint: a failed named test is SHOWN RED, a passing one NOT RED", async () => {
  let s = await fakeApp({ "Core.UT_Red": "_2_Failed", "Core.UT_Other": "_3_Success" });
  try {
    let r = await run(s, "--no-proof", "--expect-red", "UT_Red");
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /SHOWN RED Core\.UT_Red/);
    r = await run(s, "--no-proof", "--expect-red", "UT_Other");
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /NOT RED   UT_Other/);
  } finally { s.close(); }
});
