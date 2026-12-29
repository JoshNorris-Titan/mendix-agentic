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
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { issuePass, untouched } from "../lib/vc-pass.mjs";
import { removeTemp } from "./temp-helpers.mjs";
import { standInOwner } from "./fixtures/stand-in-owner.mjs";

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
    ["branch-gone", /not pushed: the server has no branch main any more$/],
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

test("a commit whose combine never begins is pulled and pushed within half a minute, or says what is where (SPB-312)", { skip }, () => {
  for (const n of ["never-begun", "never-begun-crash-report"]) {
    const c = cases()[n]; assert.equal(c.failed, null, n); assert.match(c.result, /^combined by rebase and pushed \(the rebase hadn't begun 20 s after the commit/, n);
    assert.deepEqual(c.pressed, ["Commit:Commit and combine", "Pull:Rebase", "Pull:Pull", "Rebase complete:Push without testing", "Rebase complete:OK"], n); assert.equal(c.pulls, 1, n); assert.ok(c.seconds < 40, `${n}: ${c.seconds} s`);
  }
  for (const [n, why, within] of [["pull-greyed", /Studio Pro's Pull isn't available: Version Control > Pull\* is disabled$/, 100], ["dirty", /it wasn't pulled here because files have changed since the commit$/, 30], ["held", /a window holds Studio Pro \(Oops!\): close it there first$/, 30], ["other-branch", /the checkout isn't on main any more$/, 30]]) {
    const c = cases()[`never-begun-${n}`]; assert.match(c.failed, /^FAILED: NOT-COMBINED: Studio Pro made the commit but never began the rebase/, n); assert.match(c.failed, why, n);
    assert.equal(c.pulls + c.pushes, 0, n); assert.ok(c.seconds < within, `${n}: ${c.seconds} s`);
  }
});

test("a combine that is only slow is followed, never pulled a second time (SPB-312)", { skip }, () => {
  for (const n of ["begins-in-15s", "begins-while-pull-greyed", "going-with-its-window", "going-held-no-name"]) { const c = cases()[n]; assert.equal(c.failed, null, n); assert.match(c.result, /^combined by rebase and pushed/, n); assert.equal(c.pulls, 0, n); }
  assert.match(cases()["begins-while-pull-greyed"].result, /\(the rebase began late, by itself\)$/, "Pull was never pressed");
  const none = cases()["no-commit-made"]; assert.equal(none.pulls, 0, "no commit, so nothing to combine"); assert.doesNotMatch(none.failed, /made the commit/);
});

test("the checkout switched, edited or committed to after the look: neither pulled nor pushed, and said (SPB-312)", { skip }, () => {
  const why = { branch: /the checkout isn't on main any more/, files: /files have changed since the commit/, commit: /there are other commits here since/ };
  for (const k in why) {
    const g = cases()[`moves-greyed-${k}`]; assert.match(g.failed, /^FAILED: NOT-COMBINED: /, k); assert.match(g.failed, why[k], k); assert.equal(g.pulls + g.pushes, 0, k); assert.deepEqual(g.pressed, ["Commit:Commit and combine"], k);
    const c = cases()[`moves-combined-${k}`]; assert.match(c.failed, /^FAILED: Nothing was pushed, because .*The work is combined here by rebase, not pushed$/, k); assert.match(c.failed, why[k], k); assert.equal(c.pushes, 0, k); assert.equal(c.pressed.at(-1), "Rebase complete:Finish", k);
  }
  const w = cases()["moves-at-window"]; assert.match(w.failed, /^FAILED: NOT-COMBINED: .*isn't on main any more$/); assert.equal(w.pressed.at(-1), "Pull:Cancel");
});

test("a rebase that begins by itself as Pull is pressed is followed to its push (SPB-312)", { skip }, () => {
  const c = cases()["begins-as-pull-is-pressed"]; assert.equal(c.failed, null); assert.match(c.result, /^combined by rebase and pushed/); assert.ok(c.seconds < 40, `${c.seconds} s`); assert.deepEqual(c.pressed.slice(1), ["Rebase complete:Push without testing", "Rebase complete:OK"]);
});

test("a rebase that begins, or is over, between the last look and the press of Pull is followed, never called 'never began' (SPB-312)", { skip }, () => {
  const gaps = Object.keys(cases()).filter((n) => /^gap-/.test(n) && n !== "gap-done-no-window"); assert.equal(gaps.length, 11);
  for (const n of gaps) { const c = cases()[n]; assert.equal(c.failed, null, `${n}: ${c.failed}`); assert.match(c.result, /^combined by rebase and pushed/, n); assert.deepEqual(c.open, [], n); assert.ok(c.seconds < 40, `${n}: ${c.seconds} s`); }
  for (const n of gaps.filter((x) => /look|done/.test(x))) { assert.equal(cases()[n].pulls, 0, n); assert.match(cases()[n].result, /\(the rebase began late, by itself\)$/, n); }
  const w = cases()["gap-done-no-window"]; assert.equal(w.failed, "FAILED: The rebase is finished, and Studio Pro shows no window for its push. The work is combined here by rebase, not pushed"); assert.ok(w.seconds < 60, `${w.seconds} s`);
});

test("a window without a name that holds Studio Pro is one still going, whatever else is open; what is named is what holds it (SPB-312)", { skip }, () => {
  for (const n of ["going-held-find-results", "going-held-crash-report"]) { const c = cases()[n]; assert.equal(c.failed, null, `${n}: ${c.failed}`); assert.equal(c.result, "combined by rebase and pushed", n); assert.equal(c.pulls, 0, n); }
  assert.match(cases()["held-forever-no-name"].failed, /Open in Studio Pro: Find Results\. A window without a name holds Studio Pro\.$/);
  assert.match(cases()["held-by-crash-report"].failed, /a window holds Studio Pro \(Crash Report\): close it there first$/);
});

test("a commit under Studio Pro's own, or one made while its Push is greyed out, stops the pull and the push (SPB-312)", { skip }, () => {
  const a = cases()["moves-before-look"]; assert.match(a.failed, /^FAILED: NOT-COMBINED: .*there are other commits here since$/); assert.equal(a.pulls + a.pushes, 0);
  const b = cases()["moves-before-push"]; assert.equal(b.failed, "FAILED: there are other commits here since, so nothing more was sent. The work is combined here by rebase, not pushed"); assert.equal(b.pushes, 0);
});

test("a merge that never begins, or begins late, is made and pushed; one whose branch or commits changed is left open, uncommitted (SPB-312)", { skip }, () => {
  const m = cases()["merge-never-begun"]; assert.match(m.result, /^combined by merge and pushed \(the merge hadn't begun 20 s/, m.failed); assert.deepEqual(m.pressed.slice(1), ["Pull:Merge", "Pull:Pull", "bar:Commit", "Commit:CommitandPush"]);
  assert.match(cases()["merge-begins-in-gap"].result, /^combined by merge and pushed \(the merge began late, by itself\)$/); assert.equal(cases()["merge-begins-in-gap"].pulls, 0);
  for (const [k, why] of [["branch", "the checkout isn't on main any more"], ["commit", "there are other commits here since"]]) { const c = cases()[`merge-moves-${k}`]; assert.equal(c.failed, `FAILED: ${why}, so the merge wasn't committed or pushed: it is still open in Studio Pro for Josh to settle or abort`); assert.equal(c.pressed.at(-1), "Pull:Pull", k); }
});

test("a look at the checkout never writes git's index, so it can't meet Studio Pro's rebase at its lock (SPB-312)", { skip }, (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "no-lock-")), f = path.join(d, "f"), index = path.join(d, ".git", "index"); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const git = (...a) => { const r = spawnSync("git", ["-C", d, "-c", "user.name=T", "-c", "user.email=t@example.com", ...a], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
  git("init", "-q"); fs.writeFileSync(f, "x"); git("add", "f"); git("commit", "-qm", "x"); fs.utimesSync(f, 1e9, 1e9); const was = fs.readFileSync(index);
  const G = fs.readFileSync(path.join(PLUGIN, "skills", "autonomous", "scripts", "sp-merge.ps1"), "utf8").match(/^function G \{[\s\S]*?^\}/m)[0], p = path.join(d, ".git", "g.ps1"); fs.writeFileSync(p, `$checkout = '${d}'\n${G}\n"[$(G status --porcelain --untracked-files=no)] $LASTEXITCODE"; $null = G diff --name-only`);
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", p], { encoding: "utf8", windowsHide: true }); assert.match(r.stdout, /^\[\] 0/, r.stderr); assert.ok(fs.readFileSync(index).equals(was));
});

test("a Sign In box over the Commit window after the press is cancelled at once (SPB-306)", { skip }, () => {
  const c = cases()["sign-in-over-commit"]; assert.equal(c.pressed.at(-1), "Sign In:Cancel"); assert.ok(c.seconds < 10, `${c.seconds} s`);
});

const FAILS = (m) => `[Console]::Error.WriteLine('FAILED: ${m.replaceAll("'", "''")}'); exit 1`;
const COMBINED = "git commit -qam $Message; git rebase -q origin/main; ", PUSH = "git push -q origin main 2>$null; ";
// vc.mjs on real repositories: a checkout, its server, a stand-in sp-merge.ps1 whose work is body (run in the checkout),
// and a stand-in for the look at Studio Pro's windows. By default the server is one commit (theirs) ahead and b.txt is
// changed. older: a commit not yet pushed, under it; mine: "new" (only a new, untracked file) or "both"; level: the
// server isn't ahead; clean: no change on disk; stale: the server has older, but the tracking branch doesn't know;
// silent: the body breaks the remote ("first": it is broken from the start; an address: it is that one from the start), put back at the end; look: false when the windows can't be looked at. In a body,
// Open 'X' leaves a window open. look "later": only the first look (before the step) fails. setup: more state; message: the
// commit's. limit: vc.mjs is stopped after so many ms.
async function vcRun(t, body, { step = "commit", older, mine, level, clean, stale, silent, look = true, was = [], limit = 400000, message = "T-1: mine", setup, closed = false, late = 0, owners } = {}) {
  const step0 = step.split(" ")[0], root = fs.mkdtempSync(path.join(os.tmpdir(), "combine-short-")), plugin = path.join(root, "plugin"), ws = path.join(root, "ws"), co = path.join(ws, "main"), passes = path.join(root, "pass"), wins = path.join(root, "windows.txt");
  t.after(() => removeTemp(root));
  for (const f of ["lib", "hooks", "skills", "rules", "lint"]) fs.cpSync(path.join(PLUGIN, f), path.join(plugin, f), { recursive: true });
  const g = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...a], { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  fs.writeFileSync(path.join(plugin, "skills/autonomous/scripts/sp-merge.ps1"), `param($Mpr, $Step, $Message, $Combine, [switch]$Local)\nif ($Step -eq 'check') { 'ready'; exit 0 }\nSet-Location '${co}'\nfunction Open($n) { Add-Content -LiteralPath '${wins}' $n }\n$env:GIT_AUTHOR_NAME = $env:GIT_COMMITTER_NAME = 't'; $env:GIT_AUTHOR_EMAIL = $env:GIT_COMMITTER_EMAIL = 't@example.com'\n${body}\n`);
  fs.writeFileSync(path.join(plugin, "lib/sign-in-box.ps1"), look ? `@{ ok = $true; pid = 1; signIn = $false; windows = @(Get-Content -LiteralPath '${wins}' | Where-Object { $_ } | ForEach-Object { "$_".ToString() }) } | ConvertTo-Json -Compress` : `'{"ok":false,"error":"not responding"}'`);
  if (look === "later") fs.writeFileSync(path.join(plugin, "lib/sign-in-box.ps1"), `if (Test-Path '${wins}.seen') { ${fs.readFileSync(path.join(plugin, "lib/sign-in-box.ps1"), "utf8")} } else { Set-Content '${wins}.seen' 1; '{"ok":false}' }`);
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
  if (setup) await setup(g.bind(null, co), co, root);
  // owners: whose Studio Pro answers on the port, a word each time it is asked (fixtures/stand-in-owner.mjs)
  if (owners) { standInOwner(path.join(plugin, "lib")); fs.writeFileSync(path.join(root, "owners"), owners); }
  // late: every question to the server answered only after so many seconds
  if (late) g(co, "config", "remote.origin.uploadpack", `sleep ${late}; git-upload-pack`);
  // a process whose name holds "studiopro" for the open check, and which no suite script would take for Studio Pro
  const exe = path.join(root, "fake-studiopro.exe"); fs.copyFileSync(path.join(process.env.SystemRoot, "System32", "PING.EXE"), exe);
  const fake = spawn(exe, ["-n", "500", "127.0.0.1"], { stdio: "ignore", windowsHide: true }), gone = new Promise((r) => fake.on("exit", r));
  const before = g(co, "rev-parse", "--short=10", "HEAD"), theirs = g(co, "ls-remote", "origin", "refs/heads/main").slice(0, 10);
  if (typeof silent === "string") g(co, "remote", "set-url", "origin", silent === "first" ? "no-such-place" : silent);
  try {
    fs.writeFileSync(path.join(co, ".git", "info", "exclude"), "*.lock\n"); if (!closed) fs.writeFileSync(path.join(co, "App.mpr.lock"), JSON.stringify({ ProcessId: fake.pid }));
    process.env.MENDIX_VC_PASS_DIR = passes;
    try { issuePass(step0, step.split(" ")[1] ?? null, "rebase", ws); } finally { delete process.env.MENDIX_VC_PASS_DIR; }
    // not spawnSync: a listener in this process has to accept while vc.mjs runs
    const t0 = Date.now(), c = spawn("node", [path.join(plugin, "skills/version-control/scripts/vc.mjs"), ...step.split(" "), ...(step === "commit" ? ["-m", message] : [])], { cwd: ws, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, MENDIX_VC_PASS_DIR: passes, ...(owners ? { MX_TEST_OWNERS: path.join(root, "owners") } : {}) } });
    let stdout = "", stderr = "", stopped = false; c.stdout.on("data", (d) => (stdout += d)); c.stderr.on("data", (d) => (stderr += d));
    const lim = setTimeout(() => { stopped = true; try { execFileSync("taskkill", ["/PID", String(c.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* ended */ } }, limit);
    const status = await new Promise((ok) => c.on("close", ok)); clearTimeout(lim);
    if (silent) g(co, "remote", "set-url", "origin", path.join(root, "server.git"));
    return { status, stdout, stderr, out: stdout + stderr, stopped, ms: Date.now() - t0, before, theirs, co, git: (...a) => g(co, ...a), head: g(co, "rev-parse", "--short=10", "HEAD"), server: g(co, "ls-remote", "origin", "refs/heads/main").slice(0, 10) };
  } finally { fake.kill(); await gone; }
}
const vcCommit = vcRun;

// each run is mostly waiting on git and PowerShell, so three go at once
describe("vc.mjs on real repositories", { concurrency: 4 }, () => {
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

test("vc.mjs commit, all landed but a window left open: exit 1, and what to close", { skip }, async (t) => {
  const stuck = "'combined by rebase and pushed (the server has it, though Studio Pro''s own word for it was missed: UNSAVED: x. Its Question window is still open in Studio Pro: press Cancel there)'";
  for (const [body, opts, say] of [["Open 'Rebase complete'; 'combined by rebase and pushed'", {}, /Still open in Studio Pro: Rebase complete\. Josh closes it/], [stuck, {}, /Still open in Studio Pro: Question\. Josh closes it/]]) {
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

// the third review's ordinary successes: each must end 0. OKC: a plain commit and push, all changes, the message as given
const OKC = "[IO.File]::WriteAllText(\"$PWD\\.git\\m\", \"$Message\", (New-Object Text.UTF8Encoding($false))); git add -A; git commit -q -F .git/m; git push -q origin main 2>$null; 'committed'";
const w = (co, f, s) => fs.writeFileSync(path.join(co, f), s), hook = (co, n, s) => w(co, `.git/hooks/${n}`, `#!/bin/sh\n${s}\n`);
const openMerge = (pushed) => (g, co) => { g("checkout", "-q", "-b", "feat"); w(co, "a.txt", "feat"); g("commit", "-qam", "feat"); if (pushed) g("push", "-q", "origin", "feat"); g("checkout", "-q", "main"); w(co, "a.txt", "main"); g("commit", "-qm", "main side", "--", "a.txt"); if (pushed) g("push", "-q", "origin", "main"); try { g("merge", "feat"); } catch { /* the clash */ } w(co, "a.txt", "both"); g("add", "a.txt"); };
const AMEND = OKC.replace("commit -q", "commit -q --amend");
const ORDINARY = {
  "plain": {}, "quotes": { message: `T-1: say 'hi' & 100% \`tick\` $HOME` }, "several lines": { message: "T-1: first\n\nsecond line\r\n# hash line\n- dash  \n\n" }, "other letters": { message: "T-1: Größe, naïve 日本語 😀" },
  "spaces round it": { message: "  T-1: mine   " }, "git logs in another encoding": { message: "T-1: Größe", setup: (g) => g("config", "i18n.logOutputEncoding", "ISO-8859-1") },
  "renamed, removed, odd names": { setup: (g, co) => { w(co, "My file é.txt", "x"); g("mv", "a.txt", "a b.txt"); fs.unlinkSync(path.join(co, "b.txt")); w(co, "AM notes.txt", "x"); } },
  "an older commit with the same words": { older: true, message: "older" }, "a merge open": { clean: true, setup: openMerge(false) }, "a merge open, both sides pushed": { clean: true, setup: openMerge(true) },
  "an amend": { older: true, body: AMEND }, "an amend with the same words": { older: true, message: "older", body: AMEND },
  "a hook that adds a trailer": { setup: (g, co) => hook(co, "commit-msg", `printf '\\nChange-Id: I123\\n' >> "$1"`) }, "a hook that changes the file first": { setup: (g, co) => hook(co, "pre-commit", "echo x >> b.txt; git add b.txt") },
  "a file changed again after it": { setup: (g, co) => hook(co, "post-commit", "echo x >> b.txt"), say: /Changed again since the commit: b\.txt\./ },
  "windows that can't be looked at": { look: false, say: /Studio Pro's windows couldn't be looked at: look at Studio Pro before the next/ },
  "a window, but no look before the step": { look: "later", was: ["Find Results"], say: /Open in Studio Pro, perhaps since before the step \(it couldn't be looked at then\): Find Results\./ },
  "only a change in Studio Pro's memory": { clean: true, body: `Set-Content b.txt z; ${OKC}` }, "a server that takes 17 s": { late: 17 },
};
for (const [name, { body = OKC, say, ...o }] of Object.entries(ORDINARY)) test(`an ordinary commit ends 0: ${name}`, { skip }, async (t) => {
  const r = await vcRun(t, body, { level: true, ...o });
  assert.equal(r.status, 0, r.out); assert.equal(r.head, r.server); assert.match(r.stdout, /; pushed; /); if (say) assert.match(r.stdout, say); else assert.doesNotMatch(r.stdout, /Changed again|couldn't be looked at/);
});

test("an older commit that git merged with new work while rebasing it isn't taken for this run's", { skip }, async (t) => {
  const ten = (x, y) => `1\n2\n${x}\n4\n5\n6\n7\n8\n${y}\n10\n`;
  const setup = (g, co) => { g("stash", "-q"); g("reset", "-q", "--hard", "origin/main"); w(co, "t.txt", ten("a", "b")); g("add", "."); g("commit", "-qm", "base"); g("push", "-q"); w(co, "t.txt", ten("a2", "b")); g("commit", "-qam", "theirs"); g("push", "-q"); g("reset", "-q", "--hard", "HEAD~1"); w(co, "t.txt", ten("a", "b2")); g("commit", "-qam", "T-1: mine"); g("stash", "pop", "-q"); };
  const r = await vcRun(t, HELD(PUSH) + "'combined by rebase and pushed'", { setup });
  assert.equal(r.status, 1, r.out); assert.doesNotMatch(r.out, NEVER); assert.match(r.stderr, /Still changed on disk, so not committed: b\.txt/);
});

test("vc.mjs push and pull on a slow server end 0", { skip }, async (t) => {
  const push = await vcRun(t, "git push -q origin main 2>$null; 'pushed'", { step: "push", older: true, clean: true, level: true, late: 17 }); assert.equal(push.status, 0, push.out);
  const body = "if ($Step -eq 'commit') { git add -A; git commit -q -m $Message; git config remote.origin.uploadpack 'sleep 17; git-upload-pack'; 'committed locally' } else { git rebase -q origin/main; 'combined by rebase, not pushed' }";
  const pull = await vcRun(t, body, { step: "pull" }); assert.equal(pull.status, 0, pull.out); assert.doesNotMatch(pull.out, /moved/);
});

test("vc.mjs pull, the server silent after the local commit: says that, not that it moved", { skip }, async (t) => {
  const r = await vcRun(t, "git add -A; git commit -q -m $Message; git remote set-url origin no-such-place; 'committed locally'", { step: "pull", silent: true });
  assert.equal(r.status, 1, r.out); assert.match(r.stderr, /the server couldn't be asked whether its main moved while that ran, so the pull didn't run/);
});

test("vc.mjs branch: a name is free only when the server says so, and an existing branch is never moved", { skip }, async (t) => {
  const B = { step: "branch T-1", clean: true, level: true, closed: true, body: "" }, there = (g, co) => { g("push", "-q", "origin", "main:refs/heads/T-1"); try { g("update-ref", "-d", "refs/remotes/origin/T-1"); } catch { /* wasn't tracked */ } w(co, "a.txt", "newer"); g("commit", "-qam", "newer"); };
  const at = (r) => r.git("ls-remote", "origin", "refs/heads/T-1").slice(0, 10);
  const taken = await vcRun(t, "", { ...B, setup: there, late: 17 }); assert.equal(taken.status, 1, taken.out); assert.match(taken.stderr, /branch T-1 already exists/); assert.equal(at(taken), taken.server);
  const deaf = await vcRun(t, "", { ...B, silent: "first", setup: there }); assert.equal(deaf.status, 1); assert.match(deaf.stderr, /couldn't be asked whether it has a branch T-1, so nothing was created/); assert.equal(at(deaf), deaf.server); assert.equal(deaf.git("branch", "--list", "T-1"), "");
  // made on the server between the question and the push
  const raced = await vcRun(t, "", { ...B, setup: (g, co) => { there(g, co); g("push", "-q", "origin", ":refs/heads/T-1"); hook(co, "pre-push", "git -C \"$(git config remote.origin.url)\" branch T-1 main"); } }); assert.equal(raced.status, 1, raced.out); assert.match(raced.stderr, /couldn't publish T-1/); assert.equal(at(raced), raced.server); assert.equal(raced.git("rev-parse", "--abbrev-ref", "HEAD"), "main");
  const free = await vcRun(t, "", B); assert.equal(free.status, 0, free.out); assert.equal(at(free), free.head); assert.equal(free.git("rev-parse", "--abbrev-ref", "T-1@{u}"), "origin/T-1");
});

test("a lock file that stops the fetch is named and left alone; it isn't 'couldn't reach the server'", { skip }, async (t) => {
  const r = await vcRun(t, OKC, { setup: (g, co) => { g("update-ref", "refs/remotes/origin/main", "HEAD"); w(co, ".git/refs/remotes/origin/main.lock", ""); } });
  assert.equal(r.status, 1); assert.match(r.stderr, /a lock file stops git \([^)]*origin\/main\.lock\)[^\n]*nothing was deleted/); assert.doesNotMatch(r.stderr, /couldn't reach/); assert.ok(fs.existsSync(path.join(r.co, ".git/refs/remotes/origin/main.lock")));
});

test("a server that isn't reached: git's sign-in or the connection, whichever git's own words tell, else both", { skip }, async (t) => {
  // a server that wants a sign-in, and git with none saved, as on a Windows user who never signed in
  // in a process of its own: the tests beside this one copy the plugin and wait for git in this process, and on a busy machine a
  // server in here kept git waiting until that counted as no connection (SPB-311)
  const srv = spawn(process.execPath, ["-e", `require("http").createServer((q, r) => { r.writeHead(401, { "WWW-Authenticate": 'Basic realm="x"' }); r.end(); }).listen(0, "127.0.0.1", function () { console.log(this.address().port); })`], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true }); t.after(() => { srv.kill(); });
  const port = await new Promise((r, no) => { srv.stdout.once("data", (d) => r(Number(d))); srv.once("exit", () => no(new Error("the stand-in server ended"))); });
  const none = (g) => g("config", "credential.helper", ""), url = `http://127.0.0.1:${port}/x.git`, signIn = /sign-in to the server is missing or has expired for this Windows user: have Josh run git fetch in [^\n]*main in a terminal of his own, where git's sign-in window can open; then (run it|ask) again/;
  for (const o of [{}, { step: "branch T-1", closed: true, level: true, clean: true }]) {
    const r = await vcRun(t, OKC, { ...o, silent: url, setup: none }); assert.equal(r.status, 1, r.out); assert.match(r.stderr, signIn); assert.doesNotMatch(r.stderr, /check the connection|couldn't reach/);
  }
  const off = await vcRun(t, OKC, { silent: "http://127.0.0.1:9/x.git", setup: none }); assert.match(off.stderr, /couldn't reach the server .*; check the connection and run it again/); assert.doesNotMatch(off.stderr, /sign-in/);
  const either = await vcRun(t, OKC, { silent: "first" }); assert.match(either.stderr, /couldn't reach the server .*; check the connection; git's sign-in to the server may also be missing or have expired for this Windows user: have Josh run git fetch in /);
});
test("git's words for a missing or refused sign-in, and for no connection, are told apart", async () => {
  const { whyNoServer } = await import("../lib/net-git.mjs"), why = (list, want) => { for (const m of list) assert.equal(whyNoServer(m), want, m); };
  why(["fatal: Cannot prompt because user interactivity has been disabled.\nfatal: could not read Username for 'https://x': terminal prompts disabled", "fatal: Authentication failed for 'https://x/y.git/'", "fatal: unable to access 'https://x/': The requested URL returned error: 401"], "sign-in");
  why(["fatal: unable to access 'https://x/': Could not resolve host: x", "fatal: unable to access 'https://x/': Failed to connect to x port 443 after 1 ms: Could not connect to server", "fatal: the server didn't answer within 40 s"], "connection");
  why(["remote: Repository not found.", "fatal: 'x' does not appear to be a git repository", "", undefined], null);
});

// SPB-305
test("vc.mjs: the ignore lines Studio Pro adds as its Commit window opens go when no commit was made; the not-sent box is closed and named", { skip }, async (t) => {
  const OLD = "/deployment/\n*.mpr.lock\n*.mpr.bak\n", ig = (r) => fs.readFileSync(path.join(r.co, ".gitignore"), "utf8"), had = (g, co) => { w(co, ".gitignore", OLD); g("add", ".gitignore"); g("commit", "-qm", "ig"); g("push", "-q"); };
  const add = (lines) => `[IO.File]::AppendAllText((Join-Path (Get-Location) '.gitignore'), "${lines}"); `, no = FAILS("ERRORS: the app has errors, so nothing was committed");
  const r = await vcRun(t, add("/.svn/`r`n/App.mpr.lock`r`n") + no, { level: true, setup: had }); assert.equal(r.status, 1); assert.equal(r.head, r.before); assert.equal(ig(r), OLD, r.out);
  const none = await vcRun(t, add("/.svn/`r`n") + no, { level: true }); assert.match(none.stdout, /note: Studio Pro made a \.gitignore for its Commit window \(there was none\), and it was left there/); assert.equal(ig(none), "/.svn/\r\n");
  const mine = await vcRun(t, add("/mine/`n") + no, { level: true, setup: had }); assert.equal(ig(mine), `${OLD}/mine/\n`, "a line that isn't Studio Pro's stays");
  const box = "Studio Pro asked before committing: 'Your local changes have been committed successfully, but they could not be sent to the remote repository.'; it was NOT answered and is still open in Studio Pro";
  const n = await vcRun(t, "git commit -qam $Message; " + FAILS(box.replace(/'/g, "''")), { level: true, setup: (g, co, root) => w(path.join(root, "plugin/skills/autonomous/scripts"), "sp-commit.ps1", "param($Mpr, [switch]$Unsent)\nif ($Unsent -and $Mpr -like '*App.mpr') { 'Studio Pro made the commit, but its push didn''t go (it said: could not be sent)' }\n") });
  // the same box open since before the step is another step's: left alone
  const older = await vcRun(t, "git commit -qam $Message; " + FAILS(box.replace(/'/g, "''")), { level: true, was: ["Warning"], setup: (g, co, root) => w(path.join(root, "plugin/skills/autonomous/scripts"), "sp-commit.ps1", "param($Mpr, [switch]$Unsent)\nSet-Content -LiteralPath (Join-Path (Split-Path $Mpr) '../pressed') 1\n'closed it'\n") });
  assert.equal(fs.existsSync(path.join(older.co, "../pressed")), false); assert.doesNotMatch(older.out, /closed it/);
  assert.equal(n.status, 1); assert.match(n.stderr, /made the commit, but its push didn't go/); assert.doesNotMatch(n.stderr, /still open/i); assert.ok(n.stderr.includes(`Your changes ARE committed locally (${n.head}) but not pushed`), n.stderr);
});

// SPB-305: a commit that may still be under way takes .gitignore as it is
test("vc.mjs: the ignore lines stay while a commit can still come, and that is said; a long .gitignore is put back too", { skip }, async (t) => {
  const OLD = "/deployment/\n*.mpr.lock\n*.mpr.bak\n", ig = (r) => fs.readFileSync(path.join(r.co, ".gitignore"), "utf8"), had = (text) => (g, co) => { w(co, ".gitignore", text); g("add", ".gitignore"); g("commit", "-qm", "ig"); g("push", "-q"); };
  const ADD = "[IO.File]::AppendAllText((Join-Path (Get-Location) '.gitignore'), \"/.svn/`n\"); ", LEFT = /note: Studio Pro added lines to \.gitignore for its Commit window, and they were left there/;
  for (const [end, more] of [[FAILS("Studio Pro's commit didn't finish within 3 minutes (Committing still open)"), {}], [FAILS("No Commit window within 90 s"), {}], ["'committed and pushed'", {}], [FAILS("ERRORS: x"), { look: false }], ["Open 'Committing'; " + FAILS("ERRORS: x"), {}]]) {
    const r = await vcRun(t, ADD + end, { level: true, setup: had(OLD), ...more }); assert.equal(r.status, 1, r.out); assert.equal(ig(r), `${OLD}/.svn/\n`, end); assert.match(r.stdout, LEFT, end);
  }
  const long = OLD + "/some/long/folder/name/to/ignore/x.txt\n".repeat(900), r = await vcRun(t, ADD + FAILS("ERRORS: x"), { level: true, setup: had(long) }); assert.equal(ig(r), long); assert.doesNotMatch(r.stdout, LEFT);
});

// SPB-300. A connection that commits and pushes for real in the checkout; answer: its list of errors, believed when clean
async function overConnection(t, { answer = '("No problems found")', body = "throw 'the window was used'", how = null, saves, ...o } = {}) {
  const sent = []; let co, g;
  const { studioProNow } = await import("../lib/error-check.mjs"), srv = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => { const m = JSON.parse(b); if (m.id === undefined) return r.writeHead(202).end(); const n = m.params?.name, port = srv.address().port, state = path.join(co, "../.claude/state");
    fs.mkdirSync(state, { recursive: true }); fs.writeFileSync(path.join(state, "last-check.json"), JSON.stringify({ [studioProNow({ mprPath: path.join(co, "App.mpr"), mcpPort: port }, port)]: { steady: true, seenAt: Date.now() } }));
    let done = "";
    if (n === "execute_handler") { const a = m.params.arguments; sent.push(a.name); if (a.name === "vc_commit" && how) { const land = () => { g("add", "-A"); g("commit", "-qm", a.payload.message); }; if (how === "empty") { land(); return r.writeHead(200, { "Content-Type": "text/event-stream" }).end(); } if (how === "late") spawn("git", ["-C", co, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", "-c", "alias.late=!sleep 4 && git add -A && git commit -qm \"$LATE_MESSAGE\"", "late"], { stdio: "ignore", windowsHide: true, env: { ...process.env, LATE_MESSAGE: a.payload.message } }); /* a process of its own: another test here can block this one for longer than vc.mjs looks */
      return r.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { isError: true, content: [{ type: "text", text: "Error invoking tool 'vc_commit': Request did not receive a response within the configured timeout." }] } })); }
    if (a.name === "vc_commit") { g("add", "-A"); g("commit", "-qm", a.payload.message); done = "Committed successfully."; } else { g("push", "-q", "origin", "main"); done = "Push succeeded."; } }
    const text = done || (n === "query_handlers" ? JSON.stringify({ handlers: [{ name: "vc_commit" }, { name: "vc_push" }] }) : n === "read_file" ? "{}" : typeof answer === "function" ? answer(co) : answer);
    r.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: m.method === "initialize" ? { serverInfo: { version: "11.17.0" } } : m.method === "tools/list" ? { tools: [{ name: "execute_handler" }, { name: "query_handlers" }] } : { content: [{ type: "text", text }] } })); }); });
  srv.keepAliveTimeout = 60000; // node's own 5 s drops an idle one as the next call goes out, on a busy machine
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); t.after(() => { srv.close(); srv.closeAllConnections(); });
  const r = await vcRun(t, body, { level: true, owners: "own", ...o, setup: (git, dir, root) => { g = git; co = dir;
    // saves: a suite script changed M.A in this app, and this is what save-app.ps1 does about it before the commit
    if (saves) { const lib = path.join(root, "plugin/lib/model-writes.mjs"), text = fs.readFileSync(lib, "utf8"), all = /export function modelWrites\(mpr\) \{/; assert.match(text, all); fs.writeFileSync(lib, text.replace(all, '$& return [{ qname: "M.A" }];')); fs.writeFileSync(path.join(root, "plugin/skills/autonomous/scripts/save-app.ps1"), `param($Mpr, [switch]$ForCommit, $Changed, $Seconds)\n${saves}\n`); }
    const f = path.join(dir, "../.claude/mendix-project.json"); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, "utf8")), studioProVersion: "11.17.0", mcpPort: srv.address().port })); } });
  return { ...r, sent };
}
test("vc.mjs over the connection: an app with errors is refused before anything is sent; not known goes through the window, which asks", { skip }, async (t) => {
  const bad = await overConnection(t, { answer: '(problems (M.A Microflows$Microflow (error "Undefined variable." (End))) :check 4 :page (1 1 1))' });
  assert.equal(bad.status, 1); assert.match(bad.stderr, /REFUSED: the app has 1 error: Undefined variable\. Nothing was committed/, "one full stop"); assert.equal(bad.head, bad.before); assert.deepEqual(bad.sent, []);
  const odd = await overConnection(t, { answer: "(what?)", body: "git commit -qam $Message; git push -q; 'committed and pushed'" }); assert.equal(odd.status, 0, odd.out); assert.match(odd.stdout, /couldn't be told .*Commit window, which asks for itself/); assert.deepEqual(odd.sent, []);
});

test("vc.mjs over the connection: a commit that lands after its time-out or under a cut-off answer is waited for, and never called refused; a pull's own commit stops at an error", { skip }, async (t) => {
  for (const how of ["late", "empty"]) { const r = await overConnection(t, { how }); assert.equal(r.status, 1, r.out); assert.deepEqual(r.sent, ["vc_commit"]); assert.notEqual(r.head, r.before, how); assert.match(r.stderr, /Your changes ARE committed locally \(\w+\) but not pushed/, how); assert.doesNotMatch(r.out, /run the commit again|No commit yet/, how); }
  const none = await overConnection(t, { how: "never" }); assert.equal(none.head, none.before); assert.match(none.stderr, /didn't finish.*No commit yet, but Studio Pro may still make it.*Never run the commit again/);
  const pull = await overConnection(t, { step: "pull", level: false, answer: '(problems (M.A Microflows$Microflow (error "Undefined variable." (End))) :check 4 :page (1 1 1))' }); assert.equal(pull.status, 1); assert.match(pull.stderr, /the app has 1 error: Undefined variable\. Nothing was committed and the pull didn't run/); assert.deepEqual(pull.sent, []); assert.equal(pull.head, pull.before);
});

test("vc.mjs over the connection, after a suite script changed an open document: saved before the look for errors; a person's own work stops it, with no word to save it first (SPB-328)", { skip }, async (t) => {
  const ERR = '(problems (M.A Microflows$Microflow (error "Undefined variable." (End))) :check 4 :page (1 1 1))', MARK = "[IO.File]::WriteAllText((Join-Path (Split-Path -Parent $Mpr) '../saved'), '1'); \"saved: Microflow 'M.A'\"";
  const good = await overConnection(t, { saves: MARK }); assert.equal(good.status, 0, good.out); assert.match(good.stdout, /note: saved first, any edit of Josh's in it too, so tell him: Microflow 'M\.A'/); assert.deepEqual(good.sent, ["vc_commit", "vc_push"]);
  // the errors are those of the app as it was saved
  const answer = (co) => (fs.existsSync(path.join(co, "../saved")) ? ERR : '("No problems found")');
  const bad = await overConnection(t, { saves: MARK, answer }); assert.equal(bad.status, 1, bad.out); assert.match(bad.stderr, /the app has 1 error: Undefined variable\. Nothing was committed/); assert.deepEqual(bad.sent, []);
  for (const o of [{}, { step: "pull", level: false }]) {
    const no = await overConnection(t, { ...o, saves: "\"Studio Pro has unsaved changes in Page 'M.B', which the suite's scripts didn't make. Its question was answered Cancel\"; exit 3" });
    assert.equal(no.status, 1, no.out); assert.equal(no.head, no.before); assert.deepEqual(no.sent, []); assert.match(no.stderr, /Page 'M\.B'.*nothing was saved: name it to him and ask\. Only once he says.*Nothing was committed/); assert.doesNotMatch(no.out, /UNSAVED|Save the app first/);
  }
  const slow = await overConnection(t, { saves: "'too slow'; exit 4" }); assert.equal(slow.status, 1, slow.out); assert.deepEqual(slow.sent, []); assert.match(slow.stderr, /too slow.*run the commit again when the computer is less busy/);
});

test("vc.mjs: whose Studio Pro answers is proven before the check for errors, the commit and the push; another's gets nothing, one not proven gives way to the window", { skip }, async (t) => {
  const good = await overConnection(t); assert.equal(good.status, 0, good.out); assert.deepEqual(good.sent, ["vc_commit", "vc_push"]); assert.equal(good.head, good.server);
  // asked as it opens, before the errors, before the commit, before the push
  for (const [owners, sent] of [["other", []], ["own,other", []], ["own,own,other", []], ["own,own,own,other", ["vc_commit"]]]) {
    const r = await overConnection(t, { owners }); assert.equal(r.status, 1, r.out); assert.match(r.stderr, /served by another Studio Pro \(pid 9\)/, owners); assert.deepEqual(r.sent, sent, owners); assert.notEqual(r.head, r.server === r.head ? "" : r.server);
    if (sent.length) assert.match(r.stderr, /Your changes ARE committed locally \(\w+\) but not pushed/); else { assert.equal(r.head, r.before, owners); assert.match(r.stderr, /Nothing was committed/, owners); }
  }
  const WINDOW = "if ($Step -eq 'commit') { git commit -qam $Message }; git push -q origin main 2>$null; 'the window did it'";
  for (const [owners, sent] of [["unknown", []], ["own,unknown", []], ["own,own,unknown", []], ["own,own,own,unknown", ["vc_commit"]]]) {
    const r = await overConnection(t, { owners, body: WINDOW }); assert.equal(r.status, 0, r.out); assert.deepEqual(r.sent, sent, owners); assert.match(r.stdout, /the window did it/); assert.equal(r.head, r.server);
  }
  const O = { step: "push", older: true, clean: true }, push = await overConnection(t, { ...O, owners: "own,other" }); assert.equal(push.status, 1); assert.deepEqual(push.sent, []); assert.match(push.stderr, /another Studio Pro/);
  const pull = await overConnection(t, { step: "pull", level: false, owners: "other" }); assert.equal(pull.status, 1); assert.deepEqual(pull.sent, []); assert.match(pull.stderr, /another Studio Pro.*Nothing was committed and the pull didn't run/);
});

test("our fetch starts no clean-up; one stopped after its work was done counts as done", { skip }, async (t) => {
  const { fetchProblem } = await import("../lib/net-git.mjs"), r = await vcRun(t, OKC, { step: "branch T-9", closed: true, level: true, clean: true }), other = path.join(r.co, "..", "other");
  r.git("clone", "-q", r.git("config", "remote.origin.url"), other); r.git("-C", other, "commit", "-q", "--allow-empty", "-m", "x"); r.git("-C", other, "push", "-q", "origin", "main");
  r.git("config", "gc.auto", "1"); hook(r.co, "pre-auto-gc", "echo x > ran; exit 1"); hook(r.co, "reference-transaction", '[ "$1" = committed ] && sleep 60; exit 0');
  const tip = r.git("ls-remote", "origin", "refs/heads/main").split("\t")[0], t0 = Date.now();
  assert.equal(fetchProblem(r.co, { branch: "main", timeoutMs: 8000 }), null); assert.ok(Date.now() - t0 >= 8000, "it was stopped"); assert.equal(r.git("rev-parse", "origin/main"), tip);
  assert.ok(!fs.existsSync(path.join(r.co, "ran")) && !fs.existsSync(path.join(r.co, ".git/ran")));
});

test("an agent file is found whatever its place among the changes: tracked, first, in vc.mjs commit and in the direct route", { skip }, async (t) => {
  const { checkBefore } = await import("../lib/direct-vc.mjs");
  for (const f of ["CLAUDE.md", ".claude/settings.json"]) {
    // App.mpr unchanged and b.txt after it: the agent file is git's first entry
    const r = await vcRun(t, OKC, { level: true, setup: (g, co) => { g("stash", "-q"); fs.mkdirSync(path.join(co, ".claude"), { recursive: true }); w(co, f, "1"); g("add", "-f", f); g("commit", "-qm", "it"); g("push", "-q"); g("stash", "pop", "-q"); w(co, f, "2"); } });
    assert.equal(r.status, 1, r.out); assert.ok(r.stderr.includes(`and Studio Pro's commit would take them: ${f}.`), r.stderr); assert.equal(r.head, r.before);
    const no = checkBefore({ handler: "vc_commit", payload: { message: "T-1: x" }, project: { checkoutDir: r.co, mprPath: path.join(r.co, "App.mpr"), studioProVersion: "11.17.0" }, signIn: () => ({ state: "absent" }) });
    assert.equal(no.ok, false); assert.ok(no.reason.includes(f), no.reason);
  }
});

// a server that takes the connection and never answers; left(): connections still held, given 10 s to close (a helper
// that wasn't stopped holds its own for minutes)
async function silentServer(t) {
  const open = new Set(), s = net.createServer((c) => { open.add(c); c.resume(); c.on("error", () => {}); c.on("close", () => open.delete(c)); });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); t.after(() => { for (const c of open) c.destroy(); s.close(); });
  return { url: `http://127.0.0.1:${s.address().port}/x.git`, left: async () => { for (let i = 0; i < 50 && open.size; i++) await new Promise((ok) => setTimeout(ok, 200)); return open.size; } };
}
test("vc.mjs with a server that never answers: what is known here first, then a bounded wait, and nothing left running", { skip }, async (t) => {
  const s = await silentServer(t);
  const r = await vcRun(t, COMBINED + `git remote set-url origin ${s.url}; ` + FAILS("Studio Pro said nothing"), { silent: true });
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
  assert.deepEqual(got, { level: "has", unpushed: "lacks", moved: "newer", rebased: "lacks", pushed: "has", newerOnTop: "has", gone: "gone", detached: "has", unreachable: "unknown", movedWithNotes: "newer", note: "meta", silent: "unknown" });
  assert.equal(await s.left(), 0, "git's helper is stopped with it");
});

test("vc.mjs push: landed without its word, failed, already there, a window left, and a server that never answers", { skip }, async (t) => {
  const O = { step: "push", older: true, clean: true, level: true }, F = FAILS("Studio Pro shows nothing to push: x");
  const landed = await vcRun(t, PUSH + F, O); assert.equal(landed.status, 0, landed.out); assert.match(landed.stdout, /level with the server, so it is pushed: never push it again/);
  const left = await vcRun(t, PUSH + "Open 'Push changes'; " + F, O); assert.equal(left.status, 1, left.out); assert.match(left.stdout, /so it is pushed[^\n]*Still open in Studio Pro: Push changes: Josh closes it/);
  const failed = await vcRun(t, F, O); assert.equal(failed.status, 1); assert.equal(failed.server, failed.theirs); assert.match(failed.stderr, /shows nothing to push/); assert.doesNotMatch(failed.out, /so it is pushed/);
  const stale = await vcRun(t, F, { ...O, stale: true }); assert.equal(stale.status, 0, stale.out); assert.match(stale.stdout, /^nothing to push: the server already has \w+ on main/m);
  const s = await silentServer(t), hung = await vcRun(t, `git remote set-url origin ${s.url}; ` + F, { ...O, silent: true });
  assert.equal(hung.stopped, false, hung.out); assert.equal(hung.status, 1); assert.match(hung.stdout, /Here: HEAD is still \w+ on main/); assert.match(hung.stderr, /Whether it was pushed couldn't be told/);
});

test("vc.mjs pull whose local commit left something on disk: the pull stops and says so", { skip }, async (t) => {
  const r = await vcRun(t, "if ($Step -eq 'commit') { git commit -qam $Message; 'committed locally' } else { 'updated' }", { step: "pull", mine: "both" });
  assert.equal(r.status, 1, r.out); assert.match(r.stderr, /its files still changed on disk: New\.mxunit\. The pull didn't run/); assert.doesNotMatch(r.out, NEVER);
});

test("vc.mjs commit, unsaved changes on the second push or with the box stuck: the save command is there too", { skip }, async (t) => {
  const save = /Save the app first: powershell [^\n]*save-app\.ps1"/;
  const a = await vcRun(t, COMBINED + FAILS("UNSAVED: Studio Pro has unsaved changes in Page 'M.P'. The work is combined here by rebase, not pushed"));
  assert.equal(a.status, 1); assert.match(a.stderr, save); assert.match(a.stderr, /App\.mpr" -ForCommit\. It saves every open document: [^\n]*ask him first\. Then: Push it \(vc\.mjs push\)/);
  const b = await vcRun(t, FAILS("UNSAVED: Studio Pro has unsaved changes in Page 'M.P'. Its Question window is still open in Studio Pro: press Cancel there"));
  assert.equal(b.status, 1); assert.match(b.stderr, save); assert.equal(b.head, b.before);
});
});
