// lib/sign-in-box.mjs and sign-in-box.ps1: is Studio Pro showing its version-control sign-in box? (SPB-074)
// The probe's answers are stubbed (present / absent / failed); one live run on Windows checks the probe's own "couldn't
// look" answer for an .mpr no Studio Pro has open. A recorded answer from the 11.17 proof copy is in
// test/fixtures/sign-in-box/ (see its README line in the test below).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findSignInBox, parseProbe, runProbe, SIGN_IN_REFUSAL, signInMessage } from "../lib/sign-in-box.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIX = path.join(PLUGIN, "test", "fixtures", "sign-in-box");
const win = process.platform === "win32";
const answer = (o, status = 0) => () => ({ status, stdout: JSON.stringify(o) + "\r\n", stderr: "" });

test("present: the probe found the Sign In window", () => {
  const r = findSignInBox("C:/a/App.mpr", { platform: "win32", run: answer({ ok: true, pid: 42, signIn: true, match: "name", windows: ["Sign In"] }) });
  assert.equal(r.state, "present");
  assert.match(r.detail, /pid 42.*found by its name/);
  assert.deepEqual(r.windows, ["Sign In"]);
});

test("absent: Studio Pro open, no box (a single window comes back from PowerShell as a string)", () => {
  const r = findSignInBox("C:/a/App.mpr", { platform: "win32", run: answer({ ok: true, pid: 42, signIn: false, match: null, windows: "Notification" }) });
  assert.equal(r.state, "absent");
  assert.deepEqual(r.windows, ["Notification"]);
});

test("failed: every way the look can fail is 'failed', never 'absent'", () => {
  const opts = (run) => ({ platform: "win32", run });
  assert.equal(findSignInBox("C:/a/App.mpr", opts(answer({ ok: false, error: "Studio Pro isn't open on C:/a/App.mpr" }))).state, "failed");
  assert.equal(findSignInBox("C:/a/App.mpr", opts(() => ({ status: 1, stdout: "", stderr: "boom\nmore" }))).detail, "the probe gave no answer (exit 1): boom");
  assert.equal(findSignInBox("C:/a/App.mpr", opts(() => ({ status: null, stdout: "", error: new Error("spawnSync powershell ETIMEDOUT") }))).state, "failed");
  assert.equal(findSignInBox("C:/a/App.mpr", opts(() => { throw new Error("no powershell"); })).state, "failed");
  assert.equal(findSignInBox(null, opts(answer({ ok: true, signIn: false }))).state, "failed", "no .mpr");
  assert.equal(findSignInBox("C:/a/App.mpr", { platform: "linux", run: answer({ ok: true, signIn: true }) }).state, "failed", "not Windows");
  assert.equal(parseProbe({ status: 0, stdout: "not json" }).state, "failed");
});

test("only signIn === true is present; a missing or non-boolean signIn is 'failed', never present or absent", () => {
  for (const signIn of [undefined, null, "true", "false", 1, 0, [], {}]) {
    const r = parseProbe({ status: 0, stdout: JSON.stringify({ ok: true, pid: 1, signIn, windows: [] }) });
    assert.equal(r.state, "failed", JSON.stringify(signIn));
    assert.match(r.detail, /no yes or no for the box/);
  }
  assert.equal(parseProbe({ status: 0, stdout: JSON.stringify({ ok: true, pid: 1, signIn: false }) }).state, "absent");
});

test("the CLI with no .mpr prints its usage and exits 2", () => {
  const r = spawnSync(process.execPath, [path.join(PLUGIN, "lib", "sign-in-box.mjs")], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^Usage: node sign-in-box\.mjs <full path to the \.mpr> \[--tree\]/);
});

test("the refusal names what to do", () => {
  assert.equal(SIGN_IN_REFUSAL, "answer Studio Pro's sign-in box first");
  const m = signInMessage("commit");
  assert.match(m, /^answer Studio Pro's sign-in box first: .*a commit through its connection.*Only Josh can answer it.*Keep me signed in/);
});

test("the probe is read-only: no pattern invoked, no key, click, focus, window message or close, and no input lock", () => {
  const src = fs.readFileSync(path.join(PLUGIN, "lib", "sign-in-box.ps1"), "utf8").split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join("\n");
  for (const bad of [/GetCurrentPattern|Pattern\]::Pattern/, /SendKeys|SendWait|SendInput|keybd_event|mouse_event|::Click/, /SetFocus|SetForegroundWindow|ShowWindow|SetActiveWindow/,
    /PostMessage|SendMessage|WM_CLOSE|CloseMainWindow|Stop-Process|\.Kill\(/, /ui\.ps1|input-lock|Assert-UiInputLock|Enter-InputLock/]) {
    assert.doesNotMatch(src, bad, String(bad));
  }
  assert.match(src, /\(Read-Uia \$w Name\) -eq 'Sign In'/);
  // it loads the bounded helpers (SPB-118) and uses only their reads: no press, no menu
  assert.doesNotMatch(src, /Invoke-Uia|Close-Menu|Find-TopMenu|Press /);
  assert.match(src, /'\*username and password\*version control\*'/);
});

test("a recorded answer from Studio Pro 11.17 parses to what it showed", () => {
  for (const f of fs.existsSync(FIX) ? fs.readdirSync(FIX).filter((x) => x.endsWith(".json")) : []) {
    const rec = JSON.parse(fs.readFileSync(path.join(FIX, f), "utf8"));
    const r = parseProbe({ status: 0, stdout: JSON.stringify(rec.probe) });
    assert.equal(r.state, rec.expect, f);
  }
});

// A stand-in for Studio Pro on screen: a PowerShell process with a main window and, by `box`, a second window titled
// "Sign In", one with another title carrying Studio Pro's 11.15 wording, or none. The probe reads it for real through
// UI Automation (-ProcessName powershell in place of studiopro); nothing is clicked. The box is owned by the main
// window, as a Studio Pro dialog is. The stand-in prints "ready" once its windows are up.
function standIn(box) {
  const second = {
    name: `$b = New-Object Windows.Forms.Form; $b.Text = 'Sign In'; $b.Controls.Add((New-Object Windows.Forms.TextBox)); $b.Show($m)`,
    text: `$b = New-Object Windows.Forms.Form; $b.Text = 'Version Control'; $l = New-Object Windows.Forms.Label; $l.AutoSize = $true; $l.Text = 'Please enter the username and password for the version control server.'; $b.Controls.Add($l); $b.Show($m)`,
    none: "",
  }[box];
  const script = `$ProgressPreference = 'SilentlyContinue'; Add-Type -AssemblyName System.Windows.Forms; $m = New-Object Windows.Forms.Form; $m.Text = 'Stand-in Studio Pro'; $m.Show(); ${second}; [Windows.Forms.Application]::DoEvents(); [Console]::Out.WriteLine('ready'); [Console]::Out.Flush(); $t = [DateTime]::Now.AddSeconds(60); while ([DateTime]::Now -lt $t) { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 20 }`;
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { stdio: ["ignore", "pipe", "pipe"] });
  child.stderr.resume();
  child.ready = new Promise((resolve) => { child.stdout.on("data", (d) => { if (/ready/.test(String(d))) resolve(); }); child.on("exit", resolve); });
  return child;
}
for (const [box, expect, match] of [["name", "present", "name"], ["text", "present", "text"], ["none", "absent", null]]) {
  test(`live stand-in window: ${box === "none" ? "no box" : `a box found by its ${box}`} → ${expect}`, { skip: !win && "Windows only", timeout: 90000 }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sign-in-box-"));
    const child = standIn(box);
    try {
      const mpr = path.join(dir, "App.mpr");
      fs.writeFileSync(`${mpr}.lock`, JSON.stringify({ ProcessId: child.pid }));
      await child.ready;
      let raw, r;
      // a moment more for UI Automation to see the windows
      for (let i = 0; i < 10; i++) {
        raw = runProbe(mpr, { processName: "powershell", tree: true });
        r = parseProbe(raw);
        if (r.state === expect && (expect === "present" || i >= 2)) break;
        await new Promise((res) => setTimeout(res, 500));
      }
      assert.equal(r.state, expect, JSON.stringify(raw.stdout));
      if (match) {
        const out = JSON.parse(raw.stdout.trim());
        assert.equal(out.match, match);
        assert.ok(out.tree.length >= 2, "the box's elements are listed with -Tree");
      }
    } finally { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
  });
}

test("live: the probe says it couldn't look when no Studio Pro has the .mpr open", { skip: !win && "Windows only" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sign-in-box-"));
  try {
    const mpr = path.join(dir, "App.mpr");
    fs.writeFileSync(`${mpr}.lock`, JSON.stringify({ ProcessId: 1 }));
    const raw = runProbe(mpr);
    assert.equal(raw.status, 0, raw.stderr);
    const r = parseProbe(raw);
    assert.equal(r.state, "failed");
    assert.match(r.detail, /Studio Pro isn't open on/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
