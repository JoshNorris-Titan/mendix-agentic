// The autonomous mode's batch steps (studio-pro-box SPB-092, SPB-095): start.mjs --branch taking the checkout back to an
// up-to-date main and putting the project's own mirror and tests repos on the ticket's branch, then side-repos.mjs
// committing, undoing and leaving them. Every test builds a throwaway workspace with bare remotes under the OS temp
// folder and removes it afterwards. Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "autonomous", "scripts");
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();

// a repo at dir with one commit on main, pushed to a bare remote beside it (or none: an unreachable remote)
function repo(dir, file, { remote = true } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "t@example.com");
  git(dir, "config", "user.name", "Test");
  fs.writeFileSync(path.join(dir, file), "one\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "one");
  const bare = `${dir}.remote.git`;
  if (remote) execFileSync("git", ["init", "-q", "--bare", "-b", "main", bare]);
  git(dir, "remote", "add", "origin", bare);
  if (remote) git(dir, "push", "-q", "-u", "origin", "main");
  return bare;
}

function workspace({ mirrorRemote = true, tests = true } = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-side-"));
  const checkout = path.join(ws, "main"), mirror = path.join(ws, "ui"), testsDir = path.join(ws, "tests");
  repo(checkout, "App.mpr");
  repo(mirror, "page.tsx", { remote: mirrorRemote });
  if (tests) repo(testsDir, "spec.sh");
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({
    name: "Side test", checkout: "main", mpr: "App.mpr", mcpPort: 7799, studioProVersion: "11.12.6",
    workflow: { rules: ["main/CLAUDE.md"], mirror: "ui", ...(tests ? { tests: "tests" } : {}),
      steps: { plan: "1", mirror: "2", build: "3", review: "4", verify: "5", summary: "6" } },
    autonomous: { app: "side", reviewPort: 8899 },
  }));
  return { ws, checkout, mirror, testsDir };
}

const node = (ws, args) => spawnSync("node", args, { cwd: ws, encoding: "utf8", env: { ...process.env, MENDIX_WORKSPACE: ws } });
const start = (ws, ticket, ...extra) => node(ws, [path.join(SCRIPTS, "start.mjs"), ticket, "--branch", ...extra]);
// calls one side-repos.mjs function in the workspace and returns what it returned
function side(ws, fn, ...args) {
  const code = `const m = await import(${JSON.stringify(pathToFileURL(path.join(SCRIPTS, "side-repos.mjs")).href)});
    console.log(JSON.stringify(m.${fn}(...${JSON.stringify(args)})));`;
  const r = node(ws, ["--input-type=module", "-e", code]);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
const state = (ws, ticket) => JSON.parse(fs.readFileSync(path.join(ws, ".claude", "state", "autonomous", "tickets", `${ticket}.json`), "utf8"));
const branch = (dir) => git(dir, "rev-parse", "--abbrev-ref", "HEAD");
// git on Windows may check files out with CRLF
const read = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const remoteHead = (dir, ref) => git(dir, "ls-remote", "origin", ref).split(/\s/)[0];

test("start --branch puts the checkout, the mirror and a working copy of the tests repo on the ticket's branch", (t) => {
  const { ws, checkout, mirror, testsDir } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const r = start(ws, "T-1");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(branch(checkout), "ticket/T-1");
  assert.equal(branch(mirror), "ticket/T-1");
  assert.equal(branch(testsDir), "main", "the tests repo itself stays where Josh left it");
  const s = state(ws, "T-1").side;
  assert.deepEqual(s.map((x) => x.kind), ["mirror", "tests"]);
  assert.equal(branch(s[1].dir), "ticket/T-1");
  assert.ok(s[1].dir.includes(path.join(".claude", "state", "autonomous", "side")));
});

test("start refuses a mirror with uncommitted changes and leaves everything as it was", (t) => {
  const { ws, checkout, mirror, testsDir } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  fs.writeFileSync(path.join(mirror, "page.tsx"), "Josh's own edit\n");
  const r = start(ws, "T-1");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /mirror .* has uncommitted changes/);
  assert.equal(branch(checkout), "main");
  assert.equal(git(checkout, "branch", "--list", "ticket/*"), "");
  assert.equal(git(mirror, "branch", "--list", "ticket/*"), "");
  assert.equal(fs.readFileSync(path.join(mirror, "page.tsx"), "utf8"), "Josh's own edit\n");
  assert.equal(git(testsDir, "worktree", "list").split("\n").length, 1);
});

test("commitSide commits and pushes each side repo to the ticket's branch; leaveSide puts them back", (t) => {
  const { ws, mirror, testsDir } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  assert.equal(start(ws, "T-1").status, 0);
  const s = state(ws, "T-1").side;
  fs.writeFileSync(path.join(mirror, "page.tsx"), "the run's change\n");
  fs.writeFileSync(path.join(s[1].dir, "new.test.sh"), "echo new\n");
  const lines = side(ws, "commitSide", "T-1", s, "T-1: a title");
  assert.match(lines[0], /^mirror: committed and pushed/);
  assert.match(lines[1], /^tests: committed and pushed/);
  assert.equal(remoteHead(mirror, "refs/heads/ticket/T-1"), git(mirror, "rev-parse", "HEAD"));
  assert.equal(remoteHead(testsDir, "refs/heads/ticket/T-1"), git(s[1].dir, "rev-parse", "HEAD"));
  assert.equal(remoteHead(mirror, "refs/heads/main"), s[0].restore, "nothing reaches the mirror's main");
  const left = side(ws, "leaveSide", "T-1", s);
  assert.equal(branch(mirror), "main");
  assert.equal(read(path.join(mirror, "page.tsx")), "one\n");
  assert.ok(!fs.existsSync(s[1].dir), left.join("\n"));
  assert.equal(git(mirror, "branch", "--list", "ticket/T-1").trim(), "ticket/T-1", "a pushed branch stays");
});

test("the next ticket's start takes the checkout back to main, brought up to date with the remote", (t) => {
  const { ws, checkout } = workspace({ tests: false });
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  assert.equal(start(ws, "T-1").status, 0);
  // T-1 done: committed and pushed on its branch; meanwhile someone merged to main on the remote
  fs.writeFileSync(path.join(checkout, "App.mpr"), "T-1\n");
  git(checkout, "commit", "-q", "-am", "T-1");
  git(checkout, "push", "-q", "origin", "ticket/T-1");
  side(ws, "leaveSide", "T-1", state(ws, "T-1").side);
  const other = path.join(ws, "other");
  execFileSync("git", ["clone", "-q", `${checkout}.remote.git`, other]);
  git(other, "config", "user.email", "t@example.com"); git(other, "config", "user.name", "Test");
  fs.writeFileSync(path.join(other, "merged.txt"), "merged\n");
  git(other, "add", "-A"); git(other, "commit", "-q", "-m", "merged"); git(other, "push", "-q", "origin", "main");
  const r = start(ws, "T-2");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /back from ticket\/T-1/);
  assert.equal(branch(checkout), "ticket/T-2");
  assert.equal(state(ws, "T-2").restore, remoteHead(checkout, "refs/heads/main"));
  assert.ok(fs.existsSync(path.join(checkout, "merged.txt")));
});

test("the next ticket's start refuses a checkout left with uncommitted changes on the last ticket's branch", (t) => {
  const { ws, checkout } = workspace({ tests: false });
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  assert.equal(start(ws, "T-1").status, 0);
  side(ws, "leaveSide", "T-1", state(ws, "T-1").side);
  fs.writeFileSync(path.join(checkout, "App.mpr"), "half done\n");
  const r = start(ws, "T-2");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /uncommitted changes/);
  assert.equal(branch(checkout), "ticket/T-1");
});

test("undoSide (a park) discards the run's mirror changes and removes the tests' working copy and both branches", (t) => {
  const { ws, mirror, testsDir } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  assert.equal(start(ws, "T-1").status, 0);
  const s = state(ws, "T-1").side;
  fs.writeFileSync(path.join(mirror, "page.tsx"), "the run's change\n");
  fs.writeFileSync(path.join(mirror, "added.tsx"), "new\n");
  fs.writeFileSync(path.join(s[1].dir, "new.test.sh"), "echo new\n");
  side(ws, "undoSide", "T-1", s);
  assert.equal(branch(mirror), "main");
  assert.equal(git(mirror, "status", "--porcelain"), "");
  assert.equal(read(path.join(mirror, "page.tsx")), "one\n");
  assert.equal(git(mirror, "branch", "--list", "ticket/*"), "");
  assert.ok(!fs.existsSync(s[1].dir));
  assert.equal(git(testsDir, "branch", "--list", "ticket/*"), "");
});

test("a mirror whose remote can't be reached still gets its branch, and its push is reported, not fatal", (t) => {
  const { ws, mirror } = workspace({ mirrorRemote: false, tests: false });
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const r = start(ws, "T-1");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(branch(mirror), "ticket/T-1");
  fs.writeFileSync(path.join(mirror, "page.tsx"), "the run's change\n");
  const [line] = side(ws, "commitSide", "T-1", state(ws, "T-1").side, "T-1: a title");
  assert.match(line, /NOT PUSHED/);
  assert.equal(git(mirror, "status", "--porcelain"), "", "the change is committed on the branch");
});

test("leaveSide keeps a ticket branch whose commit wasn't pushed, and drops one the run left empty", (t) => {
  const { ws, mirror, testsDir } = workspace({ mirrorRemote: false });
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  assert.equal(start(ws, "T-1").status, 0);
  const s = state(ws, "T-1").side;
  fs.writeFileSync(path.join(mirror, "page.tsx"), "the run's change\n");
  side(ws, "commitSide", "T-1", s, "T-1: a title");
  side(ws, "leaveSide", "T-1", s);
  assert.equal(branch(mirror), "main");
  assert.notEqual(git(mirror, "branch", "--list", "ticket/T-1"), "", "the unpushed commit's branch stays");
  assert.equal(git(testsDir, "branch", "--list", "ticket/T-1"), "", "the tests branch had no commits, so it goes");
});

test("a rerun of a ticket whose branch exists is refused before any repo moves", (t) => {
  const { ws, checkout, mirror, testsDir } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  assert.equal(start(ws, "T-1").status, 0);
  side(ws, "undoSide", "T-1", state(ws, "T-1").side);
  const r = start(ws, "T-1", "--restart");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /already has a ticket\/T-1 branch/);
  assert.equal(branch(checkout), "ticket/T-1");
  assert.equal(branch(mirror), "main");
  assert.equal(git(testsDir, "worktree", "list").split("\n").length, 1);
});

test("commitSide never throws: a side repo that fails is a line for the summary", (t) => {
  const { ws, mirror } = workspace({ tests: false });
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  assert.equal(start(ws, "T-1").status, 0);
  git(mirror, "switch", "-q", "main");
  const [line] = side(ws, "commitSide", "T-1", state(ws, "T-1").side, "T-1: a title");
  assert.match(line, /^mirror: FAILED .*NOT PUSHED: the mirror repo .* is on main/);
});

test("a mirror with no remote at all keeps its ticket branch on this computer, and isn't reported as a failed push", (t) => {
  const { ws, mirror } = workspace({ tests: false });
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  git(mirror, "remote", "remove", "origin");
  const r = start(ws, "T-1");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  fs.writeFileSync(path.join(mirror, "page.tsx"), "the run's change\n");
  const s = state(ws, "T-1").side;
  const [line] = side(ws, "commitSide", "T-1", s, "T-1: a title");
  assert.match(line, /kept on this computer/);
  assert.doesNotMatch(line, /NOT PUSHED/);
  const [left] = side(ws, "leaveSide", "T-1", s);
  assert.match(left, /has no remote/);
  assert.equal(branch(mirror), "main");
  assert.notEqual(git(mirror, "branch", "--list", "ticket/T-1"), "");
});

// SPB-129: tests.newEndToEnd false. commit.mjs refuses when addedTestFiles lists anything; a fixed spec isn't listed.
test("addedTestFiles lists the files a run added to its tests copy, committed or not, and not the specs it only changed", (t) => {
  const { ws } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  assert.equal(start(ws, "T-1").status, 0);
  const s = state(ws, "T-1").side;
  const wt = s.find((x) => x.kind === "tests").dir;
  fs.writeFileSync(path.join(wt, "spec.sh"), "fixed\n");
  assert.deepEqual(side(ws, "addedTestFiles", s), [], "a fixed spec is not a new one");
  fs.writeFileSync(path.join(wt, "new.test.sh"), "echo new\n");
  assert.deepEqual(side(ws, "addedTestFiles", s), ["new.test.sh"]);
  git(wt, "add", "-A"); git(wt, "-c", "user.email=t@example.com", "-c", "user.name=T", "commit", "-q", "-m", "x");
  fs.mkdirSync(path.join(wt, "suites"));
  fs.writeFileSync(path.join(wt, "suites", "another.test.sh"), "echo\n");
  fs.writeFileSync(path.join(wt, "suites", "fixture.json"), "{}\n");
  assert.deepEqual(side(ws, "addedTestFiles", s).sort(), ["new.test.sh", "suites/another.test.sh"], "a fixture is not a spec");
});

test("addedTestFiles: a spec moved to another folder isn't a new one, staged or not", (t) => {
  const { ws, testsDir } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  fs.writeFileSync(path.join(testsDir, "old.test.sh"), "echo the old spec\n");
  git(testsDir, "add", "-A"); git(testsDir, "commit", "-q", "-m", "a spec"); git(testsDir, "push", "-q", "origin", "main");
  assert.equal(start(ws, "T-1").status, 0);
  const s = state(ws, "T-1").side;
  const wt = s.find((x) => x.kind === "tests").dir;
  fs.mkdirSync(path.join(wt, "suites"));
  fs.renameSync(path.join(wt, "old.test.sh"), path.join(wt, "suites", "old.test.sh"));
  assert.deepEqual(side(ws, "addedTestFiles", s), [], "moved, not staged");
  git(wt, "add", "-A");
  assert.deepEqual(side(ws, "addedTestFiles", s), [], "moved and staged");
});
