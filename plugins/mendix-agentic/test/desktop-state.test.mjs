// SPB-190: Studio Pro's menus can't open in a disconnected Windows session (Remote Desktop closed or dropped), and the
// suite said "Version Control > Commit* not found". The scripts now name the desktop as the reason and do nothing.
// Nothing here opens Studio Pro or touches a real session: the scripts run from a copy whose session state is a stand-in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UNSETTLED, issuePass } from "../lib/vc-pass.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const AUTO = path.join("skills", "autonomous", "scripts");
const win = process.platform === "win32";
const read = (f) => fs.readFileSync(path.join(PLUGIN, AUTO, f), "utf8").replace(/\r\n/g, "\n");
const temp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "desktop-state-")); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); return d; };
const run = (args, env = {}) => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", ...args],
  { encoding: "utf8", timeout: 60000, windowsHide: true, env: { ...process.env, ...env } });

// a copy of the scripts: no real input lock, the session state as given, "Studio Pro" this PowerShell, and, after
// ui.ps1's own functions, whatever `extra` replaces
function scripts(t, state, extra = "") {
  const d = temp(t);
  fs.cpSync(path.join(PLUGIN, AUTO), d, { recursive: true });
  fs.appendFileSync(path.join(d, "input-lock.ps1"), "\nfunction Assert-UiInputLock { }\nfunction Exit-UiInputLock { }\n");
  fs.appendFileSync(path.join(d, "desktop-state.ps1"), `\nfunction Get-DesktopState([int]$session) { '${state}' }\n`);
  fs.appendFileSync(path.join(d, "ui.ps1"), `\nfunction Get-MprStudioPro($m) { Get-Process -Id $PID }\nfunction Get-AppStudioPro($a) { Get-Process -Id $PID }\nfunction Get-Dialogs($p) { }\n${extra}\n`);
  fs.writeFileSync(path.join(d, "App.mpr"), "x");
  return d;
}

test("Get-DesktopState: the four answers from Windows' connect state and lock flag", { skip: !win }, () => {
  const s = read("desktop-state.ps1");
  const fn = s.slice(s.indexOf("function Get-DesktopState"), s.indexOf("# Before opening a menu")).replace("[BoxSession]::Read($session)", "(& $fake)");
  const r = run(["-Command", `${fn}
    foreach ($v in @(0,1), @(0,0), @(4,0), @(4,1), @(0,-1), $null) { $fake = { ,$v }.GetNewClosure(); Get-DesktopState 1 }`]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split(/\r?\n/), ["ok", "locked", "disconnected", "disconnected", "unknown", "unknown"]);
});

test("the real query answers for a session, and 'unknown' for one that doesn't exist", { skip: !win }, () => {
  const r = run(["-Command", `. '${path.join(PLUGIN, AUTO, "desktop-state.ps1")}'; Get-DesktopState (Get-Process -Id $PID).SessionId; Get-DesktopState 987654`]);
  assert.equal(r.status, 0, r.stderr);
  const [mine, none] = r.stdout.trim().split(/\r?\n/);
  assert.match(mine, /^(ok|locked|disconnected|unknown)$/);
  assert.equal(none, "unknown");
});

for (const step of ["check", "commit", "pull", "push"]) {
  test(`sp-merge.ps1 -Step ${step}, disconnected: fails at once on one line that names it`, { skip: !win }, (t) => {
    const d = scripts(t, "disconnected", "function Find-TopMenu { [Console]::Out.WriteLine('TOUCHED') }");
    const t0 = Date.now();
    const r = run(["-File", path.join(d, "sp-merge.ps1"), "-Mpr", path.join(d, "App.mpr"), "-Step", step, "-Message", "m"], { MENDIX_VC_RUN: "1" });
    assert.equal(r.status, 1);
    assert.match(r.stderr.trim(), /^FAILED: DISCONNECTED: [^\r\n]*then run this again$/);
    assert.doesNotMatch(r.stdout, /TOUCHED/);
    assert.doesNotMatch(r.stderr, UNSETTLED, "nothing was started, so it isn't an unsettled step");
    assert.ok(Date.now() - t0 < 45000, "no minute of retries");
  });
}

test("sp-merge.ps1 -Step check is ready when connected, locked or unknown; sp-commit.ps1 names a disconnected session", { skip: !win }, (t) => {
  for (const state of ["ok", "locked", "unknown"]) {
    const d = scripts(t, state);
    const r = run(["-File", path.join(d, "sp-merge.ps1"), "-Mpr", path.join(d, "App.mpr"), "-Step", "check"], { MENDIX_VC_RUN: "1" });
    assert.equal(r.stdout.trim(), "ready", `${state}: ${r.stderr}`);
  }
  const d = scripts(t, "disconnected");
  const r = run(["-File", path.join(d, "sp-commit.ps1"), "-Message", "m"]);
  assert.equal(r.status, 1);
  assert.match(r.stderr.trim(), /^FAILED: DISCONNECTED: [^\r\n]*$/);
});

test("sp-merge.ps1: a session that drops during pull's or push's retries ends them; abort is still tried", { skip: !win }, (t) => {
  const drop = "function Invoke-Menu { throw 'DISCONNECTED: dropped just now' }\nfunction Get-DesktopState($s) { 'ok' }";
  for (const step of ["pull", "push"]) {
    const d = scripts(t, "ok", drop);
    const t0 = Date.now();
    const r = run(["-File", path.join(d, "sp-merge.ps1"), "-Mpr", path.join(d, "App.mpr"), "-Step", step], { MENDIX_VC_RUN: "1" });
    assert.match(r.stderr.trim(), /^FAILED: DISCONNECTED: dropped just now$/, step);
    assert.ok(Date.now() - t0 < 30000, `${step}: no minute of retries`);
  }
  const d = scripts(t, "disconnected", "function Get-Dialogs($p) { throw 'ABORT WENT AHEAD' }");
  const r = run(["-File", path.join(d, "sp-merge.ps1"), "-Mpr", path.join(d, "App.mpr"), "-Step", "abort"], { MENDIX_VC_RUN: "1" });
  assert.doesNotMatch(r.stderr, /DISCONNECTED/);
});

// `menu` stands in for Invoke-Menu after the real one is defined
const save = (t, state, menu) => {
  const d = scripts(t, state, menu);
  // the real AutomationElement lookup of the File menu has no window here; the script only tries to close it
  const r = run(["-File", path.join(d, "save-app.ps1"), "-Mpr", path.join(d, "App.mpr"), "-StateDir", d]);
  return { ...r, recorded: fs.existsSync(path.join(d, "save-attempt.json")), nothingToSave: fs.existsSync(path.join(d, "save-attempt.json")) && JSON.parse(fs.readFileSync(path.join(d, "save-attempt.json"), "utf8").replace(/^\uFEFF/, "")).nothingToSave };
};

test("save-app.ps1, disconnected: NOT SAVED, never 'carry on', and not recorded as an attempt", { skip: !win }, (t) => {
  const r = save(t, "disconnected", "function Invoke-Menu { [Console]::Out.WriteLine('TOUCHED') }");
  assert.equal(r.status, 1);
  assert.match(r.stderr.trim(), /^NOT SAVED: DISCONNECTED: [^\r\n]*only in Studio Pro's memory[^\r\n]*$/);
  assert.doesNotMatch(r.stdout + r.stderr, /carry on|TOUCHED/);
  assert.equal(r.recorded, false);
});

test("save-app.ps1, locked: the menu is still used", { skip: !win }, (t) => {
  const r = save(t, "locked", "function Invoke-Menu { Start-Sleep -Milliseconds 50; (Get-Item $Mpr).LastWriteTimeUtc = (Get-Date).AddMinutes(1).ToUniversalTime() }");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^saved: .*by File > Save All/);
  assert.equal(r.nothingToSave, false);
  assert.equal(r.recorded, true);
});

// the closing of a File menu left open needs a window; give it one with no menus (save-app finds it with Find-TopMenu, SPB-118)
const locked = (why) => `function Invoke-Menu { throw '${why}' }
Add-Type 'public class NoEl { public object[] FindAll(object a, object b) { return new object[0]; } } public static class NoAE { public static object NameProperty = null; public static object FromHandle(System.IntPtr h) { return new NoEl(); } }'
$AE = [NoAE]; function Cond($a, $b) { }; function Find-TopMenu($main, $menu) { }`;
test("save-app.ps1, locked and the menu route failed: NOT SAVED, but a greyed-out Save All is only 'not confirmed'", { skip: !win }, (t) => {
  const r = save(t, "locked", locked("File menu not found"));
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr.trim(), /^NOT SAVED: LOCKED: [^\r\n]*File menu not found[^\r\n]*$/);
  assert.equal(r.recorded, false);
  // greyed out: what a commit asks says whether anything is unsaved (SPB-301); not found out, it is NOT SAVED
  const asks = (state) => `${locked("File > Save All* is disabled")}\nfunction Save-ByCommitQuestion($p) { [pscustomobject]@{ State = '${state}'; Docs = ''; Why = 'x'; Left = '' } }`;
  const u = save(t, "locked", asks("unknown")); assert.equal(u.status, 1); assert.match(u.stderr, /^NOT SAVED: LOCKED: /); assert.equal(u.recorded, false);
  const g = save(t, "locked", asks("clean"));
  assert.equal(g.status, 2, g.stderr);
  assert.match(g.stdout, /^not confirmed: .*greyed out and nothing is unsaved/);
  assert.equal(g.nothingToSave, true);
  assert.equal(g.recorded, true);
});

test("save-app.ps1: a session that drops partway is NOT SAVED", { skip: !win }, (t) => {
  const r = save(t, "ok", "function Invoke-Menu { throw 'DISCONNECTED: dropped just now' }");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^NOT SAVED: DISCONNECTED: dropped just now/);
  assert.equal(r.recorded, false);
});

test("vc.mjs checks before announcing a window commit or push, and not when the connection does it", () => {
  const vc = fs.readFileSync(path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs"), "utf8").replace(/\r\n/g, "\n");
  assert.equal((vc.match(/if \(!viaConn\) needDesktop\(\);\n  announce\(/g) || []).length, 2);
});

test("Assert-Front refuses both, opening a menu only a disconnected session", { skip: !win }, (t) => {
  for (const lib of ["ui.ps1", "run-app-ui.ps1"]) {
    const menu = lib === "ui.ps1" ? "Invoke-Menu $p 'File' 'X'" : "Open-Menu $p.Id 'File' 'X'";
    for (const state of ["locked", "disconnected"]) {
      const d = scripts(t, state);
      const r = run(["-Command", `. '${path.join(d, lib)}'; $p = Get-Process -Id $PID
        function Find-TopMenu { throw 'REACHED THE MENU' }
        Add-Type 'public static class NoWindow { public static object FromHandle(System.IntPtr h) { return null; } }'; $AE = [NoWindow]
        try { Assert-Front $p } catch { $_.Exception.Message }; try { ${menu} } catch { $_.Exception.Message }`]);
      const [front, open] = r.stdout.trim().split(/\r?\n/);
      assert.match(front, state === "locked" ? /^LOCKED: / : /^DISCONNECTED: /, `${lib} ${state} ${r.stderr}`);
      assert.match(open, state === "locked" ? /REACHED THE MENU/ : /^DISCONNECTED: /, `${lib} ${state}`);
    }
  }
});

test("a menu that stays shut says it didn't open; an open one without the item still says not found", { skip: !win }, (t) => {
  const d = scripts(t, "ok");
  for (const lib of ["ui.ps1", "run-app-ui.ps1"]) {
    const menu = lib === "ui.ps1" ? "Invoke-Menu $p 'File' 'X*'" : "Open-Menu $p.Id 'File' 'X*'";
    const r = run(["-Command", `. '${path.join(d, lib)}'; $p = Get-Process -Id $PID
      Add-Type 'public static class NoWindow { public static object FromHandle(System.IntPtr h) { return null; } }'; $AE = [NoWindow]
      function Find-Uia { }
      function Find-TopMenu {
        $c = [pscustomobject]@{ Current = [pscustomobject]@{ ExpandCollapseState = $state } }
        $c | Add-Member ScriptMethod Expand { }; $c | Add-Member ScriptMethod Collapse { }
        $m = [pscustomobject]@{ C = $c }; $m | Add-Member ScriptMethod GetCurrentPattern { param($x) $this.C }
        # the menus read its state through Read-Uia (SPB-118)
        $m | Add-Member ScriptMethod GetCurrentPropertyValue { param($x) $state }; $m }
      foreach ($state in 'Collapsed', 'Expanded') { try { ${menu} } catch { $_.Exception.Message } }`]);
    assert.deepEqual(r.stdout.trim().split(/\r?\n/), ["the File menu didn't open, so X* couldn't be looked for", "File > X* not found"], `${lib} ${r.stderr}`);
  }
});

test("vc.mjs pull, disconnected: refused before it announces or commits anything", { skip: !win }, async (t) => {
  const root = temp(t), plugin = path.join(root, "plugin"), ws = path.join(root, "ws"), co = path.join(ws, "main"), passes = path.join(root, "pass");
  for (const f of ["lib", "hooks", "skills", "rules", "lint"]) fs.cpSync(path.join(PLUGIN, f), path.join(plugin, f), { recursive: true });
  const log = path.join(root, "steps.txt");
  fs.writeFileSync(path.join(plugin, AUTO, "sp-merge.ps1"), `param($Mpr, $Step, $Message, $Combine, [switch]$Local)\nAdd-Content -LiteralPath '${log}' $Step\n[Console]::Error.WriteLine('FAILED: DISCONNECTED: no desktop'); exit 1\n`);
  const g = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...a], { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true }); fs.mkdirSync(passes);
  g(root, "init", "-q", "--bare", "-b", "main", "server.git");
  g(root, "clone", "-q", path.join(root, "server.git"), co);
  g(co, "checkout", "-q", "-B", "main");
  fs.writeFileSync(path.join(co, "App.mpr"), "1"); fs.writeFileSync(path.join(co, "a.txt"), "1");
  g(co, "add", "."); g(co, "commit", "-qm", "one"); g(co, "push", "-q", "-u", "origin", "main");
  fs.writeFileSync(path.join(co, "a.txt"), "2"); g(co, "commit", "-qam", "two"); g(co, "push", "-q");
  g(co, "reset", "-q", "--hard", "HEAD~1");
  fs.writeFileSync(path.join(co, "App.mpr"), "local change");
  fs.utimesSync(path.join(co, "App.mpr"), new Date(Date.now() - 3600e3), new Date(Date.now() - 3600e3));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "T", checkoutDir: "main", mpr: "App.mpr", studioProVersion: "11.12.2" }));
  // a process whose name holds "studiopro" for the open check, and which no suite script would take for Studio Pro
  const exe = path.join(root, "fake-studiopro.exe");
  fs.copyFileSync(path.join(process.env.SystemRoot, "System32", "PING.EXE"), exe);
  const fake = spawn(exe, ["-n", "120", "127.0.0.1"], { stdio: "ignore", windowsHide: true });
  const gone = new Promise((r) => fake.on("exit", r));
  try {
  fs.writeFileSync(path.join(co, "App.mpr.lock"), JSON.stringify({ ProcessId: fake.pid }));
  const before = g(co, "rev-parse", "HEAD");
  process.env.MENDIX_VC_PASS_DIR = passes;
  try { issuePass("pull", null, "rebase", ws); } finally { delete process.env.MENDIX_VC_PASS_DIR; }
  const r = spawnSync("node", [path.join(plugin, "skills", "version-control", "scripts", "vc.mjs"), "pull"], { cwd: ws, encoding: "utf8", timeout: 90000, env: { ...process.env, MENDIX_VC_PASS_DIR: passes } });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /^REFUSED: DISCONNECTED: no desktop\. Nothing was committed, pulled or pushed/m);
  assert.doesNotMatch(r.stdout, /Doing:/);
  assert.equal(fs.readFileSync(log, "utf8").trim(), "check", "only the check ran");
  assert.equal(g(co, "rev-parse", "HEAD"), before);
  } finally { fake.kill(); await gone; } // before the folder holding it is removed
});
