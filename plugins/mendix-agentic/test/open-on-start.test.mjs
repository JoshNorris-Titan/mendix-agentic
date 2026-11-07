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

test("the hook is registered for new sessions only, with its waiter in the background", () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks.SessionStart;
  const entry = hooks.find((h) => h.hooks.some((x) => x.command.includes("open-on-start.mjs")));
  assert.equal(entry.matcher, "startup");
  const [open, waiter] = entry.hooks;
  assert.ok(!open.async, "the open runs before the first turn, so its message is in the session's context");
  assert.match(waiter.command, /--wait$/);
  assert.equal(waiter.async, true);
  assert.equal(waiter.asyncRewake, true);
  assert.ok(waiter.timeout >= 560, "the waiter outlives its 9-minute wait");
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

test("a launch lock counts only while fresh and its launcher runs", async () => {
  const { liveLock, LOCK_MS } = await load();
  const w = workspace();
  try {
    const f = path.join(w.ws, "lock");
    assert.equal(liveLock(f), null, "no file");
    fs.writeFileSync(f, JSON.stringify({ pid: 42, at: 1000 }));
    assert.deepEqual(liveLock(f, 2000, () => true), { pid: 42, at: 1000 });
    assert.equal(liveLock(f, 2000, () => false), null, "launcher gone");
    assert.equal(liveLock(f, 1000 + LOCK_MS + 1, () => true), null, "stale");
  } finally { w.done(); }
});

test("an answering port is seen; a closed one is not", async () => {
  const { answers } = await load();
  const server = http.createServer((req, res) => { res.writeHead(200, { "content-type": "application/json" }); res.end("{}"); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  try {
    assert.equal(await answers(port), true);
  } finally { server.close(); }
  assert.equal(await answers(port, 1000), false);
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
    assert.equal(run(off.ws, "startup", "--wait").status, 0, "the waiter stays quiet too");
  } finally { plain.done(); off.done(); on.done(); }
});

test("a workspace the launcher refuses is told why, and nothing is started", () => {
  // no .mpr in the checkout: the dry run refuses before any machine check
  const w = workspace({ name: "Demo", studioProVersion: "11.12.6", mcpPort: 7, checkout: "." });
  try {
    const r = run(w.ws, "startup");
    assert.equal(r.status, 0);
    assert.match(r.stdout, /Studio Pro isn't open on Demo/);
    assert.match(r.stdout, /carry on without the app/);
    assert.ok(!fs.existsSync(path.join(w.ws, ".claude", "state", "open-on-start.lock")), "no launch started");
  } finally { w.done(); }
});

test("the messages name the app, the port and /mcp", async () => {
  const { say } = await load();
  assert.match(say.opening("Demo", 7796, "11.12.6", "x.log"), /Demo.*11\.12\.6.*7796.*x\.log.*\/mcp/s);
  assert.match(say.refused("Demo", ["a", "b"]), /- a\n- b/);
  assert.match(say.already("Demo", "x.log"), /Another session/);
});
