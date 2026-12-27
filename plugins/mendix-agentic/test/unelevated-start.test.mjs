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
import { DEAD_PID } from "./temp-helpers.mjs";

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
  // ScheduledTasks' commands are functions: load the module first, or its import replaces the stand-in.
  // The program is a copy of cmd.exe under a name nothing else starts (SPB-223). The late-start look counts every
  // process of the program's name started since the call whose command line holds the arguments, and also one whose
  // command line or path it can't read (another run's elevated process), which is the safe choice for a real launch.
  // With cmd.exe itself, another full run's cmd.exe was counted as this task starting late.
  const own = fs.mkdtempSync(path.join(os.tmpdir(), "spb-223-never-"));
  const neverExe = path.join(own, `spb223never${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}.exe`);
  fs.copyFileSync(CMD, neverExe);
  let never;
  try {
    never = ps(["Import-Module ScheduledTasks", "$script:UnelevatedStartSeconds = 1", "function Test-UserSignedIn { $true }", "function Start-ScheduledTask { }",
      "try { $ok = Start-Unelevated $env:SPB206_EXE $env:SPB206_ARGS; \"OK $ok\" } catch { \"THREW $($_.Exception.Message)\" }", LEFT],
      { env: { SPB206_EXE: neverExe, SPB206_ARGS: "/c exit 0" } });
  } finally { fs.rmSync(own, { recursive: true, force: true }); }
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

// review 2 of SPB-206: query.exe's stderr ("No User exists for *" with no session, an RPC error) never stops a launch
// whose $ErrorActionPreference is 'Stop'; a stand-in query.exe (found through SystemRoot) says each thing
test("Test-UserSignedIn under ErrorActionPreference Stop: no user is $false, another error $null, this user's session $true, another user at the screen $null (exit 1) or $false (exit 0); Start-Unelevated then falls back", { skip: !win, timeout: 180000 }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb-206-query-"));
  try {
    fs.mkdirSync(path.join(root, "System32"));
    const src = path.join(root, "q.cs");
    fs.writeFileSync(src, `using System; class Q { static int Main() { string m = Environment.GetEnvironmentVariable("QUERY_MODE");
      if (m == "nouser") { Console.Error.WriteLine("No User exists for *"); return 1; }
      // SPB-215: another user at the screen, this user signed in nowhere: their session is listed, with or without exit 1
      if (m == "other" || m == "other0") { Console.WriteLine(" USERNAME              SESSIONNAME        ID  STATE   IDLE TIME  LOGON TIME");
        Console.WriteLine(">someoneelse           console             1  Active       1  12/17/2026 2:09 AM"); return m == "other" ? 1 : 0; }
      if (m == "rpc") { Console.Error.WriteLine("Error 0x000006BA enumerating sessionnames"); Console.Error.WriteLine("Error [1722]:The RPC server is unavailable."); return 1; }
      Console.WriteLine(" USERNAME              SESSIONNAME        ID  STATE   IDLE TIME  LOGON TIME");
      Console.WriteLine(">" + Environment.GetEnvironmentVariable("USERNAME") + "                console             1  Active       1  12/17/2026 2:09 AM"); return 0; } }`);
    const exe = path.join(root, "System32", "query.exe");
    const c = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", "Add-Type -Path $env:Q_SRC -OutputAssembly $env:Q_EXE -OutputType ConsoleApplication"],
      { encoding: "utf8", env: { ...process.env, Q_SRC: src, Q_EXE: exe } });
    assert.ok(fs.existsSync(exe), c.stdout + c.stderr);
    const run = (mode, lines) => ps(["$ErrorActionPreference = 'Stop'", "Import-Module ScheduledTasks", `$env:SystemRoot = '${root}'`, ...lines], { env: { QUERY_MODE: mode } });
    for (const [mode, want] of [["nouser", "False"], ["rpc", ""], ["session", "True"], ["other", ""], ["other0", "False"]]) {
      const r = run(mode, ["$r = Test-UserSignedIn", "\"R [$r]\""]);
      assert.equal(r.status, 0, `${mode}: ${r.out}`);
      assert.match(r.out, new RegExp(`^R \\[${want}\\]$`, "m"), `${mode}: ${r.out}`);
    }
    const r = run("nouser", [`$ok = Start-Unelevated '${CMD}' '/c exit 0'`, "\"OK $ok\"", LEFT]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /WARN \S+ has no session on this machine/);
    assert.match(r.out, /^OK False$/m);
    assert.match(r.out, /^LEFT 0$/m);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// review 2 of SPB-206: a "%" would be expanded by Task Scheduler (Start-Process doesn't), so that start falls back
test("a '%' in the arguments, program or folder keeps the start off the task route, with no task made", { skip: !win, timeout: 120000 }, () => {
  const r = ps(["function Test-UserSignedIn { $true }", "$ok = Start-Unelevated $env:SPB206_EXE $env:SPB206_ARGS", "\"OK $ok\"", LEFT],
    { env: { SPB206_EXE: CMD, SPB206_ARGS: "/c echo 100%USERNAME%done" } });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /WARN a '%' in the program, its arguments or its folder would be read by Task Scheduler as a variable/);
  assert.match(r.out, /^OK False$/m);
  assert.match(r.out, /^LEFT 0$/m);
});

// review 2 of SPB-206: a task left by a launcher killed before its clean-up is removed by the next start; a live
// launcher's is kept
test("start tasks whose launcher is gone are removed; one whose launcher runs is kept", { skip: !win, timeout: 120000 }, () => {
  const dead = DEAD_PID;
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const gone = `mendix-agentic start ${dead} ${id}`, live = `mendix-agentic start ${process.pid} ${id}`;
  const reg = (n) => `$null = Register-ScheduledTask -TaskName '${n}' -Action (New-ScheduledTaskAction -Execute '${CMD}' -Argument '/c exit 0') -Principal (New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited)`;
  try {
    const r = ps([reg(gone), reg(live), "Remove-OrphanStartTasks",
      `"GONE $(@(Get-ScheduledTask -TaskName '${gone}' -ErrorAction SilentlyContinue).Count)"`, `"LIVE $(@(Get-ScheduledTask -TaskName '${live}' -ErrorAction SilentlyContinue).Count)"`]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, new RegExp(`removed a start task a killed launcher left: ${gone}`));
    assert.match(r.out, /^GONE 0$/m);
    assert.match(r.out, /^LIVE 1$/m);
  } finally { ps([`foreach ($n in '${gone}', '${live}') { Unregister-ScheduledTask -TaskName $n -Confirm:$false -ErrorAction SilentlyContinue }`]); }
});

// review 2 of SPB-206: a late start is this launch's program only when its command line carries this launch's
// arguments; the same program opened by hand on something else isn't counted
test("Get-StartedSince counts the program started with these arguments, not the same program started with others", { skip: !win, timeout: 120000 }, () => {
  const a = `SPB206-MINE-${crypto.randomUUID()}`, b = `SPB206-OTHER-${crypto.randomUUID()}`;
  const r = ps(["$since = (Get-Date).AddSeconds(-1)",
    "$pa = Start-Process $env:SPB206_EXE -ArgumentList $env:SPB206_A -WindowStyle Hidden -PassThru",
    "$pb = Start-Process $env:SPB206_EXE -ArgumentList $env:SPB206_B -WindowStyle Hidden -PassThru",
    "Start-Sleep -Milliseconds 800",
    "$got = @(Get-StartedSince $env:SPB206_EXE $since $env:SPB206_A | ForEach-Object { $_.ProcessId })",
    "foreach ($p in $pa, $pb) { cmd.exe /c \"taskkill /PID $($p.Id) /T /F >nul 2>&1\" }",
    // the answer is the last line (SPB-223): PowerShell's exit code is its last command's, and taskkill /T can
    // exit non-zero on a loaded machine (a child gone between its list and its kill), which made status 1 here
    "\"MINE $($got -contains $pa.Id) OTHER $($got -contains $pb.Id)\""],
    { env: { SPB206_EXE: CMD, SPB206_A: `/c ping -n 20 127.0.0.1 >nul & rem ${a}`, SPB206_B: `/c ping -n 20 127.0.0.1 >nul & rem ${b}` } });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /^MINE True OTHER False$/m);
});

// SPB-215: the docs don't claim the normal-level start never blocks; it does after a fallback to an elevated start
test("open-studio-pro's SKILL.md says the start doesn't block a normal-level launcher unless it fell back to elevated, with a warning", () => {
  const skill = fs.readFileSync(path.join(ROOT, "skills", "open-studio-pro", "SKILL.md"), "utf8").replace(/\s+/g, " ");
  assert.doesNotMatch(skill, /never blocks a normal-level launcher/);
  assert.match(skill, /doesn't block a normal-level launcher like the boxes' sign-in opener, unless it fell back to an elevated start, which it warns about/);
  const core = fs.readFileSync(CORE, "utf8");
  assert.match(core, /WARN starting Studio Pro elevated, as this session is: until it closes, a normal-level launcher/, "the warning the doc points at");
});
