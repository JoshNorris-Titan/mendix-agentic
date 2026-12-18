// a hands-off run moves on when a phase's session exits, even if something the session started still holds
// its output, and what the session left running is stopped and named (skills/autonomous/scripts/exit-wait.mjs,
// session.ps1). The stand-in session is a node script that starts a long-lived child with its own output and exits.
// Windows-only: session.ps1 is PowerShell. Run with: node --test plugins/mendix-agentic/test/phase-exit.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "autonomous", "scripts");
const { runToExit, leftRunning, endedByRun } = await import(pathToFileURL(path.join(SCRIPTS, "exit-wait.mjs")).href);
const WINDOWS = process.platform === "win32";

// a stand-in session: starts a child that runs for a minute holding this process's output, waits `waitMs` (so a
// tracker polling every couple of seconds sees the child), prints one line and exits with `code`
function standIn({ waitMs = 0, code = 0, childArg = "x", childMs = 60000 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-phase-"));
  const script = path.join(dir, "session.mjs");
  const pidFile = path.join(dir, "child.pid");
  const atFile = path.join(dir, "child.at");
  const exitFile = path.join(dir, "exit.at");
  fs.writeFileSync(script, `import { spawn } from "node:child_process";
import fs from "node:fs";
// detached: node on Windows otherwise ends its children with it, which a real leftover (a dev server) outlives
const c = spawn(process.execPath, ["-e", "setTimeout(() => {}, ${childMs})", ${JSON.stringify(childArg)}], { stdio: ["ignore", "inherit", "inherit"], detached: true, windowsHide: true });
fs.writeFileSync(${JSON.stringify(pidFile)}, String(c.pid));
fs.writeFileSync(${JSON.stringify(atFile)}, String(Date.now()));
c.unref();
setTimeout(() => { console.log(JSON.stringify({ type: "result", subtype: "success" })); fs.writeFileSync(${JSON.stringify(exitFile)}, String(Date.now())); process.exit(${code}); }, ${waitMs});
`);
  const childPid = () => Number(fs.readFileSync(pidFile, "utf8"));
  // when the child started (ms since the epoch): a time limit counted from here leaves out how long node or PowerShell
  // took to start, which on a loaded machine (several test runs at once) can be many seconds (SPB-198)
  const childAt = () => Number(fs.readFileSync(atFile, "utf8"));
  // when the stand-in session exited (ms since the epoch)
  const exitAt = () => Number(fs.readFileSync(exitFile, "utf8"));
  return { dir, script, childPid, childAt, exitAt, childMs };
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const kill = (pid) => { try { process.kill(pid); } catch {} };

test("left-running lines parse into the run record's shape", () => {
  const out = "phase stuff\nleft running, stopped: 28872 node.exe node vite --port 5173\n" +
    "left running, not stopped: 4120 studiopro.exe \"C:\\SP\\studiopro.exe\" App.mpr (Studio Pro is kept)\nsession: finished\n";
  assert.deepEqual(leftRunning(out), [
    { pid: 28872, name: "node.exe", command: "node vite --port 5173", stopped: true },
    { pid: 4120, name: "studiopro.exe", command: "\"C:\\SP\\studiopro.exe\" App.mpr (Studio Pro is kept)", stopped: false },
  ]);
  assert.deepEqual(leftRunning(""), []);
  assert.deepEqual(leftRunning(undefined), []);
});

test("the runner moves on when the process exits, though a child it left still holds its output", async () => {
  const s = standIn({ code: 3 });
  const r = await runToExit(process.execPath, [s.script], { graceMs: 500, echo: false });
  // counted from the child's start, not the test's: node starting under load is not what is tested (SPB-198)
  const took = Date.now() - s.childAt();
  const pid = s.childPid();
  try {
    assert.equal(r.status, 3);
    assert.match(r.stdout, /"subtype":"success"/);
    assert.ok(alive(pid), "the stand-in's child should still be running, holding the output");
    // the session exits at once and the grace is 0.5 s; waiting on the pipe instead would wait for the child's 60 s
    assert.ok(took < s.childMs / 6, `took ${took} ms after the child started`);
  } finally { kill(pid); fs.rmSync(s.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
});

test("a phase whose session leaves a child holding its output moves on within seconds, and the child is stopped and named",
  { skip: !WINDOWS && "session.ps1 is Windows PowerShell" }, async () => {
  const s = standIn({ waitMs: 4000, code: 0 });
  const log = path.join(s.dir, "session.jsonl");
  // when the child stops running, seen from here every 100 ms: the stop is timed from the session's exit to then, which
  // is the grace and a look or two at what's running, and not PowerShell starting (SPB-198)
  let childGone = 0;
  const watch = setInterval(() => { try { if (!childGone && !alive(s.childPid())) childGone = Date.now(); } catch {} }, 100);
  // as run.mjs starts a phase: PowerShell, whose output the runner reads, running the session through session.ps1
  const r = await runToExit("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(SCRIPTS, "session.ps1"),
    "-Exe", process.execPath, "-Arguments", s.script, "-Log", log, "-WorkDir", s.dir], { echo: false });
  clearInterval(watch);
  // counted from the child's start, not the test's: PowerShell starting and compiling its job-object type before the
  // session even starts took most of the old 20 s limit on a loaded machine (SPB-198)
  const took = Date.now() - s.childAt();
  const pid = s.childPid();
  try {
    assert.equal(r.status, 0, r.stdout);
    // the stand-in waits 4 s, then the 3 s grace and a few looks at what's running; a run that waited for the child
    // would take its full 60 s. Half of that leaves room for slow looks on a loaded machine
    assert.ok(took < s.childMs / 2, `took ${took} ms after the child started`);
    // the child is stopped once the 3 s grace is out, after a look or two at what's running (each about a second, a
    // few on a loaded machine): within 12 s of the session's exit. A longer grace than asked for fails here
    assert.ok(childGone, "the child was still running when the phase ended");
    assert.ok(childGone - s.exitAt() < 12000, `the child was stopped ${childGone - s.exitAt()} ms after the session exited`);
    assert.match(fs.readFileSync(log, "utf8"), /"subtype":"success"/, "the session's output is in the log");
    const left = leftRunning(r.stdout);
    assert.deepEqual(left.map((l) => [l.pid, l.name, l.stopped]), [[pid, "node.exe", true]], r.stdout);
    assert.match(left[0].command, /setTimeout/);
    assert.ok(!alive(pid), "the child should have been stopped");
  } finally { kill(pid); fs.rmSync(s.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
});

test("session.ps1 passes the session's exit code through and stops nothing when nothing is left",
  { skip: !WINDOWS && "session.ps1 is Windows PowerShell" }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-phase-"));
  const script = path.join(dir, "quiet session.mjs");
  fs.writeFileSync(script, `console.log("say \\"hi\\" there"); process.exit(5);`);
  try {
    const r = await runToExit("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(SCRIPTS, "session.ps1"),
      "-Exe", process.execPath, "-Arguments", script, "-Log", path.join(dir, "s.jsonl"), "-WorkDir", dir], { echo: false });
    assert.equal(r.status, 5, r.stdout);
    assert.deepEqual(leftRunning(r.stdout), []);
    assert.equal(fs.readFileSync(path.join(dir, "s.jsonl"), "utf8").trim(), 'say "hi" there');
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
});

test("a review page server the session left running is kept, and named as kept",
  { skip: !WINDOWS && "session.ps1 is Windows PowerShell" }, async () => {
  const s = standIn({ waitMs: 4000, childArg: "serve.mjs" });
  try {
    const r = await runToExit("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(SCRIPTS, "session.ps1"),
      // the kept process works outside the test's folder: Windows can hold a killed process's folder a while longer
      "-Exe", process.execPath, "-Arguments", s.script, "-Log", path.join(s.dir, "s.jsonl"), "-WorkDir", os.tmpdir()], { echo: false });
    assert.equal(r.status, 0, r.stdout);
    const left = leftRunning(r.stdout);
    assert.deepEqual(left.map((l) => [l.pid, l.stopped]), [[s.childPid(), false]], r.stdout);
    assert.match(left[0].command, /\(the review page server is kept\)$/);
    assert.ok(alive(s.childPid()));
  } finally { kill(s.childPid()); fs.rmSync(s.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
});

// as run.mjs starts a phase, with the stand-in as the session
const phase = (s, extra = []) => runToExit("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(SCRIPTS, "session.ps1"),
  "-Exe", process.execPath, "-Arguments", s.script, "-Log", path.join(s.dir, "s.jsonl"), "-WorkDir", os.tmpdir(), ...extra], { echo: false });

test("the suite's own hook still running as the session exits (the backup push) is kept",
  { skip: !WINDOWS && "session.ps1 is Windows PowerShell" }, async () => {
  // forward slashes, as a hook command can name its script
  const hook = path.resolve(SCRIPTS, "..", "..", "..", "hooks", "auto-push.mjs").replace(/\\/g, "/");
  const s = standIn({ waitMs: 4000, childArg: hook });
  try {
    const r = await phase(s, ["-GraceSeconds", "1"]);
    assert.equal(r.status, 0, r.stdout);
    const left = leftRunning(r.stdout);
    assert.deepEqual(left.map((l) => [l.pid, l.stopped]), [[s.childPid(), false]], r.stdout);
    assert.match(left[0].command, /\(the suite's hook is kept\)$/);
    assert.ok(alive(s.childPid()));
  } finally { kill(s.childPid()); fs.rmSync(s.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
});

test("a child that ends by itself within the grace period is neither stopped nor listed",
  { skip: !WINDOWS && "session.ps1 is Windows PowerShell" }, async () => {
  const s = standIn({ waitMs: 3000, childMs: 4500 });
  try {
    const r = await phase(s, ["-GraceSeconds", "8"]);
    assert.equal(r.status, 0, r.stdout);
    assert.deepEqual(leftRunning(r.stdout), [], r.stdout);
    assert.ok(!alive(s.childPid()));
  } finally { kill(s.childPid()); fs.rmSync(s.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
});

test("a personal or project hook in a .claude hooks folder is kept; a command run through the Bash tool's shell is not",
  { skip: !WINDOWS && "session.ps1 is Windows PowerShell" }, async () => {
  const cases = [
    ["C:/Users/someone/.claude/hooks/archive-flush-child.sh", false, /\(a Claude Code hook is kept\)$/],
    ["/c/Users/someone/.claude/shell-snapshots/snapshot-bash-1.sh", true, /shell-snapshots/],
  ];
  for (const [arg, stopped, shape] of cases) {
    const s = standIn({ waitMs: 4000, childArg: arg });
    try {
      const r = await phase(s, ["-GraceSeconds", "1"]);
      assert.equal(r.status, 0, r.stdout);
      const left = leftRunning(r.stdout);
      assert.deepEqual(left.map((l) => [l.pid, l.stopped]), [[s.childPid(), stopped]], r.stdout);
      assert.match(left[0].command, shape);
      assert.equal(alive(s.childPid()), !stopped);
    } finally { kill(s.childPid()); fs.rmSync(s.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
  }
});

// a stand-in for claude -p with a background command still running. It starts a long-lived command through a
// shell that exits at once (as the Bash tool's run_in_background does), writes its result and then stays alive, as
// claude -p does until its background limit. `after` lists [ms, line] the stand-in writes after its result.
function backgrounding({ after = [], liveMs = 60000, exitCode = 0, result = { type: "result", subtype: "success", is_error: false } } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-bg-"));
  const script = path.join(dir, "session.mjs");
  const bg = path.join(dir, "background.mjs");
  const pidFile = path.join(dir, "bg.pid");
  const atFile = path.join(dir, "result.at");
  fs.writeFileSync(bg, `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setTimeout(() => {}, 60000);`);
  fs.writeFileSync(script, `import { spawn } from "node:child_process";
import fs from "node:fs";
const sh = spawn("cmd.exe", ['/d /s /c start "" /b "' + process.execPath + '" "' + ${JSON.stringify(bg)} + '"'], { shell: false, windowsVerbatimArguments: true, stdio: "ignore", windowsHide: true });
const until = Date.now() + 15000;
const wait = () => {
  if (!fs.existsSync(${JSON.stringify(pidFile)})) { if (Date.now() < until) return setTimeout(wait, 100); }
  // the result keys in the order claude writes them: not "type" first
  const r = ${JSON.stringify(result)};
  console.log(JSON.stringify({ duration_ms: 1, stop_reason: "end_turn", ...r }));
  fs.writeFileSync(${JSON.stringify(atFile)}, String(Date.now()));
  console.log(JSON.stringify({ type: "system", subtype: "hook_response", hook_name: "Stop" }));
  for (const [ms, line] of ${JSON.stringify(after)}) setTimeout(() => console.log(JSON.stringify(line)), ms);
  setTimeout(() => process.exit(${exitCode}), ${liveMs});
};
wait();
`);
  const bgPid = () => { try { return Number(fs.readFileSync(pidFile, "utf8")); } catch { return 0; } };
  // when the result was written (ms since the epoch): a time limit counted from here leaves out PowerShell starting and
  // the background command starting, which on a loaded machine can be many seconds (SPB-198)
  const resultAt = () => Number(fs.readFileSync(atFile, "utf8"));
  return { dir, script, bgPid, resultAt, liveMs };
}

test("a session that stays alive after its result, waiting on a background command, is ended; the command is stopped and named",
  { skip: !WINDOWS && "session.ps1 is Windows PowerShell" }, async () => {
  const s = backgrounding();
  const r = await phase(s, ["-ResultGraceSeconds", "3"]);
  const took = Date.now() - s.resultAt();
  const pid = s.bgPid();
  try {
    assert.ok(pid, "the background command should have started");
    // the stand-in would live 60 s after its result: 3 s after it, then a look and the stopping. Half its life leaves
    // room for slow looks on a loaded machine
    assert.ok(took < s.liveMs / 2, `took ${took} ms after the result`);
    assert.equal(r.status, 0, r.stdout);
    // the grace asked for is 3 s; session.ps1 looks every 2 s, and a look can take a few seconds on a loaded machine.
    // Its own count of the seconds after the result doesn't include PowerShell starting, so load barely moves it
    assert.ok(endedByRun(r.stdout) >= 3 && endedByRun(r.stdout) <= 8, r.stdout);
    const left = leftRunning(r.stdout).filter((l) => l.pid === pid);
    assert.deepEqual(left.map((l) => [l.name, l.stopped]), [["node.exe", true]], r.stdout);
    assert.match(left[0].command, /background\.mjs/);
    assert.ok(!alive(pid), "the background command should have been stopped");
  } finally { kill(pid); fs.rmSync(s.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
});

test("an ended session whose result is an error exits 1",
  { skip: !WINDOWS && "session.ps1 is Windows PowerShell" }, async () => {
  const s = backgrounding({ result: { type: "result", subtype: "error_during_execution", is_error: true } });
  try {
    const r = await phase(s, ["-ResultGraceSeconds", "2"]);
    assert.equal(r.status, 1, r.stdout);
    assert.notEqual(endedByRun(r.stdout), null, r.stdout);
  } finally { kill(s.bgPid()); fs.rmSync(s.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
});

test("a new turn after the result (a task notification, then the model's lines) clears the wait; the session ending by itself is not ended",
  { skip: !WINDOWS && "session.ps1 is Windows PowerShell" }, async () => {
  const s = backgrounding({
    after: [[1000, { type: "system", subtype: "task_notification" }], [1200, { type: "system", subtype: "init" }],
      [1400, { type: "assistant", message: {} }], [6000, { stop_reason: "end_turn", type: "result", subtype: "success", is_error: false }]],
    liveMs: 7500, exitCode: 0,
  });
  try {
    const r = await phase(s, ["-ResultGraceSeconds", "4"]);
    assert.equal(r.status, 0, r.stdout);
    assert.equal(endedByRun(r.stdout), null, r.stdout);
    // the background command is still found and stopped as the session exits
    assert.deepEqual(leftRunning(r.stdout).filter((l) => l.pid === s.bgPid()).map((l) => l.stopped), [true], r.stdout);
  } finally { kill(s.bgPid()); fs.rmSync(s.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
});

test("ended-by-the-run lines parse", () => {
  assert.equal(endedByRun("x\nsession ended by the run: 11 s after its result\nleft running, stopped: 1 a b\n"), 11);
  assert.equal(endedByRun("nothing here"), null);
  assert.equal(endedByRun(undefined), null);
});

test("what the session keeps outlives the run that started the phase (the session's job isn't nested in node's)",
  { skip: !WINDOWS && "session.ps1 is Windows PowerShell" }, async () => {
  // node puts a non-detached child in a job that kills its members when node exits; run.mjs starts each phase that way
  const s = standIn({ waitMs: 3000, childArg: "serve.mjs", childMs: 120000 });
  const runner = path.join(s.dir, "runner.mjs");
  fs.writeFileSync(runner, `import { pathToFileURL } from "node:url";
const { runToExit } = await import(pathToFileURL(${JSON.stringify(path.join(SCRIPTS, "exit-wait.mjs"))}).href);
const r = await runToExit("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ${JSON.stringify(path.join(SCRIPTS, "session.ps1"))},
  "-Exe", process.execPath, "-Arguments", ${JSON.stringify(s.script)}, "-Log", ${JSON.stringify(path.join(s.dir, "s.jsonl"))}, "-WorkDir", ${JSON.stringify(os.tmpdir())}], { echo: true });
process.exit(r.status);
`);
  try {
    const r = await runToExit(process.execPath, [runner], { echo: false });
    assert.equal(r.status, 0, r.stdout);
    assert.deepEqual(leftRunning(r.stdout).map((l) => [l.pid, l.stopped]), [[s.childPid(), false]], r.stdout);
    await new Promise((res) => setTimeout(res, 1500));
    assert.ok(alive(s.childPid()), "the kept review page server should outlive the runner");
  } finally { kill(s.childPid()); fs.rmSync(s.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
});

test("a background task's news after the result, with no new turn, doesn't clear the wait",
  { skip: !WINDOWS && "session.ps1 is Windows PowerShell" }, async () => {
  const s = backgrounding({ after: [[1000, { type: "system", subtype: "task_notification" }], [1500, { type: "system", subtype: "background_tasks_changed", tasks: [] }]] });
  try {
    const r = await phase(s, ["-ResultGraceSeconds", "3"]);
    const took = Date.now() - s.resultAt();
    // a cleared wait would leave the stand-in its full 60 s after the result
    assert.ok(took < s.liveMs / 2, `took ${took} ms after the result`);
    assert.equal(r.status, 0, r.stdout);
    // ended within the 3 s grace asked for, plus a look or two (see above)
    assert.ok(endedByRun(r.stdout) >= 3 && endedByRun(r.stdout) <= 8, r.stdout);
  } finally { kill(s.bgPid()); fs.rmSync(s.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
});
