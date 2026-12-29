// SPB-150: with no saved version-control sign-in, Studio Pro's Commit shows a Sign In box. Cancelling it doesn't end
// the step: Studio Pro opens its Commit window a few seconds later anyway (about 4 s, 11.12.6, studio-box-2,
// 2026-12-17), and sp-merge.ps1 used to fail at once and leave that window open. The step now closes what follows the
// box too, and is never "clean" when it can't be sure every window closed.
// Runs the real functions on stand-in windows with a fake clock (fixtures/sign-in-harness.ps1); no Studio Pro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UNSETTLED, untouched } from "../lib/vc-pass.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const win = process.platform === "win32";

let got = null;
const cases = () => {
  if (got) return got;
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(PLUGIN, "test", "fixtures", "sign-in-harness.ps1"), "-Scripts", SCRIPTS], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return (got = Object.fromEntries(JSON.parse(r.stdout).map((c) => [c.name, c])));
};
// vc.mjs's reading of a failure: settled (nothing done, the ask given back) or not
const settled = (failed) => untouched({ before: "a", after: "a", failed });

test("a cancelled Sign In box: the Commit window Studio Pro opens after it is closed too, and the step fails naming the sign-in", { skip: !win }, () => {
  const c = cases()["closes-what-follows"];
  assert.deepEqual(c.open, [], "no window left holding Studio Pro");
  assert.ok(c.pressed.includes("Sign In:Cancel") && c.pressed.includes("Commit:Cancel"), c.pressed.join(", "));
  assert.match(c.failed, /^FAILED: Studio Pro asks to sign in to the version control server;/);
  assert.doesNotMatch(c.failed, /still open/);
  assert.equal(settled(c.failed), true, "nothing committed and nothing left open: the step can run again");
});

test("a window that won't close is named as still open, which vc.mjs reads as unsettled", { skip: !win }, () => {
  const c = cases()["commit-window-stuck"];
  assert.deepEqual(c.open, ["Commit"]);
  assert.match(c.failed, /Commit window is still open: look at Studio Pro/);
  assert.match(c.failed, UNSETTLED);
});

test("a window that opens 10 s after the box is cancelled is still caught (a 15 s quiet period)", { skip: !win }, () => {
  const c = cases().late10;
  assert.deepEqual(c.open, [], c.failed);
  assert.ok(c.pressed.includes("Commit:Cancel"), c.pressed.join(", "));
});

test("a window that keeps opening again until the cap is never reported clean", { skip: !win }, () => {
  const c = cases().reopen;
  assert.match(c.failed, /Commit window kept opening again for 60 s and may be still open/);
  assert.equal(settled(c.failed), false);
});

test("Studio Pro not answering UI Automation while windows are closed is unsettled, not an unread error", { skip: !win }, () => {
  const c = cases()["uia-timeout"];
  assert.match(c.failed, /^FAILED: Studio Pro asks to sign in[^]*didn't answer UI Automation[^]*may be still open/);
  assert.equal(settled(c.failed), false);
});

test("sp-commit.ps1 uses the same close-out", () => {
  const s = fs.readFileSync(path.join(SCRIPTS, "sp-commit.ps1"), "utf8");
  assert.match(s, /Close-AfterSignIn \$p/);
});

// Every place sp-merge.ps1 meets the Sign In box goes through Close-AfterSignIn with the step's own windows
test("Expect closes a window that asks before anything is done (Merge) with the box, and fails as not finished", { skip: !win }, () => {
  const c = cases()["merge-window"];
  assert.deepEqual(c.open, [], c.failed);
  assert.ok(c.pressed.includes("Merge:Cancel"), c.pressed.join(", "));
  assert.match(c.failed, /^FAILED: the step didn't finish: Studio Pro asked to sign in/);
  assert.equal(settled(c.failed), false);
});

test("a push under way: only the box is cancelled, the result window is named, not pressed", { skip: !win }, () => {
  const c = cases()["push-information"];
  assert.deepEqual(c.pressed, ["Sign In:Cancel"]);
  assert.match(c.failed, /^FAILED: the step didn't finish[^]*Information window may be still open/);
  assert.equal(settled(c.failed), false);
});

test("Wait-CommitClosed: a Sign In box after the button is cancelled, Studio Pro's own Commit window never, and a commit that settles ends normally", { skip: !win }, () => {
  const c = cases()["after-commit-button"];
  assert.ok(c.pressed.includes("Sign In:Cancel"), c.pressed.join(", "));
  assert.ok(!c.pressed.some((p) => /^(Commit|Committing|Pushing):/.test(p)), `pressed ${c.pressed.join(", ")}`);
  assert.equal(c.failed, null, "the caller reads git for what happened");
  assert.deepEqual(c.open, []);
});

test("Wait-CommitClosed: a commit that doesn't settle after the box fails as not finished, never 'nothing done'", { skip: !win }, () => {
  const c = cases()["after-commit-button-unsettled"];
  assert.ok(!c.pressed.some((p) => /^(Commit|Committing|Pushing):/.test(p)), `pressed ${c.pressed.join(", ")}`);
  assert.deepEqual(c.open, ["Commit"]);
  assert.match(c.failed, /the step didn't finish[^]*may still finish it: check git log[^]*Commit window was still open after 3 minutes/);
  assert.equal(settled(c.failed), false);
});

test("Finish-Combine cancels only the box and names the windows left (Pull, Rebase complete), pressing nothing else", { skip: !win }, () => {
  for (const [name, left] of [["combine", /Pull window may be still open/], ["rebasedone", /Rebase complete, Pull window may be still open/]]) {
    const c = cases()[name];
    assert.deepEqual(c.pressed, ["Sign In:Cancel"], name);
    assert.match(c.failed, left, name);
    assert.equal(settled(c.failed), false, name);
  }
});

test("mid-operation, Studio Pro's own Commit, Committing and Pushing windows are never pressed (Finish-Combine, sp-commit.ps1 after Commit and Push)", { skip: !win }, () => {
  for (const name of ["midcombine", "sp-commit-after-button"]) {
    const c = cases()[name];
    assert.deepEqual(c.pressed, ["Sign In:Cancel"], name);
    assert.deepEqual(c.open, ["Commit", "Committing", "Pushing"], name);
    assert.match(c.failed, /the step didn't finish[^]*check git log[^]*Commit, Committing, Pushing window may be still open/, name);
    assert.equal(settled(c.failed.replace(/^FAILED: /, "")), false, name);
  }
});

test("a Warning is never closed by the close-out (its answer is never Yes): it is named", { skip: !win }, () => {
  const c = cases()["warning-left"];
  assert.ok(!c.pressed.some((p) => p.startsWith("Warning:")), c.pressed.join(", "));
  assert.deepEqual(c.open, ["Warning"]);
  assert.match(c.failed, /Warning window may be still open/);
  assert.equal(settled(c.failed), false);
});

test("Studio Pro closing while its windows are closed is unsettled, not an unread error", { skip: !win }, () => {
  const c = cases()["studio-pro-gone"];
  assert.match(c.failed, /^FAILED: Studio Pro asks to sign in[^]*went away while they were being closed[^]*didn't finish/);
  assert.equal(settled(c.failed), false);
});

// the pull loop sits inside the script's switch, so the stand-ins can't run it: its source is checked instead
test("every Sign In in sp-merge.ps1 goes through Close-AfterSignIn; no single Cancel-then-fail is left", () => {
  const s = fs.readFileSync(path.join(SCRIPTS, "sp-merge.ps1"), "utf8");
  assert.doesNotMatch(s, /Press \(Find-In \$s 'Cancel'/);
  const pull = s.slice(s.indexOf("function Pull-Here"), s.indexOf("switch ($Step)"));
  assert.match(pull, /if \(\$s\) \{ Fail \(Get-SignInRefusal \(Close-AfterSignIn \$p -only 'Sign In'\) -Started\) \}/);
  assert.equal((s.match(/Close-AfterSignIn \$p/g) || []).length, 5);
});
