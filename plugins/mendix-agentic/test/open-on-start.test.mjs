// SPB-250: a new session opens the app in Studio Pro when it isn't answering (hooks/open-on-start.mjs).
// Nothing here opens Studio Pro: the launch itself is open-studio-pro's, tested in open-studio-pro.test.mjs.
// Run with: node --test plugins/mendix-agentic/test/open-on-start.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = path.join(ROOT, "hooks", "open-on-start.mjs");
const load = () => import(pathToFileURL(HOOK).href);

function workspace(project) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-oos-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  if (project) fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(project));
  return { ws, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}
const run = (ws, source, ...args) => spawnSync(process.execPath, [HOOK, ...args], { input: JSON.stringify({ source }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: ws }, timeout: 60000 });

test("the hook is registered for new sessions only, with its wake-up in the background", () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks.SessionStart;
  const entry = hooks.find((h) => h.hooks.some((x) => x.command.includes("open-on-start.mjs")));
  assert.equal(entry.matcher, "startup");
  const [open, waker] = entry.hooks;
  assert.ok(!open.async, "the open runs before the first turn, so its message is in the session's context");
  assert.match(waker.command, /--wake$/);
  assert.equal(waker.async, true);
  assert.equal(waker.asyncRewake, true);
  assert.ok(waker.timeout >= 95, "the wake-up outlives its 90 s wait for the hook");
  assert.ok(open.timeout * 1000 >= 20000 + 60000, "the open outlives its ping and its dry run");
});

test("who is skipped: no suite workspace, the switch off, no port", async () => {
  const { skipReason } = await load();
  assert.match(skipReason(null), /not a suite workspace/);
  assert.match(skipReason({ mcpPort: 7796, launch: { onSessionStart: false } }), /false/);
  assert.match(skipReason({ launch: { onSessionStart: true } }), /no mcpPort/);
  assert.equal(skipReason({ mcpPort: 7796, launch: { onSessionStart: true } }), null);
});

test("the switch is a known setting, on by default", async () => {
  const { readSettings } = await import(pathToFileURL(path.join(ROOT, "lib", "settings.mjs")).href);
  const w = workspace({ name: "Demo", studioProVersion: "11.12.6", mcpPort: 7796, checkout: "." });
  try {
    assert.equal(readSettings(w.ws).launch.onSessionStart, true);
    fs.writeFileSync(path.join(w.ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", studioProVersion: "11.12.6", mcpPort: 7796, checkout: ".", launch: { onSessionStart: false } }));
    assert.equal(readSettings(w.ws).launch.onSessionStart, false);
  } finally { w.done(); }
});

test("refusals are read from the dry run's REFUSE lines", async () => {
  const { refusals } = await load();
  const out = "== Demo\n  free RAM:   1.0 GB\n  REFUSE  only 1.0 GB of memory is free\r\n  REFUSE  port 7796 is taken\nWhatIf: would not launch (2 reason(s) above).";
  assert.deepEqual(refusals(out), ["only 1.0 GB of memory is free", "port 7796 is taken"]);
  assert.deepEqual(refusals("WhatIf: would start x"), []);
});

test("a launch lock: a running launch while its process runs, a wanted one for a few minutes, nothing past the limit", async () => {
  const { liveLock, LOCK_MS, WANT_MS } = await load();
  const w = workspace();
  try {
    const f = path.join(w.ws, "lock");
    assert.equal(liveLock(f), null, "no file");
    fs.writeFileSync(f, JSON.stringify({ state: "launching", pid: 42, at: 1000 }));
    assert.equal(liveLock(f, 2000, () => true).pid, 42);
    assert.equal(liveLock(f, 2000, () => false), null, "launcher gone");
    assert.equal(liveLock(f, 1000 + LOCK_MS + 1, () => true), null, "past the limit");
    fs.writeFileSync(f, JSON.stringify({ state: "wanted", pid: 0, at: 1000 }));
    assert.equal(liveLock(f, 1000 + WANT_MS - 1, () => false).state, "wanted", "waiting for the session to start it");
    assert.equal(liveLock(f, 1000 + WANT_MS + 1, () => false), null, "the session never started it");
  } finally { w.done(); }
});

test("only one session takes the lock; a dead one is replaced; the session's launch takes over its wanted lock", async () => {
  const { takeLock } = await load();
  const w = workspace();
  try {
    const f = path.join(w.ws, "lock");
    const read = () => JSON.parse(fs.readFileSync(f, "utf8"));
    assert.equal(takeLock(f, { state: "wanted", pid: process.pid, session: "s1" }), true);
    assert.equal(read().session, "s1");
    assert.equal(takeLock(f, { state: "wanted", pid: process.pid, session: "s2" }), false, "held by a live process (this one)");
    fs.writeFileSync(f, JSON.stringify({ state: "launching", pid: 42, at: 1000 }));
    assert.equal(takeLock(f, { state: "wanted", session: "s3" }, { alive: () => false }), true, "the old launcher is gone");
    assert.equal(read().session, "s3");
    fs.writeFileSync(f, JSON.stringify({ state: "wanted", pid: 0, at: Date.now() }));
    assert.equal(takeLock(f, { state: "launching", pid: 7 }), false, "someone else's wanted lock");
    assert.equal(takeLock(f, { state: "launching", pid: 7 }, { owns: (l) => l.state === "wanted" }), true, "the launch takes it over");
    assert.equal(read().state, "launching");
  } finally { w.done(); }
});

// A stand-in Studio Pro: answers initialize, tools/list and list_modules, with or without an app open.
async function fakeStudioPro(appOpen) {
  const server = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
      const m = JSON.parse(b || "{}");
      if (m.id === undefined) { res.writeHead(202).end(); return; }
      const result = m.method === "tools/list" ? { tools: [{ name: "list_modules" }] }
        : m.method === "tools/call" ? { content: [{ type: "text", text: appOpen ? "MyFirstModule" : "NO_PROJECT_OPEN" }] }
        : { serverInfo: { name: "fake", version: "1" } };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return server;
}

test("the app counts as answering only when it is open, not when the server merely answers", async () => {
  const { appAnswers } = await load();
  const open = await fakeStudioPro(true);
  const loading = await fakeStudioPro(false);
  const port = open.address().port;
  try {
    assert.equal(await appAnswers(port), true);
    assert.equal(await appAnswers(loading.address().port), false, "NO_PROJECT_OPEN");
  } finally { open.close(); loading.close(); }
  assert.equal(await appAnswers(port, 10000), false, "closed");
});

test("the hook says nothing and starts nothing outside a suite workspace, on resume, or with the switch off", () => {
  const plain = workspace();
  const off = workspace({ name: "Demo", studioProVersion: "11.12.6", mcpPort: 7796, checkout: ".", launch: { onSessionStart: false } });
  const on = workspace({ name: "Demo", studioProVersion: "11.12.6", mcpPort: 7796, checkout: "." });
  try {
    for (const [ws, source] of [[plain.ws, "startup"], [off.ws, "startup"], [on.ws, "resume"], [on.ws, "compact"]]) {
      const r = run(ws, source);
      assert.equal(r.status, 0);
      assert.equal(r.stdout, "", `${source} in ${ws}`);
      assert.ok(!fs.existsSync(path.join(ws, ".claude", "state", "open-on-start.lock")));
    }
    assert.equal(run(off.ws, "startup", "--wake").status, 0, "the wake-up stays quiet too");
  } finally { plain.done(); off.done(); on.done(); }
});

test("a workspace the launcher refuses is told why, and nothing is started", () => {
  // no .mpr in the checkout: the dry run refuses before any machine check
  const w = workspace({ name: "Demo", studioProVersion: "11.12.6", mcpPort: 7, checkout: "." });
  try {
    const r = run(w.ws, "startup");
    assert.equal(r.status, 0);
    assert.match(r.stdout, /Demo isn't open and answering in Studio Pro, and it was not opened automatically/);
    assert.match(r.stdout, /carry on without the app/);
    assert.ok(!fs.existsSync(path.join(w.ws, ".claude", "state", "open-on-start.lock")), "no launch started");
  } finally { w.done(); }
});

test("a launch asked for wakes its own session only", () => {
  const w = workspace({ name: "Demo", studioProVersion: "11.12.6", mcpPort: 7, checkout: "." });
  try {
    fs.mkdirSync(path.join(w.ws, ".claude", "state"));
    const lock = path.join(w.ws, ".claude", "state", "open-on-start.lock");
    const wake = (session) => spawnSync(process.execPath, [HOOK, "--wake"], { input: JSON.stringify({ source: "startup", session_id: session }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: w.ws }, timeout: 60000 });
    fs.writeFileSync(lock, JSON.stringify({ state: "wanted", pid: 0, session: "mine", at: Date.now() }));
    const r = wake("mine");
    assert.equal(r.status, 2);
    assert.match(r.stderr, /open Studio Pro/);
    fs.writeFileSync(lock, JSON.stringify({ state: "launching", pid: process.pid, session: null, at: Date.now() }));
    assert.equal(wake("mine").status, 0, "a launch already running: nothing to wake for");
  } finally { w.done(); }
});

test("a second launch is refused while one runs", () => {
  const w = workspace({ name: "Demo", studioProVersion: "11.12.6", mcpPort: 7, checkout: "." });
  try {
    fs.mkdirSync(path.join(w.ws, ".claude", "state"));
    fs.writeFileSync(path.join(w.ws, ".claude", "state", "open-on-start.lock"), JSON.stringify({ state: "launching", pid: process.pid, at: Date.now() }));
    const r = spawnSync(process.execPath, [HOOK, "--launch", "--workspace", w.ws], { encoding: "utf8", timeout: 60000 });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /already running/);
  } finally { w.done(); }
});

test("the messages name the app, the port, the command and /mcp", async () => {
  const { say, launchCommand } = await load();
  const cmd = launchCommand("C:/ws");
  assert.match(cmd, /open-on-start\.mjs" --launch --workspace "C:\/ws"$/);
  assert.match(say.launch("Demo", 7796, "11.12.6", cmd), /Demo.*run_in_background.*--launch.*11\.12\.6.*7796.*Open\..*\/mcp/s);
  assert.match(say.refused("Demo", ["a", "b"]), /- a\n- b/);
  assert.match(say.already("Demo"), /Another session/);
});
