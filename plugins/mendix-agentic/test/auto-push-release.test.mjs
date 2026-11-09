// auto-push.mjs (the Stop hook that commits and pushes a workspace as its own backup), run as Claude Code runs it:
// one JSON event on stdin, the answer on stdout. This file: plugins/ held during a release, tags never pushed, a
// detached HEAD left alone, and a settings file with a byte-order mark (SPB-262). The cases are ported from
// studio-agentic's tests/auto-push-release.test.mjs (SAG-087 and its two review rounds) and the BOM case of its
// auto-push.test.mjs (SAG-039), with the hook's messages unchanged.
// Every test builds a throwaway repo and a bare "remote" under the OS temp folder and removes both afterwards.
// Nothing here pushes to a real remote or touches this repository.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.join(HERE, "..", "hooks", "auto-push.mjs");
// No GIT_* variable reaches git or the hook (a git hook running these tests would point every command at that
// repository), and no CLAUDE_PROJECT_DIR (inside a session it would be this repository).
const CLEAN_ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k) && k !== "CLAUDE_PROJECT_DIR"));
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: CLEAN_ENV }).trim();

// This repository's HEAD and remote-tracking refs gained no commit by the tests' author (t@example.com). (Josh's own
// Stop hook can commit and push this repository while the tests run, so a moved ref alone proves nothing.)
const thisRepo = () => {
  try {
    const top = git(HERE, "rev-parse", "--show-toplevel");
    return { top, head: git(top, "rev-parse", "HEAD"), remotes: git(top, "for-each-ref", "--format=%(refname) %(objectname)", "refs/remotes") };
  } catch { return null; }
};
const THIS_BEFORE = thisRepo();
after(() => {
  if (!THIS_BEFORE) return;
  const now = thisRepo();
  const refs = (s) => new Map(s.split("\n").filter(Boolean).map((l) => l.split(" ")));
  const pairs = [["HEAD", THIS_BEFORE.head, now.head]];
  const before = refs(THIS_BEFORE.remotes);
  for (const [ref, sha] of refs(now.remotes)) pairs.push([ref, before.get(ref), sha]);
  for (const [ref, old, cur] of pairs) {
    if (old === cur) continue;
    const authors = git(THIS_BEFORE.top, "log", "--format=%ae", old ? `${old}..${cur}` : cur, "-n", "500");
    assert.ok(!/^t@example\.com$/m.test(authors), `the auto-push tests moved this repository's ${ref}`);
  }
});

function runHook(ws, args = ["--enabled"]) {
  const r = spawnSync(process.execPath, [HOOK, ...args], {
    input: JSON.stringify({ hook_event_name: "Stop", cwd: ws }), encoding: "utf8", env: { ...CLEAN_ENV, CLAUDE_PROJECT_DIR: ws }, windowsHide: true,
  });
  assert.equal(r.status, 0, `auto-push exited ${r.status}: ${r.stderr}`);
  return r.stdout ? JSON.parse(r.stdout) : null;
}

// A throwaway repo with one pushed commit and a bare remote; the hook runs with --enabled unless args say otherwise.
function workspace(args = ["--enabled"]) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-autopush-ws-"));
  const remote = fs.mkdtempSync(path.join(os.tmpdir(), "mx-autopush-remote-"));
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote], { env: CLEAN_ENV, stdio: "ignore" });
  git(ws, "init", "-q", "-b", "main");
  git(ws, "config", "user.email", "t@example.com");
  git(ws, "config", "user.name", "Test");
  git(ws, "config", "commit.gpgsign", "false");
  git(ws, "config", "core.autocrlf", "false");
  git(ws, "remote", "add", "origin", remote);
  fs.writeFileSync(path.join(ws, "README.md"), "# Demo\n");
  git(ws, "add", "-A");
  git(ws, "commit", "-q", "-m", "start");
  git(ws, "push", "-q", "-u", "origin", "main");
  return {
    ws, remote,
    file: (rel, content) => { const p = path.join(ws, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content); return p; },
    run: () => runHook(ws, args),
    lastCommitFiles: () => git(ws, "show", "--name-only", "--format=", "HEAD").split("\n").filter(Boolean).sort(),
    pushed: () => git(remote, "rev-parse", "main") === git(ws, "rev-parse", "HEAD"),
    done: () => { for (const d of [ws, remote]) fs.rmSync(d, { recursive: true, force: true }); },
  };
}

// ---- SAG-087: plugins/ is held during a release -----------------------------------------------------------------
const MANIFEST = "plugins/demo/.claude-plugin/plugin.json";
const manifest = (version) => JSON.stringify({ name: "demo", version }, null, 2) + "\n";
// A workspace whose HEAD already carries a plugin at 0.6.1, pushed.
function pluginWorkspace() {
  const w = workspace();
  w.file(MANIFEST, manifest("0.6.1"));
  w.file("plugins/demo/CHANGELOG.md", "# Changelog\n");
  git(w.ws, "add", "-A"); git(w.ws, "commit", "-q", "-m", "plugin"); git(w.ws, "push", "-q", "origin", "main");
  return w;
}
const lockFile = (w, lock) => w.file(".claude/state/release.lock", typeof lock === "string" ? lock : JSON.stringify(lock));
const deadPid = () => spawnSync(process.execPath, ["-e", "0"], { windowsHide: true }).pid;
const status = (w) => git(w.ws, "status", "--porcelain", "--untracked-files=all");

test("auto-push (SPB-262, SAG-087): a valid release lock holds every plugins/ path, commits planning/, and says the release is in progress", () => {
  const w = pluginWorkspace();
  try {
    lockFile(w, { version: "0.6.2", pid: process.pid, started: new Date().toISOString() });
    w.file("planning/notes.md", "plan\n");
    w.file(MANIFEST, manifest("0.6.2"));
    fs.appendFileSync(path.join(w.ws, "plugins/demo/CHANGELOG.md"), "## 0.6.2\n");
    w.file("plugins/demo/skills/new/SKILL.md", "new\n");
    w.file("plugins/demo/README.md", "staged by hand\n");
    git(w.ws, "add", "plugins/demo/README.md");
    const out = w.run();
    assert.deepEqual(w.lastCommitFiles(), ["planning/notes.md"]);
    assert.ok(w.pushed());
    assert.match(out.systemMessage, /release 0\.6\.2 in progress/);
    assert.match(out.systemMessage, /plugins\/ held \(release in progress\), not committed: .*plugins\/demo\/CHANGELOG\.md/);
    assert.equal(git(w.ws, "diff", "--cached", "--name-only"), "", "nothing left staged, the hand-staged plugin file included");
    const left = status(w);
    for (const p of [MANIFEST, "plugins/demo/CHANGELOG.md", "plugins/demo/skills/new/SKILL.md", "plugins/demo/README.md"]) assert.ok(left.includes(p), `${p} left: ${left}`);
    assert.ok(!git(w.ws, "ls-files").includes(".claude/state"), "the lock itself is never committed");
  } finally { w.done(); }
});

test("auto-push (SPB-262, SAG-087): with no lock, a plugin.json version that differs from HEAD's holds plugins/", () => {
  const w = pluginWorkspace();
  try {
    w.file(MANIFEST, manifest("0.7.0"));
    w.file("plugins/demo/CHANGELOG.md", "# Changelog\n\n## 0.7.0\n");
    w.file("planning/a.md", "a\n");
    const out = w.run();
    assert.deepEqual(w.lastCommitFiles(), ["planning/a.md"]);
    assert.match(out.systemMessage, /plugin version changed with no release lock \(plugins\/demo\/\.claude-plugin\/plugin\.json: "0\.6\.1" -> "0\.7\.0"\)/);
    assert.ok(status(w).includes("plugins/demo/CHANGELOG.md"));
    // Back to HEAD's version: plugins/ changes are backed up as usual.
    w.file(MANIFEST, manifest("0.6.1"));
    const out2 = w.run();
    assert.deepEqual(w.lastCommitFiles(), ["plugins/demo/CHANGELOG.md"]);
    assert.equal(out2, null);
  } finally { w.done(); }
});

test("auto-push (SPB-262, SAG-087): an expired, dead-pid or unreadable lock is reported and plugins/ stays held until it is removed", () => {
  const cases = [
    [{ version: "0.6.2", started: "2026-01-01T00:00:00Z" }, /is stale: it expired at 2026-01-01T02:00:00\.000Z/],
    [{ version: "0.6.2", started: new Date().toISOString(), expires: "2026-01-01T00:00:00Z" }, /is stale: it expired at/],
    [{ version: "0.6.2", pid: deadPid(), started: new Date().toISOString() }, /is stale: its pid \d+ is no longer running/],
    ["{not json", /is stale: it isn't valid JSON/],
    [{ started: new Date().toISOString() }, /is stale: it names no X\.Y\.Z version/],
  ];
  for (const [lock, why] of cases) {
    const w = pluginWorkspace();
    try {
      lockFile(w, lock);
      w.file("plugins/demo/CHANGELOG.md", "# Changelog\n\nmore\n");
      w.file("planning/b.md", "b\n");
      const out = w.run();
      assert.match(out.systemMessage, why);
      assert.match(out.systemMessage, /plugins\/ changes stay held until it is removed/);
      assert.deepEqual(w.lastCommitFiles(), ["planning/b.md"]);
      fs.rmSync(path.join(w.ws, ".claude/state/release.lock"));
      w.run();
      assert.deepEqual(w.lastCommitFiles(), ["plugins/demo/CHANGELOG.md"], "committed once the lock is gone");
    } finally { w.done(); }
  }
});

test("auto-push (SPB-262, SAG-087): the hook never creates or pushes tags, even with push.followTags on", () => {
  const w = pluginWorkspace();
  try {
    git(w.ws, "config", "push.followTags", "true");
    w.file("planning/c.md", "c\n");
    git(w.ws, "add", "-A"); git(w.ws, "commit", "-q", "-m", "c");
    git(w.ws, "tag", "-a", "-m", "release", "mendix-agentic--v0.6.2");
    git(w.ws, "tag", "light");
    const remoteTags = () => git(w.remote, "for-each-ref", "--format=%(refname)", "refs/tags");
    const localTags = () => git(w.ws, "for-each-ref", "--format=%(refname) %(objectname)", "refs/tags");
    const before = { remote: remoteTags(), local: localTags() };
    w.file("planning/d.md", "d\n");
    w.run();
    assert.ok(w.pushed(), "the branch went up");
    assert.equal(before.remote, "");
    assert.equal(remoteTags(), before.remote, "the remote's refs/tags are unchanged");
    assert.equal(localTags(), before.local, "no tag created or moved locally");
  } finally { w.done(); }
});

// ---- SAG-087 review round 1 (probe-ap.mjs) ------------------------------------------------------------------------
const remoteLog = (w) => git(w.remote, "log", "--format=%s", "main");
const remoteFiles = (w) => git(w.remote, "ls-tree", "-r", "--name-only", "main").split("\n");

test("auto-push (SPB-262, SAG-087 review): during a lock, a plugins/ commit made by hand is not pushed, and it says why", () => {
  const w = pluginWorkspace();
  try {
    lockFile(w, { version: "0.6.2", pid: process.pid, started: new Date().toISOString() });
    w.file(MANIFEST, manifest("0.6.2"));
    git(w.ws, "add", MANIFEST); git(w.ws, "commit", "-q", "-m", "Bump to 0.6.2");
    w.file("planning/x.md", "x\n");
    const out = w.run();
    assert.deepEqual(w.lastCommitFiles(), ["planning/x.md"], "planning/ is still committed locally");
    assert.equal(remoteLog(w).split("\n")[0], "plugin", "nothing was pushed");
    assert.match(out.systemMessage, /not pushed: plugins\/ is held \(release in progress\) and unpushed commits touch it: \w{7} plugins\/demo\/\.claude-plugin\/plugin\.json/);
  } finally { w.done(); }
});

test("auto-push (SPB-262, SAG-087 review): a version bump committed by hand with no lock holds plugins/ and isn't pushed", () => {
  const w = pluginWorkspace();
  try {
    w.file(MANIFEST, manifest("0.7.0"));
    git(w.ws, "add", "-A"); git(w.ws, "commit", "-q", "-m", "Bump to 0.7.0");
    w.file("plugins/demo/CHANGELOG.md", "# Changelog\n## 0.7.0 half\n");
    w.file("planning/y.md", "y\n");
    const out = w.run();
    assert.deepEqual(w.lastCommitFiles(), ["planning/y.md"]);
    assert.ok(status(w).includes("plugins/demo/CHANGELOG.md"), "the half-written changelog stays uncommitted");
    assert.match(out.systemMessage, /plugin version changed with no release lock \(plugins\/demo\/\.claude-plugin\/plugin\.json: "0\.6\.1" -> "0\.7\.0" \(committed, not pushed: "0\.7\.0"\)\)/);
    assert.match(out.systemMessage, /not pushed: plugins\/ is held \(plugin version changed\)/);
    assert.equal(remoteLog(w).split("\n")[0], "plugin");
    // A version turned into a number counts as a change too.
    git(w.ws, "reset", "-q", "--hard", "origin/main");
    w.file(MANIFEST, JSON.stringify({ name: "demo", version: 70 }) + "\n");
    assert.match(w.run().systemMessage, /plugin version changed/);
    // A new manifest deeper in plugins/ counts too.
    git(w.ws, "reset", "-q", "--hard", "origin/main");
    w.file("plugins/demo/sub/.claude-plugin/plugin.json", manifest("9.9.9"));
    assert.match(w.run().systemMessage, /plugins\/demo\/sub\/\.claude-plugin\/plugin\.json: none -> "9\.9\.9"/);
  } finally { w.done(); }
});

test("auto-push (SPB-262, SAG-087 review): during a lock, a staged rename out of plugins/ leaves the plugins/ deletion unstaged", () => {
  const w = pluginWorkspace();
  try {
    lockFile(w, { version: "0.6.2", pid: process.pid, started: new Date().toISOString() });
    fs.mkdirSync(path.join(w.ws, "planning"), { recursive: true });
    git(w.ws, "mv", "plugins/demo/CHANGELOG.md", "planning/CHANGELOG.md");
    w.file("planning/other.md", "other\n");
    const out = w.run();
    // Review 2: the rename is held whole, so neither half is committed; everything else still is.
    assert.deepEqual(w.lastCommitFiles(), ["planning/other.md"]);
    assert.ok(remoteFiles(w).includes("plugins/demo/CHANGELOG.md"), "the remote still has the plugin file");
    assert.match(out.systemMessage, /plugins\/ held \(release in progress\), not committed: .*plugins\/demo\/CHANGELOG\.md/);
    assert.match(out.systemMessage, /planning\/CHANGELOG\.md/);
  } finally { w.done(); }
});

test("auto-push (SPB-262, SAG-087 review 2): during a lock, a staged rename into plugins/ doesn't commit the deletion of its source", () => {
  const w = pluginWorkspace();
  try {
    w.file("planning/x.md", "x\n");
    git(w.ws, "add", "-A"); git(w.ws, "commit", "-q", "-m", "x"); git(w.ws, "push", "-q", "origin", "main");
    lockFile(w, { version: "0.6.2", pid: process.pid, started: new Date().toISOString() });
    git(w.ws, "mv", "planning/x.md", "plugins/demo/x.md");
    w.run();
    assert.ok(remoteFiles(w).includes("planning/x.md"), "the remote keeps the source of the rename");
    assert.ok(!remoteFiles(w).includes("plugins/demo/x.md"));
  } finally { w.done(); }
});

test("auto-push (SPB-262, SAG-087 review): on a detached HEAD nothing is committed or pushed", () => {
  const w = pluginWorkspace();
  try {
    git(w.ws, "checkout", "-q", "--detach");
    w.file("planning/z.md", "z\n");
    const head = git(w.ws, "rev-parse", "HEAD");
    const refs = git(w.remote, "for-each-ref", "--format=%(refname)");
    const out = w.run();
    assert.match(out.systemMessage, /detached HEAD: nothing committed or pushed/);
    assert.equal(git(w.ws, "rev-parse", "HEAD"), head);
    assert.equal(git(w.remote, "for-each-ref", "--format=%(refname)"), refs);
  } finally { w.done(); }
});

test("auto-push (SPB-262, SAG-087 review): a branch named like a tag, with tag push refspecs configured, pushes only the branch", () => {
  const w = pluginWorkspace();
  try {
    git(w.ws, "config", "push.followTags", "true");
    git(w.ws, "config", "remote.origin.push", "refs/tags/*:refs/tags/*");
    git(w.ws, "tag", "-a", "-m", "m", "v1");
    git(w.ws, "checkout", "-q", "-b", "v1");
    w.file("planning/q.md", "q\n");
    const out = w.run();
    assert.equal(out, null, JSON.stringify(out));
    const refs = git(w.remote, "for-each-ref", "--format=%(refname)").split("\n");
    assert.ok(refs.includes("refs/heads/v1"), refs.join(" "));
    assert.ok(!refs.some((r) => r.startsWith("refs/tags/")), refs.join(" "));
  } finally { w.done(); }
});

// ---- SAG-087 review round 2 (probe-ap2.mjs) -----------------------------------------------------------------------
test("auto-push (SPB-262, SAG-087 review 2): on a new branch with no upstream, a committed bump is held against origin/main", () => {
  const w = pluginWorkspace();
  try {
    git(w.ws, "checkout", "-q", "-b", "feat");
    w.file(MANIFEST, manifest("0.7.0"));
    git(w.ws, "commit", "-qam", "bump");
    w.file("planning/z.md", "z\n");
    const out = w.run();
    assert.match(out.systemMessage, /plugin version changed with no release lock \(plugins\/demo\/\.claude-plugin\/plugin\.json: "0\.6\.1" -> "0\.7\.0"/);
    assert.match(out.systemMessage, /not pushed: plugins\/ is held/);
    assert.doesNotMatch(out.systemMessage, /lock removed/, "no lock, so the push message doesn't mention one");
    assert.ok(!git(w.remote, "for-each-ref", "--format=%(refname)").includes("refs/heads/feat"));
  } finally { w.done(); }
});

test("auto-push (SPB-262, SAG-087 review 2): a lock that starts in the future, or ran past 24 h, is stale", () => {
  const day = 24 * 60 * 60 * 1000;
  for (const [lock, why] of [
    [{ version: "0.6.2", started: "2099-01-01T00:00:00Z" }, /is stale: it starts in the future/],
    [{ version: "0.6.2", started: new Date(Date.now() - day - 60000).toISOString(), expires: "9999-01-01T00:00:00Z" }, /is stale: it expired at/],
    [{ version: "0.6.2", expires: "9999-01-01T00:00:00Z" }, /is stale: it has no readable started time/],
  ]) {
    const w = pluginWorkspace();
    try {
      lockFile(w, lock);
      w.file("plugins/demo/CHANGELOG.md", "# Changelog\nx\n");
      assert.match(w.run().systemMessage, why);
    } finally { w.done(); }
  }
});

// ---- Review round 1 (probe-autopush.mjs) ------------------------------------------------------------------------
test("auto-push (SPB-262 review 1): a release fetched from elsewhere but not pulled is not a local version change", () => {
  const w = pluginWorkspace();
  const other = fs.mkdtempSync(path.join(os.tmpdir(), "mx-autopush-other-"));
  try {
    execFileSync("git", ["clone", "-q", w.remote, other], { env: CLEAN_ENV, stdio: "ignore" });
    git(other, "config", "user.email", "t@example.com"); git(other, "config", "user.name", "Test");
    fs.writeFileSync(path.join(other, MANIFEST), manifest("0.7.0"));
    git(other, "commit", "-qam", "release 0.7.0"); git(other, "push", "-q", "origin", "main");
    git(w.ws, "fetch", "-q");
    w.file("plugins/demo/b.md", "local edit\n");
    const out = w.run();
    assert.doesNotMatch(out?.systemMessage || "", /plugin version changed|held/, JSON.stringify(out));
    assert.deepEqual(w.lastCommitFiles(), ["plugins/demo/b.md"], "the local plugins/ edit is committed as usual");
  } finally { w.done(); fs.rmSync(other, { recursive: true, force: true }); }
});

test("auto-push (SPB-262 review 1): a new branch from an older main is not a local version change", () => {
  const w = pluginWorkspace();
  try {
    const old = git(w.ws, "rev-parse", "HEAD");
    w.file(MANIFEST, manifest("0.7.0"));
    git(w.ws, "commit", "-qam", "release 0.7.0"); git(w.ws, "push", "-q", "origin", "main");
    git(w.ws, "checkout", "-q", "-b", "feat", old);
    w.file("plugins/demo/c.md", "c\n");
    const out = w.run();
    assert.doesNotMatch(out?.systemMessage || "", /plugin version changed|held/, JSON.stringify(out));
    assert.deepEqual(w.lastCommitFiles(), ["plugins/demo/c.md"]);
  } finally { w.done(); }
});

test("auto-push (SPB-262 review 1): during a lock, a move out of plugins/ that isn't staged is held whole", () => {
  const w = pluginWorkspace();
  try {
    const body = "a long enough file body for rename detection\n".repeat(5);
    w.file("plugins/demo/a.md", body);
    git(w.ws, "add", "-A"); git(w.ws, "commit", "-q", "-m", "a"); git(w.ws, "push", "-q", "origin", "main");
    lockFile(w, { version: "0.6.2", pid: process.pid, started: new Date().toISOString() });
    fs.mkdirSync(path.join(w.ws, "docs"));
    fs.renameSync(path.join(w.ws, "plugins/demo/a.md"), path.join(w.ws, "docs/a.md"));
    w.file("planning/other.md", "other\n");
    const out = w.run();
    assert.deepEqual(w.lastCommitFiles(), ["planning/other.md"], "neither half of the move is committed");
    assert.ok(remoteFiles(w).includes("plugins/demo/a.md") && !remoteFiles(w).includes("docs/a.md"));
    assert.match(out.systemMessage, /plugins\/ held \(release in progress\), not committed: .*docs\/a\.md/);
  } finally { w.done(); }
});

test("auto-push (SPB-262 review 1): during a lock, a move into plugins/ that isn't staged keeps its source", () => {
  const w = pluginWorkspace();
  try {
    w.file("planning/x.md", "moved into the plugin\n");
    git(w.ws, "add", "-A"); git(w.ws, "commit", "-q", "-m", "x"); git(w.ws, "push", "-q", "origin", "main");
    lockFile(w, { version: "0.6.2", pid: process.pid, started: new Date().toISOString() });
    fs.renameSync(path.join(w.ws, "planning/x.md"), path.join(w.ws, "plugins/demo/x.md"));
    w.file("README.md", "# Demo\nchanged\n");
    w.run();
    assert.deepEqual(w.lastCommitFiles(), ["README.md"]);
    assert.ok(remoteFiles(w).includes("planning/x.md"), "the remote keeps the source of the move");
  } finally { w.done(); }
});

// ---- Review round 2 (review-twins2/ap) ---------------------------------------------------------------------------
// A plugins/ commit already pushed to another branch (origin/feat) is still new to origin/main.
function featWithBump(w) {
  git(w.ws, "checkout", "-q", "-b", "feat");
  w.file(MANIFEST, manifest("0.7.0"));
  w.file("plugins/demo/CHANGELOG.md", "# Changelog\n\n## 0.7.0\n");
  git(w.ws, "add", "-A"); git(w.ws, "commit", "-q", "-m", "bump 0.7.0"); git(w.ws, "push", "-q", "-u", "origin", "feat");
  git(w.ws, "checkout", "-q", "main");
}
const remoteMainVersion = (w) => JSON.parse(git(w.remote, "show", `main:${MANIFEST}`)).version;

test("auto-push (SPB-262 review 2): during a lock, merging a pushed branch that bumps the plugin doesn't push it to main (A: fast-forward)", () => {
  const w = pluginWorkspace();
  try {
    featWithBump(w);
    lockFile(w, { version: "0.7.0", pid: process.pid, started: new Date().toISOString() });
    git(w.ws, "merge", "-q", "--ff-only", "feat");
    const out = w.run();
    assert.equal(remoteMainVersion(w), "0.6.1", "origin/main still has the old version");
    assert.match(out.systemMessage, /not pushed: plugins\/ is held \(release in progress\) and unpushed commits touch it: \w{7} plugins\/demo\/\.claude-plugin\/plugin\.json/);
  } finally { w.done(); }
});

test("auto-push (SPB-262 review 2): with no lock, a bump merged from a pushed branch is held from main (B: version hold)", () => {
  const w = pluginWorkspace();
  try {
    featWithBump(w);
    git(w.ws, "merge", "-q", "--ff-only", "feat");
    const out = w.run();
    assert.equal(remoteMainVersion(w), "0.6.1");
    assert.match(out.systemMessage, /plugin version changed with no release lock/);
    assert.match(out.systemMessage, /not pushed: plugins\/ is held \(plugin version changed\)/);
  } finally { w.done(); }
});

test("auto-push (SPB-262 review 2): during a lock, a merge commit of a pushed bump isn't pushed either (C: --no-ff)", () => {
  const w = pluginWorkspace();
  try {
    featWithBump(w);
    w.file("planning/m.md", "main moved on\n");
    git(w.ws, "add", "-A"); git(w.ws, "commit", "-q", "-m", "main"); git(w.ws, "push", "-q", "origin", "main");
    lockFile(w, { version: "0.7.0", pid: process.pid, started: new Date().toISOString() });
    git(w.ws, "merge", "-q", "--no-ff", "-m", "merge feat", "feat");
    const out = w.run();
    assert.equal(remoteMainVersion(w), "0.6.1");
    assert.match(out.systemMessage, /not pushed: plugins\/ is held/);
  } finally { w.done(); }
});

test("auto-push (SPB-262 review 2): with no hold, a merged branch goes up as usual (D: control)", () => {
  const w = pluginWorkspace();
  try {
    git(w.ws, "checkout", "-q", "-b", "feat");
    w.file("plugins/demo/x.md", "x\n");
    git(w.ws, "add", "-A"); git(w.ws, "commit", "-q", "-m", "x"); git(w.ws, "push", "-q", "-u", "origin", "feat");
    git(w.ws, "checkout", "-q", "main");
    git(w.ws, "merge", "-q", "--ff-only", "feat");
    const out = w.run();
    assert.equal(out, null, JSON.stringify(out));
    assert.ok(w.pushed());
  } finally { w.done(); }
});

test("auto-push (SPB-262 review 2): during a lock, a new file that can't be read doesn't cancel the move check; it is held with the other side", (t) => {
  const w = pluginWorkspace();
  try {
    const body = "a long enough file body for rename detection\n".repeat(5);
    w.file("plugins/demo/a.md", body);
    git(w.ws, "add", "-A"); git(w.ws, "commit", "-q", "-m", "a"); git(w.ws, "push", "-q", "origin", "main");
    try { fs.symlinkSync(path.join(w.ws, "nowhere"), path.join(w.ws, "dangling.md"), "file"); } catch (e) { return t.skip(`no symlinks here (${e.code})`); }
    lockFile(w, { version: "0.6.2", pid: process.pid, started: new Date().toISOString() });
    fs.mkdirSync(path.join(w.ws, "docs"));
    fs.renameSync(path.join(w.ws, "plugins/demo/a.md"), path.join(w.ws, "docs/a.md"));
    w.file("planning/other.md", "other\n");
    w.run();
    assert.ok(!remoteFiles(w).includes("docs/a.md"), "the moved copy isn't pushed while its deletion is held");
    assert.ok(remoteFiles(w).includes("plugins/demo/a.md"));
  } finally { w.done(); }
});

// ---- SAG-039's BOM case: the settings file with a byte-order mark --------------------------------------------------
test("auto-push (SPB-262, SAG-039): backup.autoPush is read from a settings file with a UTF-8, UTF-16 LE or UTF-16 BE byte-order mark", () => {
  const json = JSON.stringify({ backup: { autoPush: true } });
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(json, "utf16le")]);
  const be = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(json, "utf16le").swap16()]);
  for (const [label, setting, on] of [
    ["absent", null, false],
    ["false", JSON.stringify({ backup: { autoPush: false } }), false],
    ["true", json, true],
    ["true, UTF-8 BOM", Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(json)]), true],
    ["true, UTF-16 LE BOM", le, true],
    ["true, UTF-16 BE BOM", be, true],
  ]) {
    const w = workspace([]);
    try {
      if (setting) w.file(".claude/mendix-project.json", setting);
      w.file("planning/x.md", "x\n");
      const head = git(w.ws, "rev-parse", "HEAD");
      const out = w.run();
      if (!on) {
        assert.equal(out, null, `${label}: no output`);
        assert.equal(git(w.ws, "rev-parse", "HEAD"), head, `${label}: no commit`);
        continue;
      }
      assert.deepEqual(w.lastCommitFiles(), [".claude/mendix-project.json", "planning/x.md"], label);
      assert.ok(w.pushed(), `${label}: pushed`);
    } finally { w.done(); }
  }
});

test("readSettings reads UTF-8, UTF-16 LE and UTF-16 BE with a byte-order mark the same as plain UTF-8 (SPB-262)", async () => {
  const { readSettings, decodeText } = await import(pathToFileURL(path.join(HERE, "..", "lib", "settings.mjs")).href);
  const json = JSON.stringify({ name: "Bom", mcpPort: 7796 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-bom-"));
  try {
    fs.mkdirSync(path.join(dir, ".claude"));
    for (const bytes of [
      Buffer.from(json),
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(json)]),
      Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(json, "utf16le")]),
      Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(json, "utf16le").swap16()]),
    ]) {
      fs.writeFileSync(path.join(dir, ".claude", "mendix-project.json"), bytes);
      const s = readSettings(dir);
      assert.ok(s && !s.error, JSON.stringify(s?.error));
      assert.equal(s.name, "Bom");
      assert.equal(s.mcpPort, 7796);
    }
    assert.equal(decodeText(Buffer.from([0xff, 0xfe, 0x41, 0x00, 0x42])), "A", "an odd trailing byte is dropped, not misread");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---- the release-lock helper (.claude/lib/release-lock.mjs, in this repository only) -------------------------------
test("release-lock.mjs: start writes the lock the hook reads, refuses a second, a bad version, --minutes or --pid; end removes it", (t) => {
  const top = THIS_BEFORE?.top;
  const helper = top && path.join(top, ".claude", "lib", "release-lock.mjs");
  if (!helper || !fs.existsSync(helper)) return t.skip("not in the mendix-agentic source repo");
  // A copy run from a throwaway folder, so the real repository's .claude/state is never touched.
  const box = fs.mkdtempSync(path.join(os.tmpdir(), "mx-release-lock-"));
  try {
    fs.mkdirSync(path.join(box, ".claude", "lib"), { recursive: true });
    const copy = path.join(box, ".claude", "lib", "release-lock.mjs");
    fs.copyFileSync(helper, copy);
    const lock = path.join(box, ".claude", "state", "release.lock");
    const run = (...a) => spawnSync(process.execPath, [copy, ...a], { encoding: "utf8", windowsHide: true, env: CLEAN_ENV });
    for (const args of [["--minutes", "abc"], ["--minutes", "0"], ["--minutes", "1.5"], ["--pid", "x"]]) {
      const r = run("start", "9.9.9", ...args);
      assert.equal(r.status, 2, `${args.join(" ")}: ${r.stderr}`);
      assert.doesNotMatch(r.stderr, /RangeError/);
    }
    assert.equal(run("start", "1.2").status, 2, "a version that isn't X.Y.Z");
    assert.equal(fs.existsSync(lock), false, "no lock written");
    const ok = run("start", "1.26.0", "--pid", String(process.pid), "--minutes", "5");
    assert.equal(ok.status, 0, ok.stderr);
    const doc = JSON.parse(fs.readFileSync(lock, "utf8"));
    assert.equal(doc.version, "1.26.0");
    assert.equal(doc.pid, process.pid);
    assert.equal(Date.parse(doc.expires) - Date.parse(doc.started), 5 * 60000);
    assert.equal(run("start", "1.26.1").status, 1, "a second start is refused while a lock exists");
    assert.match(run("show").stdout, /1\.26\.0/);
    assert.equal(run("end").status, 0);
    assert.equal(fs.existsSync(lock), false);
    assert.match(run("show").stdout, /no release lock/);
  } finally { fs.rmSync(box, { recursive: true, force: true }); }
});
