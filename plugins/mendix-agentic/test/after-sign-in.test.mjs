// SPB-243: after sp-merge.ps1 cancelled Studio Pro's Sign In box and failed the step, Studio Pro carried on against a
// file:// remote (11.12.2, 11.17.0: a push reached the server, a pull moved HEAD, a held commit was made;
// planning/reviews/SPB-203-evidence). vc.mjs now waits a bounded time for git to settle and says what git shows
// (lib/after-sign-in.mjs). Each test builds a checkout with a local bare remote; "Studio Pro carrying on" is a stand-in
// child process that pushes, pulls or commits with git a moment after the wait starts, so the wait has to catch it.
// Nothing here opens Studio Pro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describeAfterSignIn, gitView, metSignIn, waitForGit, windowsLeft } from "../lib/after-sign-in.mjs";
import { removeTemp, stopChild } from "./temp-helpers.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
// The wait's own clock: a second a look, and the stand-in that carries on starts when its delay is over on that clock, which
// stands still until it is done. By the machine's clock a busy one took longer to start node and git than the quiet time, so
// the wait ended before anything had moved, or everything had moved before the first look (SPB-311). A wait that doesn't wait
// ends before the stand-in starts.
const FAST = { quietMs: 4000, maxMs: 30000, pollMs: 1000 };
let going = null, clock = 0;
const ownClock = { now: () => clock, sleep: async (ms) => { clock += ms; if (going && clock >= going.at) { going.start(); await going.done; going = null; } } };

function setup() {
  going = null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "after-sign-in-"));
  const server = path.join(dir, "server.git");
  git(dir, "init", "-q", "--bare", "-b", "main", server);
  const clone = (name) => {
    const d = path.join(dir, name);
    if (!fs.existsSync(d)) {
      git(dir, "clone", "-q", server, d);
      git(d, "config", "user.email", `${name}@example.com`); git(d, "config", "user.name", name);
      git(d, "config", "pull.rebase", "false");
    }
    return d;
  };
  const app = path.join(dir, "app");
  fs.mkdirSync(app);
  git(app, "init", "-q", "-b", "main");
  git(app, "config", "user.email", "t@example.com"); git(app, "config", "user.name", "Test");
  fs.writeFileSync(path.join(app, "App.mpr"), "index");
  git(app, "add", "-A"); git(app, "commit", "-q", "-m", "init");
  git(app, "remote", "add", "origin", server);
  git(app, "push", "-q", "-u", "origin", "main");
  const commit = (d, name) => { fs.writeFileSync(path.join(d, `${name}.txt`), name); git(d, "add", "-A"); git(d, "commit", "-q", "-m", name); return git(d, "rev-parse", "HEAD"); };
  // someone else's push: the server moves on
  const theirs = (name = "theirs") => { const o = clone("other"); git(o, "pull", "-q"); commit(o, name); git(o, "push", "-q"); return git(o, "rev-parse", "HEAD"); };
  const view = gitView(app, "main");
  return { dir, app, server, commit, theirs, view, done: () => removeTemp(dir) };
}
// "Studio Pro carrying on": git commands run in the checkout after delayMs of the wait's clock, in a child process
function carryOn(cwd, delayMs, cmds) {
  const script = `process.stdin.once("data", () => { const { execFileSync } = require("node:child_process"); for (const c of ${JSON.stringify(cmds)}) execFileSync("git", ["-C", ${JSON.stringify(cwd)}, ...c], { stdio: "ignore" }); process.exit(0); });`;
  const child = spawn(process.execPath, ["-e", script], { stdio: ["pipe", "ignore", "ignore"] });
  child.done = new Promise((r) => child.on("exit", r));
  going = { at: clock + delayMs, start: () => child.stdin.write("go\n"), done: child.done };
  return child;
}
async function after(w, step, before, opts = {}) {
  const r = await waitForGit(w.view.read, { ...FAST, ...ownClock });
  return { ...r, ...describeAfterSignIn(step, before, r.state, { branch: "main", has: w.view.has, count: w.view.count, settled: r.settled, waitedSec: Math.round(r.waitedMs / 1000), ...opts }) };
}

test("push LANDED after the box was cancelled: said plainly, not reported as failed", async () => {
  const w = setup();
  let c;
  try {
    const mine = w.commit(w.app, "mine");
    const before = w.view.read();
    assert.notEqual(before.server, mine);
    c = carryOn(w.app, 1200, [["push", "-q", "origin", "main"]]);
    const r = await after(w, "push", before);
    assert.equal(r.outcome, "landed", r.text);
    assert.equal(r.state.server, mine);
    assert.match(r.text, /^PUSHED after the sign-in box was cancelled: Studio Pro carried on, and the server's main is now [0-9a-f]{10} \(was [0-9a-f]{10}\), level with the checkout/);
    assert.equal(r.settled, true);
  } finally { await stopChild(c); await c?.done; w.done(); }
});

test("push NOT landed: says nothing was pushed, after the bounded wait", async () => {
  const w = setup();
  try {
    w.commit(w.app, "mine");
    const before = w.view.read();
    const r = await after(w, "push", before);
    assert.equal(r.outcome, "nothing", r.text);
    assert.match(r.text, /^nothing was pushed: the server's main is still [0-9a-f]{10}/);
    assert.ok(r.waitedMs >= FAST.quietMs && r.waitedMs < FAST.maxMs, `waited ${r.waitedMs} ms`);
  } finally { w.done(); }
});

test("pull LANDED (clean, fast-forward) after the box was cancelled", async () => {
  const w = setup();
  let c;
  try {
    const tip = w.theirs();
    const before = w.view.read();
    assert.equal(before.server, tip);
    c = carryOn(w.app, 1200, [["fetch", "-q", "origin"], ["merge", "-q", "--ff-only", "origin/main"]]);
    const r = await after(w, "pull", before);
    assert.equal(r.outcome, "landed", r.text);
    assert.equal(r.state.head, tip);
    assert.match(r.text, /^PULLED after the sign-in box was cancelled: Studio Pro carried on, and main is now at [0-9a-f]{10} \(was [0-9a-f]{10}\) with the server's [0-9a-f]{10} in it; nothing pushed/);
  } finally { await stopChild(c); await c?.done; w.done(); }
});

test("pull with work on both sides LANDED by rebase after the box was cancelled (the 11.12.2 case)", async () => {
  const w = setup();
  let c;
  try {
    const tip = w.theirs();
    w.commit(w.app, "mine");
    const before = w.view.read();
    c = carryOn(w.app, 1200, [["fetch", "-q", "origin"], ["rebase", "-q", "origin/main"]]);
    const r = await after(w, "pull", before, { how: "rebase", windowsNow: [] });
    assert.equal(r.outcome, "landed", r.text);
    assert.ok(w.view.has(tip, r.state.head));
    assert.match(r.text, /in it, combined by rebase; nothing pushed/);
  } finally { await stopChild(c); await c?.done; w.done(); }
});

test("pull NOT landed: says nothing was pulled", async () => {
  const w = setup();
  try {
    w.theirs();
    const before = w.view.read();
    const r = await after(w, "pull", before);
    assert.equal(r.outcome, "nothing", r.text);
    assert.match(r.text, /^nothing was pulled: main is still at [0-9a-f]{10}, without the server's [0-9a-f]{10}/);
  } finally { w.done(); }
});

test("commit: landed and pushed, landed but not pushed, landed locally, and nothing", async () => {
  const w = setup();
  let c;
  try {
    fs.writeFileSync(path.join(w.app, "change.txt"), "x");
    let before = w.view.read();
    c = carryOn(w.app, 800, [["add", "-A"], ["commit", "-q", "-m", "held commit"], ["push", "-q", "origin", "main"]]);
    let r = await after(w, "commit", before);
    await c.done;
    assert.equal(r.outcome, "landed", r.text);
    assert.match(r.text, /^COMMITTED AND PUSHED after the sign-in box was cancelled/);

    fs.writeFileSync(path.join(w.app, "change2.txt"), "x");
    before = w.view.read();
    c = carryOn(w.app, 800, [["add", "-A"], ["commit", "-q", "-m", "held commit 2"]]);
    r = await after(w, "commit", before);
    await c.done;
    assert.equal(r.outcome, "half", r.text);
    assert.match(r.text, /^COMMITTED after the sign-in box was cancelled[^]*but NOT pushed[^]*Never commit again: push it \(vc\.mjs push\)/);

    fs.writeFileSync(path.join(w.app, "change3.txt"), "x");
    before = w.view.read();
    c = carryOn(w.app, 800, [["add", "-A"], ["commit", "-q", "-m", "local"]]);
    r = await after(w, "commit", before, { local: true });
    await c.done;
    assert.equal(r.outcome, "landed", r.text);
    assert.match(r.text, /^COMMITTED LOCALLY after the sign-in box was cancelled[^]*not pushed/);

    before = w.view.read();
    r = await after(w, "commit", before);
    assert.equal(r.outcome, "nothing", r.text);
    assert.match(r.text, /^nothing was committed: main is still at/);
  } finally { await stopChild(c); w.done(); }
});

test("git moving some other way is 'unsure', never 'nothing' or 'landed'", () => {
  const b = { head: "a".repeat(40), server: "b".repeat(40) };
  // someone else pushed while our push was held: the server moved, but not to the checkout
  assert.equal(describeAfterSignIn("push", b, { head: b.head, server: "c".repeat(40) }).outcome, "unsure");
  // HEAD moved without the server's commit in it
  assert.equal(describeAfterSignIn("pull", b, { head: "d".repeat(40), server: b.server }, { has: () => false }).outcome, "unsure");
  // no commit here, but the server moved
  assert.equal(describeAfterSignIn("commit", b, { head: b.head, server: "e".repeat(40) }).outcome, "unsure");
  // the server couldn't be read afterwards: not "nothing"
  assert.equal(describeAfterSignIn("push", b, { head: b.head, server: null }).outcome, "unsure");
});

test("the wait is bounded: git still changing (or a rebase open) at the bound is 'unsure', never 'nothing'", async () => {
  let t = 0, n = 0;
  const now = () => t, sleep = async (ms) => { t += ms; };
  // HEAD changes every poll: never quiet
  const r = await waitForGit(() => ({ head: String(n++), server: "s", open: false }), { quietMs: 10_000, maxMs: 60_000, pollMs: 1_000, now, sleep });
  assert.equal(r.settled, false);
  assert.equal(r.waitedMs, 60_000);
  t = 0;
  const o = await waitForGit(() => ({ head: "h", server: "s", open: true }), { now, sleep });
  assert.equal(o.settled, false, "a rebase or merge still open isn't settled");
  t = 0;
  const q = await waitForGit(() => ({ head: "h", server: "s", open: false }), { now, sleep });
  assert.deepEqual([q.settled, q.waitedMs], [true, 10_000], "nothing moving: 10 s quiet, then read");
  const b = { head: "a", server: "b" };
  const d = describeAfterSignIn("push", b, { ...b }, { settled: false });
  assert.equal(d.outcome, "unsure");
  assert.match(d.text, /still changing[^]*Read git log/);
});

test("metSignIn knows sp-merge.ps1's two sign-in failures, not the 11.17 connection's box-first refusal", () => {
  const before = "FAILED: Studio Pro asks to sign in to the version control server; sign in once in Studio Pro with 'Keep me signed in', then ask again";
  const started = "FAILED: the step didn't finish: Studio Pro asked to sign in to the version control server after the step had started, and the box was cancelled, so Studio Pro may still finish it: check git log and the server before running it again. Sign in once in Studio Pro with 'Keep me signed in'. Studio Pro's Information window may be still open (left as it is): look at Studio Pro and deal with it there first.";
  assert.equal(metSignIn(before), true);
  assert.equal(metSignIn(started), true);
  assert.equal(metSignIn("FAILED: answer Studio Pro's sign-in box first: Studio Pro shows its version-control sign-in box"), false);
  assert.equal(metSignIn("FAILED: the rebase didn't finish in time; look at Studio Pro."), false);
  assert.equal(windowsLeft(started), "Studio Pro's Information window may be still open (left as it is)");
  assert.equal(windowsLeft(before), "");
  assert.equal(windowsLeft(`${started.replace(/: look at Studio Pro and deal with it there first\.$/, "")}: look at Studio Pro and deal with it there first. Studio Pro's Commit window was still open after 3 minutes`),
    "Studio Pro's Information window may be still open (left as it is); Studio Pro's Commit window was still open after 3 minutes");
});

// vc.mjs is driven by the guard's pass and a running Studio Pro, so its wiring is checked in its source
test("vc.mjs reads git after a cancelled box for commit, push and pull (and the commit a pull makes first)", () => {
  const s = fs.readFileSync(path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs"), "utf8");
  assert.match(s, /from "..\/..\/..\/lib\/after-sign-in.mjs"/);
  const part = (a, b) => s.slice(s.indexOf(a), b ? s.indexOf(b) : undefined);
  const commit = part('if (step === "commit") {', '} else if (step === "push") {');
  const push = part('} else if (step === "push") {', '} else if (step === "pull") {');
  const pull = part('} else if (step === "pull") {', "  if (!name) refuse(");
  for (const [name, body, n] of [["commit", commit, 1], ["push", push, 1], ["pull", pull, 2]]) {
    assert.equal((body.match(/metSignIn\(/g) || []).length, n, name);
    assert.match(body, /afterSignIn\(/, name);
  }
});

// ---- review round 1 ----
const STARTED = "FAILED: the step didn't finish: Studio Pro asked to sign in to the version control server after the step had started, and the box was cancelled, so Studio Pro may still finish it: check git log and the server before running it again. Sign in once in Studio Pro with 'Keep me signed in'";
const PRE = "FAILED: Studio Pro asks to sign in to the version control server; sign in once in Studio Pro with 'Keep me signed in', then ask again";
const sha = (c) => c.repeat(40);
const B = { head: sha("a"), onBranch: true, server: sha("b"), open: false };

test("(M1) landed, but a window the step left is still open: 'landed-open', not plain landed", () => {
  const failed = `${STARTED}. Studio Pro's Information window may be still open (left as it is): look at Studio Pro and deal with it there first`;
  const r = describeAfterSignIn("push", B, { ...B, server: B.head }, { branch: "main", failed });
  assert.equal(r.outcome, "landed-open", r.text);
  assert.match(r.text, /^PUSHED after the sign-in box was cancelled[^]*But Studio Pro's Information window may be still open \(left as it is\): Josh closes it in Studio Pro before the next version-control step$/);
  const p = describeAfterSignIn("pull", B, { ...B, head: B.server }, { branch: "main", failed: `${STARTED}. Studio Pro's Rebase complete window may be still open (left as it is): look at Studio Pro and deal with it there first`, has: () => true });
  assert.equal(p.outcome, "landed-open", p.text);
  // no window named: plain landed
  assert.equal(describeAfterSignIn("push", B, { ...B, server: B.head }, { failed: STARTED }).outcome, "landed");
});

test("(M2) git quiet but the step had started: 'unsure' (may still finish), never 'nothing'; a box before the step began stays 'nothing'", () => {
  for (const step of ["push", "pull", "commit"]) {
    const r = describeAfterSignIn(step, B, { ...B }, { branch: "main", failed: STARTED });
    assert.equal(r.outcome, "unsure", `${step}: ${r.text}`);
    assert.match(r.text, new RegExp(`^nothing has been \\w+ yet: [^]*Studio Pro may still finish it: never run the ${step} again`), step);
  }
  const held = describeAfterSignIn("commit", B, { ...B }, { failed: `${STARTED}. Studio Pro's Commit window was still open after 3 minutes` });
  assert.equal(held.outcome, "unsure", held.text);
  assert.match(held.text, /Commit window was still open after 3 minutes[^]*never run the commit again/);
  // the box at the Commit window, before anything: nothing done
  assert.equal(describeAfterSignIn("commit", B, { ...B }, { failed: PRE }).outcome, "nothing");
  // ... unless a window couldn't be closed
  assert.equal(describeAfterSignIn("commit", B, { ...B }, { failed: `${PRE}. Studio Pro's Commit window is still open: look at Studio Pro and deal with it there first` }).outcome, "unsure");
});

test("(L1) a detached HEAD left at the server's commit, the branch unmoved: 'unsure', not PULLED", async () => {
  const w = setup();
  try {
    w.theirs();
    const before = w.view.read();
    assert.equal(before.onBranch, true);
    git(w.app, "fetch", "-q", "origin"); git(w.app, "checkout", "-q", "--detach", "origin/main");
    const r = await after(w, "pull", before);
    assert.equal(r.state.head, before.head, "the branch's own ref, not HEAD");
    assert.equal(r.outcome, "unsure", r.text);
    assert.match(r.text, /HEAD isn't on main any more/);
  } finally { w.done(); }
});

test("(L2) a combining pull that lost the local work (reset to the server's commit): 'unsure', not PULLED", async () => {
  const w = setup();
  try {
    w.theirs();
    w.commit(w.app, "mine");
    const before = w.view.read();
    git(w.app, "fetch", "-q", "origin"); git(w.app, "reset", "-q", "--hard", "origin/main");
    for (const how of ["rebase", "merge"]) {
      const r = await after(w, "pull", before, { how });
      assert.equal(r.outcome, "unsure", `${how}: ${r.text}`);
      assert.match(r.text, /isn't on top of it/);
    }
  } finally { w.done(); }
});

test("(L3, L4) not settled, or a rebase or merge still open: 'unsure', even when it looks landed", () => {
  assert.equal(describeAfterSignIn("push", B, { ...B, server: B.head }, { settled: false }).outcome, "unsure");
  assert.equal(describeAfterSignIn("commit", B, { ...B, head: sha("c"), server: sha("c") }, { settled: false }).outcome, "unsure");
  const o = describeAfterSignIn("pull", B, { ...B, head: B.server, open: true }, { has: () => true });
  assert.equal(o.outcome, "unsure");
  assert.match(o.text, /a rebase or merge is still open/);
});

test("(L5) a commit made but the server not readable: 'unsure', never 'NOT pushed'; NOT pushed says pull first if the server is ahead", () => {
  const onTop = (a, b) => a === b || (a === B.head && b === sha("c"));
  const u = describeAfterSignIn("commit", B, { ...B, head: sha("c"), server: null }, { branch: "main", has: onTop });
  assert.equal(u.outcome, "unsure");
  assert.match(u.text, /the server's main couldn't be read/);
  const h = describeAfterSignIn("commit", B, { ...B, head: sha("c") }, { branch: "main", has: onTop });
  assert.equal(h.outcome, "half");
  assert.match(h.text, /NOT pushed[^]*push it \(vc\.mjs push\); if the server is ahead, pull first/);
  // a local commit doesn't need the server
  assert.equal(describeAfterSignIn("commit", B, { ...B, head: sha("c"), server: null }, { local: true, has: onTop }).outcome, "landed");
});

test("(L6) git calls are bounded and can't prompt; a server that can't be read is null", () => {
  const src = fs.readFileSync(path.join(PLUGIN, "lib", "after-sign-in.mjs"), "utf8");
  assert.match(src, /timeoutMs = 15_000/);
  assert.match(src, /GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never"/);
  assert.match(src, /timeout: timeoutMs/);
  const w = setup();
  try {
    const v = gitView(w.app, "main", { remote: "no-such-remote" });
    assert.equal(v.read().server, null);
    assert.equal(gitView(w.app, "main", { timeoutMs: 1 }).read().server, null, "a call past its limit counts as not read");
  } finally { w.done(); }
});

test("vc.mjs: landed-open is said as done and exits 1, for commit, push and pull", () => {
  const s = fs.readFileSync(path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs"), "utf8");
  assert.match(s, /const landedOpen = \(a, extra = ""\) => \{ console\.log\([^)]*\); process\.exit\(1\); \}/);
  assert.equal((s.match(/a\.outcome === "landed-open"/g) || []).length, 4, "commit, push, the pull's local commit, the pull");
  assert.match(s, /process\.exit\(a\.outcome === "landed" \? 0 : 1\)/);
  assert.match(s, /failed, has: view\.has, count: view\.count/);
});

// ---- review round 2 ----
// a view that also reads the changed files, as vc.mjs's for a commit
async function afterCommit(w, before, opts = {}) {
  const v = gitView(w.app, "main", { changes: true });
  const r = await waitForGit(v.read, { ...FAST, ...ownClock });
  return { ...r, ...describeAfterSignIn("commit", before, r.state, { branch: "main", has: v.has, count: v.count, settled: r.settled, waitedSec: Math.round(r.waitedMs / 1000), ...opts }) };
}
const readChanged = (w) => gitView(w.app, "main", { changes: true }).read();

test("(round 2) a cancelled commit whose pull half only fast-forwarded: 'unsure', never COMMITTED AND PUSHED", async () => {
  const w = setup();
  let c;
  try {
    w.theirs();
    fs.writeFileSync(path.join(w.app, "App.mpr"), "changed");
    const before = readChanged(w);
    assert.deepEqual(before.changed, ["App.mpr"]);
    c = carryOn(w.app, 800, [["fetch", "-q", "origin"], ["merge", "-q", "--ff-only", "origin/main"]]);
    const r = await afterCommit(w, before, { how: "rebase" });
    assert.equal(r.outcome, "unsure", r.text);
    assert.match(r.text, /a commit the server already had: no new commit of yours/);
    // the pull's own local commit, the same way
    const l = describeAfterSignIn("commit", before, r.state, { local: true, has: gitView(w.app, "main").has });
    assert.equal(l.outcome, "unsure", l.text);
  } finally { await stopChild(c); await c?.done; w.done(); }
});

test("(round 2) only older unpushed commits rebased and pushed, the changes still on disk: 'unsure'", async () => {
  const w = setup();
  let c;
  try {
    w.theirs();
    w.commit(w.app, "older");
    fs.writeFileSync(path.join(w.app, "App.mpr"), "changed");
    const before = readChanged(w);
    c = carryOn(w.app, 800, [["fetch", "-q", "origin"], ["rebase", "-q", "--autostash", "origin/main"], ["push", "-q", "origin", "main"]]);
    const r = await afterCommit(w, before, { how: "rebase" });
    assert.equal(r.state.server, r.state.head, "the rebased older commit is on the server");
    assert.equal(r.outcome, "unsure", r.text);
    assert.match(r.text, /the changed files are still changed \(App\.mpr\)/);
  } finally { await stopChild(c); await c?.done; w.done(); }
});

test("(round 2) a real commit that took the changes (and was pushed) is still COMMITTED AND PUSHED", async () => {
  const w = setup();
  let c;
  try {
    fs.writeFileSync(path.join(w.app, "App.mpr"), "changed");
    const before = readChanged(w);
    c = carryOn(w.app, 800, [["commit", "-q", "-am", "held"], ["push", "-q", "origin", "main"]]);
    const r = await afterCommit(w, before, { windowsNow: [] });
    assert.equal(r.outcome, "landed", r.text);
    assert.match(r.text, /^COMMITTED AND PUSHED/);
  } finally { await stopChild(c); await c?.done; w.done(); }
});

test("(round 2) the windows looked at after the wait decide landed or landed-open", () => {
  const landed = (opts) => describeAfterSignIn("push", B, { ...B, server: B.head }, { branch: "main", failed: STARTED, ...opts });
  // a window that opened during the wait (the failure named none)
  const a = landed({ windowsNow: ["Information"] });
  assert.equal(a.outcome, "landed-open", a.text);
  assert.match(a.text, /But Studio Pro's Information window is still open: Josh closes it/);
  assert.equal(landed({ windowsNow: [] }).outcome, "landed");
  assert.equal(landed({ windowsNow: ["Notification Stack"] }).outcome, "landed", "the toast isn't a window of the step");
  const f = landed({ windowsNow: null });
  assert.equal(f.outcome, "landed-open", "a look that failed is never plain landed");
  assert.match(f.text, /couldn't be looked at after the wait/);
  // the failure named a window but it has closed since: landed
  assert.equal(landed({ failed: `${STARTED}. Studio Pro's Information window may be still open (left as it is): look at Studio Pro and deal with it there first`, windowsNow: [] }).outcome, "landed");
  // a combining pull with no look: its end window may be open
  const p = describeAfterSignIn("pull", B, { ...B, head: sha("d") }, { failed: STARTED, how: "rebase", has: () => true, count: () => 1 });
  assert.equal(p.outcome, "landed-open", p.text);
  assert.match(p.text, /Rebase complete window may be still open/);
  assert.equal(describeAfterSignIn("pull", B, { ...B, head: sha("d") }, { failed: STARTED, how: "rebase", has: () => true, count: () => 1, windowsNow: [] }).outcome, "landed");
});

test("(round 2) vc.mjs looks at Studio Pro's windows after the wait, reads the changed files for a commit, and words the box as cancelled or still open", () => {
  const s = fs.readFileSync(path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs"), "utf8");
  assert.match(s, /const look = findSignInBox\(mpr\);\s*const windowsNow = look\.state === "failed" \? null : \(look\.windows \?\? \[\]\);/);
  assert.match(s, /gitView\(checkout, branch, \{ changes: kind === "commit" \}\)/);
  assert.equal((s.match(/changed: changedBefore/g) || []).length, 2, "the commit and the pull's local commit");
  assert.match(s, /how: behind > 0 \? pass\.combine : ""/);
  assert.match(s, /the box was cancelled or may still be open/);
});
