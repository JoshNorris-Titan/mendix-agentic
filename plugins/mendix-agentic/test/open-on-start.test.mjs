// SPB-250: a new session opens the app in Studio Pro when it isn't answering (hooks/open-on-start.mjs).
// Nothing here opens Studio Pro: the real launcher is open-studio-pro's (open-studio-pro.test.mjs); the success path
// runs a stand-in launcher through OPEN_ON_START_LAUNCHER.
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
const PROJECT = { name: "Demo", studioProVersion: "11.12.6", mcpPort: 7, checkout: "." };

function workspace(project) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-oos-"));
  fs.mkdirSync(path.join(ws, ".claude", "state"), { recursive: true });
  fs.mkdirSync(path.join(ws, "locks"));
  if (project) fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(project));
  return { ws, lock: path.join(ws, "locks", "open-on-start-11.12.6.lock"), done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}
const clean = () => { const e = { ...process.env }; delete e.MENDIX_AUTONOMOUS_RUN; delete e.OPEN_ON_START_LAUNCHER; return e; };
// each test workspace keeps its version locks in its own folder, and a wake-up waits 5 s, not 90
const testEnv = (ws) => ({ ...clean(), OPEN_ON_START_LOCK_DIR: path.join(ws, "locks"), OPEN_ON_START_WAKE_WAIT_S: "5" });
const run = (ws, event, args = [], env = {}) => spawnSync(process.execPath, [HOOK, ...args], { input: JSON.stringify(event), encoding: "utf8", env: { ...testEnv(ws), CLAUDE_PROJECT_DIR: ws, ...env }, timeout: 120000 });

// A stand-in launcher: the dry run passes, the launch prints the real one's last line.
function fakeLauncher(dir) {
  const f = path.join(dir, "fake-launcher.ps1");
  fs.writeFileSync(f, "param([string]$Workspace, [switch]$WhatIf)\nif ($WhatIf) { 'WhatIf: would start studiopro'; exit 0 }\n'lock: Demo is held by studiopro pid 1'\n'Open. A session started before this has no Studio Pro connection yet.'\n");
  return f;
}

test("the hook is registered for new sessions only, with its wake-up in the background", async () => {
  const { WAKE_WAIT_S } = await load();
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks.SessionStart;
  const entry = hooks.find((h) => h.hooks.some((x) => x.command.includes("open-on-start.mjs")));
  assert.equal(entry.matcher, "startup");
  const [open, waker] = entry.hooks;
  assert.ok(!open.async, "the open runs before the first turn, so its message is in the session's context");
  assert.match(waker.command, /--wake$/);
  assert.equal(waker.async, true);
  assert.equal(waker.asyncRewake, true);
  assert.equal(WAKE_WAIT_S, 90);
  assert.ok(waker.timeout >= WAKE_WAIT_S + 5, "the wake-up outlives its wait for the hook's note");
  assert.ok(open.timeout * 1000 >= 20000 + 60000, "the open outlives its ping and its dry run");
});

test("who is skipped: no suite workspace, a hands-off run, the switch off, no port", async () => {
  const { skipReason } = await load();
  const on = { mcpPort: 7796, launch: { onSessionStart: true } };
  assert.match(skipReason(null, {}), /not a suite workspace/);
  assert.match(skipReason(on, { MENDIX_AUTONOMOUS_RUN: "1" }), /hands-off/);
  assert.match(skipReason({ mcpPort: 7796, launch: { onSessionStart: false } }, {}), /false/);
  assert.match(skipReason({ launch: { onSessionStart: true } }, {}), /no mcpPort/);
  assert.equal(skipReason(on, {}), null);
});

test("the switch is a known setting, on by default", async () => {
  const { readSettings } = await import(pathToFileURL(path.join(ROOT, "lib", "settings.mjs")).href);
  const w = workspace(PROJECT);
  try {
    assert.equal(readSettings(w.ws).launch.onSessionStart, true);
    fs.writeFileSync(path.join(w.ws, ".claude", "mendix-project.json"), JSON.stringify({ ...PROJECT, launch: { onSessionStart: false } }));
    assert.equal(readSettings(w.ws).launch.onSessionStart, false);
  } finally { w.done(); }
});

test("refusals are read from the dry run's REFUSE lines", async () => {
  const { refusals } = await load();
  const out = "== Demo\n  free RAM:   1.0 GB\n  REFUSE  only 1.0 GB of memory is free\r\n  REFUSE  port 7796 is taken\nWhatIf: would not launch (2 reason(s) above).";
  assert.deepEqual(refusals(out), ["only 1.0 GB of memory is free", "port 7796 is taken"]);
  assert.deepEqual(refusals("WhatIf: would start x"), []);
});

test("a launch lock is live while its launcher runs, and never past the limit", async () => {
  const { liveLock, LOCK_MS } = await load();
  const w = workspace();
  try {
    assert.equal(liveLock(w.lock), null, "no file");
    fs.writeFileSync(w.lock, JSON.stringify({ pid: 42, at: 1000 }));
    assert.equal(liveLock(w.lock, 2000, () => true).pid, 42);
    assert.equal(liveLock(w.lock, 2000, () => false), null, "launcher gone");
    assert.equal(liveLock(w.lock, 1000 + LOCK_MS + 1, () => true), null, "past the limit");
  } finally { w.done(); }
});

test("the lock: one holder; a dead one is cleared; two callers clearing the same dead lock leave one winner", async () => {
  const { takeLock, dropLock } = await load();
  const w = workspace();
  try {
    const t1 = await takeLock(w.lock, process.pid, { settle: 0 });
    assert.ok(t1);
    assert.equal(await takeLock(w.lock, process.pid, { settle: 0 }), false, "held by a live launcher (this process)");
    dropLock(w.lock, "someone-else");
    assert.ok(fs.existsSync(w.lock), "only its own token drops it");
    dropLock(w.lock, t1);
    assert.ok(!fs.existsSync(w.lock));
    // two real processes at once, over a lock whose launcher is gone (pid 0 is never alive)
    const taker = path.join(w.ws, "taker.mjs");
    fs.writeFileSync(taker, `import { takeLock } from ${JSON.stringify(pathToFileURL(HOOK).href)};\nconst t = await takeLock(process.argv[2], process.pid, { settle: 300 });\nconsole.log(t ? "won" : "lost");\nawait new Promise((r) => setTimeout(r, 1500));\n`);
    const { spawn } = await import("node:child_process");
    const once = () => new Promise((resolve) => { const c = spawn(process.execPath, [taker, w.lock]); let o = ""; c.stdout.on("data", (d) => (o += d)); c.on("close", () => resolve(o.trim())); });
    for (let round = 0; round < 5; round++) {
      fs.writeFileSync(w.lock, JSON.stringify({ pid: 0, at: Date.now(), token: "dead" }));
      const results = await Promise.all([once(), once()]);
      assert.equal(results.filter((x) => x === "won").length, 1, `round ${round}: exactly one takes it (${results})`);
      fs.rmSync(w.lock, { force: true });
    }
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

test("the hook says nothing and starts nothing outside a suite workspace, on resume, in a hands-off run, or with the switch off", () => {
  const plain = workspace();
  const off = workspace({ ...PROJECT, launch: { onSessionStart: false } });
  const on = workspace(PROJECT);
  try {
    const cases = [[plain.ws, "startup", {}], [off.ws, "startup", {}], [on.ws, "resume", {}], [on.ws, "compact", {}], [on.ws, "startup", { MENDIX_AUTONOMOUS_RUN: "1" }]];
    for (const [ws, source, env] of cases) {
      const r = run(ws, { source, session_id: "s" }, [], env);
      assert.equal(r.status, 0);
      assert.equal(r.stdout, "", `${source} in ${ws}`);
      assert.ok(!fs.existsSync(path.join(ws, "locks", "open-on-start-11.12.6.lock")));
    }
    assert.equal(run(off.ws, { source: "startup", session_id: "s" }, ["--wake"]).status, 0, "the wake-up stays quiet too");
  } finally { plain.done(); off.done(); on.done(); }
});

test("a workspace the launcher refuses is told why; nothing is started and the wake-up stays quiet", () => {
  // no .mpr in the checkout: the real dry run refuses before any machine check
  const w = workspace(PROJECT);
  try {
    const r = run(w.ws, { source: "startup", session_id: "s1" });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /Demo isn't answering in Studio Pro, and it was not opened automatically/);
    assert.match(r.stdout, /carry on without the app/);
    assert.ok(!fs.existsSync(w.lock), "no launch started");
    assert.equal(run(w.ws, { source: "startup", session_id: "s1" }, ["--wake"]).status, 0);
  } finally { w.done(); }
});

test("checks pass: the session is told to launch, woken with the command, and the launch runs once", () => {
  const w = workspace(PROJECT);
  try {
    const env = { OPEN_ON_START_LAUNCHER: fakeLauncher(w.ws) };
    const r = run(w.ws, { source: "startup", session_id: "s1" }, [], env);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /launch checks passed.*run_in_background.*--launch --workspace/s);
    const other = run(w.ws, { source: "startup", session_id: "s2" }, ["--wake"], env);
    assert.equal(other.status, 0, "another session's wake-up doesn't fire on this session's note (it times out quietly)");
    const woke = run(w.ws, { source: "startup", session_id: "s1" }, ["--wake"], env);
    assert.equal(woke.status, 2);
    assert.match(woke.stderr, /open Studio Pro.*--launch --workspace/s);
    assert.equal(run(w.ws, { source: "startup", session_id: "s1" }, ["--wake"], env).status, 0, "the note is used once");

    const l = spawnSync(process.execPath, [HOOK, "--launch", "--workspace", w.ws], { encoding: "utf8", env: { ...testEnv(w.ws), ...env }, timeout: 60000 });
    assert.equal(l.status, 0);
    assert.match(l.stdout, /^Open\./m);
    assert.match(fs.readFileSync(path.join(w.ws, ".claude", "state", "open-on-start.log"), "utf8"), /^Open\./m);
    assert.ok(!fs.existsSync(w.lock), "the lock is dropped when the launch ends");
  } finally { w.done(); }
});

test("while a launch runs: a new session is told it is opening, and a second launch is refused", () => {
  const w = workspace(PROJECT);
  try {
    fs.writeFileSync(w.lock, JSON.stringify({ pid: process.pid, at: Date.now(), token: "x" }));
    const r = run(w.ws, { source: "startup", session_id: "s3" });
    assert.match(r.stdout, /Another session is already opening Demo/);
    const l = spawnSync(process.execPath, [HOOK, "--launch", "--workspace", w.ws], { encoding: "utf8", env: testEnv(w.ws), timeout: 60000 });
    assert.equal(l.status, 1);
    assert.match(l.stdout, /already running/);
    assert.match(l.stdout, /same version/);
    assert.ok(fs.existsSync(w.lock), "the running launch's lock is left alone");
  } finally { w.done(); }
});

test("the lock is per Studio Pro version: two workspaces on one version share it, another version doesn't", async () => {
  const { lockPath } = await load();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-oos-locks-"));
  const before = process.env.OPEN_ON_START_LOCK_DIR;
  process.env.OPEN_ON_START_LOCK_DIR = dir;
  try {
    assert.equal(lockPath("11.12.6"), lockPath("11.12.6"));
    assert.notEqual(lockPath("11.12.6"), lockPath("11.12.2"));
    assert.equal(path.dirname(lockPath("11.12.6")), dir);
  } finally {
    if (before === undefined) delete process.env.OPEN_ON_START_LOCK_DIR; else process.env.OPEN_ON_START_LOCK_DIR = before;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the launch command the session is told to run passes every shell guard, in Bash and PowerShell", async () => {
  const { launchCommand } = await load();
  const w = workspace(PROJECT);
  try {
    for (const tool_name of ["Bash", "PowerShell"]) {
      const event = { hook_event_name: "PreToolUse", tool_name, cwd: w.ws, tool_input: { command: launchCommand(w.ws) } };
      for (const guard of ["guard-git.mjs", "guard-exec.mjs", "guard-vc.mjs", "builder-scope.mjs"]) {
        const r = spawnSync(process.execPath, [path.join(ROOT, "hooks", guard)], { input: JSON.stringify(event), encoding: "utf8", env: { ...clean(), CLAUDE_PROJECT_DIR: w.ws }, timeout: 60000 });
        assert.doesNotMatch(r.stdout, /"deny"|"ask"/, `${tool_name} ${guard}: ${r.stdout}`);
        assert.equal(r.status, 0, `${tool_name} ${guard}: ${r.stderr}`);
      }
    }
  } finally { w.done(); }
});

test("the messages name the app, the port, the command and /mcp", async () => {
  const { say, launchCommand } = await load();
  const cmd = launchCommand("C:/ws");
  assert.match(cmd, /open-on-start\.mjs" --launch --workspace "C:\/ws"$/);
  assert.match(say.launch("Demo", 7796, "11.12.6", cmd), /Demo.*run_in_background.*--launch.*11\.12\.6.*7796.*Open\..*\/mcp/s);
  assert.match(say.wake(cmd), /--launch/);
  assert.match(say.refused("Demo", ["a", "b"]), /- a\n- b/);
  assert.match(say.already("Demo"), /Another session/);
});
