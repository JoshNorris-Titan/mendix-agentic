// SPB-228: Find-Uia (uia.ps1) asks Windows whether the process behind a search is responding, before and after the
// search: a busy WPF window gives UI Automation empty or partial answers rather than a timeout (SPB-224/225). While it
// isn't, Find-Uia waits (up to -hungWaitSec), then searches (again); only a wait that runs out throws its
// UiaGaveUpException. Nothing here opens Studio Pro: the window is the WPF test window
// (test/fixtures/blocked-wpf-window.ps1), whose UI thread sleeps once its flag file appears. Never clicked or activated.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { removeTemp, stopChild } from "./temp-helpers.mjs";
import { needsScreen, onScreen } from "./screen-helpers.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const UIA = path.join(PLUGIN, "skills", "autonomous", "scripts", "uia.ps1");
const win = process.platform === "win32";

// the WPF test window; resolves once it is shown, with its pid and window handle
async function wpfWindow(dir, blockSec, title = "Stand-in Studio Pro") {
  needsScreen();
  const info = path.join(dir, "w.info"), flag = path.join(dir, "w.flag");
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(PLUGIN, "test", "fixtures", "blocked-wpf-window.ps1"),
    "-Title", title, "-Text", "Nothing to sign in to", "-Info", info, "-BlockFlag", flag, "-BlockSec", String(blockSec), "-LifeSec", "120"], { stdio: "ignore", windowsHide: true });
  const started = Date.now();
  for (let i = 0; i < 120 && !fs.existsSync(info); i++) await new Promise((res) => setTimeout(res, 250));
  // the window may still be writing it (EBUSY) or have written only part of it: read until it parses (SPB-241)
  const deadline = Date.now() + 10000;
  let last;
  for (;;) {
    try { return { child, ...parseWindowInfo(fs.readFileSync(info, "utf8")), flag }; } catch (e) { last = e; }
    if (Date.now() >= deadline) {
      await stopChild(child);
      throw new Error(`the test window's ${info} didn't read as "<pid> <hwnd>" within ${Math.round((Date.now() - started) / 1000)} s ` +
        `(up to 30 s for it to appear, then 10 s to read it); last: ${last?.message}`);
    }
    await new Promise((res) => setTimeout(res, 100));
  }
}
// The window writes "<pid> <hwnd>" and a newline (Set-Content). Without the newline it may be cut off ("4242 98" of
// "4242 987654"), so only a whole line counts.
function parseWindowInfo(text) {
  if (!/\n$/.test(text)) throw new Error(`not a whole line yet: ${JSON.stringify(text)}`);
  const parts = text.trim().split(/\s+/).filter(Boolean);
  const [pid, hwnd] = parts;
  if (parts.length !== 2 || !/^\d+$/.test(pid) || Number(pid) <= 0 || !/^\d+$/.test(hwnd)) throw new Error(`not "<pid> <hwnd>": ${JSON.stringify(parts.join(" "))}`);
  return { pid: Number(pid), hwnd };
}

test("the test window's info is read only as a whole \"<pid> <hwnd>\" line (SPB-241)", () => {
  assert.deepEqual(parseWindowInfo("4242 987654\r\n"), { pid: 4242, hwnd: "987654" });
  assert.deepEqual(parseWindowInfo("4242 987654\n"), { pid: 4242, hwnd: "987654" });
  assert.throws(() => parseWindowInfo("4242 98"), /not a whole line yet: "4242 98"/);
  assert.throws(() => parseWindowInfo(""), /not a whole line yet/);
  assert.throws(() => parseWindowInfo("garbage\n"), /not "<pid> <hwnd>": "garbage"$/);
  assert.throws(() => parseWindowInfo("0 5\n"), /not "<pid> <hwnd>"/);
  assert.throws(() => parseWindowInfo("4242 98 7\n"), /not "<pid> <hwnd>"/);
});

// runs a script that has uia.ps1 loaded and $W (the test window's element), $Pid2 (its pid), $Flag set; prints $out as JSON
function ps(w, body) {
  const script = `$ErrorActionPreference = 'Stop'
. '${UIA}'
$Pid2 = ${w.pid}; $Flag = '${w.flag}'
$W = $AE::FromHandle([IntPtr][long]${w.hwnd})
$out = [ordered]@{}
try { ${body} } catch { $out.threw = $_.Exception.GetType().FullName; $out.message = $_.Exception.Message; $out.isTimeout = Test-UiaTimeout $_; $out.gaveUp = [bool](Test-UiaGaveUp $_) }
$out | ConvertTo-Json -Compress -Depth 4`;
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { encoding: "utf8", timeout: 120000, windowsHide: true });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { json = null; }
  assert.ok(json, `no JSON: ${r.stdout}${r.stderr}`);
  return json;
}

async function withWindow(blockSec, fn, title) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uia-hung-"));
  let w;
  try { w = await wpfWindow(dir, blockSec, title); return await fn(w); }
  finally { await stopChild(w?.child); removeTemp(dir); }
}

const giveUp = (k) => `catch { $out.${k} = [ordered]@{ type = $_.Exception.GetType().Name; message = $_.Exception.Message; timeout = Test-UiaTimeout $_; gaveUp = [bool](Test-UiaGaveUp $_); hung = [bool](Test-UiaGaveUp $_).Hung; ms = $sw.ElapsedMilliseconds } }`;

onScreen("Find-Uia's check reads the process from the runtime id and from a ProcessId condition, never through the window", { skip: !win && "Windows only", timeout: 90000 }, async () => {
  await withWindow(30, async (w) => {
    const r = ps(w, `
      $out.window = [UiaHung]::PidOf([int[]]$W.GetRuntimeId())
      $t = Find-Uia $W $Desc (Cond $AE::AutomationIdProperty 'message') 'the text' -First
      $out.text = [UiaHung]::PidOf([int[]]$t.GetRuntimeId())
      $out.desktop = [UiaHung]::PidOf([int[]]$AE::RootElement.GetRuntimeId())
      $out.odd = @([UiaHung]::PidOf([int[]](1, 2)), [UiaHung]::PidOf([int[]]@(7)), [UiaHung]::PidOf($null))
      $out.cond = @(Get-UiaPids $AE::RootElement (Both (Cond $AE::ProcessIdProperty $Pid2) (Cond $AE::ControlTypeProperty $CT::Window)))
      $out.any = @(Get-UiaPids $AE::RootElement $Any).Count
      $out.fake = @(Get-UiaPids ([pscustomobject]@{ N = 1 }) $Any).Count
      $out.responding = [UiaHung]::Count($Pid2)
      $out.defaultWait = $UiaHungWaitSec; $out.oneTimeout = $UiaTimeoutSec`);
    assert.deepEqual(r, { window: w.pid, text: w.pid, desktop: 0, odd: [0, 0, 0], cond: [w.pid], any: 0, fake: 0, responding: 0, defaultWait: 300, oneTimeout: 75 });
  });
});

onScreen("a responding window: Find-Uia finds as before, and the check costs a few milliseconds a search", { skip: !win && "Windows only", timeout: 90000 }, async () => {
  await withWindow(30, async (w) => {
    const r = ps(w, `
      $out.text = Read-Uia (Find-Uia $W $Desc (Cond $AE::AutomationIdProperty 'message') 'the text' -First) Name
      $out.windows = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $Pid2) 'its windows').Count
      $d = (Get-Date).AddSeconds(5); $null = Wait-UiaResponding @($Pid2) 'x' 'before' $d (Get-Date)   # warm up
      $n = 200; $sw = [Diagnostics.Stopwatch]::StartNew()
      for ($i = 0; $i -lt $n; $i++) { $null = Get-UiaPids $W (Cond $AE::ProcessIdProperty $Pid2); $out.waited = Wait-UiaResponding @($Pid2) 'x' 'before' $d (Get-Date) }
      $out.checkMs = [Math]::Round($sw.Elapsed.TotalMilliseconds / $n, 2)
      $sw = [Diagnostics.Stopwatch]::StartNew()
      for ($i = 0; $i -lt 20; $i++) { $null = Find-Uia $W $Desc $Any 'everything' }
      $out.findMs = [Math]::Round($sw.Elapsed.TotalMilliseconds / 20, 2)`);
    assert.equal(r.text, "Nothing to sign in to");
    assert.equal(r.windows, 1);
    assert.equal(r.waited, false, "no wait while it responds");
    console.log(`check: ${r.checkMs} ms a call; a whole Find-Uia of the window: ${r.findMs} ms`);
    assert.ok(r.checkMs < 25, `the check took ${r.checkMs} ms a call`);
  });
});

// The SPB-228 review's probe, as a test: a Wait-Dialog-shaped poll (every 500 ms for 30 s) for a window titled
// 'Commit' whose UI thread is blocked 12 s, the poll starting 6.5 s into the block. Before SPB-228 the poll found it
// once it answered; a check that gave up at once failed the loop in about 100 ms.
onScreen("a polling loop that starts while the window isn't responding waits it out and finds the window (SPB-228 review)", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  await withWindow(12, async (w) => {
    const r = ps(w, `
      Set-Content $Flag x
      Start-Sleep -Milliseconds 6500
      $out.hungAtStart = [UiaHung]::Count($Pid2)
      $sw = [Diagnostics.Stopwatch]::StartNew(); $found = $null; $out.polls = 0
      while (-not $found -and $sw.Elapsed.TotalSeconds -lt 30) {
        $out.polls++
        $found = Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $Pid2) "the Commit window" { (Read-Uia $_ Name) -eq 'Commit' } -First
        if (-not $found) { Start-Sleep -Milliseconds 500 }
      }
      $out.found = Read-Uia $found Name; $out.ms = $sw.ElapsedMilliseconds`);
    assert.equal(r.threw, undefined, JSON.stringify(r));
    assert.ok(r.hungAtStart >= 1, `Windows counted it as not responding when the poll started: ${JSON.stringify(r)}`);
    assert.equal(r.found, "Commit");
    assert.ok(r.ms >= 3000 && r.ms < 30000, `it waited for the window to answer (${r.ms} ms)`);
  }, "Commit");
});

onScreen("a window not responding for longer than the wait: Find-Uia gives up with UiaGaveUpException (Hung), for the window, an element in it, the desktop by pid, a menu and a nested search", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  await withWindow(60, async (w) => {
    const r = ps(w, `
      $t = Find-Uia $W $Desc (Cond $AE::AutomationIdProperty 'message') 'the text' -First
      Set-Content $Flag x
      # Windows counts a window as not responding once its thread has taken no messages for 5 s
      Start-Sleep -Seconds 7
      $out.hung = [UiaHung]::Count($Pid2)
      $UiaHungWaitSec = 2
      $cases = [ordered]@{
        window = { Find-Uia $W $Desc $Any "the window's elements" }
        element = { Find-Uia $t $Desc $Any "the text's elements" -First -hungWaitSec 1 }
        desktop = { Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $Pid2) "Studio Pro's windows" }
        menu = { Find-TopMenu $W 'Run' }
        # a Find-Uia in another one's filter: the outer passes the inner's on without retrying
        nested = { $script:outer = 0; $o = [pscustomobject]@{}; $o | Add-Member ScriptMethod FindAll { param($s, $c) $script:outer++; @(1) }
                   Find-Uia $o $Kids $Any 'the rows' { @(Find-Uia $t $Desc $Any 'a row''s text').Count } }
        zero = { Find-Uia $W $Desc $Any "the window's elements" -hungWaitSec 0 }
      }
      foreach ($k in $cases.Keys) {
        $sw = [Diagnostics.Stopwatch]::StartNew()
        try { & $cases[$k]; $out[$k] = 'returned' } ${giveUp("$k")}
      }
      $out.outerTries = $script:outer`.replace("$out.$k", "$out[$k]"));
    assert.ok(r.hung >= 1, `Windows counts the blocked window as not responding: ${JSON.stringify(r)}`);
    for (const [k, lo, hi] of [["window", 1900, 6000], ["element", 900, 5000], ["desktop", 1900, 6000], ["menu", 1900, 6000], ["nested", 1900, 6000], ["zero", 0, 1500]]) {
      const c = r[k];
      assert.equal(c.type, "UiaGaveUpException", `${k}: ${JSON.stringify(c)}`);
      assert.equal(c.timeout, true, `${k}: callers that catch timeouts (Test-UiaTimeout) still do`);
      assert.equal(c.gaveUp, true, k);
      assert.equal(c.hung, true, `${k}: .Hung says why`);
      assert.match(c.message, new RegExp(`^Studio Pro \\(pid ${w.pid}\\) isn't responding before looking for .+ \\(1 of its windows not responding in Windows; waited \\d+ s\\)`), k);
      assert.match(c.message, /close any dialog, wait, and run this again\.$/, k);
      assert.ok(c.ms >= lo && c.ms < hi, `${k}: it waited the bound, no more (${c.ms} ms)`);
    }
    assert.match(r.nested.message, /looking for a row's text/);
    assert.equal(r.outerTries, 1, "the outer search is not retried");
  });
});

onScreen("a window that stops responding during the search: Find-Uia throws that answer away, waits, and searches again", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  await withWindow(12, async (w) => {
    const r = ps(w, `
      $out.before = @(Find-Uia $W $Desc $Any "the window's elements").Count
      $script:blocked = $false; $script:filtered = 0
      $sw = [Diagnostics.Stopwatch]::StartNew()
      # the window answers the search; the filter then blocks it and waits past Windows' 5 s
      $out.found = @(Find-Uia $W $Desc $Any "the window's elements" { $script:filtered++; if (-not $script:blocked) { $script:blocked = $true; Set-Content $Flag x; Start-Sleep -Seconds 8 }; $true }).Count
      $out.filtered = $script:filtered; $out.ms = $sw.ElapsedMilliseconds`);
    assert.equal(r.threw, undefined, JSON.stringify(r));
    assert.equal(r.found, r.before, "the whole answer, from the search made once it answered again");
    assert.equal(r.filtered, 2 * r.before, "the search was made twice");
    assert.ok(r.ms >= 11000, `it waited for the window to answer (${r.ms} ms)`);
  });
  await withWindow(40, async (w) => {
    const r = ps(w, `
      $script:blocked = $false
      $out.found = @(Find-Uia $W $Desc $Any "the window's elements" { if (-not $script:blocked) { $script:blocked = $true; Set-Content $Flag x; Start-Sleep -Seconds 8 }; $true } -hungWaitSec 9).Count`);
    assert.equal(r.threw, "UiaGaveUpException", JSON.stringify(r));
    assert.match(r.message, new RegExp(`^Studio Pro \\(pid ${w.pid}\\) isn't responding after looking for the window's elements`));
    assert.equal(r.found, undefined, "no partial answer comes back");
  });
});

// SPB-228 review, round 2: a Find-Uia in another one's filter shares the outer one's deadline. The review's probe: an
// outer search with an 8 s bound whose filter, for each of 3 rows, blocks the window, waits 6.5 s and searches it; with
// a fresh bound for each inner search the whole took 37 s.
onScreen("a Find-Uia inside another one's filter waits no longer than the outer search's deadline, and it is restored after", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  await withWindow(12, async (w) => {
    const r = ps(w, `
      $o = [pscustomobject]@{}; $o | Add-Member ScriptMethod FindAll { param($s, $c) @(1, 2, 3) }
      $script:inner = @()
      $sw = [Diagnostics.Stopwatch]::StartNew()
      try {
        $out.got = @(Find-Uia $o $Kids $Any 'the rows' { Set-Content $Flag x; Start-Sleep -Milliseconds 6500; $s2 = [Diagnostics.Stopwatch]::StartNew()
          try { @(Find-Uia $W $Desc $Any 'a row''s text').Count -gt 0 } finally { $script:inner += $s2.ElapsedMilliseconds } } -hungWaitSec 8).Count
      } catch { $out.threw = $_.Exception.GetType().Name; $out.message = $_.Exception.Message; $out.hung = (Test-UiaGaveUp $_).Hung }
      $out.totalMs = $sw.ElapsedMilliseconds; $out.innerMs = $script:inner
      $out.restored = $null -eq $UiaState.Deadline`);
    assert.equal(r.threw, "UiaGaveUpException", JSON.stringify(r));
    assert.equal(r.hung, true);
    assert.match(r.message, /isn't responding before looking for a row's text/);
    assert.equal(r.innerMs.length, 1, "the first row's give-up ends the outer search");
    assert.ok(r.innerMs[0] < 3000, `the inner search waited only what was left of the outer 8 s (${r.innerMs[0]} ms)`);
    assert.ok(r.totalMs < 11000, `the whole search kept to about the outer bound (${r.totalMs} ms)`);
    assert.equal(r.restored, true, "the shared deadline is cleared when the outer search ends");
  });
});
