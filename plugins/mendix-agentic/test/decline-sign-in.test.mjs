// lib/decline-sign-in.mjs and .ps1: the Sign In box a commit or push over Studio Pro's connection brings up is cancelled within
// 10 s, and nothing else is pressed (SPB-306). The real script, on a stand-in's windows; no Studio Pro.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beginDecline, declined, endDecline, goDecline, startDecline, stopDecline } from "../lib/decline-sign-in.mjs";
import { removeTemp } from "./temp-helpers.mjs";

const skip = process.platform !== "win32" && "Windows only", wait = (ms) => new Promise((r) => setTimeout(r, ms));
const lock = () => `Global\\agentic-input-test-${crypto.randomUUID().replace(/-/g, "")}`;
// a main window; once show() is called a box titled `title` inside a Rebase window or the main one; each button pressed is a line in the log, with the seconds the box was open
async function standIn(t, { title = "Sign In", inner = false, boxes = 1 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "decline-")), log = path.join(dir, "log"), mpr = path.join(dir, "App.mpr"), f = path.join(dir, "w.ps1");
  fs.writeFileSync(f, `Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
function New-Quiet($n) { $w = New-Object Windows.Window; $w.Title = $n; $w.WindowStartupLocation = 'Manual'; $w.Left = -9000; $w.Top = -9000; $w.Width = 300; $w.Height = 200; $w.ShowActivated = $false; $w }
$main = New-Quiet 'App'; $script:left = ${boxes}
$t = New-Object Windows.Threading.DispatcherTimer; $t.Interval = [TimeSpan]::FromMilliseconds(200); $t.Add_Tick({ if (-not (Test-Path '${path.join(dir, "show")}')) { return }; $t.Stop()
  $owner = $main; if (${inner ? "$true" : "$false"}) { $r = New-Quiet 'Rebase'; $r.Owner = $main; $r.Show(); $owner = $r }
  while ($script:left -gt 0) { $script:left--; $script:b = New-Quiet '${title}'; $script:b.Owner = $owner; $s = New-Object Windows.Controls.StackPanel; $x = New-Object Windows.Controls.TextBox; $null = $s.Children.Add($x)
    foreach ($n in 'Sign in', 'Cancel') { $c = New-Object Windows.Controls.Button; $c.Content = $n; $c.Add_Click({ [IO.File]::AppendAllText('${log}', "$($this.Content) $([int]((Get-Date) - $script:up).TotalSeconds) '$($x.Text)'\`n"); $script:b.Close() }); $null = $s.Children.Add($c) }
    $script:b.Content = $s; $script:up = Get-Date; $null = $script:b.ShowDialog() } })
$main.Add_Loaded({ [IO.File]::WriteAllText('${path.join(dir, "ready")}', 'x'); $t.Start() }); $null = $main.ShowDialog()`);
  const c = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-STA", "-File", f], { stdio: "ignore", windowsHide: true }); fs.writeFileSync(`${mpr}.lock`, JSON.stringify({ ProcessId: c.pid }));
  t.after(async () => { c.kill(); await wait(500); removeTemp(dir); });
  for (let i = 0; i < 600 && !fs.existsSync(path.join(dir, "ready")); i++) await wait(100);
  return { mpr, dir, show: () => fs.writeFileSync(path.join(dir, "show"), ""), log: () => { try { return fs.readFileSync(log, "utf8").trim().split("\n"); } catch { return []; } } };
}
const opts = (name = lock()) => ({ extra: ["-ProcessName", "powershell", "-LockName", name] });
const up = (base) => until(() => fs.readdirSync(path.dirname(base)).some((f) => f.startsWith(`${path.basename(base)}.`) && f.endsWith(".up")), 60);
const until = async (f, s) => { for (const end = Date.now() + s * 1000; Date.now() < end; await wait(200)) if (f()) return true; return f(); };

for (const inner of [false, true]) test(`a box ${inner ? "inside another window" : "over the main window"} is cancelled within 10 s, the next one too, and nothing is entered`, { skip, timeout: 120000 }, async (t) => {
  const s = await standIn(t, { inner, boxes: 2 }), stop = path.join(s.dir, "stop"); beginDecline(s.mpr, stop, opts()); assert.ok(await up(stop)); s.show();
  assert.ok(await until(() => s.log().length === 2, 60), s.log().join()); assert.equal(endDecline(stop), 2);
  for (const l of s.log()) { const [, what, sec, text] = l.match(/^(.*) (\d+) '(.*)'$/); assert.equal(what, "Cancel"); assert.ok(Number(sec) < 10, l); assert.equal(text, ""); }
});

test("another window is left alone, and it ends when told to", { skip, timeout: 120000 }, async (t) => {
  const s = await standIn(t, { title: "Commit" }), stop = path.join(s.dir, "stop"), c = beginDecline(s.mpr, stop, { ...opts(), alone: true }); let gone = false; c.once("exit", () => (gone = true));
  s.show(); assert.ok(await up(stop)); await wait(5000); assert.equal(gone, false); assert.equal(endDecline(stop), 0); assert.ok(await until(() => gone, 30)); assert.deepEqual(s.log(), []);
});

test("started by a process that has ended, it still cancels the box (a hook starts it, another ends it)", { skip, timeout: 120000 }, async (t) => {
  const s = await standIn(t), stop = path.join(s.dir, "stop");
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `import { beginDecline } from ${JSON.stringify(new URL("../lib/decline-sign-in.mjs", import.meta.url).href)}; beginDecline(${JSON.stringify(s.mpr)}, ${JSON.stringify(stop)}, ${JSON.stringify({ ...opts(), alone: true })});`], { encoding: "utf8", timeout: 20000 }); assert.equal(r.status, 0, r.stderr); assert.ok(await up(stop)); s.show();
  assert.ok(await until(() => s.log().length === 1, 30)); assert.match(s.log()[0], /^Cancel \d ''$/); assert.equal(endDecline(stop), 1);
});

test("told to wait, it leaves a box alone until the go: the checks before the step refuse one that is a person's", { skip, timeout: 120000 }, async (t) => {
  const s = await standIn(t), stop = path.join(s.dir, "stop"); s.show(); beginDecline(s.mpr, stop, { ...opts(), alone: true, waits: true });
  assert.ok(await up(stop)); await wait(4000); assert.deepEqual(s.log(), []); goDecline(stop); assert.ok(await until(() => s.log().length === 1, 20)); assert.equal(endDecline(stop), 1);
});

test("while another agent holds the input lock nothing is pressed; once it is free the box is cancelled", { skip, timeout: 120000 }, async (t) => {
  const name = lock(), s = await standIn(t), held = path.join(s.dir, "held");
  const h = spawn("powershell", ["-NoProfile", "-Command", `$m = New-Object Threading.Mutex($false, '${name}'); $null = $m.WaitOne(); [IO.File]::WriteAllText('${held}', 'x'); while (-not (Test-Path '${held}.off')) { Start-Sleep -Milliseconds 200 }; $m.ReleaseMutex()`], { stdio: "ignore", windowsHide: true }); t.after(() => h.kill());
  assert.ok(await until(() => fs.existsSync(held), 20)); const stop = path.join(s.dir, "stop"); s.show(); beginDecline(s.mpr, stop, opts(name)); assert.ok(await up(stop)); await wait(5000); assert.deepEqual(s.log(), []); fs.writeFileSync(`${held}.off`, "");
  assert.ok(await until(() => s.log().length === 1, 30)); assert.equal(endDecline(stop), 1);
});

test("startDecline: the count comes once it has ended, and its files go", { skip, timeout: 120000 }, async (t) => {
  const s = await standIn(t), d = startDecline(s.mpr, opts()); s.show(); d.go(); assert.ok(await until(() => s.log().length === 1, 60)); assert.equal(await d.end(), 1);
});

test("ended and started again at once, only the new one is left; a folder taken away ends it", { skip, timeout: 120000 }, async (t) => {
  const s = await standIn(t, { title: "Commit" }), base = path.join(s.dir, "d"), ended = (c) => { let gone = false; c.once("exit", () => (gone = true)); return () => gone; };
  const a = ended(beginDecline(s.mpr, base, opts())); assert.ok(await up(base)); endDecline(base); const b = ended(beginDecline(s.mpr, base, opts())); assert.ok(await until(a, 20), "the first ended"); assert.ok(await up(base)); await wait(1500); assert.equal(b(), false);
  const dir = path.join(s.dir, "own"); fs.mkdirSync(dir); const c = ended(beginDecline(s.mpr, path.join(dir, "d"), opts())); assert.ok(await up(path.join(dir, "d"))); fs.rmSync(dir, { recursive: true, force: true }); assert.ok(await until(c, 20), "its folder gone");
  stopDecline(base); assert.ok(await until(b, 20));
});

test("one that ends its look only after it was told to stop presses nothing; end() leaves none running", { skip, timeout: 120000 }, async (t) => {
  // the real script with a search that takes 14 s, as on a busy Studio Pro
  const s = await standIn(t), lib = path.join(s.dir, "p", "lib"), auto = path.join(s.dir, "p", "skills", "autonomous", "scripts"); fs.mkdirSync(lib, { recursive: true }); fs.mkdirSync(auto, { recursive: true });
  const from = new URL("../", import.meta.url); for (const f of fs.readdirSync(new URL("skills/autonomous/scripts/", from)).filter((x) => x.endsWith(".ps1"))) fs.copyFileSync(new URL(`skills/autonomous/scripts/${f}`, from), path.join(auto, f));
  fs.copyFileSync(new URL("lib/decline-sign-in.mjs", from), path.join(lib, "decline-sign-in.mjs"));
  const ps = fs.readFileSync(new URL("lib/decline-sign-in.ps1", from), "utf8"), slow = ps.replace(/\$c = Find-Uia /, `[IO.File]::WriteAllText('${path.join(s.dir, "looking")}', ''); $c = Find-Uia `).replace(/-First -tries 1/, "-First -tries 1; Start-Sleep 14"); assert.notEqual(slow, ps); fs.writeFileSync(path.join(lib, "decline-sign-in.ps1"), slow);
  const m = await import(pathToFileURL(path.join(lib, "decline-sign-in.mjs")).href), d = m.startDecline(s.mpr, opts()); s.show(); d.go(); assert.ok(await until(() => fs.existsSync(path.join(s.dir, "looking")), 60));
  assert.equal(await d.end(), 0); await wait(10000); assert.deepEqual(s.log(), []);
  // one nobody stops, as after a hook: its own look at the file, right before the press
  fs.rmSync(path.join(s.dir, "looking")); const base = path.join(s.dir, "d"); m.beginDecline(s.mpr, base, opts()); assert.ok(await until(() => fs.existsSync(path.join(s.dir, "looking")), 60)); assert.equal(m.endDecline(base), 0); await wait(18000); assert.deepEqual(s.log(), []);
});

test("without a Studio Pro on the app nothing is started", async () => {
  assert.equal(await startDecline(path.join(os.tmpdir(), "none", "App.mpr")).end(), 0); assert.equal(await startDecline(null).end(), 0);
  assert.match(declined(1), /^Studio Pro's Sign In box came up and was cancelled, nothing entered\. Only Josh can sign in/);
});
