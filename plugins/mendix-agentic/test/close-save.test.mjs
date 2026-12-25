// SPB-303: revive.mjs and locked-launch.mjs close a Studio Pro as close-app.ps1 does: its question about unsaved changes is
// answered Save and the documents named, the save gets time, and only one that doesn't answer is stopped by force. Real windows, off the
// screen, in a stand-in process this test starts (fixtures/close-stand-in.ps1), under a test lock; never a Studio Pro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { removeTemp } from "./temp-helpers.mjs";

const HERE = import.meta.dirname, OSP = path.join(HERE, "..", "skills", "open-studio-pro", "scripts"), AUTO = path.join(HERE, "..", "skills", "autonomous", "scripts"), skip = process.platform !== "win32";
const at = (f) => import(pathToFileURL(path.join(OSP, f)).href), lockName = () => `Global\\agentic-input-test-${crypto.randomUUID().replace(/-/g, "")}`;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function standIn(t, mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "close-save-"));
  const c = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-STA", "-File", path.join(HERE, "fixtures", "close-stand-in.ps1"), "-Mode", mode, "-Dir", dir], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  let err = ""; c.stderr.on("data", (d) => (err += d)); let gone = false; c.on("exit", () => (gone = true));
  t.after(async () => { c.kill(); await wait(500); removeTemp(dir); });
  for (let i = 0; i < 1200 && !gone && !fs.existsSync(path.join(dir, "ready")); i++) await wait(100);
  assert.ok(fs.existsSync(path.join(dir, "ready")), `the stand-in never came up: ${err}`);
  if (mode === "frozen") await wait(7000);   // Windows counts a window as not responding after 5 s
  return { pid: c.pid, dir, log: () => { try { return fs.readFileSync(path.join(dir, "log"), "utf8").trim().split("\n"); } catch { return []; } } };
}
// both ways revive closes: [closed, what is said, launched]
const ways = {
  revive: async (s) => { const { closeStudioPro } = await at("revive.mjs"), said = []; const ok = await closeStudioPro(s.pid, (m) => said.push(m), { lockName: lockName(), waitSeconds: 2 }); return [ok, said.join("\n")]; },
  locked: async (s) => {
    const { lockedLaunch, closeSaid } = await at("locked-launch.mjs"), f = path.join(s.dir, "launcher.ps1"); fs.writeFileSync(f, "param([string]$Workspace)\n'LAUNCHED'\nexit 0\n");
    const run = lockedLaunch(f, s.dir, { lockName: lockName(), closePid: s.pid, waitSeconds: 2 });
    const r = spawnSync("powershell", run.args, { encoding: "utf8", windowsHide: true, timeout: 120000, env: { ...process.env, ...run.env } });
    assert.equal(r.status, /^LAUNCHED\r?$/m.test(r.stdout) ? 0 : 5, r.stdout + r.stderr);
    return [r.status === 0, r.stdout.split(/\r?\n/).map((l) => closeSaid(l, s.pid)).filter(Boolean).join("\n")];
  },
};

for (const [way, close] of Object.entries(ways)) {
  test(`${way}: each save question is answered Save, the documents named, and a save longer than the wait is waited for`, { skip, timeout: 240000 }, async (t) => {
    const s = await standIn(t, "ask"), [ok, said] = await close(s);
    assert.equal(ok, true, said); assert.equal(said, `studiopro pid ${s.pid} asked whether to save SUB_A [M], Home [M]; answered Save\nclosed: studiopro pid ${s.pid}`);
    assert.deepEqual(s.log(), ["SUB_A [M] Save", "SUB_A [M] on disk", "Home [M] Save", "Home [M] on disk", "ended"]);
  });
  test(`${way}: another question, and a save question open before, are named and left; nothing is stopped or opened`, { skip, timeout: 300000 }, async (t) => {
    for (const mode of ["other", "before"]) {
      const s = await standIn(t, mode), [ok, said] = await close(s);
      assert.equal(ok, false, mode); assert.match(said, /^studiopro pid \d+ didn't close: it answers, but a window holds it open \(Question\)[^\n]*nothing was force-stopped or reopened[^\n]*$/, mode);
      assert.ok(alive(s.pid), mode); assert.deepEqual(s.log(), mode === "before" ? ["ready"] : [], "nothing was pressed");
    }
  });
  test(`${way}: one that doesn't answer, or won't close, is force-stopped, and any unsaved edit is said to be lost`, { skip, timeout: 300000 }, async (t) => {
    for (const mode of ["frozen", "refuses"]) {
      const s = await standIn(t, mode), t0 = Date.now(), [ok, said] = await close(s);
      assert.equal(ok, true, said); assert.match(said, /^studiopro pid \d+ didn't close when asked; force-stopped it and its children; any unsaved edit in it is lost\nforce-stopped: studiopro pid \d+$/, mode);
      assert.equal(alive(s.pid), false, mode); assert.ok(Date.now() - t0 < 60000, `${mode}: a look at it isn't waited for (${Date.now() - t0} ms)`);
    }
  });
}

test("--no-force: a save question is left for Josh, unanswered", { skip, timeout: 240000 }, async (t) => {
  const { closeStudioPro } = await at("revive.mjs"), s = await standIn(t, "ask"), said = [];
  assert.equal(await closeStudioPro(s.pid, (m) => said.push(m), { lockName: lockName(), waitSeconds: 2, polite: true }), false);
  assert.match(said.join("\n"), /^studiopro pid \d+ didn't close when asked \(a save prompt[^\n]*Hand it to Josh[^\n]*$/); assert.ok(alive(s.pid)); assert.deepEqual(s.log(), []);
});

// the shared function with stand-ins for Studio Pro's windows and the clock (a second goes by at each look at it)
const timed = (stub) => {
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", `
$ErrorActionPreference = 'Stop'; $UiaTimeoutSec = 75
Add-Type 'public static class UiaHung { public static int N; public static int Count(int p) { return N; } } public static class CloseWindows { public static bool H = true; public static string[] Others(int p, System.IntPtr m) { return new string[] { "Question" }; } public static bool Held(System.IntPtr h) { return H; } }'
. '${path.join(AUTO, "close-save.ps1").replaceAll("'", "''")}'
$script:t = $script:t0 = [datetime]'2026-01-01'; $script:looks = 0; $script:text = 'Do you want to save the changes to A [M]?'; $script:pressed = 0
function Get-Date { $script:t = $script:t.AddSeconds(1); $script:t }
function Start-Sleep { }
function Get-Dialogs($p) { $script:looks++; if ($script:looks -gt 1) { 1 } }
function Get-Message($d) { $script:text }
function Find-Button($d, $n) { $n }
function Press($b, $w) { if ($b -ne 'Save') { throw "pressed $b" }; $script:pressed++ }
function Test-UiaTimeout($e) { $e.Exception -is [TimeoutException] }
function Test-UiaGaveUp($e) { if ($e.Exception.Message -eq 'busy') { [pscustomobject]@{ Hung = $true } } }
$p = [pscustomobject]@{ Id = 1; HasExited = $false; MainWindowHandle = [IntPtr]5; Asked = 0 }; $p | Add-Member ScriptMethod Refresh { }; $p | Add-Member ScriptMethod CloseMainWindow { $this.Asked++; $true }
${stub}
$r = Close-AnsweringSave $p -Seconds 20 -SaveSeconds 50 -MaxSeconds 70 -Quick
@{ secs = ($script:t - $script:t0).TotalSeconds; looks = $script:looks; pressed = $script:pressed; answered = @($r.Answered); held = $r.Held; open = @($r.Open) } | ConvertTo-Json -Compress`], { encoding: "utf8", windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout);
};
test("the time: 20 s without a save, 50 s more from an answer, never past 70 s; the whole step fits closeStudioPro's limit", { skip }, async () => {
  const near = (r, want) => assert.ok(r.secs >= want && r.secs <= want + 8, `${r.secs} s, not about ${want}`);
  const none = timed("$script:text = 'Close the app?'"); near(none, 20); assert.deepEqual([none.pressed, none.held, none.open], [0, true, ["Question"]]);
  const endless = timed(""); near(endless, 70); assert.ok(endless.pressed > 5); assert.deepEqual(endless.answered, ["A [M]"]);
  const once = timed("function Press($b, $w) { $script:pressed++; $script:text = ''; [CloseWindows]::H = $false }"); near(once, 50); assert.deepEqual([once.pressed, once.held], [1, false]);
  const { REOPEN_STEPS_S } = await at("revive.mjs"); assert.ok(10 + 70 + 5 + 20 <= REOPEN_STEPS_S.close);
  const { closeStep } = await at("locked-launch.mjs"); assert.match(closeStep({ id: "1", seconds: "20", dir: "'x'" }).join("\n"), /-SaveSeconds 50 -MaxSeconds 70 -Quick/);
});
test("one that Windows says doesn't respond isn't looked at; a look that times out ends the looking, one that was only busy doesn't", { skip }, () => {
  const hung = timed("[UiaHung]::N = 1"); assert.deepEqual([hung.looks, hung.pressed, hung.held], [0, 0, false]);
  const dead = timed("function Get-Dialogs($p) { $script:looks++; throw (New-Object TimeoutException 'no answer') }"); assert.deepEqual([dead.looks, dead.held], [1, false]);
  const busy = timed("function Get-Dialogs($p) { $script:looks++; if ($script:looks -le 3) { throw (New-Object TimeoutException 'busy') }; 1 }"); assert.ok(busy.pressed > 0 && busy.answered[0] === "A [M]", JSON.stringify(busy));
});
