// SPB-200: Brookfield's commit a1586b6 ("changes", pushed to the Team Server, 2026-12-11). A one-off script found the
// Commit window's message box by its id alone, got the GroupBox that carries the same id, couldn't set the message and
// died with the window open; three minutes later Commit and Push was pressed in that window with "changes" typed in.
// The suite's own scripts now never leave the Commit window open behind a failure before its button: they cancel it
// first and say whether it closed. Runs the real functions on a stand-in window (fixtures/commit-message-harness.ps1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { untouched } from "../lib/vc-pass.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const win = process.platform === "win32";

let got = null;
const cases = () => {
  if (got) return got;
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(PLUGIN, "test", "fixtures", "commit-message-harness.ps1"), "-Scripts", SCRIPTS], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return (got = Object.fromEntries(JSON.parse(r.stdout).map((c) => [c.name, c])));
};
const settled = (failed) => untouched({ before: "a", after: "a", failed });
const MESSAGE = "SPB-200: a whole message";

test("the cause: on 11.12.6 the first element with the id 'Message' is the GroupBox, which has no value to set", { skip: !win }, () => {
  const c = cases()["old-lookup-by-id-only"];
  assert.equal(c.byIdOnly, "Group");
  assert.match(c.failed, /Unsupported Pattern/);
  assert.equal(c.open, true, "the window is left open, with Commit and Push its main button");
});

const both = (n) => [n, `spc-${n}`]; // sp-merge.ps1 Commit-Window, and sp-commit.ps1's own lines run as written

test("the message box is the text box, with ids (11.12.6) and without (11.12.6 on studio-box-2)", { skip: !win }, () => {
  for (const n of [...both("ids"), ...both("no-ids")]) {
    const c = cases()[n];
    assert.equal(c.failed, null, n);
    assert.equal(c.message, MESSAGE, n);
    assert.deepEqual(c.pressed, ["Commit and Push"], n);
  }
});

test("a failure anywhere between the window's arrival and the button cancels the window and says nothing was committed", { skip: !win }, () => {
  const names = [...both("read-back-fails"), ...both("two-text-boxes"), ...both("no-main-button"), ...both("button-lookup-times-out"),
    ...both("name-read-times-out"), "spc-change-counts-time-out", "combine-without-flag", "combine-no-radio", "combine-radio-select-throws", "local-no-arrow"];
  for (const n of names) {
    const c = cases()[n];
    assert.deepEqual(c.pressed, ["Cancel"], n);
    assert.equal(c.open, false, `${n}: no window left open`);
    assert.match(c.failed, /\. Studio Pro's Commit was cancelled before its button was pressed: nothing was committed$/, n);
  }
  // after the message was typed in: a button lookup that times out, a combine option that can't be picked
  for (const n of [...both("button-lookup-times-out"), "combine-radio-select-throws"]) assert.equal(cases()[n].message, MESSAGE, n);
  assert.match(cases()["button-lookup-times-out"].failed, /^FAILED: Studio Pro didn't answer UI Automation/);
  assert.match(cases()["local-no-arrow"].failed, /^FAILED: NO-LOCAL: /, "vc.mjs still reads NO-LOCAL");
  assert.match(cases()["read-back-fails"].failed, /the commit message couldn't be set: read-back was ''/);
  // cancelled before anything was asked of the server: vc.mjs may give the ask back. Failures whose own words name the
  // Commit window were unsettled before and stay so (vc-pass reads "Commit window" as maybe open)
  for (const n of ["read-back-fails", "button-lookup-times-out", "combine-radio-select-throws"]) assert.equal(settled(cases()[n].failed), true, n);
});

test("a Commit window that can't be cancelled is named as maybe still open, unsettled, never 'nothing committed'", { skip: !win }, () => {
  for (const n of [...both("cancel-does-not-close"), ...both("no-cancel-button"), ...both("cancel-press-throws"), ...both("gone-without-cancel")]) {
    const c = cases()[n];
    assert.match(c.failed, /Commit window may be still open: close it with Cancel, never Commit and Push$/, n);
    assert.doesNotMatch(c.failed, /nothing was committed/, n);
    assert.equal(settled(c.failed), false, n);
  }
});

test("no clean cancel unless Cancel itself was pressed: a Cancel whose press failed, or a window gone some other way", { skip: !win }, () => {
  assert.deepEqual(cases()["cancel-press-throws"].pressed, ["Cancel(failed)"]);
  assert.deepEqual(cases()["gone-without-cancel"].pressed, [], "nothing pressed");
});

test("a press of the button itself that fails is never 'nothing done': the commit may still go through", { skip: !win }, () => {
  for (const n of both("press-fails")) {
    const c = cases()[n];
    assert.match(c.failed, /pressing Commit and Push failed \(.*\): the commit (and push )?may still go through and Studio Pro's Commit window may be still open/, n);
    assert.equal(settled(c.failed), false, n);
  }
  assert.match(cases()["press-fails"].failed, /^FAILED: /, "sp-merge fails as a FAILED: line");
});

test("the Pull window's missing option still cancels it when its name can't be read", { skip: !win }, () => {
  assert.deepEqual(cases()["pull-no-radio"].pressed, ["Cancel"]);
  assert.equal(cases()["pull-no-radio"].failed, "FAILED: no Rebase option in the Pull window");
  assert.deepEqual(cases()["pull-no-radio-name-times-out"].pressed, ["Cancel"]);
  assert.equal(cases()["pull-no-radio-name-times-out"].failed, "FAILED: no Rebase option in that window");
});

test("a combine that goes ahead presses Commit and combine, nothing else", { skip: !win }, () => {
  assert.equal(cases()["combine-ok"].failed, null);
  assert.deepEqual(cases()["combine-ok"].pressed, ["Commit and combine"]);
});

test("no failure path presses Commit and Push or Commit and combine", { skip: !win }, () => {
  for (const c of Object.values(cases())) if (c.failed && !/press-fails$/.test(c.name)) assert.ok(!c.pressed.some((p) => !p.startsWith("Cancel")), `${c.name}: ${c.pressed}`);
});

test("sp-commit.ps1 presses only the button Get-CommitButton found, right after it (the harness runs these lines)", () => {
  const commit = fs.readFileSync(path.join(SCRIPTS, "sp-commit.ps1"), "utf8");
  assert.match(commit, /^\$script:CommitButton = \$null\r?\nGet-CommitButton \$dlg \$Message\r?\nPress-CommitButton\r?$/m);
  assert.doesNotMatch(commit, /Set-Text/, "the message only through Set-CommitMessage");
});
