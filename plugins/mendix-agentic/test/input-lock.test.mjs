// SPB-255: the Studio Pro UI scripts take the machine-wide input lock (the named mutex Global\agentic-input, shared
// with studio-agentic SAG-041) before they drive Studio Pro in any way (UI Automation, keys, clicks, launch, close),
// refuse while another agent holds it, and release it however they end.
// Nothing here opens Studio Pro, runs a UI script or sends input: the behaviour is probed on input-lock.ps1 alone with
// test mutex names (Global\agentic-input-test-<guid>), and the scripts' wiring is checked by reading them.
// Windows only (PowerShell 5.1).
//
// Known limits of the static check below (it is a regex check over script text, not airtight; studio-agentic's SAG-041
// review round 2). It misses, and a follow-up ticket covers:
//   - other ways to drive Studio Pro: [Windows.Forms.SendKeys]::Send (only SendWait is matched), SendInput,
//     PostMessage / WM_CLOSE, ShowWindow / SetFocus, Start-Process studiopro.exe, Stop-Process / taskkill;
//   - a helper call that isn't at the start of a line (`if ($x) { Press $b }`, `$r = Invoke-Menu ...`);
//   - a '#' or '<#' inside a string, which it takes for a comment and so skips the rest;
//   - lock calls inside strings or dead code, which still count as taking the lock;
//   - .mjs files: only skills/autonomous/scripts/*.ps1 are scanned (revive.mjs's close step has its own test below).
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(ROOT, "skills", "autonomous", "scripts");
const LOCK = path.join(SCRIPTS, "input-lock.ps1");
const win = process.platform === "win32";
const read = (f) => fs.readFileSync(path.join(SCRIPTS, f), "utf8").replace(/\r\n/g, "\n");
const LIBS = ["ui.ps1", "run-app-ui.ps1"];

function ps(script, timeout = 120000) {
  const enc = Buffer.from(script, "utf16le").toString("base64");
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", enc],
    { encoding: "utf8", timeout, windowsHide: true });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { json = null; }
  return { code: r.status, json, out: r.stdout, err: r.stderr };
}
const psq = (s) => s.replace(/'/g, "''");

test("input-lock.ps1 is the shared mutex and defines functions only", () => {
  const src = read("input-lock.ps1");
  assert.match(src, /\$script:InputLockName\s*=\s*'Global\\agentic-input'/);
  for (const fn of ["Enter-InputLock", "Exit-InputLock", "Test-InputLock", "Assert-InputLock", "Get-InputLockRecord", "Assert-UiInputLock", "Exit-UiInputLock"]) {
    assert.match(src, new RegExp(`^function ${fn}\\b`, "m"), fn);
  }
  const top = src.split("\n").filter((l) => /^\S/.test(l) && !/^#/.test(l) && !/^function /.test(l) && !/^}/.test(l));
  assert.deepEqual(top.map((l) => l.replace(/\s*=.*/, "")), ["$script:InputLockName", "$script:InputLockRecordPath"]);
});

// The region between the markers is a copy of studio-agentic's plugins/studio-agentic/scripts/input-lock.ps1, from its
// `$script:InputLockName` line to the end, with only `[string]$Suite = 'studio-agentic'` changed to 'mendix-agentic'.
// When studio-agentic changes its file, copy it again and update this hash (LF line endings, UTF-8).
const COPY_SHA256 = "8f7844baa8b5d310b48682aff6964d76085975d33e1632de386bbbd5dc867ee2";
test("the copied lock code is pinned to studio-agentic's input-lock.ps1 by hash", () => {
  const src = read("input-lock.ps1");
  const begin = "# ---- copied from studio-agentic input-lock.ps1 ----\n", end = "# ---- end of the copy ----";
  assert.ok(src.includes(begin) && src.includes(end), "markers present");
  const copy = src.slice(src.indexOf(begin) + begin.length, src.indexOf(end));
  assert.equal(crypto.createHash("sha256").update(copy, "utf8").digest("hex"), COPY_SHA256,
    "the copy differs from the pinned studio-agentic version: re-copy it from studio-agentic and update COPY_SHA256");
  assert.match(copy, /\[string\]\$Suite = 'mendix-agentic'/);
});

// Comments out (a mention isn't a use, and doesn't count as taking the lock). DllImport declarations out too: declaring
// keybd_event sends nothing.
const code = (s) => s.replace(/<#[\s\S]*?#>/g, (m) => m.replace(/[^\n]/g, "")).replace(/(^|[ \t])#[^\n]*/gm, "$1")
  .replace(/\[DllImport[^\n]*/g, "");
// Anything that drives Studio Pro: UI Automation actions, keys, clicks, focus, launch, close.
const DRIVES = /GetCurrentPattern|\b(?:Invoke|Value|SelectionItem|ExpandCollapse|Toggle|Scroll)Pattern\b|\bSendWait\s*\(|\bkeybd_event\s*\(|\bmouse_event\s*\(|::Click\s*\(|\bSetForegroundWindow\s*\(|\bCloseMainWindow\s*\(|\bStart-AppInStudioPro\b|^\s*(?:Invoke-Menu|Press|Set-Text|Click-At|Click-El|Assert-Front)\b/m;
// PowerShell `function Name { ... }` bodies replaced by spaces (brace-matched), same length and line breaks.
function blankFunctions(t) {
  const re = /\bfunction\s+[\w:-]+[^{\n]*\{/gi;
  let out = t, m;
  while ((m = re.exec(t))) {
    let depth = 0, k = m.index + m[0].length - 1;
    for (; k < t.length; k++) { if (t[k] === "{") depth++; else if (t[k] === "}" && --depth === 0) break; }
    out = out.slice(0, m.index) + t.slice(m.index, k + 1).replace(/[^\n]/g, " ") + out.slice(k + 1);
    re.lastIndex = k + 1;
  }
  return out;
}
const LOADS_LIB = /^\. \(Join-Path \$(?:PSScriptRoot|here) '(?:ui|run-app-ui)\.ps1'\)\s*$/m;
const TAKES = /^Assert-UiInputLock\b/m;

test("ui.ps1 and run-app-ui.ps1 take the lock as they load, and both Assert-Fronts check it first", () => {
  for (const f of LIBS) {
    const src = code(read(f));
    const load = src.search(/^\. \(Join-Path \$PSScriptRoot 'input-lock\.ps1'\)\s*$/m);
    const take = src.search(TAKES);
    assert.ok(load >= 0 && take > load, `${f} loads input-lock.ps1 and then calls Assert-UiInputLock at the top level`);
    assert.ok(src.search(/^function Assert-Front\(\$p\) \{\n\s*Assert-UiInputLock\n/m) > take, `${f}: Assert-Front's first statement is Assert-UiInputLock`);
  }
});

test("every script that drives Studio Pro takes the lock before its first such call, and releases it in a finally", () => {
  const checked = [];
  for (const f of fs.readdirSync(SCRIPTS).filter((n) => n.endsWith(".ps1") && !LIBS.includes(n) && n !== "input-lock.ps1")) {
    const full = code(read(f));
    if (full.search(DRIVES) < 0 && full.search(LOADS_LIB) < 0) continue;
    // order is judged on the main body: helper functions defined above it may drive Studio Pro (they run when called,
    // after the lock), and a lock call inside a function doesn't count as taking it
    const src = blankFunctions(full);
    const drives = src.search(DRIVES), lib = src.search(LOADS_LIB), own = src.search(TAKES);
    checked.push(f);
    const taken = Math.min(...[lib, own].filter((x) => x >= 0));
    assert.ok(Number.isFinite(taken) && (drives < 0 || taken < drives), `${f} drives Studio Pro before taking the input lock`);
    const tryAt = src.search(/^try \{/m);
    assert.ok(tryAt > taken, `${f}: a try right after taking the lock`);
    assert.match(src, /\n\} finally \{ Exit-UiInputLock \}[^\n]*\n?$/, `${f} ends with } finally { Exit-UiInputLock }`);
  }
  // the scripts known to drive Studio Pro, so a rename can't quietly empty the check
  for (const f of ["convert-ui.ps1", "private-value.ps1", "sp-commit.ps1", "sp-merge.ps1", "run-app.ps1", "open-app.ps1", "close-app.ps1"]) {
    assert.ok(checked.includes(f), `${f} was checked`);
  }
});

test("the rule's own check: it catches a UI Automation call before the lock, and ignores comments and declarations", () => {
  const bad = code(". (Join-Path $PSScriptRoot 'config.ps1')\n$b.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()\n. (Join-Path $PSScriptRoot 'ui.ps1')\n");
  assert.ok(bad.search(DRIVES) < bad.search(LOADS_LIB));
  const commented = code("# Assert-UiInputLock\n$p.CloseMainWindow()\n");
  assert.equal(commented.search(TAKES), -1, "a commented-out Assert-UiInputLock doesn't count");
  assert.ok(commented.search(DRIVES) >= 0);
  assert.equal(code("[DllImport(\"user32.dll\")] public static extern void keybd_event(byte k);").search(DRIVES), -1);
});

// The probe: another agent (a windowless child process standing in for studio-agentic's driver) holds the mutex, and
// Assert-UiInputLock refuses; once it is gone, the next call takes it and holds it for this process.
test("Assert-UiInputLock refuses while another process holds the mutex, then takes it once free", { skip: !win, timeout: 180000 }, () => {
  const r = ps(`
$ErrorActionPreference = 'Stop'
. '${psq(LOCK)}'
$script:InputLockName = 'Global\\agentic-input-test-' + [guid]::NewGuid().ToString('N')
$script:InputLockRecordPath = Join-Path ([IO.Path]::GetTempPath()) ('agentic-input-test-' + [guid]::NewGuid().ToString('N') + '.lock')
$ready = Join-Path ([IO.Path]::GetTempPath()) ('agentic-input-ready-' + [guid]::NewGuid().ToString('N'))
$child = "\`$m = New-Object System.Threading.Mutex(\`$false, '$script:InputLockName'); \`$g = \`$m.WaitOne(0); [IO.File]::WriteAllText('$ready', [string]\`$g); Start-Sleep -Seconds 60"
$psi = New-Object System.Diagnostics.ProcessStartInfo 'powershell.exe'
$psi.Arguments = '-NoProfile -NonInteractive -EncodedCommand ' + [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($child))
$psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
$h = [System.Diagnostics.Process]::Start($psi)
$until = (Get-Date).AddSeconds(90)
while (-not (Test-Path $ready) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 50 }
$res = [ordered]@{ holderHeld = (Test-Path $ready) -and ((Get-Content $ready -Raw).Trim() -eq 'True') }
$res.whileHeld = try { Assert-UiInputLock; 'allowed' } catch { $_.Exception.Message }
$res.heldAfterRefusal = [bool]($global:AgenticUiInputLock -and $global:AgenticUiInputLock.Held)
$h.Kill(); $null = $h.WaitForExit(30000)
$res.afterFree = try { Assert-UiInputLock; 'allowed' } catch { $_.Exception.Message }
$res.suite = (Get-InputLockRecord $script:InputLockRecordPath).suite
$res.again = try { Assert-UiInputLock; 'allowed' } catch { $_.Exception.Message }
$res.otherThread = & { $ps = [powershell]::Create(); try { @($ps.AddScript('param($f, $l) . $f; (Test-InputLock $l).held').AddArgument('${psq(LOCK)}').AddArgument($global:AgenticUiInputLock).Invoke())[-1] } finally { $ps.Dispose() } }
Exit-UiInputLock
$res.releasedByExit = -not $global:AgenticUiInputLock.Held
$res.recordGone = -not (Test-Path $script:InputLockRecordPath)
$res.exitTwice = try { Exit-UiInputLock; 'quiet' } catch { $_.Exception.Message }
Remove-Item $ready -ErrorAction SilentlyContinue
[pscustomobject]$res | ConvertTo-Json
`);
  assert.ok(r.json, r.err + r.out);
  assert.equal(r.json.holderHeld, true, "the stand-in holder took the mutex");
  assert.match(r.json.whileHeld, /^refused: another agent is using the mouse and keyboard on this machine.*input lock is held/);
  assert.equal(r.json.heldAfterRefusal, false);
  assert.equal(r.json.afterFree, "allowed");
  assert.equal(r.json.suite, "mendix-agentic");
  assert.equal(r.json.again, "allowed", "a second call in the same script reuses the lock");
  assert.equal(r.json.otherThread, false, "the lock is this thread's, not just any caller's");
  assert.equal(r.json.releasedByExit, true);
  assert.equal(r.json.recordGone, true);
  assert.equal(r.json.exitTwice, "quiet");
});

test("a failure that isn't another agent holding the lock is reported as itself", { skip: !win, timeout: 60000 }, () => {
  const r = ps(`
. '${psq(LOCK)}'
$script:InputLockName = ''
try { Assert-UiInputLock; 'allowed' } catch { $_.Exception.Message }
`);
  assert.match(r.out.trim(), /^refused: the input lock could not be taken; not acting\. no lock name$/);
  assert.doesNotMatch(r.out, /another agent/);
});

// A script that took the lock and ends normally, by exit N, or by an error releases it in its finally: the record is
// gone and the next taker doesn't see an abandoned mutex. Without the finally (the "control" case) it is abandoned.
test("an entry script's finally releases the lock however it ends, so the next Enter isn't Abandoned", { skip: !win, timeout: 180000 }, () => {
  const r = ps(`
. '${psq(LOCK)}'
$out = [ordered]@{}
foreach ($mode in 'normal', 'exit', 'throw', 'control') {
  $name = 'Global\\agentic-input-test-' + [guid]::NewGuid().ToString('N')
  $rec = Join-Path ([IO.Path]::GetTempPath()) ('agentic-input-test-' + [guid]::NewGuid().ToString('N') + '.lock')
  $body = switch ($mode) { 'normal' { "'done'" } 'exit' { 'exit 3' } 'throw' { "throw 'boom'" } 'control' { "'done'" } }
  $src = @"
\`$ErrorActionPreference = 'Stop'
. '${psq(LOCK)}'
\`$script:InputLockName = '$name'; \`$script:InputLockRecordPath = '$rec'
Assert-UiInputLock
"@ + $(if ($mode -eq 'control') { "\`n$body\`n" } else { "\`ntry {\`n$body\`n} finally { Exit-UiInputLock }\`n" })
  $watch = New-Object System.Threading.Mutex($false, $name)   # keeps the mutex alive, so an abandon would show
  $psi = New-Object System.Diagnostics.ProcessStartInfo 'powershell.exe'
  $psi.Arguments = '-NoProfile -NonInteractive -EncodedCommand ' + [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($src))
  $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardError = $true; $psi.RedirectStandardOutput = $true
  $p = [System.Diagnostics.Process]::Start($psi); $null = $p.StandardOutput.ReadToEnd(); $null = $p.StandardError.ReadToEnd(); $null = $p.WaitForExit(60000)
  $l = Enter-InputLock -Name $name -RecordPath $null
  $out[$mode] = "exit=$($p.ExitCode) abandoned=$($l.Abandoned) record=$(Test-Path $rec)"
  Exit-InputLock $l; $watch.Dispose(); Remove-Item $rec -ErrorAction SilentlyContinue
}
[pscustomobject]$out | ConvertTo-Json
`);
  assert.ok(r.json, r.err + r.out);
  assert.equal(r.json.normal, "exit=0 abandoned=False record=False");
  assert.equal(r.json.exit, "exit=3 abandoned=False record=False");
  assert.equal(r.json.throw, "exit=1 abandoned=False record=False");
  assert.equal(r.json.control, "exit=0 abandoned=True record=True", "without the finally the mutex is abandoned (the false alarm)");
});

test("the order check judges the main body: a helper defined above it may drive Studio Pro, a lock inside one doesn't count", () => {
  const ok = blankFunctions(code("function Go($p) { Invoke-Menu $p 'Run' 'Stop' }\n. (Join-Path $PSScriptRoot 'ui.ps1')\ntry {\nGo $p\n} finally { Exit-UiInputLock }\n"));
  assert.ok(ok.search(DRIVES) < 0 && ok.search(LOADS_LIB) > 0, "the helper's Invoke-Menu isn't the first drive");
  const bad = blankFunctions(code("function Take { Assert-UiInputLock }\n$p.CloseMainWindow()\n"));
  assert.equal(bad.search(TAKES), -1, "Assert-UiInputLock inside a function isn't taking the lock");
  assert.ok(bad.search(DRIVES) >= 0);
});

// revive.mjs's close step (CloseMainWindow, then taskkill /T /F) holds the lock. The target here is a windowless
// node process this test starts, never a Studio Pro.
const REVIVE = path.join(ROOT, "skills", "open-studio-pro", "scripts", "revive.mjs");
const loadRevive = () => import(pathToFileURL(REVIVE).href);
const dummy = () => spawn(process.execPath, ["-e", "setTimeout(() => {}, 120000)"], { windowsHide: true, stdio: "ignore" });
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test("revive's close step takes the lock before it closes or kills anything and releases it after", async () => {
  const { closeScript } = await loadRevive();
  const s = closeScript(4242);
  const take = s.indexOf("Assert-UiInputLock"), close = s.indexOf("CloseMainWindow"), kill = s.indexOf("taskkill");
  assert.ok(take > 0 && take < close && close < kill, "lock, then close, then force-stop");
  assert.match(s, /\} finally \{ Exit-UiInputLock \}$/);
  assert.match(s, /\. '[^']*autonomous\\scripts\\input-lock\.ps1'/);
});

test("revive's close step: input lock held by another agent -> nothing is closed", { skip: !win, timeout: 120000 }, async () => {
  const { closeStudioPro } = await loadRevive();
  const name = `Global\\agentic-input-test-${crypto.randomUUID().replace(/-/g, "")}`;
  const ready = path.join(os.tmpdir(), `agentic-input-ready-${crypto.randomUUID()}`);
  const holder = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    `$m = New-Object System.Threading.Mutex($false, '${name}'); $g = $m.WaitOne(0); [IO.File]::WriteAllText('${ready}', [string]$g); Start-Sleep -Seconds 60`], { windowsHide: true, stdio: "ignore" });
  const target = dummy();
  try {
    for (let i = 0; i < 600 && !fs.existsSync(ready); i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(fs.readFileSync(ready, "utf8").trim(), "True", "the stand-in agent holds the lock");
    const said = [];
    const ok = await closeStudioPro(target.pid, (m) => said.push(m), { lockName: name, waitSeconds: 2 });
    assert.equal(ok, false);
    assert.match(said.join("\n"), /not closing studiopro pid \d+: input lock held by another agent/);
    assert.equal(isAlive(target.pid), true, "the target was left alone");
  } finally { holder.kill(); target.kill(); fs.rmSync(ready, { force: true }); }
});

test("revive's close step: lock free -> it closes (here force-stops) the target and releases the lock", { skip: !win, timeout: 120000 }, async () => {
  const { closeStudioPro } = await loadRevive();
  const name = `Global\\agentic-input-test-${crypto.randomUUID().replace(/-/g, "")}`;
  const target = dummy();
  try {
    const said = [];
    const ok = await closeStudioPro(target.pid, (m) => said.push(m), { lockName: name, waitSeconds: 2 });
    assert.equal(ok, true, said.join("\n"));
    assert.match(said.join("\n"), /force-stopped: studiopro pid \d+/);
    const r = ps(`$m = New-Object System.Threading.Mutex($false, '${name}'); try { $g = $m.WaitOne(0); if ($g) { $m.ReleaseMutex() }; "free=$g" } catch [System.Threading.AbandonedMutexException] { 'abandoned' }`);
    assert.equal(r.out.trim(), "free=True", "released, not left held or abandoned");
  } finally { target.kill(); }
});
