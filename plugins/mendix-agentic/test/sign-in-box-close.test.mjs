// SPB-150: with no saved version-control sign-in, Studio Pro's Commit shows a Sign In box. Cancelling it doesn't end
// the step: Studio Pro opens its Commit window a few seconds later anyway (11.12.6, studio-box-2, 2026-12-17), and
// sp-merge.ps1 used to fail at once and leave that window open. The step now closes what follows the box too.
// Runs the real functions on fake windows (fixtures/sign-in-harness.ps1); no Studio Pro.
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

test("a cancelled Sign In box: the Commit window Studio Pro opens after it is closed too, and the step fails naming the sign-in", { skip: !win }, () => {
  const c = cases()["closes-what-follows"];
  assert.deepEqual(c.open, [], "no window left holding Studio Pro");
  assert.ok(c.pressed.includes("Sign In:Cancel") && c.pressed.includes("Commit:Cancel"), c.pressed.join(", "));
  assert.match(c.failed, /^FAILED: Studio Pro asks to sign in to the version control server;/);
  assert.doesNotMatch(c.failed, /still open/);
  // vc.mjs: nothing committed and nothing left open, so the step counts as untouched and can be run again
  assert.equal(untouched({ before: "a", after: "a", failed: c.failed }), true);
});

test("a window that won't close is named as still open, which vc.mjs reads as unsettled", { skip: !win }, () => {
  const c = cases()["commit-window-stuck"];
  assert.deepEqual(c.open, ["Commit"]);
  assert.match(c.failed, /Commit window is still open: press Cancel there first/);
  assert.match(c.failed, UNSETTLED);
});

test("sp-commit.ps1 uses the same close-out", () => {
  const s = fs.readFileSync(path.join(SCRIPTS, "sp-commit.ps1"), "utf8");
  assert.match(s, /Close-AfterSignIn \$p/);
});
