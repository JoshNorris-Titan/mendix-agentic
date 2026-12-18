// SPB-228: Find-Uia (uia.ps1) asks Windows whether the process behind a search is responding, before and after the
// search, and throws its UiaGaveUpException when it isn't: a busy WPF window gives UI Automation empty or partial
// answers rather than a timeout (SPB-224/225). Nothing here opens Studio Pro: the window is the WPF test window
// (test/fixtures/blocked-wpf-window.ps1), whose UI thread sleeps once its flag file appears. Never clicked or activated.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const UIA = path.join(PLUGIN, "skills", "autonomous", "scripts", "uia.ps1");
const win = process.platform === "win32";

// the WPF test window; resolves once it is shown, with its pid and window handle
async function wpfWindow(dir, blockSec) {
  const info = path.join(dir, "w.info"), flag = path.join(dir, "w.flag");
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(PLUGIN, "test", "fixtures", "blocked-wpf-window.ps1"),
    "-Title", "Stand-in Studio Pro", "-Text", "Nothing to sign in to", "-Info", info, "-BlockFlag", flag, "-BlockSec", String(blockSec), "-LifeSec", "120"], { stdio: "ignore", windowsHide: true });
  for (let i = 0; i < 120 && !fs.existsSync(info); i++) await new Promise((res) => setTimeout(res, 250));
  const [pid, hwnd] = fs.readFileSync(info, "utf8").trim().split(/\s+/);
  return { child, pid: Number(pid), hwnd, flag };
}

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

async function withWindow(blockSec, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uia-hung-"));
  const w = await wpfWindow(dir, blockSec);
  try { return await fn(w); } finally { w.child.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
}

test("Find-Uia's check reads the process from the runtime id and from a ProcessId condition, never through the window", { skip: !win && "Windows only", timeout: 90000 }, async () => {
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
      $out.responding = [UiaHung]::Count($Pid2)`);
    assert.deepEqual(r, { window: w.pid, text: w.pid, desktop: 0, odd: [0, 0, 0], cond: [w.pid], any: 0, fake: 0, responding: 0 });
  });
});

test("a responding window: Find-Uia finds as before, and the check costs a few milliseconds a search", { skip: !win && "Windows only", timeout: 90000 }, async () => {
  await withWindow(30, async (w) => {
    const r = ps(w, `
      $out.text = Read-Uia (Find-Uia $W $Desc (Cond $AE::AutomationIdProperty 'message') 'the text' -First) Name
      $out.windows = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $Pid2) 'its windows').Count
      $null = Assert-UiaResponding $W $Any 'x' 'before'   # warm up
      $n = 200; $sw = [Diagnostics.Stopwatch]::StartNew()
      for ($i = 0; $i -lt $n; $i++) { Assert-UiaResponding $W (Cond $AE::ProcessIdProperty $Pid2) 'x' 'before' }
      $out.checkMs = [Math]::Round($sw.Elapsed.TotalMilliseconds / $n, 2)
      $sw = [Diagnostics.Stopwatch]::StartNew()
      for ($i = 0; $i -lt 20; $i++) { $null = Find-Uia $W $Desc $Any 'everything' }
      $out.findMs = [Math]::Round($sw.Elapsed.TotalMilliseconds / 20, 2)`);
    assert.equal(r.text, "Nothing to sign in to");
    assert.equal(r.windows, 1);
    console.log(`check: ${r.checkMs} ms a call; a whole Find-Uia of the window: ${r.findMs} ms`);
    assert.ok(r.checkMs < 25, `the check took ${r.checkMs} ms a call`);
  });
});

test("a window not responding: Find-Uia gives up at once with UiaGaveUpException, for the window, an element in it, and the desktop by pid", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  await withWindow(60, async (w) => {
    const r = ps(w, `
      $t = Find-Uia $W $Desc (Cond $AE::AutomationIdProperty 'message') 'the text' -First
      Set-Content $Flag x
      # Windows counts a window as not responding once its thread has taken no messages for 5 s
      Start-Sleep -Seconds 7
      $out.hung = [UiaHung]::Count($Pid2)
      $cases = [ordered]@{
        window = { Find-Uia $W $Desc $Any "the window's elements" }
        element = { Find-Uia $t $Desc $Any "the text's elements" -First }
        desktop = { Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $Pid2) "Studio Pro's windows" }
        menu = { Find-TopMenu $W 'Run' }
        # a Find-Uia in another one's filter: the outer passes the inner's on without retrying
        nested = { $script:outer = 0; $o = [pscustomobject]@{}; $o | Add-Member ScriptMethod FindAll { param($s, $c) $script:outer++; @(1) }
                   Find-Uia $o $Kids $Any 'the rows' { @(Find-Uia $t $Desc $Any 'a row''s text').Count } }
      }
      foreach ($k in $cases.Keys) {
        $sw = [Diagnostics.Stopwatch]::StartNew()
        try { & $cases[$k]; $out[$k] = 'returned' } catch { $out[$k] = [ordered]@{ type = $_.Exception.GetType().Name; message = $_.Exception.Message; timeout = Test-UiaTimeout $_; gaveUp = [bool](Test-UiaGaveUp $_); ms = $sw.ElapsedMilliseconds } }
      }
      $out.outerTries = $script:outer`);
    assert.ok(r.hung >= 1, `Windows counts the blocked window as not responding: ${JSON.stringify(r)}`);
    for (const k of ["window", "element", "desktop", "menu", "nested"]) {
      const c = r[k];
      assert.equal(c.type, "UiaGaveUpException", `${k}: ${JSON.stringify(c)}`);
      assert.equal(c.timeout, true, `${k}: callers that catch timeouts (Test-UiaTimeout) still do`);
      assert.equal(c.gaveUp, true, k);
      assert.match(c.message, new RegExp(`^Studio Pro \\(pid ${w.pid}\\) isn't responding before looking for .+ \\(1 of its windows not responding in Windows\\)`), k);
      assert.match(c.message, /close any dialog, wait, and run this again\.$/, k);
      assert.ok(c.ms < 3000, `${k}: it answered at once (${c.ms} ms), without waiting on UI Automation`);
    }
    assert.match(r.nested.message, /looking for a row's text/);
    assert.equal(r.outerTries, 1, "the outer search is not retried");
  });
});

test("a window that stops responding during the search: Find-Uia's check after it gives up, never returning the answer", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  await withWindow(40, async (w) => {
    const r = ps(w, `
      $script:blocked = $false
      $sw = [Diagnostics.Stopwatch]::StartNew()
      # the window answers the search; the filter then blocks it and waits past Windows' 5 s
      $out.found = @(Find-Uia $W $Desc $Any "the window's elements" { if (-not $script:blocked) { $script:blocked = $true; Set-Content $Flag x; Start-Sleep -Seconds 8 }; $true } -tries 2).Count`);
    assert.equal(r.threw, "UiaGaveUpException", JSON.stringify(r));
    assert.equal(r.isTimeout, true);
    assert.match(r.message, new RegExp(`^Studio Pro \\(pid ${w.pid}\\) isn't responding after looking for the window's elements`));
    assert.equal(r.found, undefined, "no partial answer comes back");
  });
});

test("Find-Uia checks before the search and after it, inside the try, so the after check is thrown on and never retried", () => {
  const s = fs.readFileSync(UIA, "utf8").replace(/\r\n/g, "\n");
  const fn = s.slice(s.indexOf("function Find-Uia("), s.indexOf("\n}\n", s.indexOf("function Find-Uia(")));
  assert.match(fn, /^function Find-Uia\([^\n]*\n  Assert-UiaResponding \$el \$cond \$what 'before'\n  for \(\$n = 1; ; \$n\+\+\) \{\n    try \{\n      \$found = @\(\$el\.FindAll/);
  assert.match(fn, /Sort-Object \$sort\) \}\n(\s*#[^\n]*\n)*      Assert-UiaResponding \$el \$cond \$what 'after'\n      if \(\$First\)/);
  // its type is UiaGaveUpException, which the catch passes on without a retry
  assert.match(s, /function Assert-UiaResponding[\s\S]*?New-Object UiaGaveUpException\(/);
  assert.match(fn, /\$inner = Test-UiaGaveUp \$_; if \(\$inner\) \{ throw \$inner \}/);
  // lib/sign-in-box.ps1 uses the same check, not a copy of it
  const sib = fs.readFileSync(path.join(PLUGIN, "lib", "sign-in-box.ps1"), "utf8");
  assert.match(sib, /\[UiaHung\]::Count\(\$p\.Id\)/);
  assert.doesNotMatch(sib, /Add-Type/);
});
