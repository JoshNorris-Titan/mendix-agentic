// screen-demo's helpers driven against a stand-in Mendix page (fixtures/screen-demo-app) in the suite's headless
// Chromium (SPB-156..162). Skipped when the suite's Playwright isn't installed. Run with:
//   node --test plugins/mendix-agentic/test/screen-demo-live.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startFixture } from "./fixtures/screen-demo-app/server.mjs";
import { loadChromium } from "../skills/screen-demo/scripts/lib/env.mjs";

let playwright = true;
try { loadChromium(null); } catch { playwright = false; }
const opts = { skip: playwright ? false : "the suite's Playwright isn't installed", timeout: 240000 };

let app, ws, artifacts, startDemo;
const saved = {};
before(async () => {
  if (!playwright) return;
  app = await startFixture();
  ws = fs.mkdtempSync(path.join(os.tmpdir(), "sd-ws-"));
  artifacts = fs.mkdtempSync(path.join(os.tmpdir(), "sd-art-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({
    name: "Fixture App", localAppUrl: app.url, screenDemo: { hide: [".chat-bubble"], mask: { "Renamed Consultant Two": "Sam Rivera" } },
  }));
  for (const k of ["CLAUDE_PROJECT_DIR", "MENDIX_ARTIFACTS_DIR", "MX_TEST_PASSWORD", "MX_APP_URL"]) saved[k] = process.env[k];
  Object.assign(process.env, { CLAUDE_PROJECT_DIR: ws, MENDIX_ARTIFACTS_DIR: artifacts, MX_TEST_PASSWORD: "fixture" });
  delete process.env.MX_APP_URL;
  ({ startDemo } = await import("../skills/screen-demo/scripts/demo-lib.mjs"));
});
after(async () => {
  if (!playwright) return;
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  await app?.close();
  for (const d of [ws, artifacts]) fs.rmSync(d, { recursive: true, force: true });
});

const time = async (fn) => { const t = Date.now(); let err = null; try { await fn(); } catch (e) { err = e; } return { ms: Date.now() - t, err }; };

test("helpers on a Mendix-like page: visible matches, fast failure, server waits, commits, exact picks, OK boxes", opts, async () => {
  const d = await startDemo({ name: "look", record: false, timeout: 1500 });
  const out = await d.run(async () => {
    await d.signIn("Consultant");
    const seen = await d.probe(path.join(ws, "probe.png"));
    assert.ok(seen.widgets.includes("btnNew") && seen.widgets.includes("cbProject"), seen.widgets.join(","));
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
    assert.equal((await d.probe()).text.match(/Sam Rivera/g).length, 2);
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
    // type commits the value (Tab)
    await d.type("txtNote", "abc");
    assert.equal(await d.page.locator("#state").innerText(), "committed:abc", "type committed");
    // an exact pick takes "Alpha", not "Alpha Project"
    await d.pick("cbProject", "Alpha", { inModal: false, exact: true });
    assert.equal(await d.page.locator("#picked").innerText(), "picked:Alpha", "exact pick");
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

test("run(): steps that run too long are stopped, and the browser still signs out and closes", opts, async () => {
  const d = await startDemo({ name: "slow", record: false, maxSeconds: 2 });
  const r = await time(() => d.run(async () => { await d.signIn("Consultant"); await d.wait(8000); }));
  assert.match(String(r.err?.message), /^STEP FAILED: TOO LONG: the steps ran past 2 s/);
  assert.ok(r.ms < 8000, `${r.ms} ms`);
});

test("run(): a failed step is reported with the partial video, finish() twice is safe, setup runs off camera", opts, async () => {
  let setupSawPage = false;
  const d = await startDemo({ ticket: "fx-1", name: "fails", timeout: 1500, setup: async (s) => { await s.signIn("Admin"); setupSawPage = (await s.probe()).widgets.includes("btnNew"); } });
  await assert.rejects(() => d.run(async () => { await d.signIn("Consultant", "Signed in"); throw new Error("boom"); }), (e) => /^STEP FAILED: boom\nPartial video: .*fails\.webm/.test(e.message));
  assert.equal(setupSawPage, true);
  assert.equal(await d.finish(), await d.finish());
  assert.ok(!fs.existsSync(path.join(artifacts, "recordings", "fixture-app", "fx-1", "fails-setup.webm")), "setup records nothing");
});

test("Ctrl-C: the run finishes (signs out, saves what was recorded), then exits 130", opts, async () => {
  const { spawn } = await import("node:child_process");
  const { pathToFileURL } = await import("node:url");
  const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  const script = path.join(ws, "ctrl-c.mjs");
  fs.writeFileSync(script, `
    const { startDemo } = await import(${JSON.stringify(pathToFileURL(path.join(here, "..", "skills", "screen-demo", "scripts", "demo-lib.mjs")).href)});
    const d = await startDemo({ ticket: "fx-3", name: "interrupted" });
    await d.run(async () => {
      await d.signIn("Consultant", "Signed in");
      await d.say("Recording");
      setTimeout(() => process.emit("SIGINT"), 50);   // what Ctrl-C delivers
      await d.wait(60000);
    });`);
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
});

test("keeping the sign-in: the video starts on the sign-in page, not the blank page before it", opts, async () => {
  const d = await startDemo({ ticket: "fx-2", name: "keep-sign-in", cutSignIn: false });
  const out = await d.run(async () => { await d.signIn("Consultant", "Signed in"); await d.say("The weeks list"); });
  assert.ok(!out.includes("CHECK FAILED"), out);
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
  assert.match(out, /ON SCREEN \(test data or addresses; mask or hide them\): .*E2E TT729/);
  const vtt = fs.readFileSync(path.join(dir, "add-a-week.vtt"), "utf8");
  assert.match(vtt, /^WEBVTT\n\n1\n00:00:00\.000 --> /);
  assert.match(vtt, /Press New to start a week/);
  assert.match(fs.readFileSync(path.join(dir, "add-a-week.md"), "utf8"), /^# How to add a week\n/);
  assert.match(fs.readFileSync(path.join(dir, "add-a-week.chapters.vtt"), "utf8"), /Step 2: Type a name and save it/);
});
