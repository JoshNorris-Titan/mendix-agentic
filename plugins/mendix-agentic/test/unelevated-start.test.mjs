// SPB-206: from an elevated session (Claude Code runs elevated on the studio boxes), Studio Pro is started at normal
// level, through a one-off Task Scheduler task whose action is the program itself (no PowerShell command line carries its
// arguments, so its token never reaches the Windows PowerShell event log), so a normal-level launcher (the boxes' sign-in opener) can still read its
// path; and the "version can't be read" refusal says why and what fixes it.
// The live check runs only in an elevated session on Windows; it starts cmd.exe, never Studio Pro.
// Run with: node --test plugins/mendix-agentic/test/unelevated-start.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CORE = path.join(ROOT, "skills", "open-studio-pro", "scripts", "launch-core.ps1");
const PLAN_OPEN_APP = path.join(ROOT, "..", "..", "planning", "tools", "open-app.ps1");
const win = process.platform === "win32";
// env: values passed to the script by environment, never on a command line (a PowerShell command line is logged)
function ps(lines, { timeout = 120000, env = {} } = {}) {
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", [`. '${CORE}'`, ...lines].join("\n")], { encoding: "utf8", timeout, env: { ...process.env, ...env } });
  return { status: r.status, out: r.stdout + r.stderr };
}
const elevated = win && /S-1-16-12288/.test(spawnSync(path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "whoami.exe"), ["/groups"], { encoding: "utf8" }).stdout ?? "");

test("a Studio Pro whose version can't be read is refused with the reason and the fix", { skip: !win, timeout: 120000 }, () => {
  const r = ps(["function Get-CimInstance { @([pscustomobject]@{ ProcessId = 12; ExecutablePath = $null; CommandLine = $null }) }",
    "Get-OpenProblems '11.12.6' 'C:\\nowhere\\App.mpr' 'the app' $true ''"]);
  assert.equal(r.status, 0, r.out);
  const line = r.out.replace(/\s+/g, " ");
  assert.match(line, /A Studio Pro whose version can't be read is open \(pid 12\): it runs elevated \(started from an elevated session, such as an agent's or 'Run as administrator'\) or as another user/);
  assert.match(line, /Close it first \(in its own window, or from the session that opened it\), or run this launch from an elevated PowerShell, which can see it\./);
});

const CMD = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "cmd.exe");
// the tasks this run made: "mendix-agentic start <the PowerShell's pid> <id>", counted after the call
const LEFT = "\"LEFT $(@(Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object { $_.TaskName -like \"mendix-agentic start $PID *\" }).Count)\"";
const tagged = (tag) => Number(spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command",
  `@(Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" | Where-Object { $_.CommandLine -like '*' + $env:SPB206_TAG + '*' }).Count`],
  { encoding: "utf8", env: { ...process.env, SPB206_TAG: tag } }).stdout.trim());
const wait = (ms) => spawnSync(process.execPath, ["-e", `setTimeout(() => {}, ${ms})`]);

test("every Studio Pro start goes through Start-StudioProProcess, which starts at normal level when the session is elevated", () => {
  const s = fs.readFileSync(CORE, "utf8");
  const fn = s.slice(s.indexOf("function Start-AppInStudioPro"), s.indexOf("function Get-McpFix"));
  assert.match(fn, /Start-StudioProProcess \$StudioPro \(\(@\(\$ArgList\) \+ "`"\$Mpr`""\) -join ' '\)/);
  assert.doesNotMatch(fn, /Start-Process/);
  const start = s.slice(s.indexOf("function Start-StudioProProcess"), s.indexOf("function Start-AppInStudioPro"));
  assert.match(start, /if \(Test-Elevated\) \{\r?\n\s+if \(Start-Unelevated \$StudioPro \$Arguments\)/);
  // the task is a normal-level, signed-in-session one, removed however the start ends
  assert.match(s, /New-ScheduledTaskPrincipal -UserId [^\n]* -LogonType Interactive -RunLevel Limited/);
  assert.match(s, /\} finally \{ if \(-not \$removed\) \{ Unregister-ScheduledTask -TaskName \$name -Confirm:\$false/);
  if (fs.existsSync(PLAN_OPEN_APP)) {
    const plan = fs.readFileSync(PLAN_OPEN_APP, "utf8");
    assert.match(plan, /try \{ Start-StudioProProcess \$studioPro /);
    assert.doesNotMatch(plan, /Start-Process \$studioPro/);
  }
});

test("Start-Unelevated runs the program itself as the task's action: no PowerShell, no time limit; the launch's folder", () => {
  const s = fs.readFileSync(CORE, "utf8");
  const fn = s.slice(s.indexOf("function Start-Unelevated"), s.indexOf("function Start-StudioProProcess"));
  assert.match(fn, /\$actionArgs = @\{ Execute = \$FilePath \}/);
  assert.doesNotMatch(fn, /powershell|EncodedCommand/i, "no PowerShell command line carries the arguments");
  assert.match(fn, /-ExecutionTimeLimit \(\[TimeSpan\]::Zero\)/, "the task never stops the program");
  assert.match(fn, /\[string\]\$WorkingDirectory = \(Get-Location\)\.ProviderPath/);
  assert.doesNotMatch(fn, /Stop-ScheduledTask/, "a program that has begun is never stopped");
});

test("with no session for this user, or a task that can't be made, it falls back to the elevated start and says so", { skip: !win, timeout: 120000 }, () => {
  const r = ps(["function Test-UserSignedIn { $false }", "function Test-Elevated { $true }",
    `$r = Start-Unelevated '${CMD}' '/c exit 0'`, "\"RESULT $r\"", LEFT,
    `Start-StudioProProcess '${CMD}' '/c exit 0'`]);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /WARN \S+ has no session on this machine \(signed in over SSH only\?\), so a normal-level task can't run/);
  assert.match(r.out, /^RESULT False$/m);
  assert.match(r.out, /^LEFT 0$/m, "no task made");
  assert.match(r.out, /WARN starting Studio Pro elevated, as this session is/);
});

test("from an elevated session, the program runs at normal (Medium) level in the given folder, its task is removed, and its arguments reach no event log", { skip: !elevated && "needs an elevated session on Windows", timeout: 180000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spb-206-"));
  const out = path.join(dir, "groups.txt");
  const fake = `FAKETOKEN-${crypto.randomUUID()}`;
  try {
    const t0 = new Date(Date.now() - 2000).toISOString();
    const r = ps(["$ok = Start-Unelevated $env:SPB206_EXE $env:SPB206_ARGS $env:SPB206_DIR", "\"OK $ok\"", LEFT], {
      env: { SPB206_EXE: CMD, SPB206_ARGS: `/c (cd & whoami /groups) > "${out}" & rem ${fake}`, SPB206_DIR: dir } });
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /^OK True$/m, r.out);
    assert.match(r.out, /^LEFT 0$/m, "the task this run made is gone");
    const deadline = Date.now() + 20000;
    while (!fs.existsSync(out) && Date.now() < deadline) wait(300);
    wait(500);
    const text = fs.readFileSync(out, "utf8");
    assert.equal(text.split(/\r?\n/)[0].trim().toLowerCase(), dir.toLowerCase(), "it runs in the folder given");
    assert.match(text, /S-1-16-8192/, "Medium Mandatory Level");
    assert.doesNotMatch(text, /S-1-16-12288/, "not High");
    // the arguments (with the stand-in token) are in no event log a signed-in user can read
    const logs = ["Windows PowerShell", "Microsoft-Windows-PowerShell/Operational", "Microsoft-Windows-TaskScheduler/Operational", "System", "Application"];
    const q = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command",
      "foreach ($l in $env:SPB206_LOGS -split ';') { $n = @(Get-WinEvent -FilterHashtable @{ LogName = $l; StartTime = [datetime]$env:SPB206_T0 } -ErrorAction SilentlyContinue | Where-Object { $_.Message -like ('*' + $env:SPB206_FAKE + '*') }).Count; \"$l=$n\" }"],
      { encoding: "utf8", env: { ...process.env, SPB206_LOGS: logs.join(";"), SPB206_T0: t0, SPB206_FAKE: fake } });
    for (const l of logs) assert.match(q.stdout, new RegExp(`^${l.replace(/[/]/g, "\\/")}=0$`, "m"), q.stdout);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// review of SPB-206: a task that hasn't run in time is removed (which drops a waiting run, never stops one that began),
// and the answer says what really happened. Start-ScheduledTask is stood in for: one that never runs the task (as with
// no session to run in), and one where the program starts by itself just as the wait ends.
test("a task that hasn't run in time is removed: nothing started is a fall-back, a late start is named as an error", { skip: !win, timeout: 180000 }, () => {
  // ScheduledTasks' commands are functions: load the module first, or its import replaces the stand-in
  const never = ps(["Import-Module ScheduledTasks", "$script:UnelevatedStartSeconds = 1", "function Test-UserSignedIn { $true }", "function Start-ScheduledTask { }",
    "try { $ok = Start-Unelevated $env:SPB206_EXE $env:SPB206_ARGS; \"OK $ok\" } catch { \"THREW $($_.Exception.Message)\" }", LEFT],
    { env: { SPB206_EXE: CMD, SPB206_ARGS: "/c exit 0" } });
  assert.equal(never.status, 0, never.out);
  assert.match(never.out, /WARN the normal-level task didn't run within 1 s \(state Ready\); it was removed and nothing started/);
  assert.match(never.out, /^OK False$/m);
  assert.match(never.out, /^LEFT 0$/m);
  const tag = `SPB206-LATE-${crypto.randomUUID()}`;
  const late = ps(["Import-Module ScheduledTasks", "$script:UnelevatedStartSeconds = 1", "function Test-UserSignedIn { $true }",
    "function Start-ScheduledTask { Start-Process $env:SPB206_EXE -ArgumentList $env:SPB206_ARGS -WindowStyle Hidden }",
    "try { $ok = Start-Unelevated $env:SPB206_EXE $env:SPB206_ARGS; \"OK $ok\" } catch { \"THREW $($_.Exception.Message)\" }", LEFT],
    { env: { SPB206_EXE: CMD, SPB206_ARGS: `/c ping -n 40 127.0.0.1 >nul & rem ${tag}` } });
  assert.equal(late.status, 0, late.out);
  assert.match(late.out, /^THREW The normal-level task started .*cmd\.exe late \(pid \d+[^)]*\), after this launch had stopped waiting \(1 s\): it runs outside this launch's checks; close it and launch again$/m, late.out);
  assert.match(late.out, /^LEFT 0$/m);
  const pid = Number(/late \(pid (\d+)/.exec(late.out)?.[1]);
  try { assert.equal(tagged(tag), 1, "the late program was left running, not stopped"); }
  finally { if (pid) spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"]); } // this test's own cmd.exe and ping
});
