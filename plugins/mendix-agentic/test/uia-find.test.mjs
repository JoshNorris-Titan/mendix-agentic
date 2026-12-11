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

test("run-app.ps1's wait loop: one try per dialog check, a timed-out one skipped, at most one timeout a round", () => {
  const s = read("run-app.ps1");
  assert.match(s, /\$w = try \{ & \$others 1 \} catch \{ if \(-not \(Test-UiaTimeout \$_\)\) \{ throw \}; \$uiaMissed\+\+; \$missedNow = \$true; \$null \}/);
  assert.match(s, /didn't answer UI Automation for \$uiaMissed of the checks/);
  // stop: no Run-menu look in a round whose dialog check timed out or that is past the deadline, and then one try
  assert.match(s, /elseif \(-not \$missedNow -and \(\(Get-Date\) - \$t0\)\.TotalSeconds -lt \$TimeoutSec -and -not \(& \$listening\) -and -not \(Test-StopEnabled 1\)\)/);
  assert.match(s, /# Time: the wait ends within -TimeoutSec plus about one UI Automation timeout/);
  // the Run menu, Run > Stop and its IsEnabled end in FAILED: with the plain message, not a bare exception
  assert.equal((s.match(/Fail \$_\.Exception\.Message/g) || []).length, 3);
  // and after a timeout the menu isn't collapsed (another 75 s and a bare COMException after FAILED:)
  assert.match(s, /\} finally \{ if \(-not \$timedOut\) \{ Close-Menu \$pat \} \}/);
});

test("filters read properties with Read-Uia, and every Collapse goes through Close-Menu", () => {
  for (const f of ["ui.ps1", "run-app-ui.ps1", "run-app.ps1"]) {
    const lines = read(f).split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => !/^\s*#/.test(l));
    // PowerShell 5.1 turns a .NET getter's exception into $null: $_.Current.X in a filter hides a timeout
    const getterInFilter = lines.filter(([, l]) => /Find-Uia[^|\n]*\{[^}]*\.Current\./.test(l) || /Where-Object \{[^}]*\.Current\./.test(l));
    assert.deepEqual(getterInFilter, [], `${f} reads .Current in a filter`);
    const rawCollapse = lines.filter(([, l]) => /\.Collapse\(\)/.test(l) && !l.includes("try { $pat.Collapse() } catch { }"));
    assert.deepEqual(rawCollapse, [], `${f} collapses a menu outside Close-Menu`);
  }
  const isDialog = read("run-app.ps1").match(/\$isDialog = \{[\s\S]*?\}\n/)[0];
  assert.doesNotMatch(isDialog, /\.Current\./);
  assert.match(isDialog, /Read-Uia \$_ Name/);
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
# a stand-in for an AutomationElement in C#, so its property getter throws the way a real one does (PowerShell 5.1
# turns that into $null) while GetCurrentPropertyValue, a method, throws. Stuck: every read times out; StuckReads: that
# many GetCurrentPropertyValue reads time out, then it answers. FindAll returns Kids (or times out, after DelayMs).
Add-Type @'
using System; using System.Threading; using System.Runtime.InteropServices;
public class FakeCur { public FakeEl Owner; public string Name { get { if (Owner.Stuck) throw FakeEl.T(); return Owner.N; } } }
public class FakeEl {
  public static int Calls, Collapses, Reads;
  public static COMException T() { return new COMException("Operation timed out. (Exception from HRESULT: 0x80131505)", unchecked((int)0x80131505)); }
  public string N; public bool Stuck; public int StuckReads; public int DelayMs; public bool FindTimesOut;
  public FakeEl[] Kids = new FakeEl[0];
  public FakeEl(string n) { N = n; }
  public FakeCur Current { get { return new FakeCur { Owner = this }; } }
  public object GetCurrentPropertyValue(object p) { Reads++; if (Stuck) throw T(); if (StuckReads > 0) { StuckReads--; throw T(); } return N; }
  public FakeEl[] FindAll(object s, object c) { Calls++; if (DelayMs > 0) Thread.Sleep(DelayMs); if (FindTimesOut) throw T(); return Kids; }
  public void Collapse() { Collapses++; throw T(); }
}
'@
# an element whose window closed after it was found (GetCurrentPropertyValue throws ElementNotAvailableException), and
# one that doesn't support a property (returns UI Automation's NotSupported marker)
Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase @'
using System.Windows.Automation;
public class FakeOdd {
  public string Mode; public string N; public FakeOdd(string mode, string n) { Mode = mode; N = n; }
  public object GetCurrentPropertyValue(object p) {
    if (Mode == "gone") throw new ElementNotAvailableException();
    if (Mode == "unsupported") return AutomationElement.NotSupported;
    return N; }
}
'@
function New-Tree([string[]]$names) { $p = New-Object FakeEl 'parent'; $p.Kids = @($names | ForEach-Object { New-Object FakeEl $_ }); $p }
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
    $out.sorted = @(Find-Uia (New-Fake 'ok') $Desc $Any 'x' -sort { if ($_ -eq 'b') { 0 } else { 1 } })`));
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.json, { first: "a", filtered: ["b"], none: 0, sorted: ["b", "a"], calls: 4 });
});

test("a property read that times out in a filter is retried through Read-Uia; a .Current read is silently dropped", { skip: !win }, () => {
  const r = ps(harness(`
    $t = New-Tree 'a','b'; $t.Kids[1].StuckReads = 1
    $out.viaRead = @(Find-Uia $t $Desc $Any 'x' { (Read-Uia $_ Name) -eq 'b' } | ForEach-Object { $_.N })
    $out.findAllCalls = [FakeEl]::Calls
    # what the scripts did before: the getter's timeout becomes $null, no retry, and the element is quietly left out
    $t2 = New-Tree 'c'; $t2.Kids[0].Stuck = $true
    $out.viaGetter = @(Find-Uia $t2 $Desc $Any 'x' { $_.Current.Name -eq 'c' }).Count`));
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.json, { viaRead: ["b"], findAllCalls: 2, viaGetter: 0, calls: 0 });
});

test("a filter read that never answers ends in Find-Uia's named TimeoutException; Read-Uia alone names its read", { skip: !win }, () => {
  const r = ps(harness(`
    $t = New-Tree 'a'; $t.Kids[0].Stuck = $true
    try { Find-Uia $t $Desc $Any 'the Run menu' { (Read-Uia $_ Name) -eq 'a' } } catch { $out.find = $_.Exception.Message; $out.findType = $_.Exception.GetType().FullName }
    $out.findAllCalls = [FakeEl]::Calls
    try { Read-Uia $t.Kids[0] IsEnabled 'whether Run > Stop is enabled' } catch { $out.read = $_.Exception.Message; $out.readTimeout = Test-UiaTimeout $_ }`));
  assert.equal(r.code, 0, r.err);
  assert.equal(r.json.findType, "System.TimeoutException");
  assert.match(r.json.find, /looking for the Run menu \(2 tries, 0x80131505 each time\)/);
  assert.equal(r.json.findAllCalls, 2);
  assert.match(r.json.read, /^Studio Pro didn't answer UI Automation while reading whether Run > Stop is enabled \(0x80131505\)\.$/);
  assert.equal(r.json.readTimeout, true);
});

test("Read-Uia gives $null for an element that went away and for an unsupported property, so a filter drops it", { skip: !win }, () => {
  const r = ps(harness(`
    $out.gone = $null -eq (Read-Uia (New-Object FakeOdd 'gone', 'x') Name)
    $out.unsupported = $null -eq (Read-Uia (New-Object FakeOdd 'unsupported', 'x') AutomationId)
    $out.plain = Read-Uia (New-Object FakeOdd 'ok', 'Information') Name
    $out.goneIsTimeout = Test-UiaTimeout (New-Object Windows.Automation.ElementNotAvailableException)
    # run-app's dialog check shape, one try: the closed window is dropped, the open one kept, nothing thrown
    $p = [pscustomobject]@{ Kids = @((New-Object FakeOdd 'gone', 'Run Project'), (New-Object FakeOdd 'ok', 'Information')) }
    $p | Add-Member ScriptMethod FindAll { param($s, $c) $this.Kids }
    $out.kept = @(Find-Uia $p $Kids $Any 'the dialogs' { ($dlgName = Read-Uia $_ Name) -and $dlgName -ne 'x' } -tries 1 | ForEach-Object { $_.N })`));
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.json, { gone: true, unsupported: true, plain: "Information", goneIsTimeout: false, kept: ["Information"], calls: 0 });
});

test("Invoke-Uia (Press, Invoke-El, the menus) names a press Studio Pro doesn't answer; other errors pass through", { skip: !win }, () => {
  const r = ps(harness(`
    function New-Button([string]$err) {
      $pat = [pscustomobject]@{ Err = $err }
      $pat | Add-Member ScriptMethod Invoke { if ($this.Err -eq 't') { throw (New-Object Runtime.InteropServices.COMException('Operation timed out.', -2146233083)) }; if ($this.Err -eq 'x') { throw (New-Object InvalidOperationException('not a timeout')) } }
      $b = [pscustomobject]@{ Pat = $pat }; $b | Add-Member ScriptMethod GetCurrentPattern { param($p) $this.Pat }; $b }
    Invoke-Uia (New-Button '') 'OK'; $out.pressed = $true
    try { Invoke-Uia (New-Button 't') 'Run > Run Locally' } catch { $out.timeout = $_.Exception.Message; $out.type = $_.Exception.GetType().FullName }
    try { Invoke-Uia (New-Button 'x') 'OK' } catch { $out.other = $_.Exception.Message }`));
  assert.equal(r.code, 0, r.err);
  assert.equal(r.json.pressed, true);
  assert.equal(r.json.type, "System.TimeoutException");
  assert.equal(r.json.timeout, "Studio Pro didn't answer UI Automation while pressing Run > Run Locally (0x80131505).");
  assert.match(r.json.other, /not a timeout/);
  const ui = read("ui.ps1"), rui = read("run-app-ui.ps1");
  assert.match(ui, /function Press\(\$el, \[string\]\$what = 'a button'\) \{ if \(-not \$el\) \{ throw 'nothing to press' \}; Invoke-Uia \$el \$what \}/);
  assert.match(ui, /\n  Invoke-Uia \$i "\$menu > \$itemLike"/);
  assert.match(rui, /function Invoke-El\(\$e, \[string\]\$what = 'an element'\) \{ Invoke-Uia \$e \$what \}/);
  assert.match(rui, /\n  Invoke-El \$i "\$menu > \$itemLike"/);
  for (const s of [ui, rui]) {
    const raw = s.split("\n").filter((l) => /InvokePattern\]::Pattern\)\.Invoke\(\)/.test(l));
    assert.equal(raw.length, 1, "only Invoke-Uia calls Invoke() itself");
  }
});

test("run-app.ps1 -Action stop: a closed port with Stop unconfirmed says so, not 'still running'", () => {
  const s = read("run-app.ps1");
  assert.match(s, /if \(& \$listening\) \{ Fail "the app was still running after \$TimeoutSec s \(listening: True\)\.\$missed" \}/);
  assert.match(s, /if \(\$uiaMissed\) \{ Fail "this app's port closed, but Studio Pro never answered UI Automation to confirm Run > Stop is greyed out within \$TimeoutSec s\.\$missed" \}/);
  assert.match(s, /Fail "this app's port closed, but Run > Stop was still enabled after \$TimeoutSec s"/);
});

test("Close-Menu never throws, and after a timeout doesn't try (so the first error is the one seen)", { skip: !win }, () => {
  const r = ps(harness(`
    $m = New-Object FakeEl 'Run'
    Close-Menu $m; $out.plain = [FakeEl]::Collapses
    Close-Menu $m (New-Object InvalidOperationException('x')); $out.afterOther = [FakeEl]::Collapses
    try { throw (New-Object TimeoutException('t')) } catch { Close-Menu $m $_ }; $out.afterTimeout = [FakeEl]::Collapses
    # the Invoke-Menu / Open-Menu shape: the lookup times out, the menu is closed, the caller sees Find-Uia's message
    $m.FindTimesOut = $true
    try { try { Find-Uia $m $Desc $Any 'Run > Stop' -First } catch { Close-Menu $m $_; throw } } catch { $out.seen = $_.Exception.Message }`));
  assert.equal(r.code, 0, r.err);
  assert.equal(r.json.plain, 1);
  assert.equal(r.json.afterOther, 2);
  assert.equal(r.json.afterTimeout, 2);
  assert.match(r.json.seen, /^Studio Pro didn't answer UI Automation while looking for Run > Stop \(2 tries/);
});

test("Find-Uia's wait is the tries times one timeout plus the pauses (measured with a 300 ms stand-in timeout)", { skip: !win }, () => {
  const r = ps(harness(`
    $UiaRetryMs = 1000
    $t = New-Object FakeEl 'main'; $t.FindTimesOut = $true; $t.DelayMs = 300
    $sw = [Diagnostics.Stopwatch]::StartNew(); try { Find-Uia $t $Desc $Any 'x' } catch { }; $out.twoTriesMs = $sw.ElapsedMilliseconds
    $sw.Restart(); try { Find-Uia $t $Desc $Any 'x' -tries 1 } catch { $out.oneTry = $_.Exception.Message }; $out.oneTryMs = $sw.ElapsedMilliseconds
    $out.findAllCalls = [FakeEl]::Calls`));
  assert.equal(r.code, 0, r.err);
  // 2 x 300 ms + 1000 ms pause = 1600 ms; with the 75 s 11.17 timeout that is 2 x 75 + 1 = 151 s (worked out, not measured)
  assert.ok(r.json.twoTriesMs >= 1550 && r.json.twoTriesMs < 2600, `two tries took ${r.json.twoTriesMs} ms`);
  assert.ok(r.json.oneTryMs >= 280 && r.json.oneTryMs < 1000, `one try took ${r.json.oneTryMs} ms`);
  assert.match(r.json.oneTry, /\(1 try\)/);
  assert.equal(r.json.findAllCalls, 3);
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
