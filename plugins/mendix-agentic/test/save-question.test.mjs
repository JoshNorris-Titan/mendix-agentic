// SPB-301: a document open in a tab and changed through the model service is on disk, but Studio Pro goes on taking it for
// unsaved with File > Save All greyed out (seen on 11.12.6, 11.15.0 and 11.17.0). save-app.ps1 then answers the commit's own
// question Save and continue and cancels the commit; close-app.ps1 answers the question on closing Save. The real scripts run
// from a copy whose Studio Pro, windows and input lock are stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const AUTO = path.join(import.meta.dirname, "..", "skills", "autonomous", "scripts"), skip = process.platform !== "win32";
// config.ps1's stand-ins, for close-app.ps1: the app, and its Studio Pro
const CONFIG = `\nfunction Get-AutoConfig { [pscustomobject]@{ app = 'x'; apps = [pscustomobject]@{ x = [pscustomobject]@{ mpr = (Join-Path $PSScriptRoot 'App.mpr') } } } }
function Get-Process { $o = [pscustomobject]@{ Id = 4242; ProcessName = 'studiopro'; HasExited = $false; MainWindowHandle = 0 }; $o | Add-Member ScriptMethod Refresh { }; $o }\n`;
const run = (t, file, stub, args = []) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "save-question-")); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  fs.cpSync(AUTO, d, { recursive: true }); fs.writeFileSync(path.join(d, "App.mpr"), "x"); fs.writeFileSync(path.join(d, "App.mpr.lock"), '{"ProcessId":4242}');
  fs.appendFileSync(path.join(d, "input-lock.ps1"), "\nfunction Assert-UiInputLock { }\nfunction Exit-UiInputLock { }\n");
  fs.appendFileSync(path.join(d, "config.ps1"), CONFIG);
  fs.appendFileSync(path.join(d, "ui.ps1"), `
$script:wins = @(); $script:n = 0
function Say($m) { [Console]::Out.WriteLine("  >$m") }
function Start-Sleep { }
function Get-Dialogs($p) { $script:n++; foreach ($o in $script:wins) { [pscustomobject]@{ Name = $o } } }
function Read-Uia($e, $prop) { $e.$prop }
function Find-Button($d, $n) { [pscustomobject]@{ On = $d.Name; Name = $n } }
function Find-In($d, $n, $t) { Find-Button $d $n }
function Find-TopMenu { }
$ASK = "The following documents contain unsaved changes. Do you want to save these changes and continue?\`r\`n\`r\`nMicroflow 'M.A'\`r\`nPage 'M.B' Do not ask me again"
${stub}`);
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(d, file), ...args.map((a) => (a === "MPR" ? path.join(d, "App.mpr") : a === "STATE" ? d : a))], { encoding: "utf8", timeout: 60000, windowsHide: true });
  let state = null; try { state = JSON.parse(fs.readFileSync(path.join(d, "save-attempt.json"), "utf8").replace(/^\uFEFF/, "")); } catch {}
  return { ...r, state, did: [...r.stdout.matchAll(/^ {2}>(.*?)\r?$/gm)].map((m) => m[1]), said: r.stdout.replace(/^ {2}>.*\r?\n/gm, "").trim() };
};

// first: the window Commit opens; then: the one after Save and continue; text: the question's; file: what File > Save All does
const save = (t, { first = "Question", then = "Commit", text = "$ASK", file = "throw 'File > Save All* is disabled'", wait = "", args = [], more = "" } = {}) => run(t, "save-app.ps1", `
function Get-MprStudioPro($m) { Get-Process -Id $PID }
function Assert-DesktopConnected { }
function Invoke-Menu($p, $menu, $item) { Say "$menu > $item"; if ($menu -eq 'File') { ${file}; return }; $script:wins = @(${first ? `'${first}'` : ""}) }
function Wait-Dialog($p, $match, $s) { Get-Dialogs $p | Where-Object $match | Select-Object -First 1 }
function Get-Message($d) { if ($d.Name -eq 'Question') { ${text} } else { 'The project contains errors. Do you still want to commit?' } }
function Assert-Front($p) { throw 'KEY' }
function Press($b, $w) { Say "$($b.On): $($b.Name)"; $script:wins = @(if ($b.Name -eq 'Save and continue') { ${wait || `'${then}'; (Get-Item $Mpr).LastWriteTimeUtc = [datetime]::UtcNow.AddMinutes(1)`} }) }
Add-Type 'public static class NoAE { public static object NameProperty = null, ProcessIdProperty = null, ControlTypeProperty = null; public static object FromHandle(System.IntPtr h) { return null; } }'
$AE = [NoAE]
${more}`, ["-Mpr", "MPR", "-StateDir", "STATE", ...args]);

test("Save All greyed out, and the commit asks: Save and continue, the Commit window cancelled, the documents named", { skip }, (t) => {
  const r = save(t);
  assert.equal(r.status, 0, r.stderr); assert.deepEqual(r.did, ["File > Save All*", "Version Control > Commit*", "Question: Save and continue", "Commit: Cancel"]);
  assert.match(r.said, /^saved: .*Microflow 'M\.A', Page 'M\.B'/); assert.doesNotMatch(r.said, /LOOK AT|Do not ask/); assert.equal(r.state.saved, true); assert.equal(r.state.nothingToSave, false);
});

test("Commit greyed out for a moment is waited for; for good, it isn't 'nothing to save'", { skip }, (t) => {
  const grey = (n) => ({ more: `$script:c = 0; function Get-Date { if (-not $script:t) { $script:t = [datetime]'2026-01-01' }; $script:t = $script:t.AddSeconds(1); $script:t }
function Invoke-Menu($p, $menu, $item) { if ($menu -eq 'File' -or $script:c++ -lt ${n}) { throw "$menu > $item is disabled" }; $script:wins = @('Question') }` });
  assert.equal(save(t, grey(2)).status, 0); const r = save(t, grey(999)); assert.match(r.stderr, /KEY/, "the key is tried, as before"); assert.equal(r.state, null);
});

test("Save All greyed out, and the commit asks nothing: only then is nothing unsaved", { skip }, (t) => {
  for (const first of ["Commit", "Sign In"]) {
    const r = save(t, { first }); assert.equal(r.status, 2, r.stderr); assert.equal(r.did.at(-1), `${first}: Cancel`);
    assert.match(r.said, /^not confirmed: .*greyed out and nothing is unsaved/); assert.deepEqual([r.state.saved, r.state.nothingToSave], [false, true]);
  }
});

test("what can't be settled is never 'nothing to save', and a window left open is named", { skip }, (t) => {
  const other = save(t, { text: "'Something else?'" });
  assert.equal(other.status, 2); assert.deepEqual(other.did.slice(2), [], "nothing pressed"); assert.match(other.said, /^NOT SAVED: .*Something else\?.*LOOK AT STUDIO PRO/); assert.equal(other.state.nothingToSave, false);
  const stuck = save(t, { wait: "'Question'", more: "$script:t = [datetime]'2026-01-01'; function Get-Date { $script:t = $script:t.AddSeconds(1); $script:t }" });
  assert.equal(stuck.status, 2); assert.match(stuck.said, /^NOT SAVED: .*still open.*Microflow 'M\.A'/); assert.equal(stuck.state.saved, false); assert.equal(stuck.state.nothingToSave, false);
  // an app with errors: No, never Yes, and then the key as before (refused here, so the script stops)
  const errors = save(t, { first: "Warning" }); assert.deepEqual(errors.did.slice(2), ["Warning: No"]); assert.notEqual(errors.status, 0); assert.match(errors.stderr, /KEY/); assert.equal(errors.state, null);
});

test("11.12.2's Oops! box after a cancelled Sign In is closed; any other Oops! is left and named", { skip }, (t) => {
  const go = (m) => save(t, { first: "Sign In", more: `function Get-Message($d) { "${m}" }
function Press($b, $w) { Say "$($b.On): $($b.Name)"; $script:wins = @(if ($b.On -eq 'Sign In') { 'Oops!' }) }` });
  const r = go("Value cannot be null. (Parameter 'fileChanges')"); assert.deepEqual(r.did.slice(2), ["Sign In: Cancel", "Oops!: Close"]); assert.doesNotMatch(r.said, /LOOK AT/); assert.equal(r.state.nothingToSave, true);
  const o = go("Something else"); assert.deepEqual(o.did.slice(2), ["Sign In: Cancel"]); assert.match(o.said, /LOOK AT STUDIO PRO: .*Oops!/);
});

test("a window already open is a person's or another step's: nothing is pressed", { skip }, (t) => {
  // it opens after save-app.ps1's own look, just before the commit's question is raised
  const r = save(t, { more: "function Get-Dialogs($p) { $script:n++; if ($script:n -eq 2) { $script:wins = @('Question') }; foreach ($o in $script:wins) { [pscustomobject]@{ Name = $o } } }" });
  assert.deepEqual(r.did, ["File > Save All*"]); assert.notEqual(r.status, 0);
});

test("-ForCommit looks after a Save All that worked too; without it no commit window is opened", { skip }, (t) => {
  const file = "(Get-Item $Mpr).LastWriteTimeUtc = [datetime]::UtcNow.AddMinutes(1)";
  const plain = save(t, { file }); assert.equal(plain.status, 0); assert.deepEqual(plain.did, ["File > Save All*"]);
  const r = save(t, { file, args: ["-ForCommit"] }); assert.equal(r.status, 0, r.stderr); assert.equal(r.did[2], "Question: Save and continue"); assert.match(r.said, /by File > Save All; that question named Microflow 'M\.A'/);
  const u = save(t, { file, args: ["-ForCommit"], text: "'Something else?'" }); assert.equal(u.status, 2); assert.match(u.said, /whether a commit still asks .* couldn't be found out/);
});

// asks: the questions that come one after another once it is asked to close; before: one open already
const close = (t, { asks = [], before = false, saves = true } = {}) => run(t, "close-app.ps1", `
$script:asks = @(${asks.map((a) => `'${a}'`).join(",")}); $script:t = [datetime]'2026-01-01'
function Get-Date { $script:t = $script:t.AddSeconds(1); $script:t }
function Next { if ($script:asks.Count) { $script:text = $script:asks[0]; $script:asks = @($script:asks | Select-Object -Skip 1); $script:wins = @('Question') } else { $script:wins = @(); $p.HasExited = $true } }
function Get-Message($d) { $script:text }
function Press($b, $w) { Say "$($b.On): $($b.Name)"; ${saves ? "Next" : "throw 'no'"} }
$p | Add-Member -Force ScriptMethod CloseMainWindow { Say 'asked to close'; if (-not $script:wins.Count) { Next }; $true }
function Find-Uia { foreach ($o in $script:wins) { [pscustomobject]@{ Name = $o } } }
${before ? "$script:wins = @('Question'); $script:text = $script:asks[0]" : ""}`);
const A = "Do you want to save the changes to SUB_A [M]?", B = "Do you want to save the changes to Home [M]?";

test("closing: each save question is answered Save, never Discard, and the documents are named", { skip }, (t) => {
  const none = close(t); assert.equal(none.status, 0, none.stderr); assert.doesNotMatch(none.said, /saved on closing/);
  const r = close(t, { asks: [A, B] }); assert.equal(r.status, 0, r.stderr); assert.deepEqual(r.did, ["asked to close", "Question: Save", "Question: Save"]);
  assert.match(r.said, /^closed: x .*saved on closing.*: SUB_A \[M\], Home \[M\]$/);
});

test("closing: a question that was open before, another question, and one that can't be answered are left and named", { skip }, (t) => {
  for (const o of [{ asks: [A], before: true }, { asks: ["Close the app?"] }]) { const r = close(t, o); assert.equal(r.status, 1); assert.ok(r.did.every((d) => d === "asked to close"), r.stdout); assert.match(r.stderr, /open windows: Question/); }
  const r = close(t, { asks: [A], saves: false }); assert.equal(r.status, 1); assert.doesNotMatch(r.stderr, /was answered Save/); assert.ok(!r.did.some((d) => /Discard|Cancel/.test(d)));
});
