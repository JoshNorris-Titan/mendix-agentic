// SPB-199: close-app.ps1 -WhatIf against a temporary apps.json and a stand-in process list. Closes no Studio Pro.
//   node --test planning/tools/close-app.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, "close-app.ps1");
const win = process.platform === "win32";

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb-199-"));
  const mk = (dir) => { fs.mkdirSync(path.join(root, dir), { recursive: true }); const m = path.join(root, dir, "App.mpr"); fs.writeFileSync(m, ""); return m; };
  const mine = mk("mine"), other = mk("other"), outside = mk("outside");
  const config = path.join(root, "apps.json");
  fs.writeFileSync(config, JSON.stringify({
    studioPro: "C:/Program Files/Mendix/99.0.0/modeler/studiopro.exe", version: "99.0.0",
    apps: {
      mine: { mpr: mine.replace(/\\/g, "/"), port: 7796 },
      other: { mpr: other, port: 7797 },
      home: { mpr: "~/mine/App.mpr", port: 7798 },
      nompr: { port: 7799 },
    },
  }));
  return { root, mine, other, outside, config, done: () => fs.rmSync(root, { recursive: true, force: true }) };
}
const lockFor = (mpr, pid) => fs.writeFileSync(`${mpr}.lock`, JSON.stringify({ SessionId: "x", ProcessId: pid }));
const sp = (pid, cmd) => ({ pid, cmd });
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

// SPB-213: a test's USERPROFILE (a folder with no AppData\Local) leaves Windows PowerShell no local folder, and it then
// writes its module cache under the folder it was started in; this names a place for it in the fixture
const own = (f) => ({ PSModuleAnalysisCachePath: path.join(f.root, "ModuleAnalysisCache") });
// a function named Get-CimInstance, defined before the script runs, wins over the cmdlet, so no real Studio Pro is looked at
function close(f, app, procs, { dry = true, env = {} } = {}) {
  const list = procs.map((p) => `[pscustomobject]@{ ProcessId = ${p.pid}; Name = 'studiopro.exe'; CommandLine = ${p.cmd == null ? "$null" : q(p.cmd)}${p.created ? `; CreationDate = (${p.created})` : ""} }`).join(", ");
  const cmd = `function Get-CimInstance { @(${list}) }\n& ${q(script)} -App ${q(app)} -Config ${q(f.config)}${dry ? " -WhatIf" : ""}\nexit $LASTEXITCODE`;
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", cmd], { encoding: "utf8", env: { ...process.env, ...own(f), ...env } });
  return { status: r.status, out: (r.stdout + r.stderr).replace(/\s+/g, " ") };
}

test("the app's own Studio Pro (lock pid, command line naming its .mpr by full path) is the one it would close", { skip: !win, timeout: 120000 }, () => {
  const f = fixture();
  try {
    lockFor(f.mine, 10);
    const r = close(f, "mine", [sp(10, `"C:\\Program Files\\Mendix\\99.0.0\\modeler\\studiopro.exe" --enable-automation-mode "${f.mine}"`), sp(11, `studiopro.exe "${f.other}"`)]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /WhatIf: would close mine's Studio Pro pid 10 \(its lock and command line name .*mine\\App\.mpr\)/);
    // "~/" in apps.json is USERPROFILE
    const h = close(f, "home", [sp(10, `studiopro.exe "${f.mine}"`)], { env: { USERPROFILE: f.root } });
    assert.equal(h.status, 0, h.out);
    assert.match(h.out, /would close home's Studio Pro pid 10/);
    assert.ok(fs.existsSync(`${f.mine}.lock`), "a dry run touches nothing");
  } finally { f.done(); }
});

test("a lock that names another app's Studio Pro is refused, naming that app; nothing is closed", { skip: !win, timeout: 120000 }, () => {
  const f = fixture();
  try {
    // mine's lock names pid 11, which was started on other's .mpr (a pid reused, or a copied lock)
    lockFor(f.mine, 11);
    const r = close(f, "mine", [sp(11, `studiopro.exe "${f.other}"`)]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /close-app: .*mine\\App\.mpr\.lock names Studio Pro pid 11, which is other's Studio Pro \(.*other\\App\.mpr\), not mine's; not closing it/);
    assert.doesNotMatch(r.out, /would close/);
    // started on an .mpr no apps.json entry names
    const o = close(f, "mine", [sp(11, `studiopro.exe "${f.outside}"`)]);
    assert.equal(o.status, 1, o.out);
    assert.match(o.out, /names Studio Pro pid 11, which was started on .*outside\\App\.mpr, not mine's/);
    // a command line that can't be read (an elevated Studio Pro seen from a normal session), or names no .mpr
    const u = close(f, "mine", [sp(11, null)]);
    assert.equal(u.status, 1, u.out);
    assert.match(u.out, /whose command line can't be read \(elevated, or another user's\?\)/);
    const n = close(f, "mine", [sp(11, "studiopro.exe")]);
    assert.equal(n.status, 1, n.out);
    assert.match(n.out, /whose command line names no \.mpr by its full path/);
    // a relative path can't be shown to be this app's: refused too
    const rel = close(f, "mine", [sp(11, "studiopro.exe \"mine\\App.mpr\"")]);
    assert.equal(rel.status, 1, rel.out);
    // an 8.3 short path to the app's own .mpr (where the volume makes short names) is the same file: Windows PowerShell's
    // .NET expands it to the long path, so it is this app's and would be closed; a short path to another .mpr still isn't
    const longDir = path.join(f.root, "mine with a long folder name");
    fs.mkdirSync(longDir);
    const longMpr = path.join(longDir, "App.mpr"); fs.writeFileSync(longMpr, "");
    const short = spawnSync("cmd.exe", ["/d", "/c", `for %I in ("${longMpr}") do @echo %~sI`], { encoding: "utf8" }).stdout.trim();
    if (short && short.toLowerCase() !== longMpr.toLowerCase()) {
      const cfg = JSON.parse(fs.readFileSync(f.config, "utf8")); cfg.apps.long = { mpr: longMpr, port: 7800 }; fs.writeFileSync(f.config, JSON.stringify(cfg));
      lockFor(longMpr, 13);
      const s83 = close(f, "long", [sp(13, `studiopro.exe "${short}"`)]);
      assert.equal(s83.status, 0, s83.out);
      assert.match(s83.out, /WhatIf: would close long's Studio Pro pid 13/);
      lockFor(f.mine, 13);
      const other83 = close(f, "mine", [sp(13, `studiopro.exe "${short}"`)]);
      assert.equal(other83.status, 1, other83.out);
      assert.match(other83.out, /names Studio Pro pid 13, which is long's Studio Pro \(.*App\.mpr\), not mine's; not closing it/);
    } else test.diagnostic?.("no 8.3 short names on this volume; the short-path case wasn't run");
  } finally { f.done(); }
});

test("not open: no lock, or a lock whose process isn't a running Studio Pro, ends 0 and leaves the file; one loading the app refuses", { skip: !win, timeout: 120000 }, () => {
  const f = fixture();
  try {
    const none = close(f, "mine", [sp(11, `studiopro.exe "${f.other}"`)]);
    assert.equal(none.status, 0, none.out);
    assert.match(none.out, /^not open: mine $/);
    lockFor(f.mine, 4242);
    const stale = close(f, "mine", []);
    assert.equal(stale.status, 0, stale.out);
    assert.match(stale.out, /not open: mine \(.*names pid 4242, which isn't a running Studio Pro; the file is left as it is\)/);
    assert.ok(fs.existsSync(`${f.mine}.lock`));
    // started on the app but not holding its lock yet: don't close it, don't call it closed
    fs.rmSync(`${f.mine}.lock`);
    const loading = close(f, "mine", [sp(12, `studiopro.exe "${f.mine}"`)]);
    assert.equal(loading.status, 1, loading.out);
    assert.match(loading.out, /Studio Pro pid 12 was started on mine but doesn't hold its lock/);
    // a lock that names no process
    fs.writeFileSync(`${f.mine}.lock`, "not json");
    const bad = close(f, "mine", [sp(12, `studiopro.exe "${f.mine}"`)]);
    assert.equal(bad.status, 1, bad.out);
    assert.match(bad.out, /names no process; not closing anything/);
  } finally { f.done(); }
});

test("an unknown app, or an entry with no mpr, stops with one line", { skip: !win, timeout: 120000 }, () => {
  const f = fixture();
  try {
    const u = close(f, "nope", []);
    assert.equal(u.status, 1, u.out);
    assert.match(u.out, /^close-app: no app 'nope' in .*apps\.json \(known: mine, other, home, nompr\) $/);
    const n = close(f, "nompr", []);
    assert.equal(n.status, 1, n.out);
    assert.match(n.out, /^close-app: nompr in .* has no "mpr" that resolves to a full path/);
  } finally { f.done(); }
});

test("a real close asks the window to close and never forces the process", () => {
  const s = fs.readFileSync(script, "utf8");
  assert.match(s, /\$proc\.CloseMainWindow\(\)/);
  // the process opened to close is the one checked: a pid Windows gave to a later program isn't closed (review of SPB-199)
  assert.match(s, /\[math\]::Abs\(\(\$started - \$p\.CreationDate\)\.TotalSeconds\) -gt 1\) \{ Stop-CloseApp /);
  assert.ok(s.indexOf("CreationDate).TotalSeconds) -gt 1") < s.indexOf("$proc.CloseMainWindow()"), "checked before asking it to close");
  assert.doesNotMatch(s, /\.Kill\(|Stop-Process|taskkill/i, "never a forced stop");
  // a prompt that shows is left open and reported, exit 1
  assert.match(s, /if \(\$open\.Count\) \{ "NOT closed: Studio Pro pid \$id is asking: [^\n]*; exit 1 \}/);
});

// review 2 of SPB-199: the process opened to close must be the one that was checked; a stand-in list names a real,
// harmless process (a node that waits, no window) as the app's Studio Pro, once with its true start time, once not
test("a pid whose process started at another time than the one checked is refused; the same one goes on to the close", { skip: !win, timeout: 120000 }, async () => {
  const { spawn } = await import("node:child_process");
  const f = fixture();
  const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { windowsHide: true, stdio: "ignore" });
  try {
    lockFor(f.mine, child.pid);
    const cmd = `studiopro.exe "${f.mine}"`;
    const other = close(f, "mine", [{ pid: child.pid, cmd, created: "(Get-Date).AddHours(-3)" }], { dry: false });
    assert.equal(other.status, 1, other.out);
    assert.match(other.out, new RegExp(`close-app: Studio Pro pid ${child.pid} can't be shown to be the process that was checked`));
    const same = close(f, "mine", [{ pid: child.pid, cmd, created: `(Get-Process -Id ${child.pid}).StartTime` }], { dry: false });
    assert.equal(same.status, 1, same.out);
    assert.match(same.out, new RegExp(`closing: mine, Studio Pro pid ${child.pid} .*NOT closed: Studio Pro pid ${child.pid} has no main window to ask`));
    assert.equal(child.exitCode, null, "nothing was forced");
  } finally { child.kill(); f.done(); }
});

// SPB-301: the window asked is Studio Pro's real main one (the suite's main-window.ps1): each script's own load line, run by itself
test("close-app.ps1 and open-app.ps1 really load the suite's main-window.ps1, before they look at a main window", { skip: !win }, () => {
  for (const f of ["close-app.ps1", "open-app.ps1"]) {
    const text = fs.readFileSync(path.join(here, f), "utf8"), line = text.split(/\r?\n/).filter((l) => /^\. .*main-window\.ps1/.test(l)); assert.equal(line.length, 1, f);
    assert.ok(text.indexOf(line[0]) < text.search(/\.MainWindowHandle|\.CloseMainWindow\(\)/), f);
    const ps = `$ErrorActionPreference = 'Stop'\n${line[0].replace("$PSScriptRoot", q(here))}\n$me = Get-Process -Id $PID; "$($me.PSObject.Members['CloseMainWindow'].MemberType) $($me.PSObject.Members['MainWindowHandle'].MemberType)"`;
    const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", windowsHide: true, timeout: 60000 }); assert.equal(r.stdout.trim(), "ScriptMethod ScriptProperty", `${f}: ${r.stderr}`);
  }
});

test("open-app.ps1 finds the Sign In window by its own title, not by .NET's main window's", { skip: !win }, () => {
  const text = fs.readFileSync(path.join(here, "open-app.ps1"), "utf8"), fn = /^function Skip-SignIn \{[\s\S]*?^\}/m.exec(text)[0];
  assert.doesNotMatch(fn.replace(/^\s*#.*$/gm, ""), /MainWindowTitle/);
  // UI Automation played: window 1 is a hint, 2 another Studio Pro's main window, 3 the Sign In window
  const played = fn.replaceAll("[System.Windows.Automation.AutomationElement]::FromHandle($h)", "$script:els[[int]$h]").replace(/\$c = New-Object[^\n]*/, "").replace(/\$w\.FindFirst\([^\n]*/, "$w.Button").replace(/\$b\.GetCurrentPattern\([^)]*\)/, "$b"); assert.doesNotMatch(played, /System\.Windows/);
  const go = (procs, before = "") => { const ps = `$version = '9.9.9'; $before = @(${before}); $script:pressed = 0
$btn = New-Object psobject | Add-Member -PassThru ScriptMethod Invoke { $script:pressed++ }
$script:els = @{ 1 = [pscustomobject]@{ Current = @{ Name = '' } }; 2 = [pscustomobject]@{ Current = @{ Name = 'App (main)' } }; 3 = [pscustomobject]@{ Current = @{ Name = 'Mendix Studio Pro - Sign In' }; Button = $btn } }
function Get-Process { ${procs.map(([id, h, v = "9.9.9"]) => `[pscustomobject]@{ Id = ${id}; Path = 'C:\\M\\${v}\\studiopro.exe'; MainWindowHandle = [IntPtr]${h}; MainWindowTitle = '' }`).join("; ")} }
${played}
$r = Skip-SignIn; "$r $script:pressed"`; const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", windowsHide: true, timeout: 60000 }); return r.stdout.trim().split(/\r?\n/).pop() + r.stderr; };
  assert.equal(go([[1, 0], [2, 2], [3, 3]]), "True 1"); assert.equal(go([[1, 1], [2, 2]]), "False 0"); assert.equal(go([[3, 3]], "3"), "False 0", "running before"); assert.equal(go([[3, 3, "8.8.8"]]), "False 0", "another version");
});
