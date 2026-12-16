// screen-demo's helpers driven against a stand-in Mendix app (fixtures/screen-demo-app) in the suite's headless
// Chromium (SPB-156..162, SPB-168, SPB-169, SPB-171, SPB-176). Skipped when the suite's Playwright isn't installed.
// The deployed paths are tested by answering a deployed address from the stand-in app (testHooks.routeTo); nothing
// real is signed in to. Run with:
//   node --test plugins/mendix-agentic/test/screen-demo-live.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startFixture, PASSWORD } from "./fixtures/screen-demo-app/server.mjs";
import { loadChromium } from "../skills/screen-demo/scripts/lib/env.mjs";
import { INSPECT_LAUNCH, openVideo, greyFrames } from "../skills/screen-demo/scripts/lib/inspect.mjs";

let playwright = true;
try { loadChromium(null); } catch { playwright = false; }
const opts = { skip: playwright ? false : "the suite's Playwright isn't installed", timeout: 240000 };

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

const time = async (fn) => { const t = Date.now(); let err = null; try { await fn(); } catch (e) { err = e; } return { ms: Date.now() - t, err }; };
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
  const d = await startDemo({ kind: "demo", name: "look", record: false, timeout: 1500 });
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
    const miss = await time(() => d.click("btnNope"));
    assert.match(String(miss.err?.message), /^NOT FOUND: no visible "btnNope" within 1\.5 s/);
    assert.ok(miss.ms < 5000, `${miss.ms} ms`);
    // no box open: ok() returns at once
    const none = await time(() => d.ok());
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

test("run(): steps that run too long are stopped, and the browser still signs out and closes", opts, async () => {
  const before = logouts("consultant.1@example.invalid");
  const d = await startDemo({ name: "slow", record: false, maxSeconds: 2 });
  const r = await time(() => d.run(async () => { await d.signIn("Consultant"); await d.wait(8000); }));
  assert.match(String(r.err?.message), /^STEP FAILED: TOO LONG: the steps ran past 2 s/);
  assert.ok(r.ms < 8000, `${r.ms} ms`);
  assert.equal(logouts("consultant.1@example.invalid") - before, 1, "the sign-out request reached the app");
});

test("TOO LONG: the body stops acting; no click lands while the end card and sign-out run (SPB-168)", opts, async () => {
  const before = logouts("consultant.1@example.invalid");
  const acted = () => app.calls("executeaction").filter((c) => c.name === "Fixture.ACT_LookAgain").length;
  const was = acted();
  let late = null;
  const d = await startDemo({ kind: "demo", folder: "fx", name: "too-long", maxSeconds: 5, mp4: false, end: { title: "The end", seconds: 6 } });
  await assert.rejects(() => d.run(async () => {
    const started = Date.now();
    await d.signIn("Consultant");
    // past the limit, while finish() shows the end card: a script that doesn't know it was stopped carries on
    await sleep(Math.max(0, 7000 - (Date.now() - started)));
    try { await d.click("btnAfter"); } catch (e) { late = e; }
  }), /STEP FAILED: TOO LONG/);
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
    const d = await startDemo({ kind: "demo", folder: "fx", name: "cut-fails", title: "Weeks" });
    const out = await d.run(async () => { await d.signIn("Consultant"); await d.say("The weeks"); });
    assert.match(out, /NOT CUT \(the video still opens on the sign-in\): the cut broke/);
    assert.match(out, /NO MP4: the sign-in could not be cut out \(the cut broke\), so the video still opens on it; no copy to share was made/);
    assert.ok(!out.split("\n").some((l) => l.endsWith(".mp4")), out);
    assert.ok(!fs.existsSync(path.join(artifacts, "demos", "fixture-app", "fx", "cut-fails.mp4")));
  } finally { testHooks.cutRange = real; }
});

test("a recorded tutorial: cut to the steps, title and end cards, subtitles, chapters, step list, contact sheet, checks", opts, async () => {
  const d = await startDemo({ kind: "tutorial", folder: "fx", name: "add-a-week", title: "How to add a week", end: "That's it", mp4: false });
  const out = await d.run(async () => {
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
