// SPB-120: an .mpr.lock a crash left behind, whose process is gone or isn't Studio Pro any more, is reported and removed
// before a launch (launch-core.ps1 Get-LockState, Remove-StaleLock, Start-AppInStudioPro); a live one, or one that can't
// be told, is refused and left alone. Studio Pro is a small stand-in program, built into a temp folder under a version no
// Studio Pro has (99.0.0), that treats a lock as 11.12.6's FileLocker does. No real Studio Pro is started or closed.
// Run with: node --test plugins/mendix-agentic/test/stale-lock.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEAD_PID } from "./temp-helpers.mjs";

const CORE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "open-studio-pro", "scripts", "launch-core.ps1");
const win = process.platform === "win32";
const opts = { skip: !win, timeout: 120000 };
let root, exe, n = 0;

// SPB-209: the list of running Studio Pros is only this run's stand-ins (those under its own temp folder). Another test
// run's stand-in, or a Studio Pro elevated or exiting whose path and command line can't be read, would otherwise make
// a lock this run expects to be stale look as if it may be held. A test that stands in its own Get-CimInstance replaces
// this one (the last defined wins).
const onlyOurs = () => `function Get-CimInstance { [CmdletBinding()] param([Parameter(Position = 0)]$ClassName, $Filter)
  $all = @(CimCmdlets\\Get-CimInstance @PSBoundParameters)
  if ($Filter -like 'Name=*') { $all | Where-Object { "$($_.ExecutablePath)".StartsWith('${root}\\', [StringComparison]::OrdinalIgnoreCase) } } else { $all } }`;
// ended at the limit: on the old code a stopped stand-in means waiting 5 minutes for its lock
function ps(lines, timeout = 60000) {
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", [`. '${CORE}'`, "$script:ProcessQueryPauseSeconds = 0", onlyOurs(), ...lines].join("\n")], { encoding: "utf8", timeout });
  return { status: r.status, out: r.stdout + r.stderr };
}
// SPB-209: Studio Pro's lock check counts any running Studio Pro whose command line names an .mpr of the same file name,
// so every app's file name carries this run's own id: a stand-in another test run (on this machine, at the same time)
// started can't be taken for one of this run's
const run = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
// a tag in the file name tells the stand-in how to behave: "nolock" never writes the lock, "slowlock" writes it 4 s in,
// "dies" exits 1.5 s in without one (SPB-227)
const app = (tag = "") => { const dir = path.join(root, `app ${++n}`); fs.mkdirSync(dir); const mpr = path.join(dir, `App ${run} ${n}${tag}.mpr`); fs.writeFileSync(mpr, ""); return { mpr, lock: `${mpr}.lock` }; };
const writeLock = (a, pid) => { fs.writeFileSync(a.lock, JSON.stringify({ SessionId: "left-by-a-crash", ProcessId: pid })); const old = new Date(Date.now() - 3600e3); fs.utimesSync(a.lock, old, old); };
const deadPid = () => DEAD_PID;
// a running process that refuses to say whether it has exited, as the crash's did: a Windows service's or session's
const refusingPid = () => Number(ps(["foreach ($p in Get-Process) { if ($p.Id -gt 4 -and $p.ProcessName -ne 'studiopro') { try { $null = [Diagnostics.Process].GetProperty('HasExited').GetValue($p) } catch { $p.Id; break } } }"]).out.trim()) || null;
const launch = (a) => ps([`$o = Start-AppInStudioPro '${exe}' @() '${a.mpr}' 'the app'`, "\"OWNER $($o.Id)\""]);
const kill = (pid) => { try { process.kill(pid); } catch {} };

before(() => {
  if (!win) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), "spb-120-"));
  exe = path.join(root, "Mendix", "99.0.0", "modeler", "studiopro.exe");
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  const cs = `using System; using System.Diagnostics; using System.IO; using System.Text.RegularExpressions; using System.Threading;
class StandIn { static int Main(string[] a) {
  string mpr = a[a.Length - 1], l = mpr + ".lock";
  if (mpr.Contains("nolock")) { Thread.Sleep(60000); return 0; }
  if (mpr.Contains("dies")) { Thread.Sleep(1500); return 4; }
  if (mpr.Contains("slowlock")) Thread.Sleep(4000);
  if (File.Exists(l)) {
    int id = int.Parse(Regex.Match(File.ReadAllText(l), "ProcessId\\":(\\\\d+)").Groups[1].Value);
    try { if (!Process.GetProcessById(id).HasExited) { File.WriteAllText(mpr + ".oops", "locked"); return 2; } }
    catch (ArgumentException) { }
    catch (Exception e) { File.WriteAllText(mpr + ".oops", e.Message); return 3; }
  }
  File.WriteAllText(l, "{\\"SessionId\\":\\"new\\",\\"ProcessId\\":" + Process.GetCurrentProcess().Id + "}");
  Thread.Sleep(60000); return 0; } }`;
  const src = path.join(root, "StandIn.cs"); fs.writeFileSync(src, cs);
  const r = ps([`Add-Type -TypeDefinition (Get-Content -LiteralPath '${src}' -Raw) -OutputAssembly '${exe}' -OutputType WindowsApplication`]);
  assert.ok(fs.existsSync(exe), r.out);
});
after(() => { if (root) fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

test("a lock naming a process that refuses to be asked (the 2026-12-11 crash's 'Access is denied') is removed and the app opens", opts, (t) => {
  const pid = refusingPid();
  if (!pid) return t.skip("every process answers here (run as administrator?)");
  const a = app(); writeLock(a, pid);
  const r = launch(a);
  assert.equal(fs.existsSync(`${a.mpr}.oops`), false, "the stand-in wasn't stopped by the lock");
  const owner = Number((r.out.match(/OWNER (\d+)/) || [])[1]);
  kill(owner);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out.replace(/\r?\n/g, ""), new RegExp(`stale lock: removed .*names pid ${pid}, which is now .*not Studio Pro`));
  assert.equal(JSON.parse(fs.readFileSync(a.lock, "utf8")).ProcessId, owner, "the lock is the new one's");
});

test("a lock naming a process that isn't running, or a running one that isn't Studio Pro, is stale: said and removed", opts, () => {
  for (const [pid, why] of [[deadPid(), "isn't running"], [process.pid, "is now node, not Studio Pro"]]) {
    const a = app(); writeLock(a, pid);
    const r = ps([`"STATE $((Get-LockState '${a.mpr}').state)"`, `"PROBLEMS $(@(Get-OpenProblems '99.0.1' '${a.mpr}' 'the app' $true).Count)"`, `Remove-StaleLock '${a.mpr}' 'the app'`]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /STATE stale/);
    assert.ok(r.out.includes(`stale lock: removed ${a.lock} names pid ${pid}, which ${why}`), r.out);
    assert.equal(fs.existsSync(a.lock), false);
  }
  const none = app();
  assert.equal(ps([`Remove-StaleLock '${none.mpr}' 'x'`]).out.trim(), "", "no lock: nothing said, nothing thrown");
});

test("a live lock is refused and kept, and nothing is started", opts, async () => {
  const a = app();
  const sp = spawn(exe, [a.mpr]);
  try {
    for (let i = 0; i < 100 && !fs.existsSync(a.lock); i++) await new Promise((r) => setTimeout(r, 100));
    const text = fs.readFileSync(a.lock, "utf8");
    const p = ps([`@(Get-OpenProblems '99.0.0' '${a.mpr}' 'the app' $true)`]);
    assert.match(p.out, new RegExp(`the app is already open \\(studiopro pid ${sp.pid}\\)`));
    const r = launch(a);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.out.replace(/\s+/g, " "), /names a running Studio Pro/);
    assert.equal(fs.readFileSync(a.lock, "utf8"), text);
    assert.equal(fs.existsSync(`${a.mpr}.oops`), false, "no second one was started");
    // the same lock with a stale pid in it, while that Studio Pro was started on this app: can't be told
    writeLock(a, deadPid());
    const q = ps([`Remove-StaleLock '${a.mpr}' 'the app'`]);
    assert.notEqual(q.status, 0);
    assert.match(q.out.replace(/\s+/g, " "), new RegExp(`pid ${sp.pid} was started on this app`));
    assert.equal(fs.existsSync(a.lock), true);
  } finally { sp.kill(); }
});

test("when it can't be told, the lock is refused and kept: unreadable, no process, or Windows won't say", opts, () => {
  const refused = (a, pre, re) => {
    const r = ps([...pre, `@(Get-OpenProblems '99.0.0' '${a.mpr}' 'the app' $true) | ForEach-Object { "P: $_" }`, `Remove-StaleLock '${a.mpr}' 'the app'`]);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.out, /P: the app may be open: /);
    assert.match(r.out.replace(/\s+/g, " "), re);
    assert.equal(fs.existsSync(a.lock), true);
  };
  const bad = [];
  for (const text of ["not json", '{"SessionId":"x"}', '{"ProcessId":0}', '{"ProcessId":"12"}']) {
    const a = app(); fs.writeFileSync(a.lock, text); bad.push(a);
  }
  const r = ps(bad.flatMap((a) => [`@(Get-OpenProblems '99.0.0' '${a.mpr}' 'the app' $true) | ForEach-Object { "P: $_" }`, `try { Remove-StaleLock '${a.mpr}' 'the app' } catch { 'THREW' }`]));
  assert.equal((r.out.match(/P: the app may be open: .*names no process/g) || []).length, bad.length, r.out);
  assert.equal((r.out.match(/THREW/g) || []).length, bad.length, r.out);
  for (const a of bad) assert.equal(fs.existsSync(a.lock), true);
  const held = app(); writeLock(held, deadPid());
  refused(held, [`$h = [IO.File]::Open('${held.lock}', 'Open', 'ReadWrite', 'None')`], /can't be read/);
  const a = app(); writeLock(a, deadPid());
  // the process list failing for the lock's pid (the list of Studio Pros still answers)
  refused(a, ["function Get-CimInstance { param($c, $Filter) if ($Filter -like 'ProcessId*') { throw 'Access denied' } }"], /process list couldn't be read \(ProcessId=\d+; 7 tries over about 0 s\): Access denied/);
  refused(a, ["function Get-CimInstance { }", "function Get-Process { [CmdletBinding()] param($Id) Write-Error 'Access is denied' }"], /can't be looked up/);
  // an elevated Studio Pro shows neither its path nor what it was started on
  refused(a, ["function Get-CimInstance { param($c, $Filter) if ($Filter -like 'Name*') { [pscustomobject]@{ ProcessId = 77; Name = 'studiopro.exe'; ExecutablePath = $null; CommandLine = $null } } }"], /pid 77 doesn't show which app/);
});

// review of SPB-120: a power loss leaves the lock empty or all zero bytes; that is stale too, unless a running Studio Pro
// names the app on its command line, however it wrote the path (full, relative, 8.3 short)
const named = (cmd) => [`function Get-CimInstance { param($c, $Filter) if ($Filter -like 'Name*') { [pscustomobject]@{ ProcessId = 88; Name = 'studiopro.exe'; ExecutablePath = 'C:\\Program Files\\Mendix\\11.12.6\\modeler\\studiopro.exe'; CommandLine = '${cmd.replaceAll("'", "''")}' } } }`];
test("an empty or all-zero lock is stale and removed; one a running Studio Pro may hold (by full, relative or short path) is refused", { ...opts, timeout: 240000 }, () => {
  for (const text of ["", "\0\0\0\0\0\0", "\r\n", "\uFEFF"]) {
    const a = app(); fs.writeFileSync(a.lock, text);
    const r = ps([`"STATE $((Get-LockState '${a.mpr}').state)"`, `@(Get-OpenProblems '99.0.0' '${a.mpr}' 'the app' $true) | ForEach-Object { "P: $_" }`, `Remove-StaleLock '${a.mpr}' 'the app'`]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /STATE stale/, JSON.stringify(text));
    assert.doesNotMatch(r.out, /P: /);
    assert.match(r.out.replace(/\s+/g, " "), /stale lock: removed .* is empty \(what a power loss leaves\)/);
    assert.equal(fs.existsSync(a.lock), false);
  }
  const dir = path.join(root, `Titan Time ${++n}`); fs.mkdirSync(path.join(dir, "main"), { recursive: true });
  const mpr = path.join(dir, "main", "Titan Timee.mpr"); fs.writeFileSync(mpr, "");
  const short = ps([`(New-Object -ComObject Scripting.FileSystemObject).GetFile('${mpr}').ShortPath`]).out.trim();
  const cmds = [`studiopro.exe "${mpr}"`, `studiopro.exe '${mpr}'`, `studiopro.exe "${mpr}\\"`, 'studiopro.exe "main\\Titan Timee.mpr"', `studiopro.exe --enable-automation-mode ${short}`, `studiopro.exe "${mpr.replaceAll("\\", "/").toUpperCase()}"`];
  // one PowerShell per lock text, each Studio Pro command line in turn (the last stand-in defined wins)
  for (const text of ["", JSON.stringify({ ProcessId: deadPid() })]) {
    fs.writeFileSync(`${mpr}.lock`, text);
    const r = ps(cmds.flatMap((cmd) => [...named(cmd), `try { Remove-StaleLock '${mpr}' 'the app'; 'REMOVED' } catch { "THREW $_" }`]));
    assert.equal((r.out.replace(/\s+/g, " ").match(/THREW [^]*?Studio Pro pid 88 was started on this app/g) || []).length, cmds.length, r.out);
    assert.doesNotMatch(r.out, /REMOVED/);
    assert.equal(fs.existsSync(`${mpr}.lock`), true);
  }
  // another app's Studio Pro doesn't keep a stale lock
  fs.writeFileSync(`${mpr}.lock`, "");
  const other = ps([...named('studiopro.exe "C:\\x\\SPB Throwaway.mpr"'), `Remove-StaleLock '${mpr}' 'the app'`]);
  assert.equal(other.status, 0, other.out);
  assert.equal(fs.existsSync(`${mpr}.lock`), false);
});

// review of SPB-120: at sign-in WMI can fail for a while; the process list is asked again before a launch refuses
test("the process list is asked again before refusing: two failures then an answer opens; failing every time refuses", opts, () => {
  const a = app();
  const flaky = (fails) => [`$script:calls = 0`, `function Get-CimInstance { $script:calls++; if ($script:calls -le ${fails}) { throw 'Invalid class' } }`];
  const ok = ps([...flaky(2), `"PROBLEMS $(@(Get-OpenProblems '99.0.0' '${a.mpr}' 'the app' $true).Count) after $script:calls"`]);
  assert.match(ok.out, /PROBLEMS 0 after 3/, ok.out);
  const down = ps([...flaky(99), `try { Get-OpenProblems '99.0.0' '${a.mpr}' 'the app' $true } catch { "THREW $_ after $script:calls" }`]);
  assert.match(down.out.replace(/\s+/g, " "), /THREW Windows' process list couldn't be read \(Name='studiopro\.exe'; 7 tries .*Invalid class after 7/, down.out);
  const core = fs.readFileSync(CORE, "utf8");
  assert.match(core, /\$script:ProcessQueryTries = 7\b/);
  assert.match(core, /\$script:ProcessQueryPauseSeconds = 5\b/, "about 30 s in all");
});

// SPB-227: the wait for the app's lock is counted from the launch, for -LockWaitMinutes (the project's
// launch.lockWaitMinutes, default 10); a success says how long it took, a timeout how long it waited and whether the
// Studio Pro it started is still running
test("a lock written late is waited for and its time given; none in time names the wait and the Studio Pro still running", { ...opts, timeout: 180000 }, () => {
  const slow = app(" slowlock");
  const ok = ps([`$o = Start-AppInStudioPro '${exe}' @() '${slow.mpr}' 'the app' 1`, `"OWNER $($o.Id) AFTER $($o.LockSeconds)"`]);
  const owner = Number((ok.out.match(/OWNER (\d+)/) || [])[1]);
  kill(owner);
  assert.equal(ok.status, 0, ok.out);
  const after = Number((ok.out.match(/AFTER (\d+)/) || [])[1]);
  assert.ok(after >= 4 && after < 60, ok.out);
  const none = app(" nolock");
  const t0 = Date.now();
  const r = ps([`try { Start-AppInStudioPro '${exe}' @() '${none.mpr}' 'the app' 0.1; 'OPENED' } catch { "THREW $_" }`,
    `@(Get-Process studiopro -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq '${exe}' } | ForEach-Object { "LEFT $($_.Id)" })`]);
  for (const m of r.out.matchAll(/LEFT (\d+)/g)) kill(Number(m[1]));
  const said = r.out.replace(/\s+/g, " ");
  assert.match(said, /THREW Timed out after \d+ s \(lock wait 0\.1 min\): the app's \.mpr\.lock wasn't rewritten by a running Studio Pro after the launch; the Studio Pro this launch started \(pid \d+\) is still running/, r.out);
  assert.match(said, /launch\.lockWaitMinutes/);
  assert.doesNotMatch(said, /OPENED/);
  assert.ok(Date.now() - t0 < 60000, "the short wait was kept");
  // a wait of 0 or less, or more than a day (1e10, infinity, NaN), or text, starts nothing (reviews of SPB-226 and SPB-227)
  for (const bad of ["0", "-1", "1e10", "[double]::PositiveInfinity", "[double]::NaN", "1441", "'text'", "@(5)"]) {
    const a = app();
    const z = ps([`try { Start-AppInStudioPro '${exe}' @() '${a.mpr}' 'the app' (${bad}); 'OPENED' } catch { "THREW $_" }`]);
    assert.match(z.out.replace(/\s+/g, " "), /THREW Not launching the app: the wait for its \.mpr\.lock must be a number of minutes more than 0 and at most 1440/, `${bad}: ${z.out}`);
    assert.equal(fs.existsSync(a.lock), false, bad);
  }
  // an explicit $null (or '') is the default, as no value is (review round 2 of SPB-227); a number as text is taken
  for (const given of ["$null", "''", "'0.2'"]) {
    const s = app(" slowlock");
    const r2 = ps([`$o = Start-AppInStudioPro '${exe}' @() '${s.mpr}' 'the app' (${given})`, `"OWNER $($o.Id)"`]);
    kill(Number((r2.out.match(/OWNER (\d+)/) || [])[1]));
    assert.equal(r2.status, 0, `${given}: ${r2.out}`);
    assert.match(r2.out, /OWNER \d+/, given);
  }
  // a launcher that names no wait gets the default, 10 minutes, counted from the launch
  const core = fs.readFileSync(CORE, "utf8");
  assert.match(core, /\$script:AppLockWaitMinutes = 10\b/);
  assert.match(core, /if \(\$null -eq \$given -or "\$given" -eq ''\) \{ \$LockWaitMinutes = \[double\]\$script:AppLockWaitMinutes \}/);
});

// review of SPB-226, for the suite's launcher: a Studio Pro of this launch that stops ends the wait after a short grace,
// not at the end of it; one of the same exe that ran before the launch doesn't count as this launch's
test("a Studio Pro that stops before the lock ends the wait early; one running before the launch isn't counted as this launch's", { ...opts, timeout: 180000 }, async () => {
  const other = app(" nolock");
  const earlier = spawn(exe, [other.mpr]);
  try {
    await new Promise((r) => setTimeout(r, 500));
    const dies = app(" dies");
    const t0 = Date.now();
    const r = ps(["$script:AppLockGoneGraceSeconds = 3", `try { Start-AppInStudioPro '${exe}' @() '${dies.mpr}' 'the app' 2; 'OPENED' } catch { "THREW $_" }`]);
    const said = r.out.replace(/\s+/g, " ");
    assert.match(said, /THREW Studio Pro stopped \d+ s after the launch, before the app's \.mpr\.lock named it: no Studio Pro this launch started is running \(it crashed or was closed; see its log\)/, r.out);
    assert.ok(Date.now() - t0 < 60000, `ended early, not at the 2-minute wait (${Date.now() - t0} ms)`);
    assert.ok(earlier.exitCode === null, "the earlier stand-in was still running, and wasn't counted");
    // the filter on its own: the same exe not running before; another exe or a pid from before doesn't count
    const f = ps([`(Get-LaunchedStudioPros '${exe}' @(1) @([pscustomobject]@{ Id = 1; Path = '${exe}' }, [pscustomobject]@{ Id = 2; Path = '${exe.toUpperCase()}' }, [pscustomobject]@{ Id = 3; Path = 'C:\\Program Files\\Mendix\\11.17.0\\modeler\\studiopro.exe' })) -join ','`]);
    assert.equal(f.out.trim(), "2", f.out);
  } finally { kill(earlier.pid); }
  const core = fs.readFileSync(CORE, "utf8");
  assert.match(core, /\$script:AppLockGoneGraceSeconds = 30\b/);
  assert.match(core, /\$script:AppLockWaitMaxMinutes = 1440\b/);
});
