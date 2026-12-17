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

const CORE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "open-studio-pro", "scripts", "launch-core.ps1");
const win = process.platform === "win32";
const opts = { skip: !win, timeout: 120000 };
let root, exe, n = 0;

// ended at the limit: on the old code a stopped stand-in means waiting 5 minutes for its lock
function ps(lines, timeout = 60000) {
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", [`. '${CORE}'`, ...lines].join("\n")], { encoding: "utf8", timeout });
  return { status: r.status, out: r.stdout + r.stderr };
}
const app = () => { const dir = path.join(root, `app ${++n}`); fs.mkdirSync(dir); const mpr = path.join(dir, "App.mpr"); fs.writeFileSync(mpr, ""); return { mpr, lock: `${mpr}.lock` }; };
const writeLock = (a, pid) => { fs.writeFileSync(a.lock, JSON.stringify({ SessionId: "left-by-a-crash", ProcessId: pid })); const old = new Date(Date.now() - 3600e3); fs.utimesSync(a.lock, old, old); };
const deadPid = () => spawnSync(process.execPath, ["-e", ""]).pid;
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
  for (const text of ["", "\0\0\0\0", "not json", '{"SessionId":"x"}', '{"ProcessId":0}', '{"ProcessId":"12"}']) {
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
  refused(a, ["function Get-CimInstance { param($c, $Filter) if ($Filter -like 'ProcessId*') { throw 'Access denied' } }"], /process list can't be read \(Access denied\)/);
  refused(a, ["function Get-CimInstance { }", "function Get-Process { [CmdletBinding()] param($Id) Write-Error 'Access is denied' }"], /can't be looked up/);
  // an elevated Studio Pro shows neither its path nor what it was started on
  refused(a, ["function Get-CimInstance { param($c, $Filter) if ($Filter -like 'Name*') { [pscustomobject]@{ ProcessId = 77; Name = 'studiopro.exe'; ExecutablePath = $null; CommandLine = $null } } }"], /pid 77 doesn't show which app/);
});
