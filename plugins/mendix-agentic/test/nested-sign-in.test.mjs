// SPB-242: on Studio Pro 11.12.2 the version-control Sign In box opened INSIDE the Rebase window (its parent in UI
// Automation is Rebase; planning/reviews/SPB-203-evidence/11.12.2-run.txt). ui.ps1's Get-Dialogs looked only at Studio
// Pro's top-level windows and its main window's own children, so sp-merge.ps1's Finish-Combine never saw the box,
// waited its 300 s and blamed the rebase. Now the windows inside each dialog are looked at too.
// Nothing here opens Studio Pro: the stand-in is test/fixtures/nested-wpf-windows.ps1 (a WPF main window, a Rebase window
// it owns, a Sign In box owned by that), never activated; the only button pressed is its own Cancel, by the real
// Close-AfterSignIn. The real functions run through test/fixtures/nested-sign-in-harness.ps1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseProbe, runProbe } from "../lib/sign-in-box.mjs";
import { removeTemp, stopChild } from "./temp-helpers.mjs";
import { needsScreen, onScreen } from "./screen-helpers.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const FIX = path.join(PLUGIN, "test", "fixtures");
const win = process.platform === "win32";

// the stand-in, once every window is shown: { child, pid, log, dir }
async function standIn({ inner = true, elements = 0, winforms = false, childSignIn = false } = {}) {
  needsScreen();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nested-sign-in-"));
  const info = path.join(dir, "w.info"), log = path.join(dir, "pressed.log");
  const args = winforms ? [path.join(FIX, "child-form-windows.ps1"), "-Info", info, "-LifeSec", "150", ...(childSignIn ? ["-ChildSignIn"] : [])]
    : [path.join(FIX, "nested-wpf-windows.ps1"), "-Info", info, "-Log", log, "-LifeSec", "150", "-Elements", String(elements), ...(inner ? [] : ["-NoInner"])];
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", ...args], { stdio: "ignore", windowsHide: true });
  const deadline = Date.now() + 60000;
  for (;;) {
    try { const t = fs.readFileSync(info, "utf8"); if (/^\d+ \d+\s*\n$/.test(t)) return { child, pid: Number(t.split(" ")[0]), log, dir }; } catch { /* not yet */ }
    if (Date.now() > deadline) { await stopChild(child); removeTemp(dir); throw new Error("the stand-in windows didn't show within 40 s"); }
    await new Promise((r) => setTimeout(r, 200));
  }
}
const harness = (w, kase, extra = []) => {
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(FIX, "nested-sign-in-harness.ps1"),
    "-Scripts", SCRIPTS, "-StandIn", String(w.pid), "-Case", kase, ...extra], { encoding: "utf8", timeout: 120000, windowsHide: true });
  let json = null;
  try { json = JSON.parse(r.stdout.trim()); } catch { json = null; }
  assert.ok(json, `no JSON: ${r.stdout}${r.stderr}`);
  return json;
};
const pressed = (w) => (fs.existsSync(w.log) ? fs.readFileSync(w.log, "utf8").split(/\r?\n/).filter(Boolean) : []);

onScreen("Get-Dialogs finds a Sign In box opened inside another Studio Pro window; the old two-level look didn't", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  const w = await standIn();
  try {
    let r;
    // a moment more for UI Automation to see the windows
    for (let i = 0; i < 10 && !(r = harness(w, "look")).dialogs?.includes("Sign In"); i++) await new Promise((res) => setTimeout(res, 500));
    assert.deepEqual(r.dialogs, ["Rebase", "Sign In"], JSON.stringify(r));
    assert.deepEqual(r.twoLevel, ["Rebase"], "the look before SPB-242 saw only the Rebase window (the 11.12.2 failure)");
    assert.deepEqual(pressed(w), [], "a look presses nothing");
  } finally { await stopChild(w.child); removeTemp(w.dir); }
});

onScreen("no box inside: Get-Dialogs lists only the Rebase window", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  const w = await standIn({ inner: false });
  try {
    let r;
    for (let i = 0; i < 10 && !(r = harness(w, "look")).dialogs?.includes("Rebase"); i++) await new Promise((res) => setTimeout(res, 500));
    assert.deepEqual(r.dialogs, ["Rebase"], JSON.stringify(r));
  } finally { await stopChild(w.child); removeTemp(w.dir); }
});

onScreen("a rebase that meets a nested Sign In box ends promptly with the sign-in message, not a 300 s timeout blamed on the rebase", { skip: !win && "Windows only", timeout: 150000 }, async () => {
  const w = await standIn();
  const repo = path.join(w.dir, "app");
  fs.mkdirSync(repo);
  execFileSync("git", ["-C", repo, "init", "-q", "-b", "main"]);
  try {
    const r = harness(w, "combine", ["-Checkout", repo]);
    assert.match(r.failed, /^FAILED: the step didn't finish: Studio Pro asked to sign in to the version control server after the step had started, and the box was cancelled/, JSON.stringify(r));
    assert.doesNotMatch(r.failed, /didn't finish in time/);
    // the box is cancelled at once; the close-out then waits 15 s for nothing more to open
    assert.ok(r.seconds < 60, `took ${r.seconds} s`);
    assert.deepEqual(pressed(w), ["Sign In:Cancel"], "only the box's Cancel, never the Rebase window");
    assert.ok(!r.after.includes("Sign In"), `still open: ${r.after.join(", ")}`);
    // the Rebase window left open is usually named too ("Rebase window may be still open"), but once, with other tests
    // running beside it, the close-out's last look missed it: naming it is SPB-150's, so it isn't asserted here
    if (!/Rebase window may be still open \(left as it is\)/.test(r.failed)) console.log(`note: the Rebase window wasn't named this time: ${JSON.stringify(r)}`);
  } finally { await stopChild(w.child); removeTemp(w.dir); }
});

onScreen("the read-only sign-in probe (lib/sign-in-box.ps1) finds a nested box too", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  const w = await standIn();
  try {
    const mpr = path.join(w.dir, "App.mpr");
    fs.writeFileSync(`${mpr}.lock`, JSON.stringify({ ProcessId: w.pid }));
    let raw, r;
    for (let i = 0; i < 10; i++) {
      raw = runProbe(mpr, { processName: "powershell" });
      r = parseProbe(raw);
      if (r.state === "present") break;
      await new Promise((res) => setTimeout(res, 500));
    }
    assert.equal(r.state, "present", JSON.stringify(raw.stdout));
    assert.equal(JSON.parse(raw.stdout.trim()).match, "name");
    assert.deepEqual(pressed(w), []);
  } finally { await stopChild(w.child); removeTemp(w.dir); }
});

test("every lookup sp-merge.ps1 makes for the box goes through Get-Dialogs (Finish-Combine, the pull loop, Close-AfterSignIn)", () => {
  const s = fs.readFileSync(path.join(SCRIPTS, "sp-merge.ps1"), "utf8");
  const ui = fs.readFileSync(path.join(SCRIPTS, "ui.ps1"), "utf8");
  const fc = s.slice(s.indexOf("function Finish-Combine"), s.indexOf("switch ($Step)"));
  assert.match(fc, /\$all = @\(Get-Dialogs \$p\)[\s\S]*'Sign In'/);
  const pull = s.slice(s.indexOf("function Pull-Here"), s.indexOf("switch ($Step)"));
  assert.match(pull, /\$all = @\(Get-Dialogs \$p\)[\s\S]*'Sign In'/);
  const close = ui.slice(ui.indexOf("function Close-AfterSignIn"), ui.indexOf("function Get-SignInRefusal"));
  assert.match(close, /\$all = @\(Get-Dialogs \$p\)[\s\S]*\$w = @\(\$all \| Where-Object/);
  // the windows inside each dialog, searched in the dialog only (never the main window's whole tree)
  const gd = ui.slice(ui.indexOf("function Get-Dialogs"), ui.indexOf("function Wait-Dialog"));
  assert.match(gd, /foreach \(\$d in \$outer\) \{ \$inner \+= @\(Get-InnerWindows \$d\) \}/);
  assert.doesNotMatch(gd, /\$Desc/, "never a whole-tree search");
  const uia = fs.readFileSync(path.join(SCRIPTS, "uia.ps1"), "utf8");
  const inner = uia.slice(uia.indexOf("function Get-InnerWindows"));
  assert.match(inner, /Find-Uia \$w \$Kids \(Cond \$AE::ControlTypeProperty \$CT::Window\)[^\n]*\n[^\n]*\[UiaOwner\]::Of\(\$kh\) -eq \$h/);
  assert.doesNotMatch(inner.slice(0, inner.indexOf("\n}")), /\$Desc/);
});

// review round 1 (M3): a dialog with a big tree. The whole-tree search of each dialog cost 1.6 s a look at 3000
// elements (5.1 s at 10000); Get-Dialogs now looks only at owned windows, a level at a time
onScreen("a dialog with 3000 elements: Get-Dialogs still finds the nested box, quickly", { skip: !win && "Windows only", timeout: 180000 }, async () => {
  const w = await standIn({ elements: 3000 });
  try {
    let r;
    for (let i = 0; i < 10 && !(r = harness(w, "time")).dialogs?.includes("Sign In"); i++) await new Promise((res) => setTimeout(res, 500));
    console.log(`Get-Dialogs: ${r.getDialogsMs} ms a look; the whole-tree search it replaced: ${r.wholeTreeMs} ms`);
    assert.deepEqual(r.dialogs, ["Rebase", "Sign In"], JSON.stringify(r));
    // against the search it replaced, timed turn about with it, not against the clock: a busy machine took 1115 ms a look
    // (SPB-245, SPB-311). It is about 40 to 1; a look that goes through the whole tree again takes at least as long
    assert.ok(r.getDialogsMs * 3 < r.wholeTreeMs, `Get-Dialogs took ${r.getDialogsMs} ms a look, the whole-tree search ${r.wholeTreeMs} ms`);
  } finally { await stopChild(w.child); removeTemp(w.dir); }
});

// review round 1 (L7): a Window-typed element inside a dialog that isn't an owned window (a WinForms child form) is
// not a dialog
onScreen("a child form inside a dialog isn't listed as a dialog; the owned Sign In box is", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  const w = await standIn({ winforms: true });
  try {
    let r;
    for (let i = 0; i < 10 && !(r = harness(w, "look")).dialogs?.includes("Sign In"); i++) await new Promise((res) => setTimeout(res, 500));
    assert.deepEqual(r.dialogs, ["Rebase", "Sign In"], JSON.stringify(r));
  } finally { await stopChild(w.child); removeTemp(w.dir); }
});

// review round 1 (M3): the look inside a dialog timing out doesn't fail Get-Dialogs
onScreen("the look inside a dialog timing out: Get-Dialogs returns the dialogs it found", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  const w = await standIn();
  try {
    let r;
    for (let i = 0; i < 10 && !(r = harness(w, "inner-timeout")).dialogs?.includes("Rebase"); i++) await new Promise((res) => setTimeout(res, 500));
    assert.equal(r.failed, undefined, JSON.stringify(r));
    assert.deepEqual(r.dialogs, ["Rebase"]);
  } finally { await stopChild(w.child); removeTemp(w.dir); }
});

// review round 2: a Sign In box shown as a child window inside the dialog (not an owned window) is still found; the
// owner test is waived for the box's name only, so the pane beside it still isn't listed
onScreen("a Sign In box that is a child window inside a dialog is found; the pane beside it still isn't listed", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  const w = await standIn({ winforms: true, childSignIn: true });
  try {
    let r;
    for (let i = 0; i < 10 && !(r = harness(w, "look")).dialogs?.includes("Sign In"); i++) await new Promise((res) => setTimeout(res, 500));
    assert.deepEqual([...r.dialogs].sort(), ["Rebase", "Sign In"], JSON.stringify(r));
  } finally { await stopChild(w.child); removeTemp(w.dir); }
});

test("review round 2: the inner look is one try and waits at most 5 s for a Studio Pro that isn't responding", () => {
  const uia = fs.readFileSync(path.join(SCRIPTS, "uia.ps1"), "utf8");
  assert.match(uia, /function Get-InnerWindows\(\$dlg, \[int\]\$depth = 4, \[int\]\$tries = 1, \[int\]\$hungWaitSec = \[Math\]::Min\(5, \$UiaHungWaitSec\)\)/);
  assert.match(uia, /-tries \$tries -hungWaitSec \$hungWaitSec/);
});
