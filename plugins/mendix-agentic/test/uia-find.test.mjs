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
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(ROOT, "skills", "autonomous", "scripts");
const read = (f) => fs.readFileSync(path.join(SCRIPTS, f), "utf8").replace(/\r\n/g, "\n");
const win = process.platform === "win32";

// the helpers, from "$UiaTries" to the end of Find-TopMenu (one copy, in uia.ps1, SPB-118)
function helpers(f = "uia.ps1") {
  const s = read(f);
  const start = s.indexOf("$UiaTries = ");
  const fn = s.indexOf("function Find-TopMenu");
  assert.ok(start > 0 && fn > start, `${f} defines $UiaTries and Find-TopMenu`);
  return s.slice(start, s.indexOf("\n}\n", fn) + 3);
}
// one function of a script, "function <name>" to its closing brace at the start of a line
function fn(f, name) {
  const s = read(f);
  const at = s.indexOf(`function ${name}(`);
  assert.ok(at >= 0, `${f} defines ${name}`);
  return s.slice(at, s.indexOf("\n}\n", at) + 3);
}
// every script in the plugin, test/ and node_modules/ aside
function pluginScripts(root = ROOT, dir = root, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || (dir === root && e.name === "test")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) pluginScripts(root, p, out);
    else if (/\.(ps1|psm1|mjs|js|cjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

function ps(script) {
  const enc = Buffer.from(script, "utf16le").toString("base64");
  // a long script goes in a file (a command line holds about 32,000 characters)
  let file = null;
  if (enc.length > 30000) {
    file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "uia-find-")), "t.ps1");
    fs.writeFileSync(file, "\uFEFF" + script, "utf8");
  }
  const args = file ? ["-File", file] : ["-EncodedCommand", enc];
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", ...args],
    { encoding: "utf8", timeout: 120000, windowsHide: true });
  if (file) fs.rmSync(path.dirname(file), { recursive: true, force: true });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { json = null; }
  return { code: r.status, json, out: r.stdout, err: r.stderr || String(r.error || "") };
}

test("ui.ps1 and run-app-ui.ps1 load the one copy of the helpers (uia.ps1) and define none of their own", () => {
  const names = ["Test-UiaTimeout", "Test-UiaGone", "Read-Uia", "Invoke-Uia", "Find-Uia", "Close-Menu", "Find-TopMenu", "Get-ForegroundPid", "Cond", "Both"];
  for (const f of ["ui.ps1", "run-app-ui.ps1"]) {
    const s = read(f);
    assert.match(s, /^\. \(Join-Path \$PSScriptRoot 'uia\.ps1'\)$/m, `${f} loads uia.ps1`);
    for (const n of names) assert.ok(!s.includes(`function ${n}(`) && !s.includes(`function ${n} {`), `${f} defines its own ${n}`);
    assert.doesNotMatch(s, /\$UiaTries = /, `${f} sets $UiaTries itself`);
  }
  const u = read("uia.ps1");
  for (const n of names) assert.ok(u.includes(`function ${n}(`) || u.includes(`function ${n} {`), `uia.ps1 defines ${n}`);
  // uia.ps1 drives nothing and takes no lock, so the read-only sign-in look can load it
  assert.doesNotMatch(u, /input-lock|Assert-UiInputLock|SendKeys|SendWait|keybd_event|mouse_event|SetForegroundWindow|ShowWindow|PostMessage/);
  assert.match(read("../../../lib/sign-in-box.ps1"), /\. \(Join-Path \$PSScriptRoot '\.\.\\skills\\autonomous\\scripts\\uia\.ps1'\)/);
});

// SPB-118: no script in the plugin makes a UI Automation search outside Find-Uia. Two exceptions, named here: the open tabs' names (below), and the
// SPB-063 probe's UIA3 call in C# (a different UI Automation client, compiled at run time), which PowerShell's Find-Uia
// can't wrap; the probe only runs by hand on a throwaway.
// Each exception is pinned by file, exact line and count: the line once in that file and nowhere else.
const RAW_SEARCH_ALLOWED = new Map([
  ["skills/autonomous/scripts/uia.ps1", { line: "      $found = @($el.FindAll($scope, $cond))", count: 1 }],
  // Get-OpenTabs (SPB-328): C# too, on a thread that is left behind when Studio Pro is slow; no answer there means Commit is asked
  ["skills/autonomous/scripts/ui.ps1", { line: "        foreach (AutomationElement e in top.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem))) l.Add(e.Cached.Name);", count: 1 }],
  ["skills/autonomous/scripts/probe-background.ps1", { line: "    var el = root.FindFirst(TreeScope.TreeScope_Descendants, u.CreatePropertyCondition(30000, rid));", count: 1 }],
]);
// Any member named FindAll / FindFirst, in any case (PowerShell's member names aren't case-sensitive), quoted or not,
// called or not: .FindAll(, .findall (, .FINDFIRST(, .FindAll.Invoke(, .'FindAll'(, ."FindFirst"(, $m = $e.FindAll.
// Lines that are only a comment are skipped. Not caught (a known limit): a name built at run time ($e.$name(...),
// InvokeMember, reflection).
const RAW_SEARCH = /\.\s*['"]?find(all|first)\b/i;
const isRawSearch = (l) => RAW_SEARCH.test(l) && !/^\s*(#|\/\/)/.test(l);
// every raw search under `root` (a plugin folder) that the allow-list doesn't cover: [] when there is none
function rawSearches(root, allowedList = RAW_SEARCH_ALLOWED) {
  const problems = [], counts = new Map();
  for (const p of pluginScripts(root)) {
    const rel = path.relative(root, p).split(path.sep).join("/");
    const allowed = allowedList.get(rel);
    const lines = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n").split("\n");
    for (const [i, l] of lines.entries()) {
      if (!isRawSearch(l)) continue;
      if (allowed && l === allowed.line) { counts.set(rel, (counts.get(rel) || 0) + 1); continue; }
      problems.push(`${rel}:${i + 1} searches outside Find-Uia: ${l.trim()}`);
    }
  }
  // each exception is there exactly as often as pinned (so a copy of it can't hide, and the list can't go stale)
  for (const [rel, a] of allowedList) {
    if ((counts.get(rel) || 0) !== a.count) problems.push(`${rel}: the allowed line is there ${counts.get(rel) || 0} times, not ${a.count}`);
  }
  return problems;
}
test("no script in the plugin makes a UI Automation search (FindAll / FindFirst) outside Find-Uia", () => {
  assert.ok(pluginScripts().length > 50, `the scan saw the plugin's scripts (${pluginScripts().length})`);
  assert.deepEqual(rawSearches(ROOT), []);
});

test("the scan for raw searches catches the forms it is for", () => {
  for (const l of ["  $x = $main.FindAll($Desc, $Any)", "$AE::RootElement.FindFirst($Kids, $c)", "@($w.FindAll ($Desc, $Any))",
    "$w.findall($Desc, $Any)", "$w.FINDFIRST($Desc, $c)", "$w.FindAll.Invoke($Desc, $Any)", "$w.'FindAll'($Desc, $Any)",
    "$w.\"FindFirst\"($Desc, $c)", "$f = $w.FindAll; $f.Invoke($Desc, $Any)", "$w. FindAll($Desc, $Any)", "  x; $w.FindAll($Desc, $Any) # tail"]) {
    assert.ok(isRawSearch(l), l);
  }
  for (const l of ["  # $main.FindAll($Desc, $Any) was the old way", "  // root.FindFirst(...) in C#", "  Find-Uia $main $Desc $Any 'x'", "Find-TopMenu $main 'Run'"]) {
    assert.ok(!isRawSearch(l), l);
  }
});

// The same scan on a copy of the plugin's scripts with each way around it put in: every one is reported.
test("the scan fails on a copy of the plugin with a bypass in it (each form, a second allowed line, a moved one)", (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "uia-pin-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const copy = path.join(tmp, "plugin");
  fs.cpSync(ROOT, copy, { recursive: true, filter: (s) => { const r = path.relative(ROOT, s).split(path.sep); return r[0] !== "test" && !r.includes("node_modules"); } });
  assert.deepEqual(rawSearches(copy), [], "the clean copy passes");
  const target = path.join(copy, "skills", "autonomous", "scripts", "convert-ui.ps1");
  const clean = fs.readFileSync(target, "utf8");
  const forms = ["$r = $main.findall($Desc, $Any)", "$r = $main.FINDFIRST($Desc, $Any)", "$r = $main.FindAll.Invoke($Desc, $Any)",
    "$r = $main.'FindAll'($Desc, $Any)", "$r = $main.\"FindFirst\"($Desc, $Any)", "$f = $main.FindAll; $r = $f.Invoke($Desc, $Any)"];
  for (const form of forms) {
    fs.writeFileSync(target, `${clean}\n${form}\n`);
    const p = rawSearches(copy);
    assert.equal(p.length, 1, `${form}: ${JSON.stringify(p)}`);
    assert.match(p[0], /^skills\/autonomous\/scripts\/convert-ui\.ps1:\d+ searches outside Find-Uia/);
  }
  // the allowed line copied into another file, and a second copy in its own file
  const allowedLine = RAW_SEARCH_ALLOWED.get("skills/autonomous/scripts/uia.ps1").line;
  fs.writeFileSync(target, `${clean}\n${allowedLine}\n`);
  assert.match(rawSearches(copy).join("\n"), /convert-ui\.ps1:\d+ searches outside Find-Uia/);
  fs.writeFileSync(target, clean);
  const uia = path.join(copy, "skills", "autonomous", "scripts", "uia.ps1");
  const uiaText = fs.readFileSync(uia, "utf8");
  fs.writeFileSync(uia, `${uiaText}\nfunction Sneak($el) {\n${allowedLine}\n}\n`);
  assert.deepEqual(rawSearches(copy), ["skills/autonomous/scripts/uia.ps1: the allowed line is there 2 times, not 1"]);
  // and the allowed line gone (the list would go stale)
  fs.writeFileSync(uia, uiaText.replace(allowedLine, "      $found = @(Find-Somewhere)"));
  assert.deepEqual(rawSearches(copy), ["skills/autonomous/scripts/uia.ps1: the allowed line is there 0 times, not 1"]);
});

test("the Run menu is looked for in the main window's menus before the whole tree", () => {
  const h = helpers();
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
  assert.equal((s.match(/Fail \$_\.Exception\.Message/g) || []).length, 5);   // and whether the menu opened (SPB-118), and the look for a question already open
  // and after a timeout the menu isn't collapsed (another 75 s and a bare COMException after FAILED:)
  assert.match(s, /\} finally \{ if \(-not \$timedOut\) \{ Close-Menu \$pat \} \}/);
});

test("filters read properties with Read-Uia, and every Collapse goes through Close-Menu", () => {
  // SPB-118: every script that searches, not only the run-app ones
  const all = ["uia.ps1", "ui.ps1", "run-app-ui.ps1", "run-app.ps1", "convert-ui.ps1", "private-value.ps1", "probe-background.ps1",
    "save-app.ps1", "run-question.ps1", "sp-commit.ps1", "sp-merge.ps1", "close-app.ps1", "close-save.ps1", "debugger-box.ps1", "../../../lib/sign-in-box.ps1"];
  for (const f of all) {
    const lines = read(f).split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => !/^\s*#/.test(l));
    // PowerShell 5.1 turns a .NET getter's exception into $null: $_.Current.X in a filter hides a timeout
    const getterInFilter = lines.filter(([, l]) => /Find-Uia[^|\n]*\{[^}]*\.Current\./.test(l) || /Where-Object \{[^}]*\.Current\./.test(l));
    assert.deepEqual(getterInFilter, [], `${f} reads .Current in a filter`);
    // and no element's Name or window handle is read through its getter
    const getterName = lines.filter(([, l]) => /\.Current\.(Name|NativeWindowHandle|ProcessId|BoundingRectangle|IsOffscreen|IsEnabled|AutomationId|ControlType)\b/.test(l));
    assert.deepEqual(getterName, [], `${f} reads an element property through .Current`);
  }
  for (const f of ["ui.ps1", "run-app-ui.ps1", "run-app.ps1"]) {
    const lines = read(f).split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => !/^\s*#/.test(l));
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
${helpers()}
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
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.deepEqual(r.json, { found: ["a", "b"], calls: 2 });
});

test("Find-Uia gives up after $UiaTries tries with a TimeoutException that names what it looked for", { skip: !win }, () => {
  const r = ps(harness("$out.found = Find-Uia (New-Fake 't') $Desc $Any 'the Run menu'"));
  assert.equal(r.code, 0, r.err);
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.equal(r.json.calls, 2);
  assert.equal(r.json.threw, "UiaGaveUpException", "a TimeoutException of Find-Uia's own type");
  assert.equal(r.json.isTimeout, true, "callers can tell it from a missing element with Test-UiaTimeout");
  assert.match(r.json.message, /didn't answer UI Automation while looking for the Run menu \(2 tries, 0x80131505 each time\)/);
  assert.match(r.json.message, /close any dialog, wait, and run this again/);
});

test("Find-Uia throws any other error at once, without retrying", { skip: !win }, () => {
  const r = ps(harness("$out.found = Find-Uia (New-Fake 'x','ok') $Desc $Any 'the Run menu'"));
  assert.equal(r.code, 0, r.err);
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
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
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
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
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.deepEqual(r.json, { viaRead: ["b"], findAllCalls: 2, viaGetter: 0, calls: 0 });
});

test("a filter read that never answers ends in Find-Uia's named TimeoutException; Read-Uia alone names its read", { skip: !win }, () => {
  const r = ps(harness(`
    $t = New-Tree 'a'; $t.Kids[0].Stuck = $true
    try { Find-Uia $t $Desc $Any 'the Run menu' { (Read-Uia $_ Name) -eq 'a' } } catch { $out.find = $_.Exception.Message; $out.findType = $_.Exception.GetType().FullName }
    $out.findAllCalls = [FakeEl]::Calls
    try { Read-Uia $t.Kids[0] IsEnabled 'whether Run > Stop is enabled' } catch { $out.read = $_.Exception.Message; $out.readTimeout = Test-UiaTimeout $_ }`));
  assert.equal(r.code, 0, r.err);
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.equal(r.json.findType, "UiaGaveUpException");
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
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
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
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.equal(r.json.pressed, true);
  assert.equal(r.json.type, "System.TimeoutException");
  assert.equal(r.json.timeout, "Studio Pro didn't answer UI Automation while pressing Run > Run Locally (0x80131505).");
  assert.match(r.json.other, /not a timeout/);
  const ui = read("ui.ps1"), rui = read("run-app-ui.ps1");
  assert.match(ui, /function Press\(\$el, \[string\]\$what = 'a button'\) \{ if \(-not \$el\) \{ throw 'nothing to press' \}; Invoke-Uia \$el \$what \}/);
  assert.match(ui, /\n  Invoke-Uia \$i "\$menu > \$itemLike"/);
  assert.match(rui, /function Invoke-El\(\$e, \[string\]\$what = 'an element'\) \{ Invoke-Uia \$e \$what \}/);
  assert.match(rui, /\n  Invoke-El \$i "\$menu > \$itemLike"/);
  // only Invoke-Uia (uia.ps1) calls Invoke() itself
  const invokes = (s) => s.split("\n").filter((l) => /InvokePattern\]::Pattern\)\.Invoke\(\)/.test(l)).length;
  assert.equal(invokes(ui), 0);
  assert.equal(invokes(rui), 0);
  assert.equal(invokes(read("uia.ps1")), 1);
});

test("run-app.ps1 -Action stop: a closed port with Stop unconfirmed says so, not 'still running'", () => {
  const s = read("run-app.ps1");
  assert.match(s, /if \(& \$listening\) \{ Fail "the app was still running after \$TimeoutSec s \(listening: True\)\.\$missed" \}/);
  assert.match(s, /if \(\$uiaMissed\) \{ Fail "\$closed, but Studio Pro never answered UI Automation to confirm Run > Stop is greyed out within \$TimeoutSec s\.\$missed" \}/);
  assert.match(s, /Fail "\$closed, but Run > Stop was still enabled after \$TimeoutSec s"/);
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
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.equal(r.json.plain, 1);
  assert.equal(r.json.afterOther, 2);
  assert.equal(r.json.afterTimeout, 2);
  assert.match(r.json.seen, /^Studio Pro didn't answer UI Automation while looking for Run > Stop \(2 tries/);
});

test("Find-Uia's wait is the tries times one timeout plus the pauses (measured with a 300 ms stand-in timeout)", { skip: !win }, () => {
  const r = ps(harness(`
    $UiaRetryMs = 3000
    $t = New-Object FakeEl 'main'; $t.FindTimesOut = $true; $t.DelayMs = 300
    $sw = [Diagnostics.Stopwatch]::StartNew(); try { Find-Uia $t $Desc $Any 'x' } catch { }; $out.twoTriesMs = $sw.ElapsedMilliseconds
    $sw.Restart(); try { Find-Uia $t $Desc $Any 'x' -tries 1 } catch { $out.oneTry = $_.Exception.Message }; $out.oneTryMs = $sw.ElapsedMilliseconds
    $out.findAllCalls = [FakeEl]::Calls`));
  assert.equal(r.code, 0, r.err);
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  // 2 x 300 ms + one 3000 ms pause = 3600 ms; with the real 1 s pause and the 75 s 11.17 timeout that is 2 x 75 + 1 =
  // 151 s (worked out, not measured). The lower bounds are the wait itself. The upper bounds only have to tell a run
  // with one pause from one with more: a second pause ($UiaRetryMs x 2 after the second try) is at least 6000 ms more,
  // a pause after the only try at least 3000 ms more. The pause is 3 s here, not 1 s, so each upper bound leaves 2.4 s
  // and 2.7 s for a loaded machine (SPB-223: with two full runs going, two tries took 2613 ms against a 1 s pause's
  // 2600 ms bound) and still fails an extra pause; findAllCalls fails an extra try.
  assert.ok(r.json.twoTriesMs >= 3550 && r.json.twoTriesMs < 6000, `two tries took ${r.json.twoTriesMs} ms`);
  assert.ok(r.json.oneTryMs >= 280 && r.json.oneTryMs < 3000, `one try took ${r.json.oneTryMs} ms`);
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
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.deepEqual(r.json, { com: true, plain: true, wrapped: true, other: false, calls: 1 });
});

// SPB-118: Assert-Front (and run-app.ps1's Front), Get-Message and the click helpers read through the bounded helpers
const addType = (f, cls) => { const s = read(f); const at = s.indexOf(`public static class ${cls}`); const a = s.lastIndexOf("Add-Type @'", at); return s.slice(a, s.indexOf("\n'@\n", at) + 4); };

test("both Assert-Fronts ask Windows which process is in front, never UI Automation", () => {
  for (const f of ["ui.ps1", "run-app-ui.ps1"]) {
    const a = fn(f, "Assert-Front");
    assert.equal((a.match(/= Get-ForegroundPid\n/g) || []).length, 2, `${f}: before and after the switch`);
    assert.doesNotMatch(a, /\.Current\.|\$AE::|GetCurrentPropertyValue|Find-Uia/, `${f}: no UI Automation read`);
  }
  assert.match(read("run-app.ps1"), /function Front \{ try \{ Assert-Front \$sp \} catch \{ Fail "couldn't bring Studio Pro to the front: \$\(\$_\.Exception\.Message\)\$pressed" \} \}/);
  assert.match(read("uia.ps1"), /GetWindowThreadProcessId/);
});

test("Assert-Front goes on when the app's Studio Pro is in front; Front names a failure; Get-ForegroundPid answers", { skip: !win }, () => {
  const r = ps(harness(`
    ${addType("run-app-ui.ps1", "W")}
    ${addType("ui.ps1", "BoxInput")}
    ${addType("uia.ps1", "UiaFg")}
    function Assert-UiInputLock { $script:locked++ }
    function Assert-DesktopUsable($p) { }
    $p = [pscustomobject]@{ Id = 4242; MainWindowHandle = [IntPtr]::Zero }
    ${fn("ui.ps1", "Assert-Front")}
    function Get-ForegroundPid { 4242 }
    Assert-Front $p; $out.ui = 'went on'
    ${fn("run-app-ui.ps1", "Assert-Front")}
    Assert-Front $p; $out.runApp = 'went on'; $out.locked = $script:locked
    function Assert-Front($p) { throw (New-Object TimeoutException('Studio Pro did not answer')) }
    function Fail([string]$m) { throw "FAILED: $m" }
    $sp = $p
    ${read("run-app.ps1").match(/function Front \{.*\}\n/)[0]}
    try { Front } catch { $out.front = $_.Exception.Message }
    $real = [UiaFg]::Pid(); $out.realPid = ($real -eq 0) -or [bool](Get-Process -Id $real -ErrorAction SilentlyContinue)`));
  assert.equal(r.code, 0, r.err);
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.equal(r.json.ui, "went on");
  assert.equal(r.json.runApp, "went on");
  assert.equal(r.json.locked, 2, "each takes the input lock first");
  assert.equal(r.json.front, "FAILED: couldn't bring Studio Pro to the front: Studio Pro did not answer");
  assert.equal(r.json.realPid, true, "the window in front belongs to a running process (or none is in front)");
});

test("Get-Message reads the message through Read-Uia: a read that doesn't answer is named, not a blank message", { skip: !win }, () => {
  const r = ps(harness(`
    ${fn("ui.ps1", "Get-Message")}
    $out.plain = Get-Message (New-Tree 'The app was saved.')
    $t = New-Tree 'x'; $t.Kids[0].Stuck = $true
    try { Get-Message $t; $out.stuck = 'no error' } catch { $out.stuck = $_.Exception.Message; $out.stuckType = $_.Exception.GetType().FullName }
    # no element with id "message" (11.12.6): the dialog's texts other than its buttons' words
    $d = [pscustomobject]@{}
    $d | Add-Member ScriptMethod FindAll { param($s, $c)
      $prop = $c.Property.ProgrammaticName; $v = $c.Value
      if ($prop -like '*AutomationId*') { return @() }
      if ($v -eq $CT::Button -or $v -eq $CT::Button.Id) { return @((New-Object FakeEl 'OK')) }
      @((New-Object FakeEl 'Saved.'), (New-Object FakeEl 'OK'), (New-Object FakeEl 'Saved.')) }
    $out.fallback = Get-Message $d`));
  assert.equal(r.code, 0, r.err);
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.equal(r.json.plain, "The app was saved.");
  assert.equal(r.json.stuckType, "System.TimeoutException");
  assert.equal(r.json.stuck, "Studio Pro didn't answer UI Automation while reading the message of a dialog (0x80131505).");
  assert.equal(r.json.fallback, "Saved.");
  assert.doesNotMatch(fn("ui.ps1", "Get-Message"), /\.Current\./);
});

test("the click helpers read where to click through Read-Uia: a read that doesn't answer is named, a gone element refused", { skip: !win }, () => {
  const r = ps(harness(`
    function Assert-Front($p) { }
    ${fn("ui.ps1", "Test-ClickPoint")}
    ${fn("ui.ps1", "Click-At")}
    ${fn("run-app-ui.ps1", "Click-El")}
    $stuck = New-Object FakeEl 'Row'; $stuck.Stuck = $true
    $gone = New-Object FakeOdd 'gone', 'Row'
    try { Test-ClickPoint $null $stuck } catch { $out.pointStuck = $_.Exception.Message; $out.pointType = $_.Exception.GetType().FullName }
    try { Test-ClickPoint $null $gone } catch { $out.pointGone = $_.Exception.Message }
    try { Click-At $null $stuck } catch { $out.atStuck = $_.Exception.Message }
    try { Click-El $null $stuck } catch { $out.elStuck = $_.Exception.Message; $out.elType = $_.Exception.GetType().FullName }
    try { Click-El $null $gone } catch { $out.elGone = $_.Exception.Message }
    try { Click-El $null $null } catch { $out.elNone = $_.Exception.Message }`));
  assert.equal(r.code, 0, r.err);
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  const named = "Studio Pro didn't answer UI Automation while reading where the element to click is (0x80131505).";
  assert.equal(r.json.pointType, "System.TimeoutException");
  assert.equal(r.json.pointStuck, named);
  assert.equal(r.json.atStuck, named);
  assert.equal(r.json.elType, "System.TimeoutException");
  assert.equal(r.json.elStuck, named);
  assert.equal(r.json.pointGone, "'' isn't on screen");
  assert.equal(r.json.elGone, "No on-screen element to click");
  assert.equal(r.json.elNone, "No on-screen element to click");
  for (const [f, n] of [["ui.ps1", "Test-ClickPoint"], ["ui.ps1", "Click-At"], ["run-app-ui.ps1", "Click-El"], ["run-app-ui.ps1", "Line"]]) {
    assert.doesNotMatch(fn(f, n), /\.Current\.|GetCurrentPropertyValue/, `${f} ${n} reads through Read-Uia`);
  }
});

// SPB-118 review: a Find-Uia inside another one's filter that gives up ends the outer search at once (no outer retry),
// naming the inner search; Read-Uia of no element is $null; the click helpers' other calls name a timeout
test("a Find-Uia in a filter that gives up ends the outer search at once, naming the inner search", { skip: !win }, () => {
  const r = ps(harness(`
    $inner = New-Object FakeEl 'text'; $inner.FindTimesOut = $true
    $outer = New-Tree 'row'
    try { Find-Uia $outer $Desc $Any 'the row' { @(Find-Uia $inner $Desc $Any 'the text inside a row').Count -gt 0 } -First } catch {
      $out.type = $_.Exception.GetType().FullName; $out.message = $_.Exception.Message; $out.isTimeout = Test-UiaTimeout $_ }
    $out.findAllCalls = [FakeEl]::Calls
    # a Read-Uia in the filter that times out is still the outer search's own timeout, and retried
    $t = New-Tree 'a'; $t.Kids[0].StuckReads = 1; [FakeEl]::Calls = 0
    $out.readRetried = @(Find-Uia $t $Desc $Any 'x' { (Read-Uia $_ Name) -eq 'a' }).Count
    $out.readCalls = [FakeEl]::Calls`));
  assert.equal(r.code, 0, r.err);
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.equal(r.json.type, "UiaGaveUpException");
  assert.equal(r.json.isTimeout, true);
  assert.match(r.json.message, /^Studio Pro didn't answer UI Automation while looking for the text inside a row \(2 tries/);
  // 1 outer search + the inner one's 2 tries; with the outer retrying it would be 2 + 4 = 6
  assert.equal(r.json.findAllCalls, 3);
  assert.equal(r.json.readRetried, 1);
  assert.equal(r.json.readCalls, 2);
});

test("Read-Uia of no element is $null (as $null.Current.X was), and it reads a pattern property object too", { skip: !win }, () => {
  const r = ps(harness(`
    $out.nullEl = $null -eq (Read-Uia $null Name)
    $out.nullElFilter = @(@($null, (New-Object FakeOdd 'ok', 'kept')) | Where-Object { Read-Uia $_ Name }).Count
    $out.byObject = Read-Uia (New-Object FakeOdd 'ok', 'Expanded') ([Windows.Automation.ExpandCollapsePattern]::ExpandCollapseStateProperty)
    $s = New-Object FakeEl 'x'; $s.Stuck = $true
    try { Read-Uia $s ([Windows.Automation.ExpandCollapsePattern]::ExpandCollapseStateProperty) } catch { $out.objTimeout = $_.Exception.Message }`));
  assert.equal(r.code, 0, r.err);
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.equal(r.json.nullEl, true);
  assert.equal(r.json.nullElFilter, 1);
  assert.equal(r.json.byObject, "Expanded");
  assert.match(r.json.objTimeout, /while reading an element's ExpandCollapsePatternIdentifiers\.ExpandCollapseStateProperty \(0x80131505\)/);
});

test("the click helpers' point, parent and id calls name a timeout and give $null for a gone element", { skip: !win }, () => {
  const r = ps(harness(`
    ${fn("uia.ps1", "Invoke-UiaCall")}
    ${read("uia.ps1").match(/^function Get-UiaId.*$/m)[0]}
    try { Invoke-UiaCall { throw (New-Object Runtime.InteropServices.COMException('Operation timed out.', -2146233083)) } "what is at 1,2" } catch { $out.timeout = $_.Exception.Message; $out.type = $_.Exception.GetType().FullName }
    $out.gone = $null -eq (Invoke-UiaCall { throw (New-Object Windows.Automation.ElementNotAvailableException) } 'a parent')
    try { Invoke-UiaCall { throw (New-Object InvalidOperationException('other')) } 'x' } catch { $out.other = $_.Exception.Message }
    $out.idNull = $null -eq (Get-UiaId $null)
    $out.idGone = $null -eq (Get-UiaId (New-Object FakeOdd 'gone', 'x'))`));
  assert.equal(r.code, 0, r.err);
  assert.ok(r.json, `no JSON: ${r.out}${r.err}`);
  assert.equal(r.json.type, "System.TimeoutException");
  assert.equal(r.json.timeout, "Studio Pro didn't answer UI Automation while reading what is at 1,2 (0x80131505).");
  assert.equal(r.json.gone, true);
  assert.match(r.json.other, /other/);
  assert.equal(r.json.idNull, true);
  assert.equal(r.json.idGone, true);
  for (const f of ["ui.ps1", "run-app-ui.ps1", "run-app.ps1"]) {
    const code = read(f).split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
    assert.doesNotMatch(code, /\$AE::FromPoint|\.GetParent\(|\.GetRuntimeId\(|\.Current\.ExpandCollapseState/, `${f} calls them directly`);
  }
  const u = read("uia.ps1");
  assert.match(u, /function Get-UiaAt\(\[int\]\$x, \[int\]\$y\) \{ Invoke-UiaCall \{ \$AE::FromPoint/);
  assert.match(u, /function Get-UiaParent\(\$el\) \{ if \(\$null -eq \$el\) \{ return \$null \}; Invoke-UiaCall \{ \[Windows\.Automation\.TreeWalker\]::ControlViewWalker\.GetParent\(\$el\) \}/);
  assert.match(u, /^# Limits \(SPB-118\)/m);
});
