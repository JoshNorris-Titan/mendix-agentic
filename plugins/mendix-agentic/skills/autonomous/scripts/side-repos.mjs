// The repos beside the app checkout that a run also changes, each kept on the ticket's own branch, so tickets in a batch
// never mix and nothing reaches their main (studio-pro-box SPB-092):
//   mirror  a project's own mirror when it is its own git repo (Titan Time's ui): branched where it is, so it must be
//           clean; Josh puts his own work there away before a run. One with no remote (WebCoQuote's, private) keeps
//           its ticket branch on this computer, never pushed
//   tests   a project's own end-to-end test repo (workflow.tests): a separate working copy (git worktree) on the
//           ticket's branch, cut from origin/main, so Josh's own edits in that repo are never touched
// start.mjs --branch branches them, commit.mjs commits and pushes them after the app (no pull request), park.mjs
// undoes them, run.mjs puts them back after a done run. A ticket started without --branch has none.
// Also toMain, which brings a repo back from a finished ticket's branch to main, up to date with the remote.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { cfg } from "./config.mjs";

// never a sign-in prompt: an unattended run can't answer one, and a hidden one hangs it
const quiet = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
const gitIn = (dir) => (...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: quiet, timeout: 120000 }).trim();
const tryGit = (dir, ...a) => { try { return gitIn(dir)(...a); } catch { return null; } };
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const isRepoRoot = (dir) => { const top = fs.existsSync(dir) && tryGit(dir, "rev-parse", "--show-toplevel"); return !!top && same(top, dir); };
// a repo with no origin is kept on this computer on purpose (WebCoQuote's private mirror, SPB-089): never pushed
const hasRemote = (dir) => tryGit(dir, "remote", "get-url", "origin") !== null;
const inside = (dir, parent) => !path.relative(parent, dir).startsWith("..") && !path.isAbsolute(path.relative(parent, dir));

/** The project's own mirror, when it is a git repo of its own (not the starter's mirror, not inside the checkout). */
export function mirrorRepo() {
  return cfg.workflow && isRepoRoot(cfg.mirrorDir) && !inside(cfg.mirrorDir, cfg.checkout) ? cfg.mirrorDir : null;
}
/** Where a ticket's working copy of the tests repo goes: in the run state, which no backup commits. */
export const testsWorktree = (ticket) => path.join(cfg.stateDir, "side", `${ticket}-tests`);

/**
 * Brings the repo at dir to main, up to date with origin/main. From a ticket/* branch only when nothing is uncommitted;
 * the branch and its commits stay. Throws the reason. offline: a remote that can't be reached leaves main as it is
 * locally (said in the line returned) instead of throwing.
 */
export function toMain(dir, label, { offline = false } = {}) {
  const git = gitIn(dir);
  const was = git("rev-parse", "--abbrev-ref", "HEAD");
  if (was !== "main") {
    if (!was.startsWith("ticket/")) throw new Error(`${label} is on ${was}, not main or a ticket's branch`);
    const dirty = git("status", "--porcelain");
    if (dirty) throw new Error(`${label} is on ${was} with uncommitted changes:\n${dirty}`);
    git("switch", "-q", "main");
  }
  const back = was !== "main" ? ` (back from ${was})` : "";
  if (!hasRemote(dir)) return `${label}: on main at ${git("rev-parse", "--short=10", "HEAD")}${back} (it has no remote)`;
  try { git("fetch", "-q", "origin", "main"); }
  catch (e) {
    if (!offline) throw new Error(`${label}: couldn't fetch origin/main: ${e.message.split("\n")[0]}`);
    return `${label}: on main at ${git("rev-parse", "--short=10", "HEAD")}${back}, not updated: its remote didn't answer`;
  }
  try { git("merge", "-q", "--ff-only", "origin/main"); }
  catch { throw new Error(`${label}'s main has commits origin/main doesn't, so it can't be brought up to date by itself`); }
  return `${label}: on main at ${git("rev-parse", "--short=10", "HEAD")}${back}`;
}

/** Puts each side repo on ticket/<ticket>; returns their records for the ticket's state. Throws, undoing its own steps. */
export function startSide(ticket, restart) {
  const branch = `ticket/${ticket}`, done = [];
  const onRemote = (g) => { try { return !!g("ls-remote", "origin", `refs/heads/${branch}`); } catch { return false; } };
  try {
    const mirror = mirrorRepo();
    if (mirror) {
      const g = gitIn(mirror);
      const dirty = g("status", "--porcelain");
      if (dirty) throw new Error(`the mirror ${mirror} has uncommitted changes; put them away before a run (they'd mix with the run's):\n${dirty}`);
      toMain(mirror, "the mirror", { offline: true });
      if (tryGit(mirror, "rev-parse", "--verify", "-q", `refs/heads/${branch}`)) {
        if (!restart || onRemote(g)) throw new Error(`the mirror already has a ${branch} branch${onRemote(g) ? " on its remote" : ""}`);
        g("branch", "-q", "-D", branch);
      }
      const restore = g("rev-parse", "HEAD");
      g("switch", "-q", "-c", branch);
      done.push({ kind: "mirror", dir: mirror, restore });
    }
    if (cfg.testsDir) {
      const repo = cfg.testsDir;
      if (!isRepoRoot(repo)) throw new Error(`workflow.tests is ${repo}, which isn't a git repo`);
      const g = gitIn(repo), wt = testsWorktree(ticket);
      g("fetch", "-q", "origin", "main");
      if (fs.existsSync(wt)) {
        if (!restart) throw new Error(`a working copy for ${ticket}'s tests is already at ${wt}`);
        // a folder git no longer knows as a worktree (pruned, half made) is just removed
        if (tryGit(repo, "worktree", "remove", "--force", wt) === null) { fs.rmSync(wt, { recursive: true, force: true }); g("worktree", "prune"); }
      }
      if (tryGit(repo, "rev-parse", "--verify", "-q", `refs/heads/${branch}`)) {
        if (!restart || onRemote(g)) throw new Error(`the tests repo already has a ${branch} branch${onRemote(g) ? " on its remote" : ""}`);
        g("branch", "-q", "-D", branch);
      }
      g("worktree", "add", "-q", "-b", branch, wt, "origin/main");
      done.push({ kind: "tests", dir: wt, repo, restore: gitIn(wt)("rev-parse", "HEAD") });
    }
    return done;
  } catch (e) {
    undoSide(ticket, done);
    throw e;
  }
}

// A spec file: its name ends in .test.<ext> or .spec.<ext> (Titan Time's suites/<area>/verify-*.test.sh).
export const isSpec = (file) => /(^|\/)[^/]+\.(test|spec)\.[A-Za-z0-9]+$/.test(file);

/**
 * The spec files a run added to its working copy of the tests repo since the ticket started, committed or not
 * (SPB-129). A moved spec isn't new, and neither is a fixture, baseline or helper. With tests.newEndToEnd false,
 * commit.mjs refuses when this isn't empty: a run may fix a spec, never add one.
 */
export function addedTestFiles(side) {
  const out = [];
  for (const s of (side ?? []).filter((x) => x.kind === "tests")) {
    const g = (...a) => gitIn(s.dir)("-c", "core.quotepath=off", ...a).split("\n").map((l) => l.trim()).filter(Boolean);
    // committed or staged: added against the start, renames found (a move isn't a new spec)
    out.push(...g("diff", "--find-renames", "--name-only", "--diff-filter=A", s.restore));
    // not yet added: untracked spec files whose content isn't a spec the start had (a move of one not staged yet)
    const had = new Set(g("ls-tree", "-r", "--format=%(objectname)", s.restore));
    for (const f of g("ls-files", "--others", "--exclude-standard")) {
      let blob = null;
      try { blob = gitIn(s.dir)("hash-object", "--", f); } catch {}
      if (!blob || !had.has(blob)) out.push(f);
    }
  }
  return [...new Set(out)].filter(isSpec);
}

/**
 * Commits and pushes each side repo's changes to ticket/<ticket>; returns one line per repo. Never throws: the app is
 * pushed by now, so anything that goes wrong in a side repo is a line saying so (NOT PUSHED), for the summary.
 */
export function commitSide(ticket, side, message) {
  return (side ?? []).map((s) => {
    try { return commitOne(ticket, s, message); }
    catch (e) { return `${s.kind}: FAILED in ${s.kind === "tests" ? s.repo : s.dir}, NOT PUSHED: ${e.message.split("\n").find((l) => /fatal|error/i.test(l)) ?? e.message.split("\n")[0]}`; }
  });
}
function commitOne(ticket, s, message) {
  const branch = `ticket/${ticket}`;
  const g = gitIn(s.dir);
  const on = g("rev-parse", "--abbrev-ref", "HEAD");
  if (on !== branch) throw new Error(`the ${s.kind} repo (${s.dir}) is on ${on}, not ${branch}`);
  if (g("status", "--porcelain")) {
    g("add", "-A");
    g("commit", "-q", "-m", message, "-m", "Committed by the mendix-agentic autonomous mode (commit.mjs).");
  }
  const head = g("rev-parse", "HEAD");
  if (head === s.restore) return `${s.kind}: no changes`;
  if (!hasRemote(s.dir)) return `${s.kind}: committed ${head.slice(0, 10)} on ${branch}, kept on this computer (the repo has no remote)`;
  // a push that fails is reported, not fatal: the commit is safe on the branch
  try { g("push", "-q", "-u", "origin", branch); }
  catch (e) { return `${s.kind}: committed ${head.slice(0, 10)} on ${branch} in ${s.kind === "tests" ? s.repo : s.dir}, NOT PUSHED: ${e.message.split("\n").find((l) => /fatal|error|denied|not found/i.test(l)) ?? e.message.split("\n")[0]}`; }
  const remote = g("ls-remote", "origin", `refs/heads/${branch}`).split(/\s/)[0];
  if (remote !== head) return `${s.kind}: committed ${head.slice(0, 10)} on ${branch}, but the remote has ${remote || "nothing"} there: NOT PUSHED`;
  return `${s.kind}: committed and pushed ${head.slice(0, 10)} to ${branch}`;
}

/** Undoes a ticket's side repos (park): the mirror back to its restore point on main, the tests' working copy removed. */
export function undoSide(ticket, side) {
  const branch = `ticket/${ticket}`;
  return (side ?? []).map((s) => {
    if (s.kind === "mirror") {
      const g = gitIn(s.dir);
      const discarded = g("status", "--porcelain");
      g("reset", "-q", "--hard", s.restore);
      g("clean", "-fdq");
      // a second park finds these already done
      if (g("rev-parse", "--abbrev-ref", "HEAD") !== "main") g("switch", "-q", "main");
      if (g("branch", "--list", branch)) g("branch", "-q", "-D", branch);
      if (g("status", "--porcelain") || g("rev-parse", "HEAD") !== s.restore) throw new Error(`the mirror isn't back at ${s.restore} on main`);
      return `mirror: back on main at ${s.restore.slice(0, 10)}; discarded:\n${discarded || "(nothing)"}`;
    }
    const g = gitIn(s.repo);
    if (fs.existsSync(s.dir)) g("worktree", "remove", "--force", s.dir);
    if (tryGit(s.repo, "rev-parse", "--verify", "-q", `refs/heads/${branch}`)) g("branch", "-q", "-D", branch);
    return `tests: working copy ${s.dir} and branch ${branch} removed`;
  });
}

/**
 * After a done run: the mirror back on main and the tests' working copy removed, each only when nothing is left
 * uncommitted. A ticket branch the run left empty (still at its restore point) goes too; one with commits stays, pushed
 * or not, for Josh.
 */
export function leaveSide(ticket, side) {
  const branch = `ticket/${ticket}`;
  const dropIfEmpty = (repo, restore) => {
    if (tryGit(repo, "rev-parse", "--verify", "-q", `refs/heads/${branch}`) === restore) gitIn(repo)("branch", "-q", "-D", branch);
  };
  return (side ?? []).map((s) => {
    try {
      if (s.kind === "mirror") { const line = toMain(s.dir, "the mirror", { offline: true }); dropIfEmpty(s.dir, s.restore); return line; }
      if (tryGit(s.dir, "status", "--porcelain")) return `tests: ${s.dir} has uncommitted changes, left in place`;
      if (fs.existsSync(s.dir)) gitIn(s.repo)("worktree", "remove", s.dir);
      dropIfEmpty(s.repo, s.restore);
      return `tests: working copy ${s.dir} removed`;
    } catch (e) { return `the ${s.kind} repo stays where it is: ${e.message.split("\n")[0]}`; }
  });
}
