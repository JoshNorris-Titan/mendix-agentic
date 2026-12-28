// SPB-325: Studio Pro's error box about its debugger can come up as the app stops. run-app.ps1 closes that box and no other, goes
// on to see whether the app stopped, and says so when another window is in the way. The real script on real windows, off the screen,
// of a stand-in process (fixtures/close-stand-in.ps1); its Run menu and the app's port are played. the close itself: close-save.test.mjs.
// Run with: node --test plugins/mendix-agentic/test/debugger-box.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { removeTemp } from "./temp-helpers.mjs";

const HERE = import.meta.dirname, AUTO = path.join(HERE, "..", "skills", "autonomous", "scripts"), skip = process.platform !== "win32", q = (s) => s.replaceAll("'", "''");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function runApp(t, mode, action, { up, stops = true, starting = false, seconds = 60 }) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "mx-debugger-box-")), win = path.join(d, "win"), scripts = path.join(d, "s"); fs.mkdirSync(win); fs.cpSync(AUTO, scripts, { recursive: true });
  const c = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-STA", "-File", path.join(HERE, "fixtures", "close-stand-in.ps1"), "-Mode", mode, "-Dir", win], { windowsHide: true, stdio: "ignore" });
  t.after(async () => { c.kill(); await wait(500); removeTemp(d); });
  for (let i = 0; i < 1200 && !fs.existsSync(path.join(win, "ready")); i++) await wait(100);
  assert.ok(fs.existsSync(path.join(win, "ready")), "the stand-in never came up");
  fs.appendFileSync(path.join(scripts, "input-lock.ps1"), "\nfunction Assert-UiInputLock { }\nfunction Exit-UiInputLock { }\n");
  const mpr = path.join(d, "app", "App.mpr"); fs.mkdirSync(path.dirname(mpr)); fs.writeFileSync(mpr, "x"); fs.writeFileSync(`${mpr}.lock`, JSON.stringify({ ProcessId: c.pid }));
  fs.writeFileSync(path.join(scripts, "config.ps1"), `
    $script:up = $${up}; $script:stop = $${up || starting}
    function Get-AutoConfig { [pscustomobject]@{ app = 'App'; workspace = '${q(d)}'; apps = [pscustomobject]@{ App = [pscustomobject]@{ mpr = '${q(mpr)}' } } } }
    function Get-Process { $r = Microsoft.PowerShell.Management\\Get-Process -Id ${c.pid}; [pscustomobject]@{ Id = ${c.pid}; ProcessName = 'studiopro'; SessionId = 1; MainWindowHandle = $r.MainWindowHandle } }
    function Get-NetTCPConnection { if ($script:up) { [pscustomobject]@{ LocalPort = 18099; OwningProcess = 1 } } }
    function Get-CimInstance { [pscustomobject]@{ CommandLine = '${q(mpr)}' } }
    function Invoke-WebRequest { [pscustomobject]@{ StatusCode = 200 } }
    function Get-ProgramsThatAsk { }; function Get-WindowsPrompt { }; function Assert-Front($p) { }; function Close-Menu { }; function Save-Shot { }
    function Open-Menu($id, $menu, $item) { if ($item -eq 'Stop') { ${stops ? "$script:up = $false" : ""}${stops === true ? "; $script:stop = $false" : ""} } else { $script:up = $true } }
    $script:item = New-Object psobject; $script:item | Add-Member ScriptMethod GetCurrentPropertyValue { $script:stop }
    $script:menu = New-Object psobject; $script:menu | Add-Member ScriptMethod FindAll { $script:item }; $script:menu | Add-Member ScriptMethod GetCurrentPattern { $o = New-Object psobject; $o | Add-Member ScriptMethod Expand { }; $o }
    function Find-TopMenu { $script:menu }`);
  // close-app.ps1 asks the real process to close, under Studio Pro's name
  if (action === "close") fs.appendFileSync(path.join(scripts, "config.ps1"), `\n    function Get-Process { $r = Microsoft.PowerShell.Management\\Get-Process -Id ${c.pid} -ErrorAction SilentlyContinue; if ($r) { $r | Add-Member NoteProperty ProcessName studiopro -Force -PassThru } }`);
  const args = action === "close" ? [path.join(scripts, "close-app.ps1")] : [path.join(scripts, "run-app.ps1"), "-Action", action, "-Port", "18099", "-TimeoutSec", String(seconds)];
  const r = await new Promise((done) => { const p = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ...args], { windowsHide: true, env: { ...process.env, MENDIX_AUTONOMOUS_RUN: "" } }); let out = ""; p.stdout.on("data", (x) => (out += x)); p.stderr.on("data", (x) => (out += x)); p.on("close", (status) => done({ status, out: out.trim() })); });
  return { ...r, log: (() => { try { return fs.readFileSync(path.join(win, "log"), "utf8").trim(); } catch { return ""; } })() };
}
const NOTE = "note: Studio Pro showed an error box about its debugger \\(it couldn't talk to it\\); closed it";

test("the box is closed and named, and the stop goes on to say whether the app stopped", { skip, timeout: 240000 }, async (t) => {
  const [stop, again, start] = await Promise.all([runApp(t, "debugger", "stop", { up: true }), runApp(t, "debugger", "stop", { up: false }), runApp(t, "debugger", "start", { up: false })]);
  assert.equal(stop.status, 0, stop.out); assert.match(stop.out, new RegExp(`^${NOTE}\\r?\\nstopped: Run > Stop greyed out and this app no longer listening`)); assert.equal(stop.log, "box closed, pressed 'Close'");
  assert.equal(again.status, 0, again.out); assert.match(again.out, new RegExp(`^${NOTE}\\r?\\nalready stopped: `)); assert.equal(again.log, "box closed, pressed 'Close'");
  assert.equal(start.status, 0, start.out); assert.match(start.out, new RegExp(`^${NOTE}\\r?\\nstarted: `));
});

test("a box that stays is named with what to press; any other Error box is left; both say whether the app stopped", { skip, timeout: 240000 }, async (t) => {
  const [stays, other, running] = await Promise.all([runApp(t, "debuggerstays", "stop", { up: true }), runApp(t, "errorbox", "stop", { up: true }), runApp(t, "errorbox", "stop", { up: true, stops: false })]);
  const DOWN = /The app itself no longer listens on http:\/\/localhost:18099\/, so it has stopped as far as its port tells; -Action stop again/;
  assert.equal(stays.status, 1, stays.out); assert.match(stays.out, /^FAILED: Studio Pro opened 'Error' instead\./); assert.match(stays.out, /error box about its debugger is still open: press Close on it there\./); assert.match(stays.out, DOWN);
  assert.equal(other.status, 1, other.out); assert.match(other.out, /^FAILED: Studio Pro opened 'Error' instead\. It says: An error occurred while saving\./); assert.match(other.out, DOWN); assert.doesNotMatch(other.out, /debugger/); assert.equal(other.log, "");
  assert.equal(running.status, 1, running.out); assert.match(running.out, /The app hasn't stopped: it still listens on port 18099\./); assert.equal(running.log, "");
});

test("a stop while the app was still starting, with another window in the way, says it isn't known whether it stopped", { skip, timeout: 240000 }, async (t) => {
  const r = await runApp(t, "errorbox", "stop", { up: false, starting: true });
  assert.equal(r.status, 1, r.out); assert.match(r.out, /Whether the app stopped isn't known: it wasn't listening on http:\/\/localhost:18099\/ yet when Stop was pressed/); assert.doesNotMatch(r.out, /has stopped/);
});

test("a stop that runs out of time says so too: whether an app that was still starting stopped isn't known", { skip, timeout: 240000 }, async (t) => {
  const [starting, up] = await Promise.all([runApp(t, "refuses", "stop", { up: false, starting: true, stops: false, seconds: 10 }), runApp(t, "refuses", "stop", { up: true, stops: "port", seconds: 10 })]);
  assert.equal(starting.status, 1, starting.out); assert.match(starting.out, /^FAILED: whether the app stopped isn't known: it wasn't listening on .* yet when Stop was pressed .*, and isn't now, but Run > Stop was still enabled after 10 s/);
  assert.equal(up.status, 1, up.out); assert.match(up.out, /^FAILED: this app's port closed, but Run > Stop was still enabled after 10 s/);
});

test("the pressed boxes are read while the worker changes them", { skip, timeout: 60000 }, () => {
  const ps = `$ErrorActionPreference = 'Stop'; $a = [Management.Automation.Language.Parser]::ParseFile('${q(path.join(AUTO, "close-save.ps1"))}', [ref]$null, [ref]$null)
    . ([scriptblock]::Create($a.Find({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq 'Get-PressedBoxes' }, $true).Extent.Text))
    $s = @{ Boxes = [hashtable]::Synchronized(@{}) }; 1..200 | % { $s.Boxes[$_] = $true }
    $stop = [hashtable]::Synchronized(@{ Now = $false }); $w = [PowerShell]::Create().AddScript('param($b, $stop) while (-not $stop.Now) { $b[999] = $true; $b.Remove(999) }').AddArgument($s.Boxes).AddArgument($stop); $r = $w.BeginInvoke()
    $bad = 0; 1..1500 | % { try { if (@(Get-PressedBoxes $s | ? { $_ -le 200 }).Count -ne 200) { $bad++ } } catch { $bad++ } }; $stop.Now = $true; $null = $w.EndInvoke($r); "bad $bad"`;
  const r = spawnSync("powershell", ["-NoProfile", "-EncodedCommand", Buffer.from(ps, "utf16le").toString("base64")], { encoding: "utf8", windowsHide: true }); assert.equal(r.stdout.trim(), "bad 0", r.stderr);
});

test("close-app.ps1 closes the box on the way and says so; one that stays is named with what to press", { skip, timeout: 300000 }, async (t) => {
  const [gone, stays] = await Promise.all([runApp(t, "debugger", "close", { up: false }), runApp(t, "debuggerstays", "close", { up: false })]);
  assert.equal(gone.status, 0, gone.out); assert.match(gone.out, /^closed: App .*; closed Studio Pro's error box about its debugger first/); assert.equal(gone.log, "box closed, pressed 'Close'\nended");
  assert.equal(stays.status, 1, stays.out); assert.match(stays.out, /didn't close; it answers, but a window holds it open \(Error: "An error occurred while communicating with the debugger\..*error box about its debugger is still open: press Close on it there\. Nothing was stopped by force/);
});

test("only that box's own title and whole text count as it", { skip, timeout: 60000 }, () => {
  const M = "An error occurred while communicating with the debugger.", E = "Error message: An error occurred while processing the response from the Debugger.";
  const cases = [["Error", `${M}\r\n\r\n${E}`, true], ["Error", M, true], ["Error", `${M}\n\n${E} _Copy details Details >> _Close`, true], ["Question", `${M} ${E}`, false], ["Error", `${M} ${E} Do you want to save the changes to A?`, false], ["Error", `${M} The document could not be saved.`, false], ["Error", `The document could not be saved. ${M}`, false], ["Error", "", false]];
  const r = spawnSync("powershell", ["-NoProfile", "-Command", `. '${q(path.join(AUTO, "debugger-box.ps1"))}'; $c = '${q(JSON.stringify(cases))}' | ConvertFrom-Json; ($c | ForEach-Object { Test-DebuggerText $_[0] $_[1] }) -join ','`], { encoding: "utf8", windowsHide: true });
  assert.equal(r.stdout.trim(), cases.map((c) => (c[2] ? "True" : "False")).join(","), r.stderr);
});
