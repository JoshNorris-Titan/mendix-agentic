// a session opens the app in Studio Pro when its work needs it, not at session start (hooks/open-on-start.mjs, SPB-107).
// Nothing here opens Studio Pro: the real launcher is open-studio-pro's (open-studio-pro.test.mjs); the success path
// runs a stand-in launcher through OPEN_ON_START_LAUNCHER.
// Run with: node --test plugins/mendix-agentic/test/open-on-start.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = path.join(ROOT, "hooks", "open-on-start.mjs");
const load = () => import(pathToFileURL(HOOK).href);
// 11.12.99: a version with no row, so not side by side (launch.mjs SIDE_BY_SIDE_VERSIONS), and its session-start lock is one per version
const PROJECT = { name: "Demo", studioProVersion: "11.12.99", mcpPort: 7, checkout: "." };

function workspace(project) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-oos-"));
  fs.mkdirSync(path.join(ws, ".claude", "state"), { recursive: true });
  fs.mkdirSync(path.join(ws, "locks"));
  if (project) fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(project));
  return { ws, lock: path.join(ws, "locks", "open-on-start-11.12.99.lock"), done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}
const clean = () => { const e = { ...process.env }; delete e.MENDIX_AUTONOMOUS_RUN; delete e.OPEN_ON_START_LAUNCHER; delete e.OPEN_ON_START_INPUT_LOCK_NAME; return e; };
// each test workspace keeps its version locks in its own folder, and a launch takes a
// test mutex of its own in place of the machine-wide input lock Global\agentic-input
const testMutex = () => `Global\\agentic-input-test-${crypto.randomUUID().replace(/-/g, "")}`;
const testEnv = (ws) => ({ ...clean(), OPEN_ON_START_LOCK_DIR: path.join(ws, "locks"), OPEN_ON_START_INPUT_LOCK_NAME: testMutex(), NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || "child-v8" });
const run = (ws, event, args = [], env = {}) => spawnSync(process.execPath, [HOOK, ...args], { input: JSON.stringify(event), encoding: "utf8", env: { ...testEnv(ws), CLAUDE_PROJECT_DIR: ws, ...env }, timeout: 120000 });

// A stand-in launcher: the launch prints the real one's last line.
function fakeLauncher(dir) {
  const f = path.join(dir, "fake-launcher.ps1");
  fs.writeFileSync(f, "param([string]$Workspace)\n'lock: Demo is held by studiopro pid 1'\n'Open. A session started before this connects when it searches for the mendix tools.'\n");
  return f;
}

test("the hook is registered on every session start and on ToolSearch, and starts nothing in the background", () => {
  const all = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks;
  const mine = (list) => list.filter((h) => h.hooks.some((x) => x.command.includes("open-on-start.mjs")));
  const [start] = mine(all.SessionStart);
  assert.equal(mine(all.SessionStart).length, 1);
  assert.equal(start.matcher, "startup|resume|clear|compact");
  assert.equal(start.hooks.length, 1, "no wake-up twin");
  assert.ok(!start.hooks[0].async && !start.hooks[0].asyncRewake, "nothing wakes the session to launch");
  assert.doesNotMatch(start.hooks[0].command, /--/);
  assert.ok(start.hooks[0].timeout * 1000 >= 20000 + 5000, "the check outlives its ping");
  const [need] = mine(all.PostToolUse);
  assert.equal(need.matcher, "^ToolSearch$");
  assert.match(need.hooks[0].command, /open-on-start\.mjs\" --need$/);
  assert.ok(need.hooks[0].timeout * 1000 >= 20000 + 5000);
  assert.ok(!JSON.stringify(all).includes("--wake"));
});

test("who is skipped: no suite workspace, a hands-off run, no port; the retired switch is ignored", async () => {
  const { skipReason } = await load();
  const on = { mcpPort: 7796 };
  assert.match(skipReason(null, {}), /not a suite workspace/);
  assert.match(skipReason(on, { MENDIX_AUTONOMOUS_RUN: "1" }), /hands-off/);
  assert.equal(skipReason({ mcpPort: 7796, launch: { onSessionStart: false } }, {}), null);
  assert.match(skipReason({}, {}), /no mcpPort/);
  assert.equal(skipReason(on, {}), null);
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

test("the hook says nothing and starts nothing outside a suite workspace or in a hands-off run", () => {
  const plain = workspace();
  const on = workspace(PROJECT);
  try {
    for (const [ws, env] of [[plain.ws, {}], [on.ws, { MENDIX_AUTONOMOUS_RUN: "1" }]]) {
      for (const source of ["startup", "resume"]) {
        const r = run(ws, { source, session_id: "s" }, [], env);
        assert.equal(r.status, 0);
        assert.equal(r.stdout, "", `${source} in ${ws}`);
      }
      const n = run(ws, { tool_name: "ToolSearch", tool_input: { query: "mendix" }, tool_response: { matches: [] } }, ["--need"], env);
      assert.equal(n.status, 0);
      assert.equal(n.stdout, "", `--need in ${ws}`);
      assert.ok(!fs.existsSync(path.join(ws, "locks", "open-on-start-11.12.99.lock")));
    }
  } finally { plain.done(); on.done(); }
});

test("the app closed at session start: the session is told so, with the launch command for later; nothing is started", () => {
  const w = workspace(PROJECT);
  try {
    for (const source of ["startup", "resume", "clear", "compact"]) {
      const r = run(w.ws, { source, session_id: "s1" });
      assert.equal(r.status, 0);
      assert.match(r.stdout, /Demo isn't answering in Studio Pro\. One of two things is true:\n\* If Studio Pro is in fact open with it \(still loading, or busy\), don't launch: Wait until the app answers/, source);
      assert.match(r.stdout, /\n\* Otherwise it is closed\. Don't open it yet: open it only once this session's work needs the app/, source);
      assert.match(r.stdout, /a summary that needs the model read, or an approved plan that changes it/);
      assert.match(r.stdout, /run_in_background.*--launch --workspace/s);
      assert.ok(!fs.existsSync(w.lock), `${source}: no launch started`);
      assert.deepEqual(fs.readdirSync(path.join(w.ws, ".claude", "state")), [], `${source}: no note left for a wake-up`);
    }
  } finally { w.done(); }
});

test("the app open at session start or after a search: nothing is said", async () => {
  const srv = await fakeStudioPro(true);
  const w = workspace({ ...PROJECT, mcpPort: srv.address().port });
  try {
    const go = (event, args) => new Promise((resolve) => {
      const c = spawn(process.execPath, [HOOK, ...args], { env: { ...testEnv(w.ws), CLAUDE_PROJECT_DIR: w.ws } });
      let o = ""; c.stdout.on("data", (d) => (o += d)); c.on("close", (code) => resolve({ code, o })); c.stdin.end(JSON.stringify(event));
    });
    assert.deepEqual(await go({ source: "startup" }, []), { code: 0, o: "" });
    assert.deepEqual(await go({ tool_name: "ToolSearch", tool_input: { query: "mendix" }, tool_response: { matches: [] } }, ["--need"]), { code: 0, o: "" });
  } finally { srv.close(); w.done(); }
});

test("the safety net: which ToolSearch calls count as looking for the mendix tools and finding none", async () => {
  const { searchedInVain } = await load();
  const ev = (query, matches, tool_name = "ToolSearch") => ({ tool_name, tool_input: { query }, tool_response: { matches, query } });
  assert.equal(searchedInVain(ev("mendix", [])), true);
  assert.equal(searchedInVain(ev("select:mcp__mendix__list_modules", [])), true);
  assert.equal(searchedInVain(ev("+Mendix list modules", [])), true);
  assert.equal(searchedInVain(ev("mendix", ["mcp__mendix__list_modules"])), false, "the tools came back");
  assert.equal(searchedInVain(ev("mendix", [{ name: "mcp__mendix__list_modules" }])), false);
  assert.equal(searchedInVain(ev("slack send", [])), false, "not a mendix search");
  assert.equal(searchedInVain(ev("mendix", [], "Grep")), false);
  assert.equal(searchedInVain(null), false);
  // queries that name a mendix tool without the word (review round 1)
  for (const q of ["ped_create_document", "pg_patch_page", "list_modules", "lisp_run_script"]) assert.equal(searchedInVain(ev(q, [])), true, q);
  assert.equal(searchedInVain(ev("pages", [])), false);
  // a response that isn't { matches }: the echoed query doesn't count as a found tool (review round 1)
  const q = "select:mcp__mendix__list_modules";
  assert.equal(searchedInVain({ tool_name: "ToolSearch", tool_input: { query: q }, tool_response: `No matching deferred tools found for "${q}"` }), true, "a text");
  assert.equal(searchedInVain({ tool_name: "ToolSearch", tool_input: { query: q }, tool_response: [{ type: "text", text: `no match for ${q}` }] }), true, "content blocks");
  assert.equal(searchedInVain({ tool_name: "ToolSearch", tool_input: { query: q }, tool_response: [{ type: "tool_reference", tool_name: "mcp__mendix__list_modules" }] }), false, "content blocks with the tool");
});

test("the safety net: a mendix search that finds nothing while the app is closed tells the session to open it; nothing is started", () => {
  const w = workspace(PROJECT);
  try {
    const r = run(w.ws, { hook_event_name: "PostToolUse", tool_name: "ToolSearch", tool_input: { query: "mendix" }, tool_response: { matches: [] } }, ["--need"]);
    assert.equal(r.status, 0);
    const out = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(out.hookEventName, "PostToolUse");
    assert.match(out.additionalContext, /No mendix tools came back, and Demo isn't answering in Studio Pro\. One of two things is true:\n\* If Studio Pro is in fact open with it \(still loading, or busy\), don't launch: Wait until the app answers/);
    assert.match(out.additionalContext, /\n\* Otherwise it is closed\. If the work needs the app, open it now: run this as a background shell command.*--launch --workspace/s);
    assert.equal(run(w.ws, {}, ["--need"]).stdout, "", "an empty event: quiet");
    assert.ok(!fs.existsSync(w.lock), "no launch started");
    assert.equal(run(w.ws, { tool_name: "ToolSearch", tool_input: { query: "slack" }, tool_response: { matches: [] } }, ["--need"]).stdout, "", "another search: quiet");
  } finally { w.done(); }
});

test("the launch command runs the launch once and drops its lock", () => {
  const w = workspace(PROJECT);
  try {
    const env = { OPEN_ON_START_LAUNCHER: fakeLauncher(w.ws) };
    const l = spawnSync(process.execPath, [HOOK, "--launch", "--workspace", w.ws], { encoding: "utf8", env: { ...testEnv(w.ws), ...env }, timeout: 60000 });
    assert.equal(l.status, 0);
    assert.match(l.stdout, /^Open\./m);
    assert.match(fs.readFileSync(path.join(w.ws, ".claude", "state", "open-on-start.log"), "utf8"), /^Open\./m);
    assert.ok(!fs.existsSync(w.lock), "the lock is dropped when the launch ends");
  } finally { w.done(); }
});

test("while a launch runs: a session is told it is opening, at start and after a search, and a second launch is refused", () => {
  const w = workspace(PROJECT);
  try {
    fs.writeFileSync(w.lock, JSON.stringify({ pid: process.pid, at: Date.now(), token: "x" }));
    const r = run(w.ws, { source: "startup", session_id: "s3" });
    assert.match(r.stdout, /A launch of Demo in Studio Pro is already running/);
    const n = run(w.ws, { tool_name: "ToolSearch", tool_input: { query: "mendix" }, tool_response: { matches: [] } }, ["--need"]);
    assert.match(JSON.parse(n.stdout).hookSpecificOutput.additionalContext, /A launch of Demo in Studio Pro is already running.*mcp-ping/s);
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
    assert.notEqual(lockPath("11.12.6"), lockPath("11.10.0"));
    assert.equal(path.dirname(lockPath("11.12.6")), dir);
  } finally {
    if (before === undefined) delete process.env.OPEN_ON_START_LOCK_DIR; else process.env.OPEN_ON_START_LOCK_DIR = before;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the launch command the session is told to run passes every shell guard, in Bash and PowerShell", async () => {
  const { launchCommand, waitCommand } = await load();
  const w = workspace(PROJECT);
  try {
    for (const [tool_name, command] of [["Bash", launchCommand(w.ws)], ["PowerShell", launchCommand(w.ws)], ["Bash", waitCommand(7796, 25)], ["PowerShell", waitCommand(7796, 25)]]) {
      const event = { hook_event_name: "PreToolUse", tool_name, cwd: w.ws, tool_input: { command } };
      for (const guard of ["guard-exec.mjs", "guard-vc.mjs", "builder-scope.mjs"]) {
        const r = spawnSync(process.execPath, [path.join(ROOT, "hooks", guard)], { input: JSON.stringify(event), encoding: "utf8", env: { ...clean(), CLAUDE_PROJECT_DIR: w.ws }, timeout: 60000 });
        assert.doesNotMatch(r.stdout, /"deny"|"ask"/, `${tool_name} ${guard}: ${r.stdout}`);
        assert.equal(r.status, 0, `${tool_name} ${guard}: ${r.stderr}`);
      }
    }
  } finally { w.done(); }
});

test("the messages name the app, the port, the command, and load the tools with ToolSearch before /mcp", async () => {
  const { say, launchCommand } = await load();
  const cmd = launchCommand("C:/ws");
  assert.match(cmd, /open-on-start\.mjs' --launch --workspace 'C:\/ws'$/);
  for (const m of [say.closed("Demo", 7796, "11.12.6", cmd), say.needed("Demo", 7796, "11.12.6", cmd)]) {
    assert.match(m, /Demo.*run_in_background.*--launch.*11\.12\.6.*7796.*Open\..*ToolSearch.*\/mcp/s);
    assert.doesNotMatch(m, /tell him to reconnect|without waiting for Josh|undefined/);
    // each outcome of the launch is its own line, so "another launch is running" isn't read as part of the /mcp fallback
    assert.match(m, /\n- It says another launch is already running: Wait until the app answers/);
    assert.match(m, /\n- It says another agent is using the mouse and keyboard/);
    assert.match(m, /\n- REFUSE lines, or anything else: tell Josh in plain words/);
  }
  assert.match(say.closed("Demo", 7796, "11.12.6", cmd), /Don't open it yet/);
  for (const m of [say.closed("Demo", 7796, "11.12.6", cmd), say.needed("Demo", 7796, "11.12.6", cmd)]) {
    assert.doesNotMatch(m, /isn't open in Studio Pro/, "the ping only knows the app didn't answer");
    assert.match(m, /still loading, or busy\), don't launch: Wait until the app answers: run this as a background shell command \(Bash with run_in_background\)[^\n]*\nnode '[^']*open-on-start\.mjs' --wait-for-app 7796 \d+\nIt runs node '[^']*mcp-ping\.mjs' 7796, and after each try that gets no answer pauses 20 seconds and tries again, for up to \d+ minutes/);
  }
  assert.match(say.needed("Demo", 7796, "11.12.6", cmd), /open it now/);
  const already = say.already("Demo", 7796);
  assert.match(already, /--wait-for-app 7796 \d+\nIt runs node '[^']*mcp-ping\.mjs' 7796.*"Answering\.".*ToolSearch.*search once more.*Only if they still don't come back.*\/mcp.*didn't answer, tell Josh/s);
  assert.doesNotMatch(already, /undefined/);
});

// SPB-235: the session pings for as long as a launch can take (every wait to its limit), not a fixed 5 minutes.
test("the session pings for the launch's whole budget, sized from the project's launch.lockWaitMinutes (SPB-235)", async () => {
  const { say, launchCommand, pingMinutes, projectPingMinutes, LOCK_MS } = await load();
  const OSP = path.join(ROOT, "skills", "open-studio-pro", "scripts");
  const { REOPEN_STEPS_S, REOPEN_WORST_CASE_S } = await import(pathToFileURL(path.join(OSP, "revive.mjs")).href);
  const { LOCK_WAIT_MAX_MINUTES, LOCK_WAIT_DEFAULT_MINUTES } = await import(pathToFileURL(path.join(ROOT, "lib", "settings.mjs")).href);
  // the launch with the app's lock at its limit, summed here from revive's steps: the reopen less the close (a session's
  // launch closes nothing), the app's lock at `minutes` (one sleep over)
  const launchS = (minutes) => REOPEN_WORST_CASE_S - REOPEN_STEPS_S.close - REOPEN_STEPS_S.appLock + minutes * 60 + 3;
  for (let m = 1; m <= LOCK_WAIT_MAX_MINUTES; m++) {
    const got = pingMinutes(m);
    assert.ok(got * 60 >= launchS(m), `${m} min wait: pings for ${got} min, a launch can take ${launchS(m)} s`);
    assert.ok(got * 60 < launchS(m) + 60, `${m} min wait: rounded up to the minute, no more`);
    assert.ok(got * 60 * 1000 < LOCK_MS, "never past the launch lock's own limit");
  }
  // well past the old 5 minutes, at the default and at the longest wait (about 25 and 30 minutes)
  assert.ok(pingMinutes(LOCK_WAIT_DEFAULT_MINUTES) >= 24, `${pingMinutes(LOCK_WAIT_DEFAULT_MINUTES)}`);
  assert.equal(pingMinutes(), pingMinutes(LOCK_WAIT_MAX_MINUTES));
  assert.ok(pingMinutes(LOCK_WAIT_MAX_MINUTES) > pingMinutes(LOCK_WAIT_DEFAULT_MINUTES), "a longer wait, a longer window");
  // a wrong value counts as the longest wait; the project's own is read from launch.lockWaitMinutes
  for (const bad of [0, 16, 2.5, "10", null, undefined]) assert.equal(pingMinutes(bad), pingMinutes(LOCK_WAIT_MAX_MINUTES), String(bad));
  assert.equal(projectPingMinutes({ launch: { lockWaitMinutes: 3 } }), pingMinutes(3));
  assert.equal(projectPingMinutes({}), pingMinutes(LOCK_WAIT_MAX_MINUTES), "nothing read: the longest");
  // the messages carry it: the project's own window for its launch and an app still loading, the longest for another
  // launch already running (whose own wait isn't known)
  const cmd = launchCommand("C:/ws"), own = pingMinutes(3), most = pingMinutes(LOCK_WAIT_MAX_MINUTES);
  for (const m of [say.closed("Demo", 7796, "11.12.6", cmd, own), say.needed("Demo", 7796, "11.12.6", cmd, own)]) {
    assert.doesNotMatch(m, /up to 5 minutes/);
    assert.match(m, new RegExp(`still loading, or busy\\), don't launch: Wait until the app answers: run this as a background shell command \\(Bash with run_in_background\\)[^\\n]*\\nnode '[^']*open-on-start\\.mjs' --wait-for-app 7796 ${own}\\nIt runs [^\\n]*for up to ${own} minutes`));
    assert.match(m, new RegExp(`\\n- Last line starts "Open\\.": Wait until the app answers: run this as a background shell command \\(Bash with run_in_background\\)[^\\n]*\\nnode '[^']*open-on-start\\.mjs' --wait-for-app 7796 ${own}\\nIt runs [^\\n]*for up to ${own} minutes`));
    assert.match(m, new RegExp(`\\n- It says another launch is already running: Wait until the app answers: run this as a background shell command \\(Bash with run_in_background\\)[^\\n]*\\nnode '[^']*open-on-start\\.mjs' --wait-for-app 7796 ${most}\\nIt runs [^\\n]*for up to ${most} minutes`));
  }
  assert.match(say.already("Demo", 7796), new RegExp(`for up to ${most} minutes`));
  assert.match(say.closed("Demo", 7796, "11.12.6", cmd), new RegExp(`for up to ${most} minutes`), "no window given: the longest");
});

// review of SPB-235: one background command waits for the app, not ~90 pings by hand
test("--wait-for-app pings, pausing 20 s after each miss, until the app answers or the window runs out (SPB-235)", { timeout: 240000 }, async () => {
  const { waitForApp, waitCommand, pingMinutes } = await load();
  const pingMinutesMax = () => pingMinutes();
  // a fake clock: each pause moves it on
  const clock = () => { let t = 0; return { now: () => t, pause: async (ms) => { t += ms; } }; };
  let c = clock(), pings = 0;
  assert.equal(await waitForApp(7796, 25, { ...c, answers: async () => ++pings === 4 }), true, "answers on the 4th ping");
  assert.equal(pings, 4);
  assert.equal(c.now(), 3 * 20000, "a 20 s pause after each miss");
  c = clock(); pings = 0;
  assert.equal(await waitForApp(7796, 25, { ...c, answers: async () => { pings++; return false; } }), false);
  assert.equal(pings, 75, "25 minutes of pings, 20 s apart, none started past the window");
  assert.ok(c.now() < 25 * 60000);
  // the command carries numbers only
  assert.match(waitCommand(7796, 25), /^node '[^']*open-on-start\.mjs' --wait-for-app 7796 25$/);
  // the arguments: whole decimal numbers only, a real port, 1 to 60 minutes (review round 2 of SPB-235)
  const { waitArgs, WAIT_MAX_MINUTES } = await load();
  assert.equal(WAIT_MAX_MINUTES, 60);
  assert.ok(pingMinutesMax() <= WAIT_MAX_MINUTES, "the longest launch budget fits");
  assert.deepEqual(waitArgs(["7796", "25"]), { port: 7796, minutes: 25 });
  assert.deepEqual(waitArgs(["1", "1"]), { port: 1, minutes: 1 });
  assert.deepEqual(waitArgs(["65535", "60"]), { port: 65535, minutes: 60 });
  for (const bad of [["7796", "Infinity"], ["70000", "25"], ["0x1F", "25"], ["7796", "0x1F"], ["0", "25"], ["7796", "0"], ["7796", "61"], ["7796", "2.5"], ["7796", "1e1"], ["-1", "25"], ["7796", ""], ["7796"], [], [" 7796", "25"], ["7796", "NaN"]]) {
    assert.equal(waitArgs(bad), null, JSON.stringify(bad));
  }
  // run as a command: bad arguments exit 2 at once, starting no wait
  for (const bad of [["x", "5"], ["7796", "Infinity"], ["70000", "5"], ["0x1F", "5"]]) {
    const r = spawnSync(process.execPath, [HOOK, "--wait-for-app", ...bad], { encoding: "utf8", timeout: 30000 });
    assert.equal(r.status, 2, `${bad}: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /Usage: open-on-start\.mjs --wait-for-app <port 1-65535> <minutes 1-60>/);
  }
  // and with no app on the port, one minute of tries ends with exit 1 and says so
  const r = spawnSync(process.execPath, [HOOK, "--wait-for-app", "7", "1"], { encoding: "utf8", timeout: 150000 });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^The app didn't answer on MCP port 7 in 1 minute\.$/m);
});

test("session start tells a closed app's session the project's own ping window (SPB-235)", async () => {
  const { pingMinutes } = await load();
  const w = workspace({ ...PROJECT, launch: { lockWaitMinutes: 2 } });
  try {
    const r = run(w.ws, { source: "startup", session_id: "s1" });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Demo isn't answering/);
    assert.match(r.stdout, new RegExp(`\\n- Last line starts "Open\\.": Wait until the app answers: [^\\n]*\\nnode '[^']*' --wait-for-app 7 ${pingMinutes(2)}\\n`));
    assert.doesNotMatch(r.stdout, /up to 5 minutes/);
  } finally { w.done(); }
});

// ---- the session-start launch holds the machine-wide input lock ----------------------------------------
// The lock is probed with a test mutex (Global\agentic-input-test-<guid>) held by a windowless PowerShell standing in
// for studio-agentic's AI Studio driver; the launcher is a stand-in that records that it ran and whether the lock was
// held by its own process while it ran. Nothing here opens Studio Pro.
const win = process.platform === "win32";
function psOut(script) {
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { encoding: "utf8", windowsHide: true, timeout: 60000 });
  return String(r.stdout || "").trim();
}
// free / taken / abandoned, as another process sees the mutex
const mutexState = (name) => psOut(`$m = New-Object System.Threading.Mutex($false, '${name}'); try { if ($m.WaitOne(0)) { $m.ReleaseMutex(); 'free' } else { 'taken' } } catch [System.Threading.AbandonedMutexException] { $m.ReleaseMutex(); 'abandoned' }`);
// A stand-in launcher that writes a marker with what it saw: its own thread holds the lock (Test-InputLock) or not.
function recordingLauncher(dir, behaviour = "open") {
  const f = path.join(dir, `rec-launcher-${behaviour}.ps1`);
  const marker = path.join(dir, `ran-${behaviour}.txt`);
  const end = behaviour === "refuse" ? "'  REFUSE  stand-in refusal'; exit 1" : behaviour === "throw" ? "throw 'stand-in failure'" : "'Open. A session started before this connects when it searches for the mendix tools.'";
  fs.writeFileSync(f, `param([string]$Workspace, [switch]$WhatIf)\nif ($WhatIf) { 'WhatIf: would start studiopro'; exit 0 }\n$held = $global:AgenticUiInputLock -and (Test-InputLock $global:AgenticUiInputLock).held\nSet-Content -LiteralPath '${marker.replace(/'/g, "''")}' -Value "ran held=$held ws=$Workspace"\n${end}\n`);
  return { file: f, marker };
}
const launchWith = (ws, env) => spawnSync(process.execPath, Array.of(HOOK, "--launch", "--workspace", ws), { encoding: "utf8", env: { ...testEnv(ws), ...env }, timeout: 120000 });

const LL = path.join(ROOT, "skills", "open-studio-pro", "scripts", "locked-launch.mjs");
test("the launch script takes the input lock before the launcher, releases it in a finally, and holds no path", async () => {
  const { lockedLaunchScript, lockedLaunch, INPUT_LOCK } = await import(pathToFileURL(LL).href);
  for (const s of Array.of(lockedLaunchScript(), lockedLaunchScript({ withTestLock: true }))) {
    const load = s.indexOf(". $env:"), take = s.indexOf("Assert-UiInputLock"), run = s.indexOf("& $env:");
    assert.ok(load >= 0 && load < take && take < run, s);
    assert.match(s, /\} finally \{ Exit-UiInputLock \}$/);
  }
  assert.doesNotMatch(lockedLaunchScript(), /InputLockName/, "with no test name, the real lock is used");
  const r = lockedLaunch("C:\\x\\open-studio-pro.ps1", "C:\\Josh\u2019s App", { lockName: "Global\\agentic-input-test-abc" });
  const text = Buffer.from(r.args.at(-1), "base64").toString("utf16le");
  assert.ok(!text.includes("Josh") && !text.includes("open-studio-pro.ps1") && !text.includes(INPUT_LOCK), "no path is written into the script");
  assert.equal(r.env.MENDIX_LOCKED_LAUNCH_WORKSPACE, "C:\\Josh\u2019s App");
  for (const bad of Array.of("Global\\agentic-input", "Global\\other", "Global\\agentic-input-test-x'; whoami")) {
    assert.throws(() => lockedLaunch("a", "b", { lockName: bad }), /not a test lock name/, bad);
  }
});

test("a workspace with curly quotes reaches the launcher as itself and can't inject code (review round 1)", { skip: !win, timeout: 120000 }, async () => {
  const { lockedLaunch } = await import(pathToFileURL(LL).href);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-oos-quote-"));
  try {
    const launcher = path.join(dir, "echo-launcher.ps1");
    const got = path.join(dir, "got.txt");
    // the workspace is written to a file as UTF-8 (the console's code page would turn a curly quote into a straight one)
    fs.writeFileSync(launcher, `param($Workspace)\n[IO.File]::WriteAllText('${got}', $Workspace)\n'launcher ran'\n`);
    for (const ws of Array.of("C:/x/Josh\u2019s App", "C:/x/Josh\u2019; Write-Output 'INJECTED'; \u2019", "C:/x/a\u2018b\u201Ac\u201Bd'e\"f$(whoami)")) {
      fs.rmSync(got, { force: true });
      const run = lockedLaunch(launcher, ws, { lockName: testMutex() });
      const r = spawnSync("powershell.exe", run.args, { encoding: "utf8", windowsHide: true, timeout: 60000, env: { ...process.env, ...run.env } });
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.deepEqual(r.stdout.split(/\r?\n/).filter(Boolean), Array.of("launcher ran"), `${ws}: nothing else ran`);
      assert.equal(fs.readFileSync(got, "utf8"), ws, "the launcher got the workspace exactly");
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("OPEN_ON_START_INPUT_LOCK_NAME is honoured only under the test runner and only for a test mutex name (review round 1)", async () => {
  const { inputLockName } = await load();
  const name = "Global\\agentic-input-test-abc123";
  assert.equal(inputLockName({ OPEN_ON_START_INPUT_LOCK_NAME: name }), null, "no test runner: ignored");
  assert.equal(inputLockName({ OPEN_ON_START_INPUT_LOCK_NAME: name, NODE_TEST_CONTEXT: "child-v8" }), name);
  assert.equal(inputLockName({ OPEN_ON_START_INPUT_LOCK_NAME: "Global\\elsewhere", NODE_TEST_CONTEXT: "child-v8" }), null, "not a test mutex: ignored");
  assert.equal(inputLockName({}), null);
});

// A windowless PowerShell standing in for another agent: it takes the test mutex and says whether it got it in `ready`.
// The answer is written beside it and renamed into place, so `ready` never exists empty: a reader that found it while
// it was still being written read '' and failed with a full run beside it (SPB-232). It holds the lock while this test
// process runs, for 10 minutes at most, well past any test here, and is killed in the test's finally.
function standInAgent(name, ready) {
  const tmp = `${ready}.tmp`;
  return spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    `$m = New-Object System.Threading.Mutex($false, '${name}'); $g = $m.WaitOne(0); [IO.File]::WriteAllText('${tmp}', [string]$g); Move-Item -LiteralPath '${tmp}' -Destination '${ready}'; for ($i = 0; $i -lt 600 -and (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Seconds 1 }`], { windowsHide: true, stdio: "ignore" });
}
// Its answer, once there: up to 2 minutes, since PowerShell can take long to start on a loaded machine (SPB-232).
async function standInHolds(ready) {
  for (let i = 0; i < 1200 && !fs.existsSync(ready); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(fs.existsSync(ready), "the stand-in agent never said whether it holds the lock (PowerShell didn't start in 2 minutes)");
  return fs.readFileSync(ready, "utf8").trim();
}

test("--launch while another agent holds the input lock: the launcher never runs, exit 3, and it says why", { skip: !win, timeout: 300000 }, async () => {
  const w = workspace(PROJECT);
  const name = testMutex();
  const ready = path.join(w.ws, "holder-ready");
  const holder = standInAgent(name, ready);
  try {
    assert.equal(await standInHolds(ready), "True", "the stand-in agent holds the lock");
    const l = recordingLauncher(w.ws);
    const r = launchWith(w.ws, { OPEN_ON_START_LAUNCHER: l.file, OPEN_ON_START_INPUT_LOCK_NAME: name });
    assert.equal(r.status, 3, r.stdout + r.stderr);
    assert.equal(fs.existsSync(l.marker), false, "the launcher did not run");
    assert.match(r.stdout, /Not opening Studio Pro: another agent is using the mouse and keyboard/);
    assert.match(r.stdout, /Demo was not opened.*\/open-studio-pro/);
    assert.match(fs.readFileSync(path.join(w.ws, ".claude", "state", "open-on-start.log"), "utf8"), /another agent is using the mouse and keyboard/);
    assert.ok(!fs.existsSync(w.lock), "the launch lock is dropped too");
  } finally { holder.kill(); w.done(); }
});

test("--launch with the input lock free: the launcher runs holding it, and it is released however the launch ends", { skip: !win, timeout: 300000 }, () => {
  const w = workspace(PROJECT);
  try {
    for (const [behaviour, code, out] of [["open", 0, /^Open\./m], ["refuse", 1, /REFUSE {2}stand-in refusal/], ["throw", 1, /stand-in failure/]]) {
      const name = testMutex();
      const l = recordingLauncher(w.ws, behaviour);
      const r = launchWith(w.ws, { OPEN_ON_START_LAUNCHER: l.file, OPEN_ON_START_INPUT_LOCK_NAME: name });
      assert.equal(r.status, code, `${behaviour}: ${r.stdout}${r.stderr}`);
      assert.match(r.stdout + r.stderr, out, behaviour);
      assert.match(fs.readFileSync(l.marker, "utf8"), /^ran held=True ws=/, `${behaviour}: the launcher ran holding the lock`);
      assert.equal(mutexState(name), "free", `${behaviour}: released, not left held or abandoned`);
      assert.ok(!fs.existsSync(w.lock), `${behaviour}: the launch lock is dropped`);
    }
  } finally { w.done(); }
});

test("Josh's own /open-studio-pro is unchanged: the launcher itself takes no input lock", () => {
  const src = fs.readFileSync(path.join(ROOT, "skills", "open-studio-pro", "scripts", "open-studio-pro.ps1"), "utf8");
  assert.doesNotMatch(src, /input-lock\.ps1|Assert-UiInputLock|Enter-InputLock/);
  const skill = fs.readFileSync(path.join(ROOT, "skills", "open-studio-pro", "SKILL.md"), "utf8");
  assert.match(skill, /powershell -NoProfile -File "<this skill>\/scripts\/open-studio-pro\.ps1"/, "the skill runs the launcher directly, not through locked-launch.mjs");
});

// ---- Review round 2 ------------------------------------------------------------------------------------------------
test("the launch command quotes the workspace for Bash: $( ), backticks, $NAME and ' stay as written (review round 2)", { timeout: 60000 }, async (t) => {
  const { launchCommand } = await load();
  const probe = spawnSync("bash", Array.of("-c", "printf ok"), { encoding: "utf8", windowsHide: true });
  if (probe.status !== 0 || probe.stdout !== "ok") return t.skip("no bash on PATH");
  for (const ws of Array.of("C:/x/$(echo INJECTED)", "C:/x/`echo INJECTED`", "C:/x/$HOME/a", "C:/x/Josh's App", "C:/x/a\"b\\c")) {
    const cmd = launchCommand(ws);
    assert.ok(cmd.startsWith("node "), cmd);
    // the same words, printed one per line instead of run by node
    const r = spawnSync("bash", Array.of("-c", `printf '%s\\n' ${cmd.slice(5)}`), { encoding: "utf8", windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    const words = r.stdout.replace(/\n$/, "").split("\n");
    assert.deepEqual(words.slice(1), Array.of("--launch", "--workspace", ws), ws);
    assert.match(words.at(0), /open-on-start\.mjs$/);
  }
});

test("OPEN_ON_START_LAUNCHER is honoured only under the test runner and only for a .ps1 in the temp folder (review round 2)", async () => {
  const { launcherFor } = await load();
  const real = launcherFor({});
  assert.match(real, /open-studio-pro\.ps1$/);
  const fake = path.join(os.tmpdir(), "mx-oos-x", "fake-launcher.ps1");
  assert.equal(launcherFor({ OPEN_ON_START_LAUNCHER: fake }), real, "no test runner: the real launcher");
  assert.equal(launcherFor({ OPEN_ON_START_LAUNCHER: fake, NODE_TEST_CONTEXT: "child-v8" }), path.resolve(fake));
  assert.equal(launcherFor({ OPEN_ON_START_LAUNCHER: "C:\\Windows\\evil.ps1", NODE_TEST_CONTEXT: "child-v8" }), real, "outside the temp folder: ignored");
  assert.equal(launcherFor({ OPEN_ON_START_LAUNCHER: path.join(os.tmpdir(), "x.exe"), NODE_TEST_CONTEXT: "child-v8" }), real, "not a .ps1: ignored");
  const mod = await load();
  assert.equal(mod.LAUNCHER, undefined, "the launcher path isn't exported");
});

const LL2 = path.join(ROOT, "skills", "open-studio-pro", "scripts", "locked-launch.mjs");
test("a launcher's own exit 3, 4 or 5 doesn't read as the lock's codes (review round 2)", { skip: !win, timeout: 120000 }, async () => {
  const { lockedLaunch } = await import(pathToFileURL(LL2).href);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-oos-exit-"));
  try {
    for (const [code, want] of Array.of(Array.of(3, 1), Array.of(4, 1), Array.of(5, 1), Array.of(7, 7), Array.of(0, 0))) {
      const f = path.join(dir, `exit${code}.ps1`);
      fs.writeFileSync(f, `param([string]$Workspace)\n'ran'\nexit ${code}\n`);
      const run = lockedLaunch(f, "w", { lockName: testMutex() });
      const r = spawnSync("powershell.exe", run.args, { encoding: "utf8", windowsHide: true, timeout: 60000, env: { ...process.env, ...run.env } });
      assert.equal(r.status, want, `launcher exit ${code}: ${r.stdout}`);
      assert.doesNotMatch(r.stdout, /another agent/);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// revive's close and reopen as one locked step: the "Studio Pro" is a windowless node process this test starts.
// a stand-in with a window that goes when it is asked to close, the process running on: the one case still force-stopped here (SPB-303)
const windowedProc = (dir) => spawn("powershell.exe", Array.of("-NoProfile", "-ExecutionPolicy", "Bypass", "-STA", "-File", path.join(import.meta.dirname, "fixtures", "close-stand-in.ps1"), "-Mode", "gone", "-Dir", dir), { windowsHide: true, stdio: "ignore" });
const aliveP = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
test("close then reopen under one hold of the lock: refused while another agent holds it, else closed, reopened, released (review round 2)", { skip: !win, timeout: 300000 }, async () => {
  const { lockedLaunch, LOCK_HELD_EXIT } = await import(pathToFileURL(LL2).href);
  const w = workspace(PROJECT);
  const target = windowedProc(w.ws);
  const name = testMutex();
  const ready = path.join(w.ws, "holder-ready");
  const holder = standInAgent(name, ready);
  try {
    assert.equal(await standInHolds(ready), "True", "the stand-in agent holds the lock");
    for (let i = 0; i < 600 && !fs.existsSync(path.join(w.ws, "ready")); i++) await new Promise((res) => setTimeout(res, 100));
    assert.ok(fs.existsSync(path.join(w.ws, "ready")), "the stand-in Studio Pro is up");
    const l = recordingLauncher(w.ws);
    let run = lockedLaunch(l.file, w.ws, { lockName: name, closePid: target.pid, waitSeconds: 2 });
    let r = spawnSync("powershell.exe", run.args, { encoding: "utf8", windowsHide: true, timeout: 60000, env: { ...process.env, ...run.env } });
    assert.equal(r.status, LOCK_HELD_EXIT, r.stdout);
    assert.ok(aliveP(target.pid), "nothing closed while another agent holds the lock");
    assert.equal(fs.existsSync(l.marker), false, "nothing launched");
    holder.kill();
    await new Promise((res) => setTimeout(res, 1500));
    const name2 = testMutex();
    run = lockedLaunch(l.file, w.ws, { lockName: name2, closePid: target.pid, waitSeconds: 2 });
    r = spawnSync("powershell.exe", run.args, { encoding: "utf8", windowsHide: true, timeout: 90000, env: { ...process.env, ...run.env } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^FORCED$/m);
    assert.equal(aliveP(target.pid), false, "the stand-in Studio Pro was stopped");
    assert.match(fs.readFileSync(l.marker, "utf8"), /^ran held=True/, "the reopen ran under the same hold");
    assert.equal(mutexState(name2), "free");
  } finally { holder.kill(); target.kill(); w.done(); }
});
