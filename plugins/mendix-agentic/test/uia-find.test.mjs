// SPB-095: the Studio Pro UI scripts' UI Automation queries are retried when Studio Pro doesn't answer in time, and
// end in a plain TimeoutException that names what was looked for. On 11.17, run-app.ps1 and ui.ps1 sometimes failed with
// a bare "Operation timed out (0x80131505)" from a FindAll over the main window's whole tree.
// Nothing here opens Studio Pro: Find-Uia is run on stand-in elements whose FindAll throws what UI Automation throws
// (a COMException with HRESULT 0x80131505, as seen on 11.17 with its process suspended), and the scripts are read for
// queries that bypass it. The proof on a real 11.17 is in planning/reviews/SPB-095-evidence/.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(ROOT, "skills", "autonomous", "scripts");
const read = (f) => fs.readFileSync(path.join(SCRIPTS, f), "utf8").replace(/\r\n/g, "\n");
const win = process.platform === "win32";

// the helpers, from "$UiaTries" to the end of Find-TopMenu
function helpers(f) {
  const s = read(f);
  const start = s.indexOf("$UiaTries = ");
  const fn = s.indexOf("function Find-TopMenu");
  assert.ok(start > 0 && fn > start, `${f} defines $UiaTries and Find-TopMenu`);
  return s.slice(start, s.indexOf("\n}\n", fn) + 3);
}

function ps(script) {
  const enc = Buffer.from(script, "utf16le").toString("base64");
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", enc],
    { encoding: "utf8", timeout: 120000, windowsHide: true });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { json = null; }
  return { code: r.status, json, out: r.stdout, err: r.stderr };
}

test("ui.ps1 and run-app-ui.ps1 carry the same Find-Uia helpers", () => {
  assert.equal(helpers("ui.ps1"), helpers("run-app-ui.ps1"));
});

test("run-app.ps1, run-app-ui.ps1 and ui.ps1 make no UI Automation query outside Find-Uia", () => {
  for (const f of ["ui.ps1", "run-app-ui.ps1", "run-app.ps1"]) {
    const lines = read(f).split("\n");
    const raw = lines.map((l, i) => [i + 1, l]).filter(([, l]) => /\.Find(All|First)\(/.test(l) && !/^\s*#/.test(l))
      .filter(([, l]) => !l.includes("$found = @($el.FindAll($scope, $cond))"));
    assert.deepEqual(raw, [], `${f} has a FindAll/FindFirst that isn't Find-Uia's own`);
  }
});

test("the Run menu is looked for in the main window's menus before the whole tree", () => {
  const h = helpers("ui.ps1");
  assert.match(h, /Find-Uia \$main \$Kids \(Cond \$AE::ControlTypeProperty \$CT::Menu\)/);
  assert.match(h, /Find-Uia \$bar \$Kids \$isMenu/);
  assert.match(read("run-app.ps1"), /Find-TopMenu \$main 'Run'/);
  assert.match(read("run-app-ui.ps1"), /\$m = Find-TopMenu \$main \$menu/);
  assert.match(read("ui.ps1"), /\$m = Find-TopMenu \$main \$menu/);
});

test("run-app.ps1 skips a dialog check Studio Pro doesn't answer instead of failing, and says so at the end", () => {
  const s = read("run-app.ps1");
  assert.match(s, /\$w = try \{ & \$others \} catch \{ if \(-not \(Test-UiaTimeout \$_\)\) \{ throw \}; \$uiaMissed\+\+; \$null \}/);
  assert.match(s, /didn't answer UI Automation for \$uiaMissed of the checks/);
  // the Run menu and Run > Stop lookups end in FAILED: with Find-Uia's message, not a bare exception
  assert.equal((s.match(/catch \{ if \(Test-UiaTimeout \$_\) \{ Fail \$_\.Exception\.Message \}; throw \}/g) || []).length, 2);
});

// Find-Uia on stand-ins. $calls counts FindAll calls; $plan says what each call does: 't' throws the 11.17 timeout,
// 'x' throws something else, 'ok' returns two items ('a', 'b').
const harness = (body) => `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [Windows.Automation.AutomationElement]; $Desc = [Windows.Automation.TreeScope]::Descendants
$Kids = [Windows.Automation.TreeScope]::Children; $Any = [Windows.Automation.Condition]::TrueCondition
$CT = [Windows.Automation.ControlType]
function Cond($prop, $val) { New-Object Windows.Automation.PropertyCondition($prop, $val) }
function Both($a, $b) { New-Object Windows.Automation.AndCondition($a, $b) }
${helpers("ui.ps1")}
$UiaRetryMs = 10
$script:calls = 0
function New-Fake([string[]]$plan) {
  $o = [pscustomobject]@{ Plan = $plan }
  $o | Add-Member ScriptMethod FindAll {
    param($scope, $cond)
    $step = $this.Plan[[Math]::Min($script:calls, $this.Plan.Count - 1)]; $script:calls++
    if ($step -eq 't') { throw (New-Object Runtime.InteropServices.COMException('Operation timed out. (Exception from HRESULT: 0x80131505)', -2146233083)) }
    if ($step -eq 'x') { throw (New-Object InvalidOperationException('not a timeout')) }
    @('a', 'b')
  }
  $o
}
$out = [ordered]@{}
try { ${body} } catch { $out.threw = $_.Exception.GetType().FullName; $out.message = $_.Exception.Message; $out.isTimeout = Test-UiaTimeout $_ }
$out.calls = $script:calls
$out | ConvertTo-Json -Compress
`;

test("Find-Uia retries a query that timed out and returns what the next try finds", { skip: !win }, () => {
  const r = ps(harness("$out.found = @(Find-Uia (New-Fake 't','ok') $Desc $Any 'the Run menu')"));
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.json, { found: ["a", "b"], calls: 2 });
});

test("Find-Uia gives up after $UiaTries tries with a TimeoutException that names what it looked for", { skip: !win }, () => {
  const r = ps(harness("$out.found = Find-Uia (New-Fake 't') $Desc $Any 'the Run menu'"));
  assert.equal(r.code, 0, r.err);
  assert.equal(r.json.calls, 2);
  assert.equal(r.json.threw, "System.TimeoutException");
  assert.equal(r.json.isTimeout, true, "callers can tell it from a missing element with Test-UiaTimeout");
  assert.match(r.json.message, /didn't answer UI Automation while looking for the Run menu \(2 tries, 0x80131505 each time\)/);
  assert.match(r.json.message, /close any dialog, wait, and run this again/);
});

test("Find-Uia throws any other error at once, without retrying", { skip: !win }, () => {
  const r = ps(harness("$out.found = Find-Uia (New-Fake 'x','ok') $Desc $Any 'the Run menu'"));
  assert.equal(r.code, 0, r.err);
  assert.equal(r.json.calls, 1);
  assert.equal(r.json.threw, "System.Management.Automation.MethodInvocationException");
  assert.match(r.json.message, /not a timeout/);
  assert.equal(r.json.isTimeout, false);
});

test("Find-Uia filters inside the retried try, honours -First, and returns nothing when nothing matches", { skip: !win }, () => {
  const r = ps(harness(`
    $out.first = Find-Uia (New-Fake 'ok') $Desc $Any 'x' -First
    $out.filtered = @(Find-Uia (New-Fake 'ok') $Desc $Any 'x' { $_ -eq 'b' })
    $out.none = @(Find-Uia (New-Fake 'ok') $Desc $Any 'x' { $_ -eq 'zzz' }).Count
    # a timeout while reading the results (the filter asks Studio Pro too) is retried like one in FindAll
    $script:flt = 0
    $out.fromFilter = @(Find-Uia (New-Fake 'ok') $Desc $Any 'x' { $script:flt++; if ($script:flt -eq 1) { throw (New-Object TimeoutException('slow')) }; $true })`));
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.json, { first: "a", filtered: ["b"], none: 0, fromFilter: ["a", "b"], calls: 5 });
});

test("Test-UiaTimeout knows the 11.17 timeout however PowerShell wraps it", { skip: !win }, () => {
  const r = ps(harness(`
    $out.com = Test-UiaTimeout (New-Object Runtime.InteropServices.COMException('t', -2146233083))
    $out.plain = Test-UiaTimeout (New-Object TimeoutException('t'))
    $out.wrapped = try { (New-Fake 't').FindAll($Desc, $Any) } catch { Test-UiaTimeout $_ }
    $out.other = Test-UiaTimeout (New-Object InvalidOperationException('no'))`));
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.json, { com: true, plain: true, wrapped: true, other: false, calls: 1 });
});
