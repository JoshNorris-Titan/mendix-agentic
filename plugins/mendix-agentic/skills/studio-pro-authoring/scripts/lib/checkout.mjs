// Is the checkout the current version of the app? Compares HEAD with the server's head of the
// same branch using `git ls-remote`, which asks the server and writes nothing locally (a fetch
// would write objects and refs into the checkout's .git). Read-only throughout.
import { execFileSync } from "node:child_process";

// No credential prompt may hold a hook: a sign-in that would ask counts as unreachable.
const ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
const git = (dir, args, timeout = 15000) =>
  execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", timeout, stdio: ["ignore", "pipe", "pipe"], env: ENV }).trim();

// Returns { status, branch, local, remote, ahead, dirty, detail }.
//   current     same commit as the server
//   ahead       local commits not pushed yet; nothing is missing from the server
//   behind      the server has a commit this checkout doesn't: update before writing
//   unreachable the server couldn't be asked (offline, sign-in lapsed, no remote)
export function checkoutCurrent(dir, { remote = "origin", timeout = 30000 } = {}) {
  const out = { status: "unreachable", branch: null, local: null, remote: null, ahead: 0, dirty: [], detail: "" };
  try {
    out.branch = git(dir, ["rev-parse", "--abbrev-ref", "HEAD"]);
    out.local = git(dir, ["rev-parse", "HEAD"]);
  } catch (e) {
    out.detail = `not a git checkout: ${String(e.stderr || e.message).split("\n")[0]}`;
    return out;
  }
  try {
    out.dirty = git(dir, ["status", "--porcelain"]).split("\n").filter(Boolean);
  } catch {}
  let line = "";
  try {
    line = git(dir, ["ls-remote", remote, `refs/heads/${out.branch}`], timeout).split("\n")[0] || "";
  } catch (e) {
    out.detail = String(e.stderr || e.message).split("\n").find((l) => l.trim()) || "ls-remote failed";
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
  } catch {
    out.status = "behind";
  }
  return out;
}

// The project's choice for a checkout behind the server, `preflight.whenBehind` in
// .claude/mendix-project.json: "stop" (default) or "warn".
export function whenBehind(project) {
  return project && project.preflight && project.preflight.whenBehind === "warn" ? "warn" : "stop";
}

export function describe(r) {
  const short = (s) => (s ? s.slice(0, 7) : "?");
  switch (r.status) {
    case "current": return `ok    ${r.branch} is at the server's commit (${short(r.remote)})`;
    case "ahead": return `ok    ${r.ahead} local commit(s) on ${r.branch} not pushed yet; nothing is missing from the server`;
    case "behind": return `BEHIND the server's ${r.branch} is at ${short(r.remote)}; this checkout (${short(r.local)}) doesn't have it. Update from Studio Pro (Version Control, Update) before writing.`;
    default: return `--    not proven current: ${r.detail || "the server couldn't be asked"}`;
  }
}
