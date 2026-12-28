// screen-demo's helpers driven against a stand-in Mendix app (fixtures/screen-demo-app) in the suite's headless
// Chromium (SPB-156..162, SPB-168, SPB-169, SPB-171, SPB-176). Skipped when the suite's Playwright isn't installed.
// The deployed paths are tested by answering a deployed address from the stand-in app (testHooks.routeTo); nothing
// real is signed in to. Run with:
//   node --test plugins/mendix-agentic/test/screen-demo-live.test.mjs
import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { startFixture, PASSWORD } from "./fixtures/screen-demo-app/server.mjs";
import { loadChromium } from "../skills/screen-demo/scripts/lib/env.mjs";
import { INSPECT_LAUNCH, openVideo, greyFrames } from "../skills/screen-demo/scripts/lib/inspect.mjs";
import { fileInfo, durationOf } from "../skills/screen-demo/scripts/lib/media.mjs";
import { findFullFfmpeg } from "../skills/screen-demo/scripts/lib/ffmpeg.mjs";
import { waitForOtherRuns } from "./other-runs-helpers.mjs";

let playwright = true;
try { loadChromium(null); } catch { playwright = false; }
// the timeout only guards against a hang; no test here checks the code's speed with it. The recorded tests take 1 to 3
// minutes on a quiet box and the tutorial took more than 4 with a second full run going (SPB-198), so it is 10 minutes
const opts = { skip: playwright ? false : "the suite's Playwright isn't installed", timeout: 600000 };

let app, ws, artifacts, startDemo, testHooks, projectFile;
const saved = {};
const BASE = () => ({ name: "Fixture App", localAppUrl: app.url, screenDemo: { hide: [".chat-bubble"], mask: { "Renamed Consultant Two": "Sam Rivera" } } });
// a deployed test environment (answered by the stand-in app), and production
const DEV = (deployed = {}, sd = {}) => ({
  ...BASE(), cloud: { subdomain: "fixture" },
  screenDemo: { ...BASE().screenDemo, target: "deployed", ...sd, deployed: { url: "https://fixture-test.mendixcloud.com", passwordEnv: "FIXTURE_DEV_PASSWORD", ...deployed } },
});
const PROD = (deployed = {}, sd = {}) => ({
  ...BASE(), cloud: { subdomain: "fixture" },
  screenDemo: { hide: [".chat-bubble"], target: "deployed", ...sd, deployed: { url: "https://fixture.mendixcloud.com", production: true, passwordEnv: "FIXTURE_DEV_PASSWORD", ...deployed } },
});
async function withProject(settings, fn) {
  fs.writeFileSync(projectFile, JSON.stringify(settings));
  try { return await fn(); } finally { fs.writeFileSync(projectFile, JSON.stringify(BASE())); }
}

before(async () => {
  if (!playwright) return;
  app = await startFixture();
  ws = fs.mkdtempSync(path.join(os.tmpdir(), "sd-ws-"));
  artifacts = fs.mkdtempSync(path.join(os.tmpdir(), "sd-art-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  projectFile = path.join(ws, ".claude", "mendix-project.json");
  fs.writeFileSync(projectFile, JSON.stringify(BASE()));
  for (const k of ["CLAUDE_PROJECT_DIR", "MENDIX_ARTIFACTS_DIR", "MX_TEST_PASSWORD", "MX_APP_URL", "FIXTURE_DEV_PASSWORD"]) saved[k] = process.env[k];
  Object.assign(process.env, { CLAUDE_PROJECT_DIR: ws, MENDIX_ARTIFACTS_DIR: artifacts, MX_TEST_PASSWORD: PASSWORD, FIXTURE_DEV_PASSWORD: PASSWORD });
  delete process.env.MX_APP_URL;
  ({ startDemo, testHooks } = await import("../skills/screen-demo/scripts/demo-lib.mjs"));
  testHooks.routeTo = app.url;
});
after(async () => {
  if (!playwright) return;
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  if (testHooks) testHooks.routeTo = null;
  await app?.close();
  for (const d of [ws, artifacts]) fs.rmSync(d, { recursive: true, force: true });
});

// One test of this file at a time on this machine, across test runs (SPB-198). These tests record a real browser in
// real time and check where things land in the video to a tenth of a second; with a second full run recording at the
// same moment, the browser drew the title card 0.25 s after the steps' clock said it was up (a blank page in the cut's
// first frames), and 4 s of drift were seen with more runs going. That is the machine being shared, not the code, and
// no tolerance would keep those checks meaningful, so two runs take turns here instead. The wait is in a hook, outside
// each test's time limit; in practice the run that takes it first keeps it through this file. Each test releases it,
// and while a test holds it its run rewrites the lock's time every 60 s (SPB-223: the tutorial test may record twice
// and run past 11 minutes), only while the lock still names this run. So a lock not rewritten in 11 minutes is a
// holder that has hung or gone, and is taken over, as is one
// whose process has ended (a pid Windows gave to another process later is caught by the age), or one with no process
// named after a minute. A takeover renames the old lock aside first, so of two waiters only one takes it over. A line
// on stderr every 30 s names the holder while this waits. Other load still reaches the recorder-lag test, which records
// again when its checks fail (below).
const LOCK = path.join(os.tmpdir(), "mx-screen-demo-live.lock");
const LOCK_STALE_MS = 11 * 60000;
const running = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const lockOwner = (dir) => { try { return Number(fs.readFileSync(path.join(dir, "pid"), "utf8")) || 0; } catch { return 0; } };
let keepFresh = null;

const LINE_UP = "the cut video lines up with the subtitles";
// The first wait for other test runs (SPB-236): three other runs' files took about 16 minutes (2026-12-18), so 45.
// It runs in the beforeEach, outside the test's own time limit; but a global --test-timeout (node --test
// --test-timeout=N) applies to hooks too, and one shorter than this wait fails the hook. Nothing in this repository
// passes one today.
const QUIET_MAX_MS = 45 * 60000;
let lastWait = "quiet";   // the line-up test's latest wait for other runs: each recording is labelled by the one before it

beforeEach(async (t) => {
  if (!playwright) return;
  let said = Date.now();
  for (;;) {
    try { fs.mkdirSync(LOCK); break; } catch (e) { if (e.code !== "EEXIST") throw e; }
    const owner = lockOwner(LOCK);
    let age;
    try { age = Date.now() - fs.statSync(LOCK).mtimeMs; } catch { continue; }
    if (age > LOCK_STALE_MS || (owner ? !running(owner) : age > 60000)) {
      // only one rename of the same folder wins; a loser goes round again
      const aside = `${LOCK}.stale-${process.pid}-${Date.now()}`;
      try { fs.renameSync(LOCK, aside); } catch { continue; }
      // the folder renamed is not the one judged stale (another waiter took that over and made a new lock in the
      // meantime): put it back if nothing has replaced it, and wait again
      if (lockOwner(aside) !== owner && lockOwner(aside)) { try { fs.renameSync(aside, LOCK); } catch {} continue; }
      fs.rmSync(aside, { recursive: true, force: true });
      process.stderr.write(`screen-demo-live: took over a stale lock (${LOCK}, pid ${owner || "none"}, ${Math.round(age / 1000)} s old)\n`);
      continue;
    }
    if (Date.now() - said >= 30000) {
      said = Date.now();
      process.stderr.write(`screen-demo-live: waiting for ${LOCK}, held by pid ${owner || "(not named yet)"} for ${Math.round(age / 1000)} s\n`);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  fs.writeFileSync(path.join(LOCK, "pid"), String(process.pid));
  keepFresh = setInterval(() => {
    if (lockOwner(LOCK) !== process.pid) return;
    try { const now = new Date(); fs.utimesSync(LOCK, now, now); } catch {}
  }, 60000);
  keepFresh.unref();
  // outside the test's time limit, as the lock's wait is
  if (String(t?.name || "").startsWith(LINE_UP)) lastWait = await waitForOtherRuns(QUIET_MAX_MS);
});
afterEach(() => {
  if (!playwright) return;
  clearInterval(keepFresh); keepFresh = null;
  if (lockOwner(LOCK) === process.pid) fs.rmSync(LOCK, { recursive: true, force: true });
});

const time = async (fn) => { const t = Date.now(); let err = null; try { await fn(); } catch (e) { err = e; } return { ms: Date.now() - t, err }; };
// Up to three goes at something timed; the first within its limit is the answer, else the quickest. The limits tell a wait that
// shouldn't be there (a whole time limit, every time) from none. A busy machine is slow now and then, so a wait of the code's
// own is still over the limit all three times (SPB-311). Only for what can be done again the same: never where the first go
// changes what the next one meets.
async function quickest(fn, limit) {
  let best = null;
  for (let i = 0; i < 3 && !(best?.ms < limit); i++) { const r = await time(fn); if (!best || r.ms < best.ms) best = r; }
  return best;
}
// Up to three recordings of what only a machine that keeps up shows right; a fault in the code fails every one (SPB-198).
async function upTo3(t, what, go) {
  const fails = [];
  for (let i = 1; i <= 3; i++) {
    // which one passed is in the output, so "passed the first time" can be checked (SPB-211): grep for "passed on recording"
    try { await go(i); t.diagnostic(`${what}: passed on recording ${i} of 3${i > 1 ? " (AFTER A RETRY)" : ""}`); return; } catch (e) {
      if (!(e instanceof assert.AssertionError)) throw e;
      fails.push(e.message);
      t.diagnostic(`${what}: recording ${i} of 3 failed: ${e.message}`);
    }
  }
  assert.fail(`all three recordings failed: ${fails.join(" / ")}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logouts = (user) => app.calls("logout", user).length;

// the mean grey level (0-255) of a video's first frame: the stand-in's sign-in page is dark, its pages light
async function firstFrameLevel(file) {
  const b = await loadChromium(null).launch(INSPECT_LAUNCH);
  try {
    const [f] = await greyFrames(await openVideo(b, file), { fps: 4, w: 64, h: 36 });
    return f.reduce((a, v) => a + v, 0) / f.length;
  } finally { await b.close(); }
}

test("helpers on a Mendix-like page: visible matches, fast failure, server waits, commits, exact picks, OK boxes", opts, async () => {
  // The steps wait for their widgets with the library's own limit (8 s), as a real demo does (SPB-210). A demo-wide
  // 1.5 s failed here with a second full run going ("no visible txtName in the popup within 1.5 s"): a widget that
  // shows slowly on a busy machine is not a fault. A popup that never shows still fails, once the 8 s are up. The fast
  // failure is checked on the one step that is meant to fail, with its own short limit.
  const d = await startDemo({ kind: "demo", name: "look", record: false });
  const out = await d.run(async () => {
    await d.signIn("Consultant");
    const seen = await d.probe(path.join(ws, "probe.png"));
    assert.ok(seen.widgets.includes("btnNew") && seen.widgets.includes("cbProject") && seen.widgets.includes("dgWeeks"), seen.widgets.join(","));
    assert.ok(!seen.widgets.includes("chatBubble"));
    assert.ok(fs.existsSync(path.join(ws, "probe.png")));
    assert.match(seen.text, /Sam Rivera/, "masked");
    assert.doesNotMatch(seen.text, /Renamed Consultant Two/);
    // text the app writes later is masked once: nothing already masked is masked again
    await d.page.evaluate(() => { const n = document.createElement("div"); n.id = "late"; n.textContent = "Renamed Consultant Two"; document.body.append(n); });
    await d.wait(300);
    await d.page.evaluate(() => { document.getElementById("late").firstChild.nodeValue = "Hi Renamed Consultant Two"; });
    await d.wait(300);
    assert.equal(await d.page.locator("#late").innerText(), "Hi Sam Rivera");
    assert.equal(await d.page.locator(".chat-bubble").isVisible(), false, "chat bubble hidden");
    // a hidden widget of the same name is skipped
    await d.click("btnTwin");
    // a wrong name fails within the short timeout and names the widget
    const miss = await quickest(() => d.click("btnNope", { timeout: 1500 }), 5000);
    assert.match(String(miss.err?.message), /^NOT FOUND: no visible "btnNope" within 1\.5 s/);
    assert.ok(miss.ms < 5000, `${miss.ms} ms`);
    // no box open: ok() returns at once
    const none = await quickest(() => d.ok(), 1500);
    assert.ok(none.ms < 1500, `${none.ms} ms`);
    // settle waits for the server call, so the next step sees its result
    await d.click("btnSlow", { pause: 0 });
    assert.equal(await d.page.locator("#state").innerText(), "refreshed", "settle waited for the server");
    // type commits the value (Tab), and the on-change save reaches the app
    await d.type("txtNote", "abc");
    assert.equal(await d.page.locator("#state").innerText(), "committed:abc", "type committed");
    // an exact pick takes "Alpha", not "Alpha Project"
    await d.pick("cbProject", "Alpha", { inModal: false, exact: true });
    assert.equal(await d.page.locator("#picked").innerText(), "picked:Alpha", "exact pick");
    // a Combo box that loads its options from the server, multi-select, open until it loses focus
    await d.pickNth("cbPeople", [0, 2], { inModal: false });
    assert.equal(await d.page.locator("#peoplePicked").innerText(), "Ada Lane,Cleo Park");
    assert.equal(await d.page.locator("#people").isVisible(), false, "the multi-select closed");
    await d.radio("rbKind", "Internal", { inModal: false });
    // Data grid 2: a header filter and a sort, both answered by the server
    await d.filter("filterWeek", "Jordan");
    assert.deepEqual(await d.page.locator("#rows [role=row]").allInnerTexts().then((r) => r.map((x) => x.split(/\s+/).slice(0, 2).join(" "))), ["Week 13"]);
    await d.clearFilter("filterWeek");
    await d.sortBy("Week", { grid: "dgWeeks" });
    assert.match(await d.page.locator("#rows [role=row]").first().innerText(), /^Week 14/);
    // a page change without a reload: the caption clears, no load event
    let loads = 0;
    d.page.on("load", () => loads++);
    await d.caption("The weeks");
    await d.click("btnReports");
    assert.match(d.page.url(), /\/p\/reports$/);
    assert.equal(loads, 0, "no reload");
    assert.equal(await d.page.locator("#__demo_caption").count(), 0, "the caption went with its screen");
    await d.click("btnBack");
    assert.match(d.page.url(), /\/p\/home$/);
    // a popup: type, save (server call), then the message box's OK
    await d.click("btnNew");
    await d.type("txtName", "Week 15", { inModal: true });
    await d.click("btnSave", { inModal: true });
    assert.equal(await d.ok(), true, "ok clicked");
    assert.equal(await d.page.locator(".modal-dialog").count(), 0, "no popup left");
    // a path without its leading slash
    await d.go("index.html");
    assert.match(d.page.url(), /\/index\.html$/);
  });
  assert.match(out, /^LOOKED: no video kept/);
  assert.ok(app.calls("executeaction").some((c) => c.name === "Fixture.OCH_Note_Save"), "the on-change save reached the app (local is not look only)");
});

test("the stand-in's sign-in is strict: a wrong password fails, and no sign-out is owed", opts, async () => {
  process.env.MX_TEST_PASSWORD = "wrong";
  try {
    const d = await startDemo({ name: "strict", record: false });
    await assert.rejects(() => d.run(() => d.signIn("Consultant")), /SIGN-IN FAILED as consultant\.1@example\.invalid/);
  } finally { process.env.MX_TEST_PASSWORD = PASSWORD; }
  assert.ok(app.calls("login").some((c) => c.result === "refused"));
});

test("app errors stop the demo: the error box and a failing server call", opts, async () => {
  for (const [btn, want] of [["btnError", /^APP ERROR: the app showed an error: An error occurred/], ["btnFail", /^APP ERROR: the server answered 500/]]) {
    const d = await startDemo({ name: "errors", record: false, timeout: 1500 });
    try {
      await d.signIn("Consultant");
      await assert.rejects(() => d.click(btn), (e) => want.test(e.message));
    } finally { await d.finish(); }
  }
});

// SPB-168: every run signs out however it ends, and a stopped run stops.
test("a deployed sign-in that hits an app error after the credentials are sent still signs out (SPB-168)", opts, async () => {
  await withProject(DEV(), async () => {
    const before = logouts("broken");
    const d = await startDemo({ name: "broken-sign-in", record: false });
    await assert.rejects(() => d.run(() => d.signIn("broken")), /STEP FAILED: APP ERROR: the server answered 500/);
    assert.equal(logouts("broken") - before, 1, "the sign-out request reached the app");
    assert.equal([...app.sessions.values()].filter((s) => s.user === "broken").length, 0, "no session left open");
  });
});

test("run(): steps that run too long are stopped, and the browser still signs out and closes", opts, async (t) => {
  // up to three runs: a stop that hangs or falls back does so in each (SPB-311)
  await upTo3(t, "too-long", tooLongRun);
});
async function tooLongRun() {
  // The limit has to pass while the body waits, after the sign-in. On a loaded machine (several test runs at once) the
  // sign-in alone took more than 2 s, so the limit cut the sign-in short and the long wait was never tested; the limit
  // doubles until the sign-in fits inside it (SPB-198).
  let limit = 2, before, signedIn, r, end, started;
  for (;;) {
    before = logouts("consultant.1@example.invalid");
    signedIn = 0;
    const d = await startDemo({ name: "slow", record: false, maxSeconds: limit });
    started = Date.now();
    r = await time(() => d.run(async () => { await d.signIn("Consultant"); signedIn = Date.now(); await d.wait(90000); }));
    end = Date.now();
    if (signedIn || limit >= 32) break;
    limit *= 2;
  }
  assert.match(String(r.err?.message), new RegExp(`^STEP FAILED: TOO LONG: the steps ran past ${limit} s`));
  assert.ok(signedIn, `the sign-in never finished inside ${limit} s`);
  // the run ends at the limit plus the sign-out and the browser closing, not when the body's 90 s wait would. Timed
  // from the end of the sign-in, and half that wait: on a loaded machine this whole run took 10 to 24 s, against an
  // old bound of 8 from the run's start (SPB-198)
  assert.ok(end - signedIn < 45000, `${end - signedIn} ms after the sign-in, with a ${limit} s limit (${r.ms} ms in all)`);
  assert.equal(logouts("consultant.1@example.invalid") - before, 1, "the sign-out request reached the app");
  // the stop itself: from the limit running out (counted from when run() was called, so a little early if anything) to
  // the sign-out reaching the app. That is a few browser steps, which load barely moves, so the bound is a few seconds:
  // a stop that hangs, or falls back on one of Playwright's 30 s timeouts, fails here (SPB-198)
  const signOut = app.calls("logout", "consultant.1@example.invalid").at(-1).at - (started + limit * 1000);
  assert.ok(signOut < 10000, `the sign-out reached the app ${signOut} ms after the ${limit} s limit ran out`);
}

test("TOO LONG: the body stops acting; no click lands while the end card and sign-out run (SPB-168)", opts, async () => {
  const acted = () => app.calls("executeaction").filter((c) => c.name === "Fixture.ACT_LookAgain").length;
  const was = acted();
  let late = null, signedIn = false, before;
  // the sign-in has to fit in the limit, or the click is never tried: on a busy machine 5 s went in the sign-in alone (SPB-311)
  for (let limit = 5; !signedIn && limit <= 40; limit *= 2) {
    before = logouts("consultant.1@example.invalid");
    const d = await startDemo({ kind: "demo", folder: "fx", name: "too-long", maxSeconds: limit, mp4: false, end: { title: "The end", seconds: 6 } });
    await assert.rejects(() => d.run(async () => {
      const started = Date.now();
      await d.signIn("Consultant"); signedIn = true;
      // past the limit, while finish() shows the end card: a script that doesn't know it was stopped carries on
      await sleep(Math.max(0, limit * 1000 + 2000 - (Date.now() - started)));
      try { await d.click("btnAfter"); } catch (e) { late = e; }
    }), /STEP FAILED: TOO LONG/);
  }
  assert.ok(signedIn, "the sign-in never finished inside 40 s");
  assert.match(String(late?.message), /^STOPPED \(TOO LONG/, "the late click was refused");
  assert.equal(acted(), was, "no click landed after the time-out");
  assert.equal(logouts("consultant.1@example.invalid") - before, 1, "the sign-out request reached the app");
});

test("run(): a failed step is reported with the partial video, finish() twice is safe, setup runs off camera", opts, async () => {
  let setupSawPage = false;
  const d = await startDemo({ ticket: "fx-1", name: "fails", timeout: 1500, setup: async (s) => { await s.signIn("Admin"); setupSawPage = (await s.probe()).widgets.includes("btnNew"); } });
  await assert.rejects(() => d.run(async () => { await d.signIn("Consultant", "Signed in"); throw new Error("boom"); }), (e) => /^STEP FAILED: boom\nPartial video: .*fails\.webm/.test(e.message));
  assert.equal(setupSawPage, true);
  assert.equal(await d.finish(), await d.finish());
  assert.ok(!fs.existsSync(path.join(artifacts, "recordings", "fixture-app", "fx-1", "fails-setup.webm")), "setup records nothing");
});

test("Ctrl-C: the run stops, signs out, saves what was recorded, runs the teardown, then exits 130 (SPB-168)", opts, async () => {
  const { spawn } = await import("node:child_process");
  const { pathToFileURL } = await import("node:url");
  const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  const script = path.join(ws, "ctrl-c.mjs");
  const out = path.join(ws, "ctrl-c-after.txt");
  fs.writeFileSync(script, `
    import fs from "node:fs";
    const { startDemo } = await import(${JSON.stringify(pathToFileURL(path.join(here, "..", "skills", "screen-demo", "scripts", "demo-lib.mjs")).href)});
    const d = await startDemo({ ticket: "fx-3", name: "interrupted", teardown: async (s) => { await s.signIn("Cleaner"); await s.click("btnAfter"); } });
    await d.run(async () => {
      await d.signIn("Consultant", "Signed in");
      await d.say("Recording");
      setTimeout(() => process.emit("SIGINT"), 50);   // what Ctrl-C delivers
      try { await d.wait(60000); } catch (e) { fs.writeFileSync(${JSON.stringify(out)}, e.message); }
      await d.click("btnAfter").catch(() => {});      // a script that carries on: nothing more is done
    });`);
  const before = { me: logouts("consultant.1@example.invalid"), cleaner: logouts("cleaner.1@example.invalid") };
  // asynchronously: the stand-in app answers from this process
  const r = await new Promise((resolve) => {
    const c = spawn(process.execPath, [script], { env: process.env });
    let stdout = "", stderr = "";
    c.stdout.on("data", (b) => { stdout += b; });
    c.stderr.on("data", (b) => { stderr += b; });
    const kill = setTimeout(() => c.kill(), 180000);
    c.on("close", (status) => { clearTimeout(kill); resolve({ status, stdout, stderr }); });
  });
  assert.equal(r.status, 130, r.stderr);
  const first = r.stdout.split(/\r?\n/)[0];
  assert.match(first, /interrupted\.webm$/, r.stdout);
  assert.ok(fs.existsSync(first), first);
  assert.doesNotMatch(r.stdout, /TEARDOWN FAILED/, r.stdout);
  assert.match(fs.readFileSync(out, "utf8"), /^STOPPED \(Ctrl-C\)/, "the wait ended at once");
  assert.equal(logouts("consultant.1@example.invalid") - before.me, 1, "the sign-out request reached the app");
  assert.equal(app.calls("executeaction", "consultant.1@example.invalid").filter((c) => c.name === "Fixture.ACT_LookAgain").length, 0, "the body did nothing after Ctrl-C");
  assert.equal(app.calls("executeaction", "cleaner.1@example.invalid").filter((c) => c.name === "Fixture.ACT_LookAgain").length, 1, "the teardown ran");
  assert.equal(logouts("cleaner.1@example.invalid") - before.cleaner, 1, "the teardown signed out");
});

test("keeping the sign-in: the video starts on the sign-in page, not the blank page before it", opts, async () => {
  const d = await startDemo({ ticket: "fx-2", name: "keep-sign-in", cutSignIn: false });
  const out = await d.run(async () => { await d.signIn("Consultant", "Signed in"); await d.say("The weeks list"); });
  assert.ok(!out.includes("CHECK FAILED"), out);
  assert.ok(await firstFrameLevel(out.split("\n")[0]) < 110, "the first frame is the (dark) sign-in page");
});

test("the sign-in cut on a real recording: the first frame after the cut is not the sign-in page (SPB-176)", opts, async () => {
  const d = await startDemo({ ticket: "fx-2", name: "cut-sign-in" });
  const out = await d.run(async () => { await d.signIn("Consultant", "Signed in"); await d.say("The weeks list"); });
  assert.ok(!out.includes("NOT CUT"), out);
  const level = await firstFrameLevel(out.split("\n")[0]);
  assert.ok(level > 160, `the first frame is the (light) weeks page, not the sign-in: ${level.toFixed(0)}`);
});

// SPB-169: look only on a deployed environment refuses saves at the network, whatever control causes them.
test("look only on a deployed environment: saves and deletes are refused at the network, from clicks, typing, picks and radios (SPB-169)", opts, async () => {
  await withProject(DEV({}, { mustNotAppear: ["Jordan Example"] }), async () => {
    const before = { commit: app.calls("commit").length, del: app.calls("delete").length, och: app.calls("executeaction").filter((c) => /OCH_/.test(c.name)).length, out: logouts("viewer") };
    const d = await startDemo({ kind: "demo", name: "look-only", record: false, timeout: 3000 });
    const out = await d.run(async () => {
      await d.signIn("viewer");
      // captions that don't read as a change, but the app saves: refused at the network, the action named
      await assert.rejects(() => d.click("btnNext"), /LOOK-ONLY: the app tried to change data \(commit Fixture\.Week\) on the deployed environment, and viewer is not in screenDemo\.deployed\.changeAccounts/);
      await assert.rejects(() => d.click("btnTidy"), /LOOK-ONLY: the app tried to change data \(delete Fixture\.Week\)/);
      // an on-change action that saves, from typing, a pick and a radio button
      await assert.rejects(() => d.type("txtNote", "abc"), /LOOK-ONLY: the app tried to change data \(executeaction Fixture\.OCH_Note_Save\)/);
      await assert.rejects(() => d.pick("cbProject", "Beta", { inModal: false }), /LOOK-ONLY: the app tried to change data \(commit Fixture\.Project\)/);
      await assert.rejects(() => d.radio("rbKind", "Internal", { inModal: false }), /LOOK-ONLY: the app tried to change data \(executeaction Fixture\.OCH_Kind_Save\)/);
      // Mendix 10/11's unnamed microflow call: a click that passed the word check may start one (SPB-185) ...
      const opens = app.calls("runtimeOperation").filter((c) => c.name === "opOpenReport").length;
      await d.click("btnOpenReport");
      await d.wait(300);
      assert.equal(app.calls("runtimeOperation").filter((c) => c.name === "opOpenReport").length - opens, 1, "the click's microflow call reached the app");
      // ... typing licenses none: an unnamed on-change microflow behind a text box is refused (review of 2.34.0)
      await assert.rejects(() => d.type("txtRemark", "abc"), /LOOK-ONLY: the app tried to change data \(runtimeOperation opRemarkSave \(a microflow call no step started\)\)/);
      assert.equal(app.calls("runtimeOperation").filter((c) => c.name === "opRemarkSave").length, 0, "the typed on-change call never reached the app");
      // ... but one no step started (a timer firing long after its click) is refused
      await d.click("btnTimer");
      await d.wait(10000);
      await assert.rejects(() => d.click("btnAfter"), /LOOK-ONLY: the app tried to change data \(runtimeOperation opTimerTick \(a microflow call no step started\)\)/);
      assert.equal(app.calls("runtimeOperation").filter((c) => c.name === "opTimerTick").length, 0, "the timer's call never reached the app");
      // reads go ahead: the grid's filter is answered
      await d.filter("filterWeek", "Week 13");
      assert.equal(await d.page.locator("#rows [role=row]").count(), 1);
    });
    assert.match(out, /^LOOKED/);
    assert.doesNotMatch(out, /MUST NOT APPEAR|ON SCREEN/, "not production: no name check, no warning");
    assert.equal(app.calls("commit").length, before.commit, "no commit reached the app");
    assert.equal(app.calls("delete").length, before.del, "no delete reached the app");
    assert.equal(app.calls("executeaction").filter((c) => /OCH_/.test(c.name)).length, before.och, "no on-change save reached the app");
    assert.equal(logouts("viewer") - before.out, 1, "signed out");
    // a body that doesn't catch it: the run fails with LOOK-ONLY
    const d2 = await startDemo({ name: "look-only-fails", record: false, timeout: 3000 });
    await assert.rejects(() => d2.run(async () => { await d2.signIn("viewer"); await d2.click("btnNext"); }), /STEP FAILED: LOOK-ONLY: .*commit Fixture\.Week/);
  });
  // a change account may save there
  await withProject(DEV({ changeAccounts: ["editor"] }), async () => {
    const before = app.calls("commit", "editor").length;
    const d = await startDemo({ name: "change-account", record: false, timeout: 3000 });
    await d.run(async () => { await d.signIn("editor"); await d.click("btnNext"); });
    assert.equal(app.calls("commit", "editor").length - before, 1, "the change account's commit reached the app");
  });
});

// SPB-171: masks dress demos and tutorials; name checks run on production only.
test("masks cover the drawn tab, input values, text areas, placeholders, the title, tooltips, aria-labels and alt text; never a proof (SPB-171)", opts, async () => {
  const d = await startDemo({ kind: "demo", name: "masks", record: false });
  await d.run(async () => {
    await d.signIn("Consultant");
    await d.tab(true);
    await d.wait(700);
    const got = await d.page.evaluate(() => ({
      tab: document.getElementById("__demo_tab")?.innerText || "",
      title: document.title,
      owner: document.querySelector("#owner").value,
      comments: document.querySelector("#comments").value,
      placeholder: document.querySelector("#delegate").placeholder,
      tooltip: document.querySelector(".mx-name-avatar").title,
      aria: document.querySelector(".mx-name-avatar").getAttribute("aria-label"),
      alt: document.querySelector(".mx-name-imgOwner").alt,
    }));
    for (const [k, v] of Object.entries(got)) {
      assert.doesNotMatch(v, /Renamed Consultant Two/, k);
      assert.match(v, /Sam Rivera/, k);
    }
    // a page that changes without a reload is masked too
    await d.click("btnReports");
    assert.match(await d.page.locator(".mx-name-txtReport").innerText(), /^Hours by week for Sam Rivera$/);
  });
  // a proof shows the app as it is
  const p = await startDemo({ name: "proof-unmasked", record: false });
  await p.run(async () => {
    await p.signIn("Consultant");
    await p.wait(500);
    assert.equal(await p.page.locator("#owner").inputValue(), "Renamed Consultant Two");
    assert.match((await p.probe()).text, /Renamed Consultant Two/);
  });
});

test("production: mustNotAppear is checked over text, values, attributes and the title; a match fails the run and no MP4 is made (SPB-171)", opts, async () => {
  const must = ["Jordan Example", "Q-7731", "Q-7732", "Q-7733", "Q-7734", "Q-7735", "/Fixture App - Renamed/"];
  await withProject(PROD({}, { mustNotAppear: must }), async () => {
    // the stand-in's names: one on each surface
    const addOn = () => document.querySelector("main").insertAdjacentHTML("beforeend",
      '<input id="q1" value="Q-7731"><span title="Q-7732">i</span><input placeholder="Q-7733"><button aria-label="Q-7734">?</button><img alt="Q-7735">');
    const before = logouts("viewer");
    const d = await startDemo({ kind: "demo", folder: "fx", name: "prod-names", title: "Weeks" });
    let err;
    await d.run(async () => {
      await d.signIn("viewer");
    }).catch((e) => { err = e; });
    assert.match(String(err?.message), /^STEP FAILED: MUST NOT APPEAR: "Jordan Example", .*"\/Fixture App - Renamed\/" on screen on production/);
    assert.match(err.message, /NO MP4: .*appeared on screen on production/);
    assert.ok(!fs.existsSync(path.join(artifacts, "demos", "fixture-app", "fx", "prod-names.mp4")), "no MP4");
    assert.equal(logouts("viewer") - before, 1, "signed out");
    // values and attributes the page holds (not in its text) count too
    const d2 = await startDemo({ name: "prod-attrs", record: false, timeout: 3000 });
    await assert.rejects(() => d2.run(async () => {
      await d2.signIn("viewer").catch(() => {});
      await d2.page.evaluate(addOn);
      await d2.settle(100);
    }), (e) => { for (const m of must) assert.ok(e.message.includes(JSON.stringify(m)), m); return true; });
  });
  // production is always look only, even for a change account
  await withProject(PROD({ changeAccounts: ["viewer"] }), async () => {
    const before = app.calls("commit").length;
    const d = await startDemo({ name: "prod-look", record: false, timeout: 3000 });
    assert.equal(d.production, true);
    await assert.rejects(() => d.run(async () => { await d.signIn("viewer"); await d.click("btnNext"); }), /LOOK-ONLY: .*on the production environment, and production is always look only/);
    assert.equal(app.calls("commit").length, before);
  });
});

test("the sign-in cut fails: no MP4 is made, and the run says why (SPB-171)", opts, async () => {
  const real = testHooks.cutRange;
  testHooks.cutRange = () => { throw new Error("the cut broke"); };
  try {
    // the cut is Playwright's recorder's (the screencast's video is encoded already cut)
    const d = await startDemo({ kind: "demo", folder: "fx", name: "cut-fails", title: "Weeks", capture: "playwright" });
    const out = await d.run(async () => { await d.signIn("Consultant"); await d.say("The weeks"); });
    assert.match(out, /NOT CUT \(the video still opens on the sign-in\): the cut broke/);
    assert.match(out, /NO MP4: the sign-in could not be cut out \(the cut broke\), so the video still opens on it; no copy to share was made/);
    assert.ok(!out.split("\n").some((l) => l.endsWith(".mp4")), out);
    assert.ok(!fs.existsSync(path.join(artifacts, "demos", "fixture-app", "fx", "cut-fails.mp4")));
  } finally { testHooks.cutRange = real; }
});

// Up to two recordings (SPB-223). The teaching check fails a stretch of more than 6 s with an action and no caption,
// on the video's real-time clock. On a quiet box this tutorial's longest such stretch is well under that; with a second
// full run going, the save and the pick slowed one recording to "22 s to 29 s has 1 action and no caption". That is the
// machine, so a recording whose only failed checks are such stretches is made once more; any other failed check, or
// the same stretch again, fails. The trade: a fault that adds an uncaptioned stretch to only some recordings can pass.
// The cross-run lock is kept fresh for as long as the test holds it (above), so the 20-minute limit doesn't let the
// other run take it over. Attempt 1's files are removed before attempt 2, so attempt 2 passes on its own files only.
const UNCAPTIONED = /^CHECK FAILED: \d+ s to \d+ s has \d+ actions? and no caption; /;
test("a recorded tutorial: cut to the steps, title and end cards, subtitles, chapters, step list, contact sheet, checks", { ...opts, timeout: 2 * opts.timeout }, async () => {
  let out;
  for (let attempt = 1; ; attempt++) {
    if (attempt > 1) fs.rmSync(path.join(artifacts, "tutorials", "fixture-app", "fx"), { recursive: true, force: true });
    out = await recordTutorial();
    const failed = out.split("\n").filter((l) => l.startsWith("CHECK FAILED"));
    if (attempt >= 2 || !failed.length || !failed.every((l) => UNCAPTIONED.test(l))) break;
    process.stderr.write(`screen-demo-live: the tutorial's recording had an uncaptioned stretch (${failed.join(" | ")}); recording once more (SPB-223)\n`);
  }
  const dir = path.join(artifacts, "tutorials", "fixture-app", "fx");
  const lines = out.split("\n");
  assert.equal(lines[0], path.join(dir, "add-a-week.webm"));
  for (const f of ["add-a-week.webm", "add-a-week.vtt", "add-a-week.chapters.vtt", "add-a-week.md", "add-a-week-steps/01.png", "add-a-week-steps/02.png", ".checks/add-a-week.png"]) {
    assert.ok(fs.existsSync(path.join(dir, f)), f);
  }
  assert.ok(!out.includes("CHECK FAILED"), out);
  assert.ok(!out.includes("NOT CUT"), out);
  // the local app is not production: names are not checked, and nothing is said about them (SPB-171)
  assert.ok(!out.includes("ON SCREEN"), out);
  const vtt = fs.readFileSync(path.join(dir, "add-a-week.vtt"), "utf8");
  assert.match(vtt, /^WEBVTT\n\n1\n00:00:00\.000 --> /);
  assert.match(vtt, /Press New to start a week/);
  assert.match(fs.readFileSync(path.join(dir, "add-a-week.md"), "utf8"), /^# How to add a week\n/);
  assert.match(fs.readFileSync(path.join(dir, "add-a-week.chapters.vtt"), "utf8"), /Step 2: Type a name and save it/);
});
async function recordTutorial() {
  const d = await startDemo({ kind: "tutorial", folder: "fx", name: "add-a-week", title: "How to add a week", end: "That's it", mp4: false });
  return d.run(async () => {
    await d.signIn("Consultant", "Your timesheets");
    await d.step("Press New to start a week");
    await d.highlight("btnNew", "New", { hold: 600 });
    await d.click("btnNew");
    await d.highlight(false);
    await d.step("Type a name and save it");
    await d.type("txtName", "Week 15", { inModal: true });
    await d.click("btnSave", { inModal: true });
    await d.ok();
    // under the tutorial's page zoom, a menu the page places itself still opens under its box
    await d.page.locator(".mx-name-cbProject .widget-combobox-input-container").click();
    const [box, menu] = await d.page.evaluate(() => [".mx-name-cbProject .widget-combobox-input-container", "#menu"].map((q) => document.querySelector(q).getBoundingClientRect().toJSON()));
    assert.ok(Math.abs(menu.left - box.left) < 2 && Math.abs(menu.top - box.bottom) < 2 && Math.abs(menu.width - box.width) < 4, JSON.stringify({ box, menu }));
    await d.pick("cbProject", "Beta", { inModal: false });
    assert.equal(await d.page.locator("#picked").innerText(), "picked:Beta");
    await d.say("Your new week is in the list");
  });
}

// SPB-172: the recorder fails fast, cleans up and says what went wrong.
const readVtt = (out, ext = ".vtt") => {
  const f = out.split("\n").find((l) => l.endsWith(ext));
  assert.ok(f, `no ${ext} in:\n${out}`);
  return [...fs.readFileSync(f, "utf8").matchAll(/(\d\d):(\d\d):(\d\d)\.(\d{3}) --> (\d\d):(\d\d):(\d\d)\.(\d{3})\n([^\n]+)/g)]
    .map((m) => ({ start: +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000, end: +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000, text: m[9] }));
};

test("NOT FOUND comes within the step's time limit, and names the widget and the step (SPB-172)", opts, async () => {
  const d = await startDemo({ kind: "demo", name: "not-found", record: false });
  await d.run(async () => {
    await d.signIn("Consultant");
    await d.step("Fill in the week");
    for (const go of [() => d.type("txtMissing", "x"), () => d.hover("btnMissing"), () => d.pick("cbMissing", "Beta", { inModal: false })]) {
      const { ms, err } = await quickest(go, 9000);
      assert.match(String(err), /NOT FOUND: no visible "\w+Missing"( in the popup)? within 8 s, in step 1 "Fill in the week"/);
      assert.ok(ms < 9000, `${ms} ms: the default 8 s limit, within 1 s`);
    }
  });
});

test("a re-run of the same name removes the earlier run's step stills and side files first (SPB-172)", opts, async () => {
  const dir = path.join(artifacts, "demos", "fixture-app", "fx");
  fs.mkdirSync(path.join(dir, "rerun-steps"), { recursive: true });
  const stale = ["rerun-steps/step-09.png", "rerun.vtt", "rerun.chapters.vtt", "rerun.md", "rerun.mp4", "rerun.poster.jpg", "rerun.uncut.webm"];
  for (const f of stale) fs.writeFileSync(path.join(dir, f), "old");
  const d = await startDemo({ kind: "demo", folder: "fx", name: "rerun", mp4: false });
  let out = "";
  try {
    for (const f of stale) assert.ok(!fs.existsSync(path.join(dir, f)), `${f} is left from the earlier run`);
  } finally { out = await d.finish(); }
  // nothing was recorded, so no new video: the last run's files come back rather than being lost (review of 2.34.0)
  assert.match(out, /NO VIDEO/);
  for (const f of stale.filter((x) => !x.includes("uncut"))) assert.equal(fs.readFileSync(path.join(dir, f), "utf8"), "old", `${f} is back`);
  assert.ok(!fs.existsSync(path.join(dir, ".previous-rerun")));
  // a run that saves a video: the last run's files are gone for good
  const d2 = await startDemo({ kind: "demo", folder: "fx", name: "rerun", mp4: false });
  await d2.run(async () => { await d2.signIn("Consultant"); await d2.step("Look", { hold: 1200 }); });
  for (const f of stale) assert.notEqual(fs.existsSync(path.join(dir, f)) && fs.readFileSync(path.join(dir, f), "utf8"), "old", `${f} is left from the earlier run`);
  assert.ok(fs.statSync(path.join(dir, "rerun.webm")).size > 0);
  assert.ok(!fs.existsSync(path.join(dir, ".previous-rerun")));
  // a run that doesn't record leaves another run's files alone
  fs.writeFileSync(path.join(dir, "rerun.md"), "kept");
  const look = await startDemo({ kind: "demo", folder: "fx", name: "rerun", record: false });
  await look.finish();
  assert.ok(fs.existsSync(path.join(dir, "rerun.md")));
});

test("a stuck server call doesn't make every later wait run its limit (SPB-172)", opts, async () => {
  const d = await startDemo({ kind: "demo", name: "stuck", record: false });
  await d.run(async () => {
    await d.signIn("Consultant");
    await d.click("btnHang");   // never answers, shows no progress bar
    // once: the first wait is what marks the call as stuck, so a second go would have nothing to wait for
    const { ms, err } = await time(async () => { for (let i = 0; i < 3; i++) { await d.click("btnReports"); await d.click("btnBack"); } });
    assert.equal(err, null);
    // before: each of the six clicks waited the 15 s limit (90 s); now only the first wait sees it as busy
    assert.ok(ms < 15000, `${ms} ms`);
  });
});

test("an app error names the action it came after and the step it arrived in (SPB-172)", opts, async () => {
  const d = await startDemo({ kind: "demo", name: "late-error", record: false });
  await d.run(async () => {
    await d.signIn("Consultant");
    await d.step("Ask for it later");
    await d.click("btnLate");   // fails 1.5 s after the click
    await d.step("Look at the list", { hold: 2500 });
    await assert.rejects(() => d.click("btnReports"), /APP ERROR: the server answered 500 \(after click "btnLate", in step 2 "Look at the list"\)/);
  });
});

test("the caption side is chosen after the target is scrolled into view; a bad hide selector is skipped and named (SPB-172)", opts, async () => {
  const d = await startDemo({ kind: "demo", name: "far", record: false, hide: ["a[[", ".mx-name-btnSlow"] });
  const out = await d.run(async () => {
    await d.signIn("Consultant");
    await d.say("Scroll down to the far button", { hold: 100 });
    await d.click("btnFar");
    // far down the page it was low on the screen; scrolled into view it is in the middle, so the caption stays down
    assert.equal(await d.page.evaluate(() => document.getElementById("__demo_caption").className.includes("bottom")), true);
    assert.equal(await d.page.locator(".mx-name-btnSlow").isVisible(), false, "the good hide selector still applies");
  });
  assert.match(out, /HIDE SKIPPED: "a\[\[" is not a valid selector; the other hide selectors still apply\./);
});

test("cutSignIn false keeps the title card; a mark() before the sign-in is kept (SPB-172)", opts, async () => {
  const kept = await startDemo({ kind: "demo", folder: "fx", name: "keep-card", title: "Weeks at a glance", cutSignIn: false, mp4: false });
  const a = await kept.run(async () => { await kept.signIn("Consultant", "Signed in"); });
  const ca = readVtt(a);
  // the sign-in is in the video (its caption comes after it), and the title card follows it
  assert.ok(ca[0].text === "Signed in" && ca[0].start > 1, JSON.stringify(ca));
  assert.ok(ca.some((c) => /^Weeks at a glance/.test(c.text)), `the title card: ${JSON.stringify(ca)}`);
  const marked = await startDemo({ kind: "demo", folder: "fx", name: "mark-first", title: "Weeks", mp4: false });
  const b = await marked.run(async () => { marked.mark(); await marked.signIn("Consultant"); await marked.say("The weeks list", { hold: 600 }); });
  const cb = readVtt(b);
  assert.match(cb[0].text, /^Weeks/);
  // the sign-in stays in: the first caption after it comes after the title card and the sign-in, not straight after the card
  const next = cb.find((c) => c.text === "The weeks list");
  assert.ok(next && next.start > cb[0].end + 0.8, JSON.stringify(cb));
});

test("Playwright's recorder: the cut is moved by its measured lag; no sign-in frame and no title card lost (SPB-172)", opts, async (t) => {
  // Up to three recordings (SPB-198). The cut is placed from the steps' clock and one lag measured at the start, so it
  // lands right only if the browser draws the card when the clock says it did. With other test runs loading the machine
  // the card was drawn late (the first frame mid-fade: "first 64.2 vs card 53.1", one run in two) even with this file's
  // lock held. A late draw is the machine's, and the next recording usually isn't; a fault in the code fails every one.
  // The cost: a fault that fails only some recordings can pass (one that fails one recording in two passes 7 times in
  // 8). That is taken because the alternative, a test that fails whenever another run is going, was being re-run by hand
  // every time and so caught nothing either; the other recorded tests here still check the cut on every recording.
  await upTo3(t, "lag-cut", lagCut);
});
// SPB-211: the title card's time in the video is the old 3 s - 450 ms however long the browser's answer takes to reach
// Node: a slow answer (600 ms, a stand-in for a busy machine) comes out of the hold, and one slower than the whole hold
// (3 s) moves the video's start instead; neither adds to the video. Up to three recordings each (SPB-311): the machine's own
// lateness comes and goes, but a delay that did add to the video would do it in every one, by 0.6 s or 3 s.
test("the title card stays its old length in the video when the browser's answer is slow (SPB-211)", opts, async (t) => {
  for (const late of [600, 3000]) await upTo3(t, `card-hold-${late}`, () => cardHoldRun(late));
});
async function cardHoldRun(late) {
  testHooks.afterCardDrawn = () => new Promise((r) => setTimeout(r, late));
  try {
    const d = await startDemo({ kind: "demo", folder: "fx", name: `card-hold-${late}`, title: "Weeks", mp4: false });
    const out = await d.run(async () => { await d.signIn("Consultant"); await d.say("The weeks list", { hold: 1500 }); });
    const card = readVtt(out)[0];
    assert.match(card.text, /^Weeks/);
    assert.ok(Math.abs(card.end - card.start - 2.55) < 0.1, `${late} ms: the card's caption is up ${(card.end - card.start).toFixed(2)} s`);
    // the screencast is on the steps' clock: the light page shows when the card starts to go, at 2.55 s
    const b = await loadChromium(null).launch(INSPECT_LAUNCH);
    try {
      const grey = await greyFrames(await openVideo(b, out.split("\n")[0]), { fps: 20, w: 64, h: 36 });
      const level = (f) => f.reduce((x, v) => x + v, 0) / f.length;
      const leaves = grey.findIndex((f) => level(f) > level(grey[10]) + 20) / 20;
      assert.ok(leaves >= 2.45 && leaves <= 2.8, `${late} ms: the card began to go at ${leaves} s`);
    } finally { await b.close(); }
  } finally { testHooks.afterCardDrawn = null; }
}
async function lagCut() {
  const d = await startDemo({ kind: "demo", folder: "fx", name: "lag-cut", title: "Weeks", capture: "playwright", mp4: false });
  testHooks.lastLag = null; testHooks.lastLagAt = null;
  const out = await d.run(async () => { await d.signIn("Consultant"); await d.say("The weeks list"); });
  assert.ok(!/NOT CUT/.test(out), out);
  // measured at the title card, where the cut starts, not only at the flash before the sign-in (SPB-211). Seen: 0.12
  // to 0.19 s, and under load 0.002 and -0.34 s (the card later in the video than on the steps' clock). The search
  // looks from -1.0 to 1.5 s, so a lag near either end means it latched on the wrong thing: -0.5 to 0.6 s excludes both
  assert.match(String(testHooks.lastLagAt), /^card/, `the lag was measured at the ${testHooks.lastLagAt}`);
  process.stderr.write(`lag-cut: lag ${testHooks.lastLag.toFixed(3)} s, timed at the ${testHooks.lastLagAt}\n`);
  assert.ok(testHooks.lastLag > -0.5 && testHooks.lastLag < 0.6 && testHooks.lastLag !== 0.14, `measured, not assumed: ${testHooks.lastLag}`);
  const b = await loadChromium(null).launch(INSPECT_LAUNCH);
  try {
    const grey = await greyFrames(await openVideo(b, out.split("\n")[0]), { fps: 10, w: 64, h: 36 });
    const level = (f) => f.reduce((x, v) => x + v, 0) / f.length;
    const card = level(grey[15]);   // 1.5 s: the title card
    // the first frame is the card already, not the sign-in page under it, nor the card fading in
    assert.ok(Math.abs(level(grey[0]) - card) < 4, `first ${level(grey[0]).toFixed(1)} vs card ${card.toFixed(1)}`);
    // the card's full time is there: the light page shows only after it
    const firstLight = grey.findIndex((f) => level(f) > 160);
    assert.ok(firstLight >= 25, `the page showed at ${firstLight / 10} s`);
  } finally { await b.close(); }
}

// SPB-174: the checker catches teaching gaps; the subtitle file has the cards and labels.
test("subtitles: the title over the title card, a highlight label, the end card; a new page ends a caption; an uncaptioned stretch fails (SPB-174)", opts, async () => {
  const d = await startDemo({ kind: "demo", folder: "fx", name: "teach", title: "Weeks", end: "That's it", mp4: false });
  const out = await d.run(async () => {
    await d.signIn("Consultant", "Your weeks");
    await d.highlight("btnNew", "Press New", { hold: 800 });
    await d.highlight(false);
    await d.say("Week details are one click away", { hold: 800 });
    await d.click("btnDetails");   // a new page, without a new address or title
    await d.hover("txtDetails", { hold: 1500 });
    await d.click("btnReports");
    for (let i = 0; i < 3; i++) await d.hover("btnBack", { hold: 1800 });
  });
  const cues = readVtt(out);
  assert.equal(cues[0].start, 0);
  assert.match(cues[0].text, /^Weeks/);
  assert.ok(cues.some((c) => /Press New/.test(c.text)), JSON.stringify(cues));
  assert.match(cues.at(-1).text, /^That's it/);
  const det = cues.find((c) => c.text === "Week details are one click away");
  assert.ok(det.end - det.start < 2.5, `the caption ended with the page: ${JSON.stringify(det)}`);
  assert.match(out, /CHECK FAILED: \d+ s to \d+ s has \d+ actions? and no caption/);
  // the end card is up at once: the frame just after it starts is the last frame (no page showing through)
  const end = cues.at(-1);
  const b = await loadChromium(null).launch(INSPECT_LAUNCH);
  try {
    const grey = await greyFrames(await openVideo(b, out.split("\n")[0]), { fps: 10, w: 64, h: 36 });
    const level = (f) => f.reduce((x, v) => x + v, 0) / f.length;
    const at = Math.min(grey.length - 1, Math.ceil((end.start + 0.1) * 10));
    assert.ok(Math.abs(level(grey[at]) - level(grey.at(-1))) < 4, `${level(grey[at]).toFixed(1)} vs ${level(grey.at(-1)).toFixed(1)}`);
  } finally { await b.close(); }
});

// SPB-177: the browser's own frames, encoded by the suite; Playwright's recorder when the screencast won't start.
test("capture: the browser's own frames at full size, cut on the steps' clock; Playwright's recorder as the fallback (SPB-177)", opts, async () => {
  const ff = findFullFfmpeg();
  testHooks.lastLag = null;
  const d = await startDemo({ kind: "demo", folder: "fx", name: "cast", preset: "hd", mp4: false });
  const t = {};
  const out = await d.run(async () => { await d.signIn("Consultant"); t.from = d.clock(); await d.say("The weeks list", { hold: 1500 }); t.to = d.clock(); });
  const info = fileInfo(ff, out.split("\n")[0]);
  assert.equal(info.video.codec, "vp9");
  assert.deepEqual([info.video.width, info.video.height], [1920, 1080]);
  assert.ok(!/CAPTURE:/.test(out), out);
  assert.equal(testHooks.lastLag, null, "the screencast's video needs no recorder lag measured: it was not Playwright's recorder");
  // the video is as long as the steps after the sign-in, plus the end's 0.3 s (within a frame or two)
  const length = durationOf(ff, out.split("\n")[0]);
  assert.ok(Math.abs(length - (t.to - t.from + 0.3)) < 0.5, `${length} vs ${t.to - t.from + 0.3}`);
  // the fallback
  const real = testHooks.startScreencast;
  testHooks.startScreencast = async () => { throw new Error("no screencast here"); };
  testHooks.lastLag = null;
  try {
    const f = await startDemo({ kind: "demo", folder: "fx", name: "cast-fallback", preset: "standard", mp4: false });
    const o = await f.run(async () => { await f.signIn("Consultant"); await f.say("The weeks list", { hold: 800 }); });
    assert.match(o, /CAPTURE: the browser's screencast didn't start \(no screencast here\); recorded with Playwright's recorder instead\./);
    assert.ok(fs.existsSync(o.split("\n")[0]) && testHooks.lastLag !== null, "recorded and cut by the Playwright path");
  } finally { testHooks.startScreencast = real; }
  await assert.rejects(() => startDemo({ name: "x", ticket: "fx-1", capture: "film" }), /capture must be "screencast" or "playwright"/);
});

// The MP4 made by finish(): encoded once from the recording, sped up where the screen is still, its side files named.
test("finish() makes the MP4 with media.mjs: poster, sped-up still screen, escaped subtitles, a step list naming the MP4, no uncut copy left", opts, async () => {
  for (const capture of ["screencast", "playwright"]) {
    const d = await startDemo({ kind: "demo", folder: "fx", name: `mp4-${capture}`, title: "Weeks", capture });
    const out = await d.run(async () => {
      await d.signIn("Consultant");
      await d.step("Look at <Week 12> & the rest", { hold: 6000 });
    });
    const lines = out.split("\n");
    const dir = path.dirname(lines[0]);
    const mp4 = lines.find((l) => l.endsWith(".mp4"));
    assert.ok(mp4 && fs.existsSync(mp4), out);
    assert.ok(lines.some((l) => l.endsWith(".poster.jpg") && fs.existsSync(l)), out);
    assert.match(out, /SPED UP: \d+\.\d s of still screen taken out of the MP4 \(startDemo\(\{ speedUp: false \}\) keeps it\)/);
    assert.match(fs.readFileSync(lines.find((l) => l.endsWith(".vtt") && !l.endsWith(".chapters.vtt")), "utf8"), /Look at &lt;Week 12&gt; &amp; the rest/);
    assert.match(fs.readFileSync(lines.find((l) => l.endsWith(".md")), "utf8"), new RegExp(`mp4-${capture}\\.mp4`));
    assert.ok(!fs.existsSync(path.join(dir, `mp4-${capture}.uncut.webm`)), "no uncut copy left");
    assert.ok(!fs.existsSync(path.join(dir, `raw-mp4-${capture}`)), "no raw folder left");
  }
});

// SPB-172 / SPB-177: the video lines up with the steps' clock (the subtitles' clock), on either capture: a screen
// change lands in the video where the subtitles say it happened, to within a frame or two.
// Up to three recordings per capture (SPB-232; the tutorial above takes two, SPB-223). With a second full run going and
// this file's lock held, one Playwright recording's flashes landed 0.148 s late on average (0.15, 0.15, 0.13, 0.16)
// against the 0.05 s limit: the recorder's lag drifted under load after it was measured. With more full runs going, two
// recordings in a row missed (0.111 s, then 0.081 s, both late). That is the machine, so a recording whose only miss is
// the mean is made again, under its own name; the last must meet the same limit on its own, and every other check runs
// on it. A cut that isn't corrected at all lands about 0.1 s early every time, and fails all three. The trade: a fault
// that throws the line-up off in only some recordings can pass.
// With three other full runs going, every recording missed (SPB-236): Playwright's recorder slips the picture
// later in steps where the page changes under load (waitForOtherRuns says why), which no lag measured from the page
// can follow. So the test first waits for the other runs' files (in the beforeEach, outside its time limit, up to 45
// minutes), and again, for up to 5 minutes, before each second or third recording of either capture (up to four such
// waits). A wait that runs out records anyway, and the result line says it was recorded under load. The 0.05 s limit
// is unchanged.
async function lineUp(ff, capture, attempt) {
  // with a title card, as a demo has: Playwright's lag is measured at the card, just before the flashes (SPB-211). The
  // flash before the sign-in alone left the cut 0.06 to 0.09 s off with a second full run going: the recorder's lag
  // had drifted by the time the steps began
  testHooks.lastLagAt = null;
  const d = await startDemo({ kind: "demo", folder: "fx", name: `line-up-${capture}${attempt > 1 ? `-${attempt}` : ""}`, title: "Weeks", capture, mp4: false, end: "That's it" });
  // four flashes, so the recorder's 25 frames a second don't decide it: the mean is compared
  const gaps = [];
  const out = await d.run(async () => {
    await d.signIn("Consultant");
    await d.say("The weeks list", { hold: 1000 });
    for (let i = 1; i <= 4; i++) {
      const a = d.clock();
      await d.say(`Now ${i}`, { hold: 100 });
      await d.page.evaluate(() => new Promise((r) => {
        const f = document.createElement("div");
        f.id = "black";
        f.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#000";
        document.documentElement.appendChild(f);
        requestAnimationFrame(() => r());
      }));
      gaps.push(d.clock() - a);
      await d.page.waitForTimeout(500);
      await d.page.evaluate(() => document.getElementById("black").remove());
      await d.page.waitForTimeout(500);
    }
  });
  const cues = readVtt(out);
  const r = spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-i", out.split("\n")[0], "-vf", "fps=50,scale=1:1:flags=area,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1 << 24 });
  const errs = gaps.map((gap, i) => {
    const now = cues.find((c) => c.text === `Now ${i + 1}`);
    const black = [...r.stdout].findIndex((v, k) => k / 50 > now.start - 0.3 && v < 60) / 50;
    return black - (now.start + gap);
  });
  const mean = errs.reduce((x, e) => x + e, 0) / errs.length;
  // how much later the recorder put the picture at the end card than at the title card, by the run's own measure: only said
  const drift = capture === "playwright" && testHooks.lastLag !== null && testHooks.lastEndLag !== null ? testHooks.lastLag - testHooks.lastEndLag : 0;
  return { out, errs, mean, drift, lagAt: testHooks.lastLagAt };
}
// The time limit: opts' 10 minutes, times the up to three tries each capture may take. node's test
// timeout covers the test's own body only, not the beforeEach above that waits for this file's lock (checked on node 26:
// a 3 s beforeEach with a 2 s timeout and a 1 s body passes, a 3 s body fails), so the time a run reports for this test
// can be far longer than the limit when another run held the lock first (review of SPB-232). Plus a wait of up to 5
// minutes for other runs before each retry: two retries for each of the two captures, so four (SPB-236). Each wait
// ends by its limit (waitForOtherRuns gives each listing and pause only the time left).
const RETRY_QUIET_MS = 5 * 60000;
const RETRY_WAITS = 2 * 2;
test(`${LINE_UP}: Playwright's lag corrected, the screencast on the same clock (SPB-172, SPB-177)`, { ...opts, timeout: 3 * opts.timeout + RETRY_WAITS * RETRY_QUIET_MS }, async () => {
  const ff = findFullFfmpeg();
  for (const capture of ["playwright", "screencast"]) {
    let got;
    for (let attempt = 1; ; attempt++) {
      got = { ...await lineUp(ff, capture, attempt), underLoad: lastWait === "load" };
      if (attempt >= 3 || Math.abs(got.mean) < 0.05) break;
      process.stderr.write(`screen-demo-live: ${capture}'s line-up was ${got.mean.toFixed(3)} s off (${got.errs.map((e) => e.toFixed(2)).join(", ")}); recording again, ${attempt + 1} of 3 (SPB-232)\n`);
      lastWait = await waitForOtherRuns(RETRY_QUIET_MS);
    }
    const { out, errs, mean, drift } = got;
    process.stderr.write(`screen-demo-live: ${capture}'s line-up: ${mean.toFixed(3)} s off on average (${errs.map((e) => e.toFixed(2)).join(", ")}), the recorder ${drift.toFixed(3)} s later at the end card than at the title card${got.underLoad ? "; RECORDED UNDER LOAD: other test runs were still going when the wait ran out (SPB-236)" : ""}\n`);
    // Playwright's recorder lags its clock by about 0.1 s: uncorrected, the black lands that much early
    // UNRELIABLE on a busy machine: a recorder that falls behind between the two cards puts the black late by that much, and the cut
    // can't mend it (SPB-240). The drift printed above comes from the same lag the cut uses, so it can't excuse a miss here: a
    // wrong lag would excuse itself. A failure with a drift about as large as the miss: run this test alone (SPB-311)
    assert.ok(Math.abs(mean) < 0.05, `${capture}: the black lands ${mean.toFixed(3)} s off the subtitles' clock on average (${errs.map((e) => e.toFixed(2)).join(", ")}), with a drift of ${drift.toFixed(3)} s${got.underLoad ? "; recorded under load (SPB-236)" : ""}`);
    // the end is all there: the end card's 3 s and the 0.3 s after it (the recorder drops its last moments at close)
    const endCard = readVtt(out).at(-1);
    assert.match(endCard.text, /^That's it/);
    const tail = durationOf(ff, out.split("\n")[0]) - endCard.start;
    assert.ok(tail > 3.15, `${capture}: ${tail.toFixed(2)} s of the end card`);
    assert.ok(!/NOT CUT/.test(out), out);
    if (capture === "playwright") assert.match(String(got.lagAt), /^card/, "the lag was measured at the title card");
  }
});
