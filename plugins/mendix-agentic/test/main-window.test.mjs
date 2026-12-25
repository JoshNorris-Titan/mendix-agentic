// SPB-302: a mouse hint of Studio Pro's (a window with no title and no owner, in front) isn't taken for its main window.
// Real windows, off the screen and never activated, in a process that is named studiopro for the test's sake only.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, "..", "skills", "autonomous", "scripts"), read = (...p) => fs.readFileSync(path.join(HERE, "..", ...p), "utf8");
test("a nameless window in front isn't the main window, for Studio Pro; another program keeps .NET's answer", { skip: process.platform !== "win32" }, () => {
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-STA", "-File", path.join(HERE, "fixtures", "main-window-harness.ps1"), "-Scripts", SCRIPTS], { encoding: "utf8", windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stdout + r.stderr); const o = JSON.parse(r.stdout);
  assert.equal(o.alone, o.main, "only the main window"); assert.equal(o.withToast, o.main, "a titled window it owns, in front"); assert.equal(o.net, o.hint, "the harness shows the fault: .NET takes the hint");
  assert.equal(o.withHint, o.main); assert.equal(o.refreshed, o.main, "after Refresh, and for a process looked up again"); assert.equal(o.kept, o.main, ".NET's answer stands when it is good");
  assert.equal(o.fromHint, o.main, ".NET's answer is the hint"); assert.equal(o.noTitled, o.hint, "nothing better: .NET's answer"); assert.equal(o.other, o.hint, "not Studio Pro");
  assert.equal(o.dialogs, "", "the real window isn't listed as a dialog");
  assert.deepEqual([o.closed, o.asked], [true, "main 1, hint 0"], "the main window is asked to close"); assert.equal(o.held, false, "held by a dialog"); assert.equal(o.askedOther, "main 1, hint 1", "not Studio Pro: .NET's own");
});
test("every script that closes Studio Pro loads it first", () => {
  for (const [f, load, close] of [["skills/autonomous/scripts/close-app.ps1", "'ui.ps1'"], ["skills/open-studio-pro/scripts/locked-launch.mjs", "'ui.ps1'"], ["skills/marketplace-update/scripts/module-ui.ps1", "ui.ps1", "$p.CloseMainWindow()"]].map((x) => [...x, "Close-AnsweringSave $p"])) {
    const s = read(...f.split("/")); assert.ok(s.includes(load) && s.indexOf(load) < s.indexOf(close), f);
  }
  assert.match(read("skills", "autonomous", "scripts", "uia.ps1"), /^\. \(Join-Path \$PSScriptRoot 'main-window\.ps1'\)/m);
});
// What each really builds, run up to its first look at
// Studio Pro (the rest is cut off, so nothing is asked to close), under a test lock and with a number that is no process's
test("revive.mjs's and locked-launch.mjs's own PowerShell really loads it", { skip: process.platform !== "win32" }, async () => {
  const at = (f) => import(pathToFileURL(path.join(HERE, "..", "skills", "open-studio-pro", "scripts", f)).href), lockName = `Global\\agentic-input-test-mainwin-${process.pid}`;
  const { closeScript } = await at("revive.mjs"), { lockedLaunch, lockedLaunchScript } = await at("locked-launch.mjs"), CUT = "  $alive = ";
  const CHECK = "  $me = Get-Process -Id $PID; \"loaded $([bool]('UiaMainWindow' -as [type])) $($me.PSObject.Members['CloseMainWindow'].MemberType) $($me.PSObject.Members['MainWindowHandle'].MemberType) $([bool](Get-Command Close-AnsweringSave, Get-Dialogs))\"\n} finally { Exit-UiInputLock }";
  for (const [what, text, env] of [["revive", closeScript(0, { lockName }), {}], ["locked-launch", lockedLaunchScript({ withTestLock: true, withClose: true }), lockedLaunch("none", "none", { lockName, closePid: 1 }).env]]) {
    const i = text.indexOf(CUT); assert.ok(i > 0 && i < text.indexOf("Close-AnsweringSave $p"), what); const head = text.slice(0, i); assert.doesNotMatch(head, /CloseMainWindow|taskkill|LAUNCHER/);
    const run = (s) => spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(s + CHECK, "utf16le").toString("base64")], { encoding: "utf8", windowsHide: true, timeout: 60000, cwd: os.tmpdir(), env: { ...process.env, ...env } });
    const r = run(head); assert.match(r.stdout, /^loaded True ScriptMethod ScriptProperty True/m, `${what}: ${r.stdout}${r.stderr}`);
    const none = run(head.replace("close-save.ps1", "no-such.ps1")); assert.match(none.stdout, /^NO-HELPERS .*no-such\.ps1/m, what); assert.doesNotMatch(none.stdout, /^loaded/m, `${what}: without them it goes no further`);
  }
});
