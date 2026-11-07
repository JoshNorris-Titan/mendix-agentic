// SPB-250: the Studio Pro UI scripts take the machine-wide input lock (the named mutex Global\agentic-input, shared
// with studio-agentic SAG-041) before any foreground switch, key or click, and refuse while another agent holds it.
// Nothing here opens Studio Pro, loads ui.ps1 or sends input: the behaviour is probed on input-lock.ps1 alone with a
// test mutex name (Global\agentic-input-test-<guid>), and Assert-Front's wiring is checked by reading the scripts.
// Windows only (PowerShell 5.1).
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(ROOT, "skills", "autonomous", "scripts");
const LOCK = path.join(SCRIPTS, "input-lock.ps1");
const win = process.platform === "win32";
const read = (f) => fs.readFileSync(path.join(SCRIPTS, f), "utf8");

function ps(script, timeout = 120000) {
  const enc = Buffer.from(script, "utf16le").toString("base64");
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", enc],
    { encoding: "utf8", timeout, windowsHide: true });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { json = null; }
  return { code: r.status, json, out: r.stdout, err: r.stderr };
}

test("input-lock.ps1 is the shared mutex and defines functions only", () => {
  const src = fs.readFileSync(LOCK, "utf8");
  assert.match(src, /\$script:InputLockName\s*=\s*'Global\\agentic-input'/);
  for (const fn of ["Enter-InputLock", "Exit-InputLock", "Test-InputLock", "Assert-InputLock", "Get-InputLockRecord", "Assert-UiInputLock"]) {
    assert.match(src, new RegExp(`^function ${fn}\\b`, "m"), fn);
  }
  const top = src.split(/\r?\n/).filter((l) => /^\S/.test(l) && !/^#/.test(l) && !/^function /.test(l) && !/^}/.test(l));
  assert.deepEqual(top.map((l) => l.replace(/\s*=.*/, "")), ["$script:InputLockName", "$script:InputLockRecordPath"]);
});

test("both Assert-Fronts take the input lock before anything else, and every click or key goes through one", () => {
  for (const f of ["ui.ps1", "run-app-ui.ps1"]) {
    const src = read(f);
    const load = src.search(/^\. \(Join-Path \$PSScriptRoot 'input-lock\.ps1'\)\s*$/m);
    const fn = src.search(/^function Assert-Front\(\$p\) \{\r?\n\s*Assert-UiInputLock\r?\n/m);
    assert.ok(load >= 0, `${f} loads input-lock.ps1`);
    assert.ok(fn > load, `${f}: Assert-Front's first statement is Assert-UiInputLock, after the lock is loaded`);
  }
  // Scripts that press keys or click do it only after loading one of the two (each click helper calls Assert-Front).
  const input = /\bSendWait\s*\(|\bkeybd_event\s*\(|\bmouse_event\s*\(|::Click\s*\(/;
  for (const f of fs.readdirSync(SCRIPTS).filter((n) => n.endsWith(".ps1"))) {
    const src = read(f);
    if (!input.test(src.replace(/\[DllImport[^\n]*/g, ""))) continue;
    assert.ok(["ui.ps1", "run-app-ui.ps1"].includes(f) || /\. \(Join-Path \$(?:PSScriptRoot|here) '(?:ui|run-app-ui)\.ps1'\)/.test(src),
      `${f} sends input without loading ui.ps1 or run-app-ui.ps1`);
  }
});

// The probe: another agent (here a windowless child process standing in for studio-agentic's driver) holds the mutex,
// and Assert-UiInputLock refuses; once it is gone, the next call takes it and holds it for this process.
test("Assert-UiInputLock refuses while another process holds the mutex, then takes it once free", { skip: !win, timeout: 180000 }, () => {
  const lockPath = LOCK.replace(/'/g, "''");
  const r = ps(`
$ErrorActionPreference = 'Stop'
. '${lockPath}'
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
$res.otherThread = & { $ps = [powershell]::Create(); try { @($ps.AddScript('param($f, $l) . $f; (Test-InputLock $l).held').AddArgument('${lockPath}').AddArgument($global:AgenticUiInputLock).Invoke())[-1] } finally { $ps.Dispose() } }
Exit-InputLock $global:AgenticUiInputLock
$res.recordGone = -not (Test-Path $script:InputLockRecordPath)
Remove-Item $ready -ErrorAction SilentlyContinue
[pscustomobject]$res | ConvertTo-Json
`);
  assert.ok(r.json, r.err + r.out);
  assert.equal(r.json.holderHeld, true, "the stand-in holder took the mutex");
  assert.match(r.json.whileHeld, /^refused: another agent is using the mouse and keyboard on this machine.*input lock is held/);
  assert.equal(r.json.heldAfterRefusal, false);
  assert.equal(r.json.afterFree, "allowed");
  assert.equal(r.json.suite, "mendix-agentic");
  assert.equal(r.json.again, "allowed", "a second Assert-Front in the same script reuses the lock");
  assert.equal(r.json.otherThread, false, "the lock is this thread's, not just any caller's");
  assert.equal(r.json.recordGone, true);
});
