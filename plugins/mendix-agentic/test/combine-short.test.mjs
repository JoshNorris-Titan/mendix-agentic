// SPB-294: a commit-and-combine that stops short says what Studio Pro did, at once. Four ways, all seen on 11.12.6
// (planning/reviews/spb-256-evidence/clash, spb-294-evidence): Rebase complete closing without pushing while Studio Pro
// cleans its git store; "The commit has been made, but updating the app has failed"; the unsaved-changes Question in
// place of the Commit window; and an abort that fails on a locked index, leaving the rebase open with no window.
// The real functions run on stand-in windows (fixtures/combine-short-harness.ps1), and the real vc.mjs on a real
// repository with a stand-in for sp-merge.ps1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { issuePass, untouched } from "../lib/vc-pass.mjs";
import { removeTemp } from "./temp-helpers.mjs";

const PLUGIN = path.join(import.meta.dirname, ".."), SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const skip = process.platform !== "win32";
let got = null;
const cases = () => {
  if (got) return got;
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(PLUGIN, "test", "fixtures", "combine-short-harness.ps1"), "-Scripts", SCRIPTS], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return (got = Object.fromEntries(JSON.parse(r.stdout).map((c) => [c.name, c])));
};
const settled = (c) => untouched({ before: "a", after: "a", failed: c.failed });

test("Rebase complete that closes without pushing: Studio Pro's own Push sends it, within seconds", { skip }, () => {
  const c = cases().closes;
  assert.equal(c.failed, null); assert.equal(c.pushes, 1); assert.match(c.result, /^combined by rebase and pushed \(with Studio Pro's Push/);
  assert.ok(c.seconds < 10, `${c.seconds} s`);
  assert.equal(cases()["closes-push-greyed"].pushes, 1, "Push greyed out while the store is cleaned: waited for");
});

test("a push that is going, or went, is never pushed a second time; a pull never pushes", { skip }, () => {
  for (const n of ["pushes", "closes-but-pushed"]) { const c = cases()[n]; assert.equal(c.failed, null, n); assert.equal(c.result, "combined by rebase and pushed", n); assert.equal(c.pushes, 0, n); }
  const c = cases()["pull-never-pushes"]; assert.equal(c.pushes, 0); assert.equal(c.result, "combined by rebase, not pushed");
});

test("when a push isn't safe or isn't possible nothing is sent, and it says the work is combined here, not pushed", { skip }, () => {
  for (const [n, why] of [["closes-server-moved", /the server's main has newer work again/], ["closes-other-branch", /the checkout is on other now, not main/],
    ["closes-server-silent", /the server couldn't be asked/], ["closes-push-never", /shows nothing to push/]]) {
    const c = cases()[n];
    assert.equal(c.pushes, 0, n); assert.match(c.failed, why, n); assert.match(c.failed, /The work is combined here by rebase, not pushed$/, n); assert.doesNotMatch(c.failed, /didn't finish/, n);
    assert.ok(c.seconds < 70, `${n}: ${c.seconds} s`);
  }
});

test("'updating the app has failed' is recognised at once, its box closed, and what is where is said", { skip }, () => {
  const c = cases()["update-failed"];
  assert.deepEqual(c.pressed, ["Warning:OK"]); assert.deepEqual(c.open, []); assert.ok(c.seconds < 5);
  assert.match(c.failed, /^FAILED: NOT-COMBINED: Studio Pro made the commit but [^\n]*nothing was combined or pushed/);
  assert.match(cases()["update-failed-stuck"].failed, /still open in Studio Pro: press OK there$/);
});

test("the unsaved-changes Question is answered Cancel and names the documents, on one line; any other is left alone", { skip }, () => {
  const c = cases().unsaved;
  assert.deepEqual(c.pressed, ["Question:Cancel"], "never Save and continue"); assert.deepEqual(c.open, []);
  assert.match(c.failed, /^FAILED: UNSAVED: [^\n]*Microflow 'MyFirstModule\.SUB_Order_Target', Page 'MyFirstModule\.Home'[^\n]*the commit didn't start$/);
  assert.equal(settled(c), true, "nothing was done, so it can be run again");
  assert.equal(settled(cases()["unsaved-stuck"]), false); assert.match(cases()["unsaved-stuck"].failed, /still open in Studio Pro: press Cancel there$/);
  assert.deepEqual(cases()["other-question"].pressed, []); assert.match(cases()["other-question"].failed, /'Something else\?'\. It is still open/);
  const spc = fs.readFileSync(path.join(SCRIPTS, "sp-commit.ps1"), "utf8");
  assert.match(spc, /if \(\$dlgName -eq 'Question'\) \{ \$as = "\$\(Get-QuestionRefusal \$p \$dlg\)\. Nothing was committed/, "commit.mjs's route too");
});

test("an abort that failed is pressed again, rebase and merge; one that never works is said to be still open", { skip }, () => {
  const once = cases()["clash-abort-fails-once"], confirm = "Abort rebase:Discard changes and abort rebase";
  assert.deepEqual(once.pressed, ["Detected conflicts while rebase:Abort", confirm, "bar:Abort Rebase", confirm]); assert.match(once.failed, /Backed out: the files are as they were/);
  assert.equal(cases().clash.pressed.length, 2, "one that worked isn't pressed again");
  const m = cases()["merge-clash-abort-fails-once"]; assert.deepEqual(m.pressed.slice(2), ["bar:Abort Merge", "Warning:Yes"]); assert.match(m.failed, /Backed out/);
  const never = cases()["clash-abort-never-works"];
  assert.match(never.failed, /backing the rebase out didn't finish \(its Abort was pressed 4 times\): it is still open/); assert.ok(never.seconds < 200);
});

// vc.mjs commit with the server one commit ahead; body is what the stand-in sp-merge.ps1 does in the checkout ($co)
async function vcCommit(t, body) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "combine-short-")), plugin = path.join(root, "plugin"), ws = path.join(root, "ws"), co = path.join(ws, "main"), passes = path.join(root, "pass");
  t.after(() => removeTemp(root));
  for (const f of ["lib", "hooks", "skills", "rules", "lint"]) fs.cpSync(path.join(PLUGIN, f), path.join(plugin, f), { recursive: true });
  const g = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...a], { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  fs.writeFileSync(path.join(plugin, "skills/autonomous/scripts/sp-merge.ps1"), `param($Mpr, $Step, $Message, $Combine)\nif ($Step -eq 'check') { 'ready'; exit 0 }\nSet-Location '${co}'\n$env:GIT_AUTHOR_NAME = $env:GIT_COMMITTER_NAME = 't'; $env:GIT_AUTHOR_EMAIL = $env:GIT_COMMITTER_EMAIL = 't@example.com'\n${body}\n`);
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true }); fs.mkdirSync(passes);
  g(root, "init", "-q", "--bare", "-b", "main", "server.git"); g(root, "clone", "-q", path.join(root, "server.git"), co); g(co, "checkout", "-q", "-B", "main");
  for (const f of ["App.mpr", "a.txt", "b.txt"]) fs.writeFileSync(path.join(co, f), "1");
  g(co, "add", "."); g(co, "commit", "-qm", "one"); g(co, "push", "-q", "-u", "origin", "main");
  fs.writeFileSync(path.join(co, "a.txt"), "theirs"); g(co, "commit", "-qam", "theirs"); g(co, "push", "-q"); g(co, "reset", "-q", "--hard", "HEAD~1");
  fs.writeFileSync(path.join(co, "b.txt"), "mine");
  for (const f of ["App.mpr"]) fs.utimesSync(path.join(co, f), new Date(Date.now() - 3600e3), new Date(Date.now() - 3600e3));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "T", checkoutDir: "main", mpr: "App.mpr", studioProVersion: "11.12.6" }));
  // a process whose name holds "studiopro" for the open check, and which no suite script would take for Studio Pro
  const exe = path.join(root, "fake-studiopro.exe"); fs.copyFileSync(path.join(process.env.SystemRoot, "System32", "PING.EXE"), exe);
  const fake = spawn(exe, ["-n", "120", "127.0.0.1"], { stdio: "ignore", windowsHide: true }), gone = new Promise((r) => fake.on("exit", r));
  try {
    fs.writeFileSync(path.join(co, ".git", "info", "exclude"), "*.lock\n"); fs.writeFileSync(path.join(co, "App.mpr.lock"), JSON.stringify({ ProcessId: fake.pid }));
    process.env.MENDIX_VC_PASS_DIR = passes;
    try { issuePass("commit", null, "rebase", ws); } finally { delete process.env.MENDIX_VC_PASS_DIR; }
    const r = spawnSync("node", [path.join(plugin, "skills/version-control/scripts/vc.mjs"), "commit", "-m", "T-1: mine"], { cwd: ws, encoding: "utf8", timeout: 120000, env: { ...process.env, MENDIX_VC_PASS_DIR: passes } });
    return { ...r, head: g(co, "rev-parse", "--short=10", "HEAD"), before: g(co, "rev-parse", "--short=10", "origin/main~1"), server: g(co, "ls-remote", "origin", "refs/heads/main").slice(0, 10), theirs: g(co, "rev-parse", "--short=10", "origin/main") };
  } finally { fake.kill(); await gone; }
}

test("vc.mjs commit, committed but not combined: the commit is here, nothing was sent, pull then push", { skip }, async (t) => {
  const r = await vcCommit(t, "git commit -qam $Message; [Console]::Error.WriteLine('FAILED: NOT-COMBINED: Studio Pro made the commit but could not update the app'); exit 1");
  assert.equal(r.status, 1, r.stdout + r.stderr); assert.equal(r.server, r.theirs); assert.notEqual(r.head, r.before);
  assert.ok(r.stderr.includes(`Your changes ARE committed locally (${r.head}) but not pushed: never commit them again. Combine it with vc.mjs pull (which doesn't push), then send it with vc.mjs push`), r.stderr);
});

test("vc.mjs commit, unsaved changes: nothing was committed, and the command that saves them", { skip }, async (t) => {
  const r = await vcCommit(t, "[Console]::Error.WriteLine('FAILED: UNSAVED: Studio Pro has unsaved changes in Microflow ''M.F'''); exit 1");
  assert.equal(r.status, 1); assert.equal(r.head, r.before, "nothing committed"); assert.equal(r.server, r.theirs);
  assert.match(r.stderr, /unsaved changes in Microflow 'M\.F'\. Nothing was committed: [^\n]*run the commit again\. Save the app first: powershell [^\n]*save-app\.ps1" -Mpr "[^\n]*App\.mpr"/);
});

test("vc.mjs commit, combined and reported pushed but the server hasn't got it: says so, and what to run", { skip }, async (t) => {
  const r = await vcCommit(t, "git commit -qam $Message; git rebase -q origin/main; 'combined by rebase and pushed'");
  assert.equal(r.status, 1, r.stdout + r.stderr); assert.equal(r.server, r.theirs);
  assert.match(r.stdout, /NOT level with the server/); assert.match(r.stdout, /combined here, not pushed: never commit it again\. Push it \(vc\.mjs push\)/);
});
