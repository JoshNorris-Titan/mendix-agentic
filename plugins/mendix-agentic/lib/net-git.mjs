// A git command that talks to the server, with a time limit and no way to wait for a password (SPB-294). A server that
// accepts and never answers would otherwise hold the step, and a sign-in nobody sees would too. Killing git alone
// leaves its git-remote-https running with the pipes open, so at the limit the whole tree is stopped, by its process id:
// this file runs itself as a small child that can do that while the caller waits. A stopped fetch can leave lock files, so
// git gives up on a silent server by itself first (http.lowSpeedTime: 60 s without a byte), a fetch starts no clean-up
// of the store, and the stop is a last resort. A push isn't given up on: the server may be working on it.
// netGit(cwd, args, { timeoutMs }) -> { status, stdout, stderr, timedOut }; a timeout has status 124, never an answer.
import { spawn, spawnSync, execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
export const NET = new Set(["ls-remote", "fetch", "push"]);
const LIMIT = { "ls-remote": 75_000, fetch: 600_000, push: 600_000 };
const QUIET = (sec) => ["-c", "http.lowSpeedLimit=1", "-c", `http.lowSpeedTime=${sec}`];
const NO_CLEANUP = ["-c", "maintenance.auto=false", "-c", "gc.auto=0"];
export function netGit(cwd, args, { timeoutMs = LIMIT[args[0]] ?? 60_000, quietSec = 60 } = {}) {
  const set = args[0] === "push" ? [] : [...QUIET(quietSec), ...(args[0] === "fetch" ? NO_CLEANUP : [])];
  const r = spawnSync(process.execPath, [SELF, String(timeoutMs), cwd, ...set, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true, timeout: timeoutMs + 20_000, maxBuffer: 1 << 26 });
  const status = r.error ? 124 : r.status;
  return { status, stdout: r.stdout ?? "", stderr: status === 124 ? `fatal: the server didn't answer within ${Math.round(timeoutMs / 1000)} s` : r.stderr ?? "", timedOut: status === 124 };
}

// The server's branch, asked of the server: { known: true, tip } (tip "" when it answered that there is no such
// branch) or { known: false, first } (whatFirst below). No answer is never a tip and never "no such branch". Asked twice before
// that is said.
export function askServer(cwd, branch, { remote = "origin", tries = 2, ...limits } = {}) {
  let r;
  for (let i = 0; i < tries; i++) {
    r = netGit(cwd, ["ls-remote", remote, `refs/heads/${branch}`], limits);
    if (r.status === 0) return { known: true, tip: r.stdout.split(/\r?\n/).map((l) => l.split("\t")).find((l) => l[1] === `refs/heads/${branch}`)?.[0] ?? "" };
  }
  return { known: false, first: whatFirst(r?.stderr, cwd) };
}

// git's own words for why the server wasn't reached: "sign-in" (none saved for this Windows user, or one the server no longer
// takes: git can't ask here, so it fails at once), "connection", or null when they don't tell the two apart
export function whyNoServer(stderr) {
  if (/could not read (?:Username|Password)|Cannot prompt because user interactivity|terminal prompts disabled|Authentication failed|error: 401\b/i.test(stderr ?? "")) return "sign-in";
  if (/Could not resolve (?:host|proxy)|Failed to connect|Could not connect|Connection (?:was )?(?:timed out|reset|refused)|Operation t(?:imed out|oo slow)|the server didn't answer within/i.test(stderr ?? "")) return "connection";
  return null;
}
// what to do before trying again, as a phrase the step to try again follows ("check the connection and" "run it again")
export function whatFirst(stderr, cwd) {
  const why = whyNoServer(stderr), signIn = `have Josh run git fetch in ${cwd} in a terminal of his own, where git's sign-in window can open; then`;
  if (why === "connection") return "check the connection and";
  if (why === "sign-in") return `git's sign-in to the server is missing or has expired for this Windows user: ${signIn}`;
  return `check the connection; git's sign-in to the server may also be missing or have expired for this Windows user: ${signIn}`;
}

// git fetch of a remote: null when it worked, else { why, first }: why not, as the start of a sentence, and what to do
// before trying again (whatFirst). A lock file that stops it is named and left alone. One stopped at its limit may have done its work: the server's tip is looked for here first.
export function fetchProblem(cwd, { remote = "origin", branch = null, ...limits } = {}) {
  const r = netGit(cwd, ["fetch", "-q", remote], limits);
  if (r.status === 0) return null;
  const lock = /unable to create|cannot lock|file exists/i.test(r.stderr) && r.stderr.match(/'([^'\n]+\.lock)'/)?.[1];
  if (lock) return { first: "then", why: `couldn't bring in the server's work: a lock file stops git (${lock}). Another git may be at work there, or one was stopped; nothing was deleted. If it is still there when no git runs, Josh removes it. So it` };
  if (r.timedOut && branch) {
    const s = askServer(cwd, branch, { remote, tries: 1 }), here = netLocal(cwd, `refs/remotes/${remote}/${branch}`);
    if (s.known && s.tip && s.tip === here) return null;
  }
  return { why: `couldn't ${whyNoServer(r.stderr) === "sign-in" ? "sign in to" : "reach"} the server (git fetch failed), so it`, first: whatFirst(r.stderr, cwd) };
}
const netLocal = (cwd, ref) => { try { return execFileSync("git", ["-C", cwd, "rev-parse", "--verify", "-q", ref], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).trim(); } catch { return null; } };

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
  const [limit, cwd, ...args] = process.argv.slice(2);
  const c = spawn("git", ["-C", cwd, ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" } });
  c.stdout.pipe(process.stdout); c.stderr.pipe(process.stderr);
  const t = setTimeout(() => {
    try { if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(c.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true, timeout: 10_000 }); else c.kill("SIGKILL"); } catch { /* it ended meanwhile */ }
    process.exit(124);
  }, Number(limit));
  c.on("error", (e) => { clearTimeout(t); console.error(`fatal: git didn't run: ${e.message}`); process.exitCode = 128; });
  c.on("close", (code) => { clearTimeout(t); process.exitCode = code ?? 128; });
}
