// SPB-301: a document open in a tab and changed through the model service is on disk, but Studio Pro goes on taking it for
// unsaved with File > Save All greyed out (seen on 11.12.6, 11.15.0 and 11.17.0). save-app.ps1 -ForCommit answers the commit's
// own question Save and continue and cancels the commit; close-app.ps1 answers the question on closing Save. The real scripts run
// from a copy whose Studio Pro, windows, clock (a second goes by at each look at it) and input lock are stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const AUTO = path.join(import.meta.dirname, "..", "skills", "autonomous", "scripts"), skip = process.platform !== "win32";
// config.ps1's stand-ins, for close-app.ps1: the app, and its Studio Pro
const CONFIG = `\nfunction Get-AutoConfig { [pscustomobject]@{ app = 'x'; apps = [pscustomobject]@{ x = [pscustomobject]@{ mpr = (Join-Path $PSScriptRoot 'App.mpr') } } } }
function Get-Process { $o = [pscustomobject]@{ Id = 4242; SessionId = $env:TEST_SESSION; ExitCode = $env:TEST_CODE; ProcessName = 'studiopro'; HasExited = $false; MainWindowHandle = 0; Handle = 1 }; $o | Add-Member ScriptMethod Refresh { }; $o }\n`;
const run = (t, file, stub, args = [], windows = "") => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "save-question-")); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  fs.cpSync(AUTO, d, { recursive: true }); fs.writeFileSync(path.join(d, "App.mpr"), "x"); fs.writeFileSync(path.join(d, "App.mpr.lock"), '{"ProcessId":4242}');
  const f = path.join(d, "save-app.ps1"), text = fs.readFileSync(f, "utf8"), key = "[Windows.Forms.SendKeys]::SendWait('^s')"; assert.equal(text.split(key).length, 2); fs.writeFileSync(f, text.replace(key, "Say 'KEY'"));
  fs.appendFileSync(path.join(d, "input-lock.ps1"), "\nfunction Assert-UiInputLock { }\nfunction Exit-UiInputLock { if ($script:t0) { [Console]::Out.WriteLine(\"  >CLOCK $([int]($script:t - $script:t0).TotalSeconds)\") } }\n");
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
  if (windows) fs.appendFileSync(path.join(d, "close-save.ps1"), windows);   // Windows' own answers, and a look made at once
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(d, file), ...args.map((a) => (a === "MPR" ? path.join(d, "App.mpr") : a === "STATE" ? d : a))], { encoding: "utf8", timeout: 60000, windowsHide: true });
  let state = null; try { state = JSON.parse(fs.readFileSync(path.join(d, "save-attempt.json"), "utf8").replace(/^\uFEFF/, "")); } catch {}
  const all = [...r.stdout.matchAll(/^ {2}>(.*?)\r?$/gm)].map((m) => m[1]);
  return { ...r, state, did: all.filter((x) => !x.startsWith("CLOCK")), secs: Number(all.find((x) => x.startsWith("CLOCK"))?.slice(6)), said: r.stdout.replace(/^ {2}>.*\r?\n/gm, "").trim() };
};

// first: the window Commit opens; then: the one after Save and continue (moves: with the .mpr changed); text: the question's; other: any
// other window's; file: what File > Save All does. Presses close a window; late: seconds after the last press that a window comes ({ s, w })
const CLOCK = "$script:t = $script:t0 = [datetime]::Now; function Get-Date { $script:t = $script:t.AddSeconds(1); $script:t }", ERRORS = "The project contains errors. Do you still want to commit?";
const save = (t, { first = "Question", then = "Commit", moves = true, text = "$ASK", other = ERRORS, file = "throw 'File > Save All* is disabled'", late = null, args = ["-ForCommit"], more = "" } = {}) => run(t, "save-app.ps1", `
${CLOCK}
function Get-MprStudioPro($m) { Get-Process -Id $PID }
function Assert-DesktopConnected { }
function Invoke-Menu($p, $menu, $item) { Say "$menu > $item"; if ($menu -eq 'File') { ${file}; return }; $script:wins = @(${first ? `'${first}'` : ""}); $script:at = $script:t }
${late ? `function Get-Dialogs($p) { if ($script:at -and $script:t -gt $script:at.AddSeconds(${late.s})) { $script:at = $null; $script:wins = @('${late.w}') }; foreach ($o in $script:wins) { [pscustomobject]@{ Name = $o } } }` : ""}
function Get-Message($d) { if ($d.Name -eq 'Question') { ${text} } else { '${other}' } }
function Assert-Front($p) { }
function Press($b, $w) { Say "$($b.On): $($b.Name)"; $script:wins = @(); if ($b.Name -eq 'Save and continue') { $script:wins = @(${then ? `'${then}'` : ""}); ${moves ? "(Get-Item $Mpr).LastWriteTimeUtc = [datetime]::UtcNow.AddMinutes(1)" : ""} } }
Add-Type 'public static class NoAE { public static object NameProperty = null, ProcessIdProperty = null, ControlTypeProperty = null; public static object FromHandle(System.IntPtr h) { return null; } }'
$AE = [NoAE]
${more}`, ["-Mpr", "MPR", "-StateDir", "STATE", ...args]);
const MENUS = ["File > Save All*", "Version Control > Commit*"], SAVE = "Question: Save and continue";
const is = (r, status, did, said, state) => { assert.equal(r.status, status, r.stdout + r.stderr); assert.deepEqual(r.did, did); assert.match(r.said, said); assert.deepEqual(r.state && [r.state.saved, r.state.nothingToSave], state); assert.ok(!(r.secs >= 110), `${r.secs} s`); };

test("plain save-app.ps1 with Save All greyed out never opens Commit: the key twice, exit 2, as before; its words say it can't tell which document, and give the command that can (SPB-315)", { skip }, (t) => {
  const r = save(t, { args: [] }); is(r, 2, ["File > Save All*", "KEY", "KEY"], /^not confirmed: .*Save All has nothing it can save\. .*on disk already, .*still count an open document as unsaved.* Which one can't be told from here; this names it and clears it: powershell -NoProfile -File "[^"]+save-app\.ps1" -Mpr "[^"]+\.mpr" -ForCommit\. It saves every open document, [^)]*ask him first\)\. Name it/, [false, true]);
  assert.doesNotMatch(r.said, /nothing to save|nothing (was )?unsaved/);
  const file = "(Get-Item $Mpr).LastWriteTimeUtc = [datetime]::UtcNow.AddMinutes(1)"; is(save(t, { args: [], file }), 0, ["File > Save All*"], /^saved: .* by File > Save All$/, [true, false]);
  is(save(t, { args: [], file: "throw 'File > Save All* not found'" }), 2, ["File > Save All*", "KEY", "KEY"], /nothing was unsaved, or the save didn't go through/, [false, false]);
});

test("-ForCommit: Save and continue, the .mpr changed, the Commit window cancelled, the documents named; no key", { skip }, (t) => {
  const r = save(t); is(r, 0, [...MENUS, SAVE, "Commit: Cancel"], /^saved: .*Microflow 'M\.A', Page 'M\.B'$/, [true, false]); assert.doesNotMatch(r.said, /LOOK AT|Do not ask/);
  // after a Save All that saved something too
  is(save(t, { file: "(Get-Item $Mpr).LastWriteTimeUtc = [datetime]::UtcNow.AddMinutes(1)", more: "function Press($b, $w) { Say \"$($b.On): $($b.Name)\"; $script:wins = @(); if ($b.Name -eq 'Save and continue') { $script:wins = @('Commit'); (Get-Item $Mpr).LastWriteTimeUtc = [datetime]::UtcNow.AddMinutes(2) } }" }), 0, [...MENUS, SAVE, "Commit: Cancel"], /by File > Save All, then Studio Pro's own question/, [true, false]);
});

test("the lines Studio Pro adds to .gitignore as the Commit window opens are cut off again, also when it stays open or the desktop drops; anything else in it is kept", { skip }, (t) => {
  // cases: [what the file was, what the Commit window makes of it]; one process for all, each byte a character
  const cases = (list, asked = "& $realAsk $p $mpr $by") => { const b64 = (s) => `'${Buffer.from(s, "latin1").toString("base64")}'`;
    const r = save(t, { more: `
$ig = Join-Path (Split-Path -Parent $Mpr) '.gitignore'; $realAsk = \${function:Save-ByCommitQuestion}; $was, $now = ${b64(list.at(-1)[0])}, ${b64(list.at(-1)[1])} | ForEach-Object { , [Convert]::FromBase64String($_) }
[IO.File]::WriteAllBytes($ig, $was)
function Save-ByCommitQuestion($p, $mpr, $by) {
  ${list.slice(0, -1).map(([a, b]) => `[IO.File]::WriteAllBytes($ig, [Convert]::FromBase64String(${b64(b)})); Undo-IgnoreLines ([Convert]::FromBase64String(${b64(a)})); Say "IG $([Convert]::ToBase64String([IO.File]::ReadAllBytes($ig)))"`).join("\n  ")}
  [IO.File]::WriteAllBytes($ig, $now); ${asked} }
$realExit = \${function:Exit-UiInputLock}
function Exit-UiInputLock { Say "IG $([Convert]::ToBase64String([IO.File]::ReadAllBytes($ig)))"; & $realExit }` });
    return { status: r.status, files: r.did.filter((x) => x.startsWith("IG ")).map((x) => Buffer.from(x.slice(3), "base64").toString("latin1")), out: r.stdout + r.stderr }; };
  const OLD = "/deployment/\n*.mpr.lock\n*.mpr.bak\n# caf\xe9\n", ADDED = "/app.mpr.bak\r\n/app.mpr.lock\r\n", many = "/.svn/\r\n/**/node_modules/\r\n!/javascriptsource/**/node_modules/\r\n", BARE = OLD.slice(0, -1);
  const gone = [[OLD, `${OLD}${ADDED}/maia/attachments/\r\n`], [OLD, OLD + many + ADDED], [BARE, `${BARE}\r\n${ADDED}`], ["App.mpr.lock\r\n/app.mpr.bak\r\n", "App.mpr.lock\r\n/app.mpr.bak\r\n/.svn/\r\n"], [OLD, OLD + ADDED]];
  const g = cases(gone); assert.deepEqual(g.files, gone.map((x) => x[0]), g.out); assert.equal(g.status, 0);
  const kept = [`${OLD}${ADDED}/mine/\n`, `/new/\n${OLD}${ADDED}`, `${OLD.replace("caf\xe9", "caf\xe8")}${ADDED}`, `${OLD}/other.mpr.lock\r\n`, `${OLD}\r\n`, "/deployment/\n", OLD].map((n) => [OLD, n]);
  kept.push([BARE, `${BARE}/app.mpr.bak\r\n`], ["/x/\n", `/x/\n${ADDED}`], ["*.mpr.lock\n", `*.mpr.lock\n${ADDED}`], ["", ADDED]);   // the last three: the lock or the backup wasn't ignored before
  const k = cases(kept); assert.deepEqual(k.files, kept.map((x) => x[1]), k.out);
  const open = cases([[OLD, OLD + ADDED]], "[pscustomobject]@{ State = 'clean'; Left = 'x is open' }"); assert.equal(open.status, 2, open.out); assert.deepEqual(open.files, [OLD], "a window left open");
  const drop = cases([[OLD, OLD + ADDED]], "throw 'DISCONNECTED: x'"); assert.equal(drop.status, 1, drop.out); assert.deepEqual(drop.files, [OLD], "the desktop dropped");
});

test("only a greyed-out Save All had nothing to save; any other failure is said as it was, exit 2, though a commit asks about nothing", { skip }, (t) => {
  const go = (file, more) => save(t, { first: "Commit", file, more }), did = [...MENUS, "Commit: Cancel"];
  for (const [file, why] of [["throw 'File > Save All* not found'", /Save All\* not found/], ["throw (New-Object TimeoutException 'no answer (0x80131505)')", /no answer/], ["", /was pressed, but the app's \.mpr didn't change within 10 s/]]) {
    const r = go(file); is(r, 2, did, why, [false, false]); assert.match(r.said, /^not confirmed: File > Save All didn't save: .*A commit asks about no document$/); assert.doesNotMatch(r.said, /nothing (is unsaved|to save)|LOOK AT/);
  }
  is(save(t, { file: "throw 'File > Save All* not found'" }), 2, [...MENUS, SAVE, "Commit: Cancel"], /Save All\* not found\. Saved: .*M\.A/, [true, false]);
  // one that only took longer than those 10 s
  is(go("", "function Assert-DesktopConnected { if ($script:at) { (Get-Item $Mpr).LastWriteTimeUtc = [datetime]::UtcNow.AddMinutes(1) } }"), 0, did, /^saved: .* by File > Save All; a commit asks about no document$/, [true, false]);
});

test("a session without a desktop at Save All is exit 1, and no commit is opened", { skip }, (t) => {
  const r = save(t, { file: "throw 'DISCONNECTED: x'" }); assert.equal(r.status, 1, r.stdout); assert.deepEqual(r.did, ["File > Save All*"]); assert.match(r.stderr, /^NOT SAVED: DISCONNECTED: x/); assert.equal(r.state, null);
});

test("a Crash Report box open before the save is named and left: someone may be typing in it (SPB-306)", { skip }, (t) => {
  for (const args of [["-ForCommit"], []]) {
    const r = run(t, "save-app.ps1", "function Get-MprStudioPro($m) { Get-Process -Id $PID }\nfunction Assert-DesktopConnected { }\nfunction Invoke-Menu { throw 'stop here' }\nfunction Assert-Front { throw 'stop here' }\n$script:wins = @('Crash Report')", ["-Mpr", "MPR", ...args], "\nfunction Get-CloseWindows { [pscustomobject]@{ Handle = 5; Title = 'Crash Report' } }\nfunction Send-CloseRequest { Say 'CLOSED' }\n");
    assert.deepEqual(r.did, []); assert.match(r.stdout, /Crash Report box is open and was left as it is/, r.stderr); assert.notEqual(r.status, 0);
  }
});

test("a dialog open at the start: not even Save All is pressed; and a Studio Pro that isn't responding is waited for 10 s, not 300", { skip }, (t) => {
  const r = save(t, { more: "$script:wins = @('Options')" }); assert.equal(r.status, 1); assert.deepEqual(r.did, []); assert.match(r.stderr, /has a dialog open \(Options\)/);
  assert.ok(save(t, { file: "Say \"waits $UiaHungWaitSec\"; throw 'File > Save All* is disabled'" }).did.includes("waits 10"));
});

test("a commit or push that is under way while closing: nothing more is pressed, it is named, exit 2", { skip }, (t) => {
  const mid = (w, on = "Commit") => save(t, { first: on, late: { s: 9999, w }, more: `function Press($b, $w) { Say "$($b.On): $($b.Name)"; $script:wins = @(); $script:at = $script:t.AddSeconds(1 - 9999) }` });
  for (const w of ["Committing", "Pushing"]) {
    is(mid(w), 2, [...MENUS, "Commit: Cancel"], new RegExp(`LOOK AT STUDIO PRO: Studio Pro is ${w} something this didn't start, so nothing more was pressed; let it finish$`), [false, true]);
    is(save(t, { first: "", late: { s: 60, w } }), 2, MENUS, new RegExp(`Studio Pro is ${w} something`), [false, false]);
  }
  // beside another window too: that one may be its own
  is(save(t, { first: "", more: "function Get-Dialogs($p) { if ($script:at -and $script:t -gt $script:at.AddSeconds(60)) { $script:wins = @('Commit', 'Pushing', 'Warning') }; foreach ($o in $script:wins) { [pscustomobject]@{ Name = $o } } }" }), 2, MENUS, /Studio Pro is Pushing something/, [false, false]);
});

test("a late Question that isn't about unsaved changes is left and named", { skip }, (t) => {
  is(save(t, { first: "", text: "'Replace the file?'", late: { s: 60, w: "Question" } }), 2, MENUS, /LOOK AT STUDIO PRO: .*Question.*close it with Cancel/, [false, false]);
});

test("the question gone isn't a save: with the .mpr unchanged it is exit 2, and an Error that follows is quoted and closed", { skip }, (t) => {
  is(save(t, { moves: false }), 2, [...MENUS, SAVE, "Commit: Cancel"], /^not confirmed: .*M\.A.*the app's \.mpr didn't change/, [false, false]);
  is(save(t, { moves: false, then: "Error", other: "disk full" }), 2, [...MENUS, SAVE, "Error: Cancel"], /didn't change\. Studio Pro's commit then showed Error: 'disk full'/, [false, false]);
  is(save(t, { moves: false, then: "" }), 2, [...MENUS, SAVE], /didn't change/, [false, false]);
  is(save(t, { then: "Error", other: "no network" }), 0, [...MENUS, SAVE, "Error: Cancel"], /^saved: .*then showed Error: 'no network'/, [true, false]);
});

test("a commit that asks about nothing: only its Commit window or Sign In box says so", { skip }, (t) => {
  for (const first of ["Commit", "Sign In"]) is(save(t, { first }), 0, [...MENUS, `${first}: Cancel`], /^nothing is unsaved: a commit asks about no document/, [false, true]);
  is(save(t, { first: "Error", other: "Something failed" }), 2, [...MENUS, "Error: Cancel"], /^not confirmed: whether .*couldn't be found out: .*Error: 'Something failed'$/, [false, false]);
  is(save(t, { first: "Pull", other: "What now" }), 2, MENUS, /Pull: 'What now'.*LOOK AT STUDIO PRO: .*Pull/, [false, false]);
  is(save(t, { text: "'Something else?'" }), 2, MENUS, /Question: 'Something else\?'.*LOOK AT STUDIO PRO: .*Question/, [false, false]);
});

test("the errors Warning comes after the question, so on its own it says nothing is unsaved; always No", { skip }, (t) => {
  const NO = "Warning: No", errors = /The app has errors: a commit warns of them/;
  is(save(t, { first: "Warning" }), 0, [...MENUS, NO], new RegExp(`^nothing is unsaved: .*${errors.source}`), [false, true]);
  is(save(t, { then: "Warning" }), 0, [...MENUS, SAVE, NO], new RegExp(`^saved: .*${errors.source}`), [true, false]);
  is(save(t, { then: "Warning", moves: false }), 2, [...MENUS, SAVE, NO], /didn't change/, [false, false]);
  is(save(t, { first: "Warning", other: "Something else" }), 2, [...MENUS, NO], /couldn't be found out: Studio Pro asked before committing: 'Something else'/, [false, false]);
  is(save(t, { first: "Sign In", late: { s: 9999, w: "Warning" }, more: "function Press($b, $w) { Say \"$($b.On): $($b.Name)\"; $script:wins = @(); if ($b.On -eq 'Sign In') { $script:at = $script:t.AddSeconds(5 - 9999) } }" }), 0, [...MENUS, "Sign In: Cancel", NO], /^nothing is unsaved/, [false, true]);
});

test("Commit greyed out for a moment is waited for; for good, it couldn't be found out", { skip }, (t) => {
  const grey = (n) => ({ more: `$script:c = 0; function Invoke-Menu($p, $menu, $item) { if ($menu -eq 'File' -or $script:c++ -lt ${n}) { throw "$menu > $item is disabled" }; $script:wins = @('Question') }` });
  assert.equal(save(t, grey(2)).status, 0); is(save(t, grey(9999)), 2, [], /couldn't be found out: .*Commit couldn't be opened in time \(Version Control > Commit\* is disabled\)$/, [false, false]);
});

test("no window in time: one that still comes is cancelled, and it isn't 'nothing unsaved'", { skip }, (t) => {
  is(save(t, { first: "" }), 2, MENUS, /showed no window in time$/, [false, false]);
  for (const w of ["Commit", "Question"]) is(save(t, { first: "", late: { s: 60, w } }), 2, [...MENUS, `${w}: Cancel`], /showed no window in time$/, [false, false]);
});

test("the closing waits for the window that comes after a cancelled one; a window that stays open is exit 2, also after a save", { skip }, (t) => {
  const after = (first, s, w) => save(t, { first, late: { s: 9999, w }, more: `function Press($b, $w) { Say "$($b.On): $($b.Name)"; $script:wins = @(); if ($b.On -eq '${first}') { $script:at = $script:t.AddSeconds(${s} - 9999) } }` });
  is(after("Sign In", 7, "Commit"), 0, [...MENUS, "Sign In: Cancel", "Commit: Cancel"], /^nothing is unsaved/, [false, true]);
  is(after("Commit", 0, "Sign In"), 0, [...MENUS, "Commit: Cancel", "Sign In: Cancel"], /^nothing is unsaved/, [false, true]);
  const stuck = save(t, { more: "function Press($b, $w) { Say \"$($b.On): $($b.Name)\"; if ($b.Name -eq 'Save and continue') { $script:wins = @('Commit'); (Get-Item $Mpr).LastWriteTimeUtc = [datetime]::UtcNow.AddMinutes(1) } }" });
  assert.equal(stuck.status, 2); assert.match(stuck.said, /^not confirmed: saved: .*M\.A.*LOOK AT STUDIO PRO: .*Commit.*close it with Cancel, never Commit$/); assert.equal(stuck.state.saved, true); assert.ok(stuck.secs < 110, `${stuck.secs} s`);
  const held = save(t, { then: "Question", moves: false }); assert.equal(held.status, 2); assert.match(held.said, /question about Microflow 'M\.A', Page 'M\.B' is still open.*LOOK AT STUDIO PRO/); assert.equal(held.did.filter((d) => d === SAVE).length, 1); assert.ok(held.secs < 110, `${held.secs} s`);
});

test("a desktop that drops is exit 1 and not recorded, whenever it drops, and the window that may be open is named", { skip }, (t) => {
  // gone from the nth look on: nothing is seen any more
  const drop = (when, o = {}) => save(t, { ...o, more: `function Assert-DesktopConnected { if (${when}) { throw 'DISCONNECTED: x' } }` });
  for (const r of [drop("$script:at", { first: "" }), drop("$script:at -and -not $script:wins.Count", { then: "" }), drop("$script:at -and -not $script:wins.Count")]) {
    assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, /^NOT SAVED: DISCONNECTED: x\. Studio Pro's Commit window may still be open there/); assert.equal(r.state, null);
  }
});

test("11.12.2's Oops! box after a cancelled Sign In is closed; any other Oops! is left and named", { skip }, (t) => {
  const go = (m) => save(t, { first: "Sign In", other: m, more: `function Press($b, $w) { Say "$($b.On): $($b.Name)"; $script:wins = @(if ($b.On -eq 'Sign In') { 'Oops!' }) }` });
  is(go("Value cannot be null. (Parameter ''fileChanges'')"), 0, [...MENUS, "Sign In: Cancel", "Oops!: Close"], /^nothing is unsaved/, [false, true]);
  is(go("Something else"), 2, [...MENUS, "Sign In: Cancel"], /LOOK AT STUDIO PRO: .*Oops!/, [false, true]);
});

test("a window already open is a person's or another step's: nothing is pressed", { skip }, (t) => {
  // it opens after save-app.ps1's own look, just before the commit's question is raised
  is(save(t, { more: "function Get-Dialogs($p) { $script:n++; if ($script:n -eq 2) { $script:wins = @('Question') }; foreach ($o in $script:wins) { [pscustomobject]@{ Name = $o } } }" }), 2, ["File > Save All*"], /couldn't be found out: Studio Pro has a window open \(Question\)$/, [false, false]);
});

test("a Progress window goes by itself: waited for before the commit is opened and in it; one that stays stops it", { skip }, (t) => {
  // the Save All's own, still there for a few looks
  const after = (n) => `$script:k = 0; function Get-Dialogs($p) { $script:n++; if ($script:n -eq 2) { $script:wins = @('Progress'); $script:k = ${n} } elseif ($script:k -gt 0 -and --$script:k -eq 0) { $script:wins = @() }; foreach ($o in $script:wins) { [pscustomobject]@{ Name = $o } } }`;
  is(save(t, { more: after(4) }), 0, [...MENUS, SAVE, "Commit: Cancel"], /^saved: /, [true, false]);
  is(save(t, { more: after(9999) }), 2, ["File > Save All*"], /Studio Pro has a window open \(Progress\)$/, [false, false]);
  is(save(t, { first: "Progress", late: { s: 5, w: "Commit" } }), 0, [...MENUS, "Commit: Cancel"], /^nothing is unsaved/, [false, true]);
});

test("run-question.ps1 -Refuse answers a commit's question Cancel, never Save and continue; without a step it doesn't run", { skip }, (t) => {
  const go = (...args) => run(t, "run-question.ps1", `${CLOCK}\nfunction Get-MprStudioPro($m) { 1 }\n$script:wins = @('Question')\nfunction Get-Message($d) { $ASK }\nfunction Press($b, $w) { Say "$($b.On): $($b.Name)"; $script:wins = @() }`, ["-Mpr", "MPR", ...args]);
  for (const step of ["commit", "push"]) { const r = go("-Refuse", step); assert.equal(r.status, 0, r.stderr); assert.deepEqual(r.did, ["Question: Cancel"]); assert.match(r.said, new RegExp(`^UNSAVED: .*M\\.A.*before the ${step}\\. It was answered Cancel`)); }
  assert.deepEqual(go().did, [SAVE], "a run's own"); for (const bad of ["", "pull"]) { const r = go("-Refuse", bad); assert.notEqual(r.status, 0); assert.deepEqual(r.did, []); }
});

// asks: the questions that come one after another once it is asked to close, "Error: <text>" an error box; before: one open already
const close = (t, { asks = [], before = false, saves = true, more = "" } = {}) => run(t, "close-app.ps1", `
$script:asks = @(${asks.map((a) => `'${a}'`).join(",")}); $script:t = [datetime]'2026-01-01'; $script:at = 10
function Get-Date { $script:t = $script:t.AddSeconds(1); $script:t }
function Next { if ($script:asks.Count) { $script:text = $script:asks[0]; $script:asks = @($script:asks | Select-Object -Skip 1); $script:at++; $script:wins = @($(if ($script:text -like 'Error: *') { 'Error' } else { 'Question' })) } else { $script:wins = @(); $p.HasExited = $true } }
Add-Type 'public static class NoAE { public static object FromHandle(System.IntPtr h) { return null; } }'
$AE = [NoAE]
function Get-Message($d) { $script:text }
function Find-Button($d, $n) { [pscustomobject]@{ On = $script:wins[0]; Name = $n } }
function Press($b, $w) { Say "$($b.On): $($b.Name)"; ${saves ? "Next" : "throw 'no'"} }
${before ? "$script:wins = @('Question'); $script:text = $script:asks[0]" : ""}`, [], `
function Get-CloseMain { 5 }
function Get-CloseWindows { [pscustomobject]@{ Handle = 5; Title = 'main' }; foreach ($o in $script:wins) { [pscustomobject]@{ Handle = $script:at; Title = $o } } }
function Send-CloseRequest($main) { Say 'asked to close'; if (-not $script:wins.Count) { Next } }
function Test-CloseAnswers { $true }
function Start-CloseLook($w, $s, $ticket) { Invoke-CloseLook $w $s $ticket }
${more}`);
const A = "Do you want to save the changes to SUB_A [M]?", B = "Do you want to save the changes to Home [M]?", flat = (r) => r.stderr.replace(/\s+/g, " ");

test("closing: each save question is answered Save, never Discard, and the documents are named", { skip }, (t) => {
  const none = close(t); assert.equal(none.status, 0, none.stderr); assert.doesNotMatch(none.said, /saved on closing/);
  const r = close(t, { asks: [A, B] }); assert.equal(r.status, 0, r.stderr); assert.deepEqual(r.did, ["asked to close", "Question: Save", "Question: Save"]);
  assert.match(r.said, /^closed: x .*saved on closing.*: SUB_A \[M\], Home \[M\]$/);
});

test("closing: a question that was open before, another question, and one that can't be answered are left and named with their text", { skip }, (t) => {
  for (const o of [{ asks: [A], before: true }, { asks: ["Close the app?"] }]) { const r = close(t, o); assert.equal(r.status, 1); assert.ok(r.did.every((d) => d === "asked to close"), r.stdout); assert.ok(flat(r).includes(`it answers, but a window holds it open (Question: "${o.asks[0]}")`), r.stderr); assert.match(r.stderr, /^Studio Pro pid 4242 didn't close; [^\r\n]*Nothing was stopped by force\r?\n$/, "one line, which its callers pass on"); }
  const r = close(t, { asks: [A], saves: false }); assert.equal(r.status, 1); assert.doesNotMatch(r.stderr, /was answered Save/); assert.ok(!r.did.some((d) => /Discard|Cancel/.test(d)));
});

test("closing: after a Save, a box is named and never asked to close; one that doesn't answer is looked at no more", { skip }, (t) => {
  const r = close(t, { asks: [A, "Error: it could not be saved"] }); assert.equal(r.status, 1); assert.deepEqual(r.did, ["asked to close", "Question: Save"]);
  assert.match(flat(r), /didn't close; it asked about SUB_A \[M\] and was answered Save; it answers, but a window holds it open \(Error: "Error: it could not be saved"\)/);
  const blind = close(t, { asks: ["x"], more: "function Test-CloseAnswers { $false }\nfunction Start-CloseLook { Say 'look' }" }); assert.equal(blind.status, 1); assert.deepEqual(blind.did, ["asked to close"]); assert.match(flat(blind), /didn't close; it doesn't answer\. Nothing was stopped by force/);
});

test("closing: one in another Windows session isn't asked; one that ended with an error code says the save isn't certain", { skip }, (t) => {
  process.env.TEST_SESSION = "7777"; const r = close(t, { asks: [A] }); delete process.env.TEST_SESSION;
  assert.equal(r.status, 1); assert.deepEqual(r.did, []); assert.match(r.stderr, /^Studio Pro pid 4242 wasn't closed: it is open in another Windows session \(7777; this runs in \d+\)[^\r\n]*Run this in that session\r?\n$/);
  process.env.TEST_CODE = "3"; const c = close(t, { asks: [A] }); delete process.env.TEST_CODE; assert.equal(c.status, 0, c.stderr); assert.match(c.said, /took it for unsaved: SUB_A \[M\]; it ended with exit code 3, so whether everything was saved isn't certain$/);
});

// SPB-328: before a commit over the connection, for the documents the suite's scripts changed only (lib/model-writes.mjs)
// only what Studio Pro answers is played, so ui.ps1's own Get-OpenTabs is what hands the names on
const TABS = (...n) => `Add-Type 'public static class SuiteTabs { public static string[] Of(object h, int ms) { return ${n.length ? `new string[] { ${n.map((x) => `"${x}"`).join(", ")} }` : "null"}; } }'`;
const NOTE = (...c) => `$Changed = Join-Path (Split-Path -Parent $Mpr) 'changes'; Set-Content -LiteralPath $Changed -Encoding UTF8 -Value @(${c.map((x) => `'${JSON.stringify(x)}'`).join(", ")}, '')`;
const MF = (q) => ({ type: "Microflow", module: q.split(".")[0], qname: q }), changed = (t, notes, tabs, o = {}) => save(t, { ...o, args: ["-ForCommit", "-Changed", "x"], more: `${NOTE(...notes)}\n${TABS(...tabs)}\n${o.more ?? ""}` });
const COMMIT = "Version Control > Commit*";
test("-Changed: every document the question names is the suite's: saved, named, Save All never pressed", { skip }, (t) => {
  is(changed(t, [MF("M.A"), { ...MF("M.B"), type: "Page" }, MF("M.C")], ["A [M]"]), 0, [COMMIT, SAVE, "Commit: Cancel"], /^SAVING: Microflow 'M\.A', Page 'M\.B'\s+saved: .*Microflow 'M\.A', Page 'M\.B'$/, [true, false]);
  // a look at the tabs that failed asks all the same
  is(changed(t, [MF("M.A"), { ...MF("M.B"), type: "Page" }], []), 0, [COMMIT, SAVE, "Commit: Cancel"], /\ssaved: /, [true, false]);
});
test("-Changed: a document that isn't the suite's is a person's: the question gets Cancel, nothing is saved, exit 3 with its name", { skip }, (t) => {
  const r = changed(t, [MF("M.A")], ["A [M]"]); is(r, 3, [COMMIT, "Question: Cancel"], /^Studio Pro has unsaved changes in Page 'M\.B', which the suite's scripts didn't make\. Its question was answered Cancel$/, [false, false]);
  is(changed(t, [MF("M.A")], ["A [M]"], { text: "'The following documents contain unsaved changes. Do you want to save these changes and continue?'" }), 3, [COMMIT, "Question: Cancel"], /in documents it didn't name/, [false, false]);
  const stuck = changed(t, [MF("M.A")], ["A [M]"], { more: "function Press($b, $w) { Say \"$($b.On): $($b.Name)\" }" }); assert.equal(stuck.status, 2, stuck.stdout); assert.match(stuck.said, /LOOK AT STUDIO PRO/); assert.ok(!stuck.did.includes(SAVE));
});
test("-Changed: none of them open in a tab: Commit isn't opened; one noted without a name counts as open", { skip }, (t) => {
  is(changed(t, [MF("M.A"), MF("M.B")], ["Errors", "C [M]", "A [Other]"]), 0, [], /^nothing to save: no document the suite's scripts changed is open in a tab$/, null);
  is(changed(t, [{ type: "", module: null, qname: null }], ["Errors"], { first: "Commit" }), 0, [COMMIT, "Commit: Cancel"], /^nothing to save: a commit asks about no document \(it was cancelled\)$/, [false, false]);
});
test("-Changed: documents with no name of their own go by kind and module, in Studio Pro's own words for them", { skip }, (t) => {
  const dm = { type: "DomainModel", module: "M", qname: null }, nav = { type: "NavigationDocument", module: null, qname: null }, ask = (d) => `"The following documents contain unsaved changes. Do you want to save these changes and continue?\`r\`n${d}"`;
  is(changed(t, [dm, nav], ["Domain Model [M]"], { text: ask("Domain model of module 'M'`r`nNavigation") }), 0, [COMMIT, SAVE, "Commit: Cancel"], /\ssaved: .*Domain model of module 'M', Navigation$/, [true, false]);
  is(changed(t, [dm], ["Domain Model [M]"], { text: ask("Domain model of module 'N'`r`nModule security 'M'") }), 3, [COMMIT, "Question: Cancel"], /in Domain model of module 'N', Module security 'M',/, [false, false]);
  is(changed(t, [dm], ["Domain Model [N]", "Security [M]"]), 0, [], /^nothing to save/, null);
});
test("-Changed: the document is found among several open tabs, as Studio Pro names them", { skip }, (t) => {
  is(changed(t, [MF("M.A")], ["Home_Web [M]", "A [M]", "App Explorer"], { first: "Commit" }), 0, [COMMIT, "Commit: Cancel"], /^nothing to save: a commit asks about no document/, [false, false]);
});
test("-Changed: a document of the same name but another kind isn't the suite's", { skip }, (t) => {
  is(changed(t, [MF("M.A"), MF("M.B")], ["A [M]"]), 3, [COMMIT, "Question: Cancel"], /changes in Page 'M\.B', which/, [false, false]);
});
const ASKS = (...l) => `"The following documents contain unsaved changes. Do you want to save these changes and continue?\`r\`n\`r\`n${l.join("`r`n")}"`;
test("-Changed: a name that ends in or holds a button's words stays whole: X and a person's X_Cancel are told apart, and the suite's own X_Cancel is saved", { skip }, (t) => {
  for (const w of ["_Cancel", "Cancel", "_SaveAndContinue", "_Do_not_ask_me_again", "_Cancel_Order"]) {
    is(changed(t, [MF("M.ACT_Order")], [], { text: ASKS("Microflow 'M.ACT_Order'", `Microflow 'M.ACT_Order${w}'`, "_Do not ask me again _Save and continue _Cancel") }), 3, [COMMIT, "Question: Cancel"], new RegExp(`in Microflow 'M\\.ACT_Order${w}', which`), [false, false]);
    is(changed(t, [MF(`M.ACT_Order${w}`)], [], { text: ASKS(`Microflow 'M.ACT_Order${w}'`) }), 0, [COMMIT, SAVE, "Commit: Cancel"], new RegExp(`which named Microflow 'M\\.ACT_Order${w}'$`), [true, false]);
  }
});
test("-Changed: names with spaces, commas, quotes or other letters are compared and shown as they are; one that differs in anything isn't the suite's", { skip }, (t) => {
  for (const n of ["M.Cancel", "M.Save and continue", "M.A, B", "M.A  B", "M.It''s", "M.Commandé_Cancel"]) is(changed(t, [MF(n)], [], { text: ASKS(`Microflow '${n.replace("''", "'")}'`, "Cancel") }), 0, [COMMIT, SAVE, "Commit: Cancel"], /which named Microflow '.*'$/, [true, false]);
  for (const n of ["M.a", "N.A", "M.A' Microflow 'M.B", "M.A "]) is(changed(t, [MF("M.A")], [], { text: ASKS(`Microflow '${n}'`) }), 3, [COMMIT, "Question: Cancel"], /which the suite's scripts didn't make/, [false, false]);
});
test("-Changed: the kind matches exactly or by the list of Studio Pro's other words; a change without its name is no document that has one", { skip }, (t) => {
  const yes = (c, l) => is(changed(t, [c], [], { text: ASKS(l) }), 0, [COMMIT, SAVE, "Commit: Cancel"], /which named/, [true, false]), no = (c, l) => is(changed(t, [c], [], { text: ASKS(l) }), 3, [COMMIT, "Question: Cancel"], /didn't make/, [false, false]);
  const of = (type) => ({ type, module: "M", qname: "M.A" });
  yes(of("PageTemplate"), "Page template 'M.A'"); yes(of("JavaAction"), "Java action 'M.A'"); yes(of("Queue"), "Task queue 'M.A'"); yes(of("MenuDocument"), "Menu 'M.A'"); yes({ type: "DomainModel", module: "M", qname: null }, "Domain model of module 'M'"); yes({ type: "ProjectSecurity", module: null, qname: null }, "App security");
  no(of("PageTemplate"), "Page 'M.A'"); no(of("Page"), "Page template 'M.A'"); no(of("Microflow"), "Rule 'M.A'"); no({ type: "Microflow", module: null, qname: null }, "Microflow"); no({ type: "Microflow", module: "M", qname: null }, "Microflow 'M'"); no({ type: "DomainModel", module: null, qname: null }, "Domain model of module 'M'"); no({ type: "ModuleSecurity", module: "M", qname: null }, "Security"); no({ type: "ProjectSecurity", module: null, qname: null }, "Security of module 'M'");
});
test("-Changed: an Error after the save, or in place of the question, is exit 5 with its text", { skip }, (t) => {
  is(changed(t, [MF("M.A")], [], { text: ASKS("Microflow 'M.A'"), then: "Error", other: "Something failed while saving" }), 5, [COMMIT, SAVE, "Error: Cancel"], /saved: .*which named Microflow 'M\.A'\. Studio Pro's commit then showed Error: 'Something failed while saving'/, [true, false]);
  const r = changed(t, [MF("M.A")], [], { first: "Error", other: "No commit now" }); assert.equal(r.status, 5, r.said); assert.match(r.said, /showed Error: 'No commit now'/);
});
test("-Changed on a slow machine: a tab look of 12 s, and one of 20 s, still reach Commit; when it can't be over in time Commit isn't opened, exit 4, and it always ends within 105 s", { skip }, (t) => {
  const slow = (s, o = {}) => changed(t, [MF("M.A"), { ...MF("M.B"), type: "Page" }], [], { ...o, more: `function Get-OpenTabs($p) { $script:t = $script:t.AddSeconds(${s}); 'A [M]' }\n${o.more ?? ""}` });
  for (const s of [12, 20]) { const r = slow(s); is(r, 0, [COMMIT, SAVE, "Commit: Cancel"], /\ssaved: /, [true, false]); assert.ok(r.secs <= 105, `${r.secs} s`); }
  const no = slow(40); is(no, 4, [], /^this computer or Studio Pro was too slow: \d+ s went by before Studio Pro's Commit could be opened/, null);
  const none = slow(20, { first: "" }); assert.equal(none.status, 2); assert.ok(none.secs <= 105, `${none.secs} s`);
});
