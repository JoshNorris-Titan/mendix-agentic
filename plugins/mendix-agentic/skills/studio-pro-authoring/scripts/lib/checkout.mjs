// Is the checkout the current version of the app? Compares HEAD with the server's head of the
// same branch using `git ls-remote`, which asks the server and writes nothing locally (a fetch
// would write objects and refs into the checkout's .git). Read-only throughout.
import { execFileSync } from "node:child_process";
import { findWorkspace, readSettings } from "../../../../lib/settings.mjs";
import { fact } from "../../../../lib/studio-pro-versions.mjs";

// No credential prompt may hold a hook: a sign-in that would ask counts as unreachable.
const ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
const gitCall = (dir, args, timeout = 8000) =>
  execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", timeout, stdio: ["ignore", "pipe", "pipe"], env: ENV }).trimEnd(); // a status line can start with a space

// Returns { status, branch, local, remote, ahead, dirty, detail, expected, wrongBranch }.
//   current     same commit as the server
//   ahead       local commits not pushed yet; nothing is missing from the server
//   behind      the server has a commit this checkout doesn't: update before writing
//   unreachable the server couldn't be asked (offline, sign-in lapsed, no remote)
// `expected` is the branch the project says the checkout should be on (`branch`, default "main"), from the
// option or else the settings of the workspace the checkout sits in; `wrongBranch` is true when it's on another.
// Another branch only warns: the status still says whether that branch is current.
// `deadline` (a Date.now() value, optional): no git call runs past it. Each call's time limit is cut to what is left,
// and one that would start with under a second left doesn't run; either way the result is "unreachable" with an
// out-of-time detail, never "behind" (the pre-write hook passes its own deadline, SPB-096).
export const OUT_OF_TIME = "the check ran out of time before git answered";
const timedOut = (e) => e?.outOfTime || e?.code === "ETIMEDOUT" || e?.signal === "SIGTERM";
export function checkoutCurrent(dir, { remote = "origin", timeout = 20000, branch, deadline } = {}) {
  const out = { status: "unreachable", branch: null, local: null, remote: null, ahead: 0, dirty: [], detail: "", expected: null, wrongBranch: false };
  const git = (d, args, t = 8000) => {
    const left = deadline === undefined ? Infinity : deadline - Date.now();
    if (left < 1000) throw Object.assign(new Error(OUT_OF_TIME), { outOfTime: true });
    return gitCall(d, args, Math.min(t, left));
  };
  try {
    out.branch = git(dir, ["rev-parse", "--abbrev-ref", "HEAD"]);
    out.local = git(dir, ["rev-parse", "HEAD"]);
  } catch (e) {
    out.detail = timedOut(e) ? OUT_OF_TIME : `not a git checkout: ${String(e.stderr || e.message).split("\n")[0]}`;
    return out;
  }
  out.expected = branch === undefined ? projectBranch(dir) : branch;
  out.wrongBranch = !!branchWarning(out.branch, out.expected);
  try {
    out.dirty = git(dir, ["status", "--porcelain"]).split("\n").filter(Boolean);
  } catch {}
  let line = "";
  try {
    line = git(dir, ["ls-remote", remote, `refs/heads/${out.branch}`], timeout).split("\n")[0] || "";
  } catch (e) {
    out.detail = timedOut(e) ? OUT_OF_TIME : String(e.stderr || e.message).split("\n").find((l) => l.trim()) || "ls-remote failed";
    return out;
  }
  const m = line.match(/^([0-9a-f]{40})\s/);
  if (!m) {
    out.detail = `the server has no branch ${out.branch}`;
    return out;
  }
  out.remote = m[1];
  if (out.remote === out.local) {
    out.status = "current";
    return out;
  }
  // The server's head is behind us only if we have it and it is an ancestor of HEAD.
  try {
    git(dir, ["merge-base", "--is-ancestor", out.remote, out.local]);
    out.ahead = Number(git(dir, ["rev-list", "--count", `${out.remote}..${out.local}`])) || 0;
    out.status = "ahead";
  } catch (e) {
    // a call that ran out of time proved nothing: unreachable (Josh is asked), not behind (refused)
    if (timedOut(e)) { out.status = "unreachable"; out.ahead = 0; out.detail = OUT_OF_TIME; }
    else out.status = "behind";
  }
  return out;
}

// The branch a suite workspace's checkout should be on: always main (a ticket branch is fine too, below), or null
// when no settings are found from `dir` up.
export function projectBranch(dir) {
  try {
    const s = readSettings(findWorkspace(dir));
    return s && !s.error ? "main" : null;
  } catch {
    return null;
  }
}

// One plain line when the checkout is on another branch than the project's, else null. A detached HEAD
// ("HEAD") counts as another branch.
// A ticket branch (`ticket/<KEY>-<n>`, `<KEY>-<n>`, `feature/<KEY>-<n>-...`) is where the workflow writes, so it
// never warns; only another branch does (found in review).
export const TICKET_BRANCH = /(^|[/_-])[A-Za-z][A-Za-z0-9]*-\d+([/_-]|$)/;
export function branchWarning(actual, expected) {
  if (!actual || !expected || actual === expected || TICKET_BRANCH.test(actual)) return null;
  return `the checkout is on ${actual === "HEAD" ? "no branch (detached)" : `branch ${actual}`}, not ${expected} (the project's "branch" in .claude/mendix-project.json). Switch it in Studio Pro (Version Control) unless that's meant.`;
}

// Compares two dotted versions ("11.12.6", "11.15"): negative, 0 or positive. Missing parts count as 0.
export function compareVersions(a, b) {
  const pa = String(a).split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

// Where a write isn't known to save itself (lib/studio-pro-versions.mjs), an edit is live in the open Studio Pro but may
// be on disk only once Studio Pro saves, so git can't see it yet. Nothing to say with no version set.
export function unsavedEditsNote(version) {
  const saves = fact(version, "savesWrites");
  if (!version || saves === true) return null;
  return saves === false
    ? `Studio Pro ${version} keeps edits in memory until it saves: work made in it (by hand or over its connection) is live there but unsaved, and doesn't show in this list until Studio Pro saves.`
    : `Studio Pro ${version} isn't proven to save edits as they're made: work made in it (by hand or over its connection) may be live there but unsaved, and wouldn't show in this list until Studio Pro saves.`;
}

export function describe(r) {
  const line = describeStatus(r);
  const warn = branchWarning(r.branch, r.expected);
  return warn ? `${line}
  WARN  ${warn}` : line;
}

function describeStatus(r) {
  const short = (s) => (s ? s.slice(0, 7) : "?");
  switch (r.status) {
    case "current": return `ok    ${r.branch} is at the server's commit (${short(r.remote)})`;
    case "ahead": return `ok    ${r.ahead} local commit(s) on ${r.branch} not pushed yet; nothing is missing from the server`;
    case "behind": return `BEHIND the server's ${r.branch} is at ${short(r.remote)}; this checkout (${short(r.local)}) doesn't have it. Update from Studio Pro (Version Control, Update) before writing.`;
    default: return `--    not proven current: ${r.detail || "the server couldn't be asked"}`;
  }
}
