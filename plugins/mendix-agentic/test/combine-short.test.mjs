// SPB-294: a commit-and-combine that stops short says what Studio Pro did, at once. Four ways, all seen on 11.12.6
// (planning/reviews/spb-256-evidence/clash, spb-294-evidence): Rebase complete closing without pushing while Studio Pro
// cleans its git store; "The commit has been made, but updating the app has failed"; the unsaved-changes Question in
// place of the Commit window; and an abort that fails on a locked index, leaving the rebase open with no window.
// The real functions run on stand-in windows (fixtures/combine-short-harness.ps1), and the real vc.mjs on a real
// repository with a stand-in for sp-merge.ps1.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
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
  for (const n of ["pushes", "closes-but-pushed", "lands-late", "colleague-on-top"]) { const c = cases()[n]; assert.equal(c.failed, null, n); assert.equal(c.result, "combined by rebase and pushed", n); assert.equal(c.pushes, 0, n); }
  const c = cases()["pull-never-pushes"]; assert.equal(c.pushes, 0); assert.equal(c.result, "combined by rebase, not pushed");
});

test("a push that landed is a success however it was heard of: late, without its box, or under an error", { skip }, () => {
  assert.ok(cases()["lands-late"].seconds < 25, "Push greyed out, no window: the server is asked meanwhile");
  for (const n of ["second-push-no-box", "second-push-error-but-landed"]) { const c = cases()[n]; assert.equal(c.failed, null, n); assert.match(c.result, /^combined by rebase and pushed/, n); assert.equal(c.pushes, 1, n); assert.ok(c.seconds < 40, `${n}: ${c.seconds} s`); }
});

test("not pushed is only said when the server says so; a server that can't be asked is 'couldn't be told'", { skip }, () => {
  for (const [n, why, pushes = 0] of [["closes-server-moved", /not pushed, and the server's main has newer work$/], ["closes-other-branch", /the checkout is on other now, not main.*not pushed$/],
    ["branch-switched-while-waiting", /the checkout is on other now, not main, so nothing more was sent.*not pushed$/], ["server-moves-while-waiting", /has newer work now, so nothing more was sent.*not pushed, and the server's main has newer work$/],
    ["closes-push-never", /shows nothing to push.*not pushed$/], ["second-push-nothing", /said nothing within 180 s.*not pushed$/, 1], ["other-box-stays", /Open in Studio Pro: Something new\. .*not pushed$/]]) {
    const c = cases()[n];
    assert.equal(c.pushes, pushes, n); assert.match(c.failed, why, n); assert.match(c.failed, /^FAILED: [^\n]*The work is combined here by rebase, not pushed/, n);
  }
  for (const n of ["closes-server-silent", "tip-never-known", "second-push-then-silent"]) {
    assert.match(cases()[n].failed, /whether it was pushed couldn't be told, since the server couldn't be asked$/, n); assert.doesNotMatch(cases()[n].failed, /not pushed/, n);
  }
  for (const n of ["closes-server-moved", "closes-other-branch", "closes-server-silent", "closes-push-never"]) assert.ok(cases()[n].seconds < 70, n);
});

test("a box after Push without testing isn't a closed push, unless it was there before the press", { skip }, () => {
  const c = cases()["other-box-after-press"]; assert.equal(c.pushes, 0); assert.equal(c.result, "combined by rebase and pushed");
  assert.equal(cases()["other-window-before"].pushes, 1); assert.ok(cases()["other-window-before"].seconds < 10);
});

test("unsaved changes asked about during the combine or a push: Cancel, at once, and what is where", { skip }, () => {
  for (const [n, what] of [["second-push-unsaved", "push"], ["unsaved-after-press", "push"], ["unsaved-during-combine", "combine"]]) {
    const c = cases()[n];
    assert.equal(c.pressed.at(-1), "Question:Cancel", n); assert.ok(c.seconds < 10, n);
    assert.match(c.failed, new RegExp(`^FAILED: UNSAVED: .*so the ${what} didn't go ahead`), n);
    assert.equal(/The work is combined here by rebase, not pushed$/.test(c.failed), what === "push", n);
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
  assert.match(c.failed, /^FAILED: UNSAVED: [^\n]*Microflow 'MyFirstModule\.SUB_Order_Target', Page 'MyFirstModule\.Home'[^\n]*the commit didn't go ahead$/);
  assert.equal(settled(c), true, "nothing was done, so it can be run again");
  assert.equal(settled(cases()["unsaved-stuck"]), false); assert.match(cases()["unsaved-stuck"].failed, /still open in Studio Pro: press Cancel there$/);
  assert.deepEqual(cases()["other-question"].pressed, []); assert.match(cases()["other-question"].failed, /'Something else\?'\. It is still open/);
  for (const [n, docs] of [["tick-first", "in Microflow 'M.A' and"], ["tick-between", "in Microflow 'M.A' Domain model 'M' and"], ["unquoted", "in Navigation, Security and"]]) assert.ok(cases()[`unsaved-${n}`].failed.includes(`unsaved changes ${docs} asked`), n);
  assert.match(cases()["unsaved-unnamed"].failed, /unsaved changes \(it said: 'The following documents contain unsaved changes/);
  const spc = fs.readFileSync(path.join(SCRIPTS, "sp-commit.ps1"), "utf8");
  assert.match(spc, /if \(\$dlgName -eq 'Question'\) \{ \$as = "\$\(Get-QuestionRefusal \$p \$dlg\)\. Nothing was committed/, "commit.mjs's route too");
});

test("an abort that failed is pressed again, rebase and merge; one that never works is said to be still open", { skip }, () => {
  const once = cases()["clash-abort-fails-once"], confirm = "Abort rebase:Discard changes and abort rebase";
  assert.deepEqual(once.pressed, ["Detected conflicts while rebase:Abort", confirm, "bar:Abort Rebase", confirm]); assert.match(once.failed, /Backed out: the files are as they were/);
  assert.equal(cases().clash.pressed.length, 2, "one that worked isn't pressed again");
  const m = cases()["merge-clash-abort-fails-once"]; assert.deepEqual(m.pressed.slice(2), ["bar:Abort Merge", "Warning:Yes"]); assert.match(m.failed, /Backed out/);
  const other = cases()["clash-other-window"]; assert.deepEqual(other.pressed, once.pressed, "an unrelated window doesn't stop it"); assert.deepEqual(other.open, ["Find Results"]);
  assert.equal(cases()["clash-main-held"].pressed.length, 2, "a box that holds the main window does");
  const never = cases()["clash-abort-never-works"];
  assert.match(never.failed, /backing the rebase out didn't finish \(its Abort was pressed 4 times\): it is still open/); assert.ok(never.seconds < 200);
});

const FAILS = (m) => `[Console]::Error.WriteLine('FAILED: ${m.replaceAll("'", "''")}'); exit 1`;
const COMBINED = "git commit -qam $Message; git rebase -q origin/main; ", PUSH = "git push -q origin main 2>$null; ";
// vc.mjs on real repositories: a checkout, its server, a stand-in sp-merge.ps1 whose work is body (run in the checkout),
// and a stand-in for the look at Studio Pro's windows. By default the server is one commit (theirs) ahead and b.txt is
// changed. older: a commit not yet pushed, under it; mine: "new" (only a new, untracked file) or "both"; level: the
// server isn't ahead; clean: no change on disk; stale: the server has older, but the tracking branch doesn't know;
// silent: the body breaks the remote, put back at the end; look: false when the windows can't be looked at. In a body,
// Open 'X' leaves a window open. limit: vc.mjs is stopped after so many ms.
async function vcRun(t, body, { step = "commit", older, mine, level, clean, stale, silent, look = true, was = [], limit = 120000 } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "combine-short-")), plugin = path.join(root, "plugin"), ws = path.join(root, "ws"), co = path.join(ws, "main"), passes = path.join(root, "pass"), wins = path.join(root, "windows.txt");
  t.after(() => removeTemp(root));
  for (const f of ["lib", "hooks", "skills", "rules", "lint"]) fs.cpSync(path.join(PLUGIN, f), path.join(plugin, f), { recursive: true });
  const g = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...a], { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  fs.writeFileSync(path.join(plugin, "skills/autonomous/scripts/sp-merge.ps1"), `param($Mpr, $Step, $Message, $Combine, [switch]$Local)\nif ($Step -eq 'check') { 'ready'; exit 0 }\nSet-Location '${co}'\nfunction Open($n) { Add-Content -LiteralPath '${wins}' $n }\n$env:GIT_AUTHOR_NAME = $env:GIT_COMMITTER_NAME = 't'; $env:GIT_AUTHOR_EMAIL = $env:GIT_COMMITTER_EMAIL = 't@example.com'\n${body}\n`);
  fs.writeFileSync(path.join(plugin, "lib/sign-in-box.ps1"), look ? `@{ ok = $true; pid = 1; signIn = $false; windows = @(Get-Content -LiteralPath '${wins}' | Where-Object { $_ } | ForEach-Object { "$_".ToString() }) } | ConvertTo-Json -Compress` : `'{"ok":false,"error":"not responding"}'`);
  fs.writeFileSync(wins, was.map((w) => `${w}\n`).join(""));
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true }); fs.mkdirSync(passes);
  g(root, "init", "-q", "--bare", "-b", "main", "server.git"); g(root, "clone", "-q", path.join(root, "server.git"), co); g(co, "checkout", "-q", "-B", "main");
  for (const f of ["App.mpr", "a.txt", "b.txt"]) fs.writeFileSync(path.join(co, f), "1");
  g(co, "add", "."); g(co, "commit", "-qm", "one"); g(co, "push", "-q", "-u", "origin", "main");
  if (!level) { fs.writeFileSync(path.join(co, "a.txt"), "theirs"); g(co, "commit", "-qam", "theirs"); g(co, "push", "-q"); g(co, "reset", "-q", "--hard", "HEAD~1"); }
  if (older) { fs.writeFileSync(path.join(co, "c.txt"), "older"); g(co, "add", "."); g(co, "commit", "-qm", "older"); }
  if (stale) { g(co, "push", "-q"); g(co, "update-ref", "refs/remotes/origin/main", "HEAD~1"); }
  if (!clean && mine !== "new") fs.writeFileSync(path.join(co, "b.txt"), "mine");
  if (mine) fs.writeFileSync(path.join(co, "New.mxunit"), "mine");
  for (const f of ["App.mpr"]) fs.utimesSync(path.join(co, f), new Date(Date.now() - 3600e3), new Date(Date.now() - 3600e3));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "T", checkoutDir: "main", mpr: "App.mpr", studioProVersion: "11.12.6" }));
  // a process whose name holds "studiopro" for the open check, and which no suite script would take for Studio Pro
  const exe = path.join(root, "fake-studiopro.exe"); fs.copyFileSync(path.join(process.env.SystemRoot, "System32", "PING.EXE"), exe);
  const fake = spawn(exe, ["-n", "180", "127.0.0.1"], { stdio: "ignore", windowsHide: true }), gone = new Promise((r) => fake.on("exit", r));
  const before = g(co, "rev-parse", "--short=10", "HEAD"), theirs = g(co, "ls-remote", "origin", "refs/heads/main").slice(0, 10);
  try {
    fs.writeFileSync(path.join(co, ".git", "info", "exclude"), "*.lock\n"); fs.writeFileSync(path.join(co, "App.mpr.lock"), JSON.stringify({ ProcessId: fake.pid }));
    process.env.MENDIX_VC_PASS_DIR = passes;
    try { issuePass(step, null, "rebase", ws); } finally { delete process.env.MENDIX_VC_PASS_DIR; }
    // not spawnSync: a listener in this process has to accept while vc.mjs runs
    const t0 = Date.now(), c = spawn("node", [path.join(plugin, "skills/version-control/scripts/vc.mjs"), step, ...(step === "commit" ? ["-m", "T-1: mine"] : [])], { cwd: ws, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, MENDIX_VC_PASS_DIR: passes } });
    let stdout = "", stderr = "", stopped = false; c.stdout.on("data", (d) => (stdout += d)); c.stderr.on("data", (d) => (stderr += d));
    const lim = setTimeout(() => { stopped = true; try { execFileSync("taskkill", ["/PID", String(c.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* ended */ } }, limit);
    const status = await new Promise((ok) => c.on("close", ok)); clearTimeout(lim);
    if (silent) g(co, "remote", "set-url", "origin", path.join(root, "server.git"));
    return { status, stdout, stderr, out: stdout + stderr, stopped, ms: Date.now() - t0, before, theirs, co, git: (...a) => g(co, ...a), head: g(co, "rev-parse", "--short=10", "HEAD"), server: g(co, "ls-remote", "origin", "refs/heads/main").slice(0, 10) };
  } finally { fake.kill(); await gone; }
}
const vcCommit = vcRun;

// each run is mostly waiting on git and PowerShell, so three go at once
describe("vc.mjs on real repositories", { concurrency: 3 }, () => {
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
  assert.match(r.stderr, /ended with "combined by rebase and pushed", but not all of that is proven\. Your changes ARE committed locally \(\w+\) but not pushed: never commit them again\. Push it \(vc\.mjs push\)/);
});

test("vc.mjs commit that failed after the server got it: said as pushed, never 'not pushed'", { skip }, async (t) => {
  const r = await vcRun(t, COMBINED + PUSH + FAILS("Studio Pro shows nothing to push. The work is combined here by rebase, not pushed"), { was: ["Find Results"] });
  assert.equal(r.status, 0, r.out); assert.equal(r.head, r.server);
  assert.match(r.stdout, /is level with the server, so it is committed and pushed: never commit or push it again\. Studio Pro's step ended with: Studio Pro shows nothing to push\. /);
  assert.doesNotMatch(r.out, /not pushed/);
});

test("vc.mjs commit, pushed and a colleague's push on top at once: a success", { skip }, async (t) => {
  const r = await vcRun(t, COMBINED + "git commit -q --allow-empty -m theirs2; " + PUSH + "git reset -q --hard HEAD~1; 'combined by rebase and pushed'");
  assert.equal(r.status, 0, r.out); assert.notEqual(r.head, r.server); assert.match(r.stdout, /on the server, with newer work on top/);
});

test("vc.mjs commit, by merge, and with older work here: this run's commit is told from the older one", { skip }, async (t) => {
  const m = await vcRun(t, "git commit -qam $Message; git merge -q --no-edit origin/main | Out-Null; " + PUSH + "'combined by merge and pushed'", { older: true });
  assert.equal(m.status, 0, m.out); assert.equal(m.head, m.server);
  const r = await vcRun(t, COMBINED + PUSH + "'combined by rebase and pushed'", { older: true });
  assert.equal(r.status, 0, r.out); assert.equal(r.head, r.server);
});

// the second review's states: this run made no commit, or left something, whatever Studio Pro's step said
const HELD = (work) => `git stash -q; git rebase -q origin/main; ${work}git stash pop -q | Out-Null; `, NEVER = /never commit/;
test("vc.mjs commit that made none, HEAD moved to a colleague's commit: never reported as mine", { skip }, async (t) => {
  for (const [move, how] of [["git merge -q --ff-only origin/main | Out-Null; ", null], ["git checkout -q --detach origin/main; ", /HEAD isn't on main any more/]]) {
    const r = await vcRun(t, move + FAILS("Studio Pro said nothing"), { mine: "new" });
    assert.equal(r.status, 1, r.out); assert.equal(r.head, r.theirs);
    assert.match(r.stderr, /This run made no commit: HEAD went from \w+ to \w+ with only commits that were here or on the server before/); assert.match(r.stderr, /Still changed on disk, so not committed: New\.mxunit/); assert.match(r.stderr, /Read git log and git status/);
    if (how) assert.match(r.stderr, how);
    assert.doesNotMatch(r.out, NEVER); assert.doesNotMatch(r.out, /committed and pushed/);
  }
});

test("vc.mjs commit that left a new file behind: named, exit 1, and no 'never commit again'", { skip }, async (t) => {
  for (const end of [FAILS("Studio Pro said nothing"), "'combined by rebase and pushed'"]) {
    const r = await vcRun(t, COMBINED + PUSH + end, { mine: "both" });
    assert.equal(r.status, 1, r.out); assert.match(r.stderr, /A commit with this message IS committed locally \(\w+\)\. Still changed on disk, so not committed: New\.mxunit\. The server has \w+/); assert.doesNotMatch(r.out, NEVER);
  }
});

test("vc.mjs commit where only an older commit was rebased, pushed or not: exit 1, this one isn't said to be made", { skip }, async (t) => {
  for (const [body, server] of [[HELD("") + FAILS("Studio Pro said nothing"), /The server doesn't have \w+/], [HELD(PUSH) + "'combined by rebase and pushed (the server has it, though Studio Pro''s own word for it was missed: x)'", /The server has \w+/]]) {
    const r = await vcRun(t, body, { older: true });
    assert.equal(r.status, 1, r.out); assert.notEqual(r.head, r.before); assert.match(r.stderr, /This run made no commit/); assert.match(r.stderr, /Still changed on disk, so not committed: b\.txt/); assert.match(r.stderr, server); assert.doesNotMatch(r.out, NEVER);
  }
});

test("vc.mjs commit, NOT-COMBINED but no commit in git: says so, not both", { skip }, async (t) => {
  const r = await vcRun(t, FAILS("NOT-COMBINED: Studio Pro made the commit but couldn't update the app"));
  assert.equal(r.status, 1); assert.match(r.stderr, /Studio Pro said it made the commit, but git shows none \(main is still at \w+\)[^\n]*Nothing was committed: [^\n]*run the commit again/);
});

test("vc.mjs commit, all landed but a window left open, or no look at them: exit 1, and what to close", { skip }, async (t) => {
  const stuck = "'combined by rebase and pushed (the server has it, though Studio Pro''s own word for it was missed: UNSAVED: x. Its Question window is still open in Studio Pro: press Cancel there)'";
  for (const [body, opts, say] of [["Open 'Rebase complete'; 'combined by rebase and pushed'", {}, /Still open in Studio Pro: Rebase complete\. Josh closes it/], [stuck, {}, /Still open in Studio Pro: Question\. Josh closes it/],
    ["'combined by rebase and pushed'", { look: false }, /windows couldn't be looked at, so one of the step's may be still open/]]) {
    const r = await vcRun(t, COMBINED + PUSH + body, opts);
    assert.equal(r.status, 1, r.out); assert.equal(r.head, r.server); assert.match(r.stderr, say); assert.match(r.stderr, /The server has \w+[^\n]*Nothing is left to push/); assert.doesNotMatch(r.out, /not pushed/);
  }
});

test("vc.mjs commit when the server stops answering: couldn't be told, on success and on failure", { skip }, async (t) => {
  const gone = COMBINED + "git remote set-url origin no-such-place; ";
  for (const body of [gone + "'combined by rebase and pushed'", gone + FAILS("Studio Pro said nothing")]) {
    const r = await vcRun(t, body, { silent: true });
    assert.equal(r.status, 1, r.out); assert.match(r.stderr, /never commit them again\. Whether it reached the server couldn't be told \(it couldn't be asked\)[^\n]*run vc\.mjs push/); assert.doesNotMatch(r.out, /not pushed/);
  }
});

// a server that takes the connection and never answers; left(): connections still held, given 10 s to close (a helper
// that wasn't stopped holds its own for minutes)
async function silentServer(t) {
  const open = new Set(), s = net.createServer((c) => { open.add(c); c.on("error", () => {}); c.on("close", () => open.delete(c)); });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); t.after(() => { for (const c of open) c.destroy(); s.close(); });
  return { url: `http://127.0.0.1:${s.address().port}/x.git`, left: async () => { for (let i = 0; i < 50 && open.size; i++) await new Promise((ok) => setTimeout(ok, 200)); return open.size; } };
}
test("vc.mjs with a server that never answers: what is known here first, then a bounded wait, and nothing left running", { skip }, async (t) => {
  const s = await silentServer(t);
  const r = await vcRun(t, COMBINED + `git remote set-url origin ${s.url}; ` + FAILS("Studio Pro said nothing"), { silent: true, limit: 90000 });
  assert.equal(r.stopped, false, r.out); assert.equal(r.status, 1); assert.match(r.stdout, /Here: HEAD went from \w+ to \w+; this run's commit: \w{10}; its files still changed on disk: none/);
  assert.match(r.stderr, /Whether it reached the server couldn't be told/); assert.doesNotMatch(r.out, /not pushed/);
  assert.equal(await s.left(), 0, "git's helper is stopped with it");
});

test("sp-merge.ps1's Server-State on real repositories: each answer, unpushed notes kept, a silent server bounded", { skip }, async (t) => {
  const s = await silentServer(t), root = fs.mkdtempSync(path.join(os.tmpdir(), "server-state-")); t.after(() => removeTemp(root));
  const c = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(PLUGIN, "test/fixtures/server-state-harness.ps1"), "-Scripts", SCRIPTS, "-Root", root, "-Silent", s.url], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "", err = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (err += d));
  assert.equal(await new Promise((ok) => c.on("close", ok)), 0, err);
  const got = JSON.parse(out); assert.ok(got.silentMs < 25000, `${got.silentMs} ms`); delete got.silentMs;
  assert.deepEqual(got, { level: "has", unpushed: "lacks", moved: "newer", rebased: "lacks", pushed: "has", newerOnTop: "has", detached: "has", unreachable: "unknown", movedWithNotes: "newer", note: "meta", silent: "unknown" });
  assert.equal(await s.left(), 0, "git's helper is stopped with it");
});

test("vc.mjs push: landed without its word, failed, already there, a window left, and a server that never answers", { skip }, async (t) => {
  const O = { step: "push", older: true, clean: true, level: true }, F = FAILS("Studio Pro shows nothing to push: x");
  const landed = await vcRun(t, PUSH + F, O); assert.equal(landed.status, 0, landed.out); assert.match(landed.stdout, /level with the server, so it is pushed: never push it again/);
  const left = await vcRun(t, PUSH + "Open 'Push changes'; " + F, O); assert.equal(left.status, 1, left.out); assert.match(left.stdout, /so it is pushed[^\n]*Still open in Studio Pro: Push changes: Josh closes it/);
  const failed = await vcRun(t, F, O); assert.equal(failed.status, 1); assert.equal(failed.server, failed.theirs); assert.match(failed.stderr, /shows nothing to push/); assert.doesNotMatch(failed.out, /so it is pushed/);
  const stale = await vcRun(t, F, { ...O, stale: true }); assert.equal(stale.status, 0, stale.out); assert.match(stale.stdout, /^nothing to push: the server already has \w+ on main/m);
  const s = await silentServer(t), hung = await vcRun(t, `git remote set-url origin ${s.url}; ` + F, { ...O, silent: true, limit: 90000 });
  assert.equal(hung.stopped, false, hung.out); assert.equal(hung.status, 1); assert.match(hung.stdout, /Here: HEAD is still \w+ on main/); assert.match(hung.stderr, /Whether it was pushed couldn't be told/);
});

test("vc.mjs pull whose local commit left something on disk: the pull stops and says so", { skip }, async (t) => {
  const r = await vcRun(t, "if ($Step -eq 'commit') { git commit -qam $Message; 'committed locally' } else { 'updated' }", { step: "pull", mine: "both" });
  assert.equal(r.status, 1, r.out); assert.match(r.stderr, /its files still changed on disk: New\.mxunit\. The pull didn't run/); assert.doesNotMatch(r.out, NEVER);
});

test("vc.mjs commit, unsaved changes on the second push or with the box stuck: the save command is there too", { skip }, async (t) => {
  const save = /Save the app first: powershell [^\n]*save-app\.ps1"/;
  const a = await vcRun(t, COMBINED + FAILS("UNSAVED: Studio Pro has unsaved changes in Page 'M.P'. The work is combined here by rebase, not pushed"));
  assert.equal(a.status, 1); assert.match(a.stderr, save); assert.match(a.stderr, /App\.mpr"\. Then: Push it \(vc\.mjs push\)/);
  const b = await vcRun(t, FAILS("UNSAVED: Studio Pro has unsaved changes in Page 'M.P'. Its Question window is still open in Studio Pro: press Cancel there"));
  assert.equal(b.status, 1); assert.match(b.stderr, save); assert.equal(b.head, b.before);
});
});
