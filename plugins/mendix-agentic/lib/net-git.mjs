// A git command that talks to the server, with a time limit and no way to wait for a password (SPB-294). A server that
// accepts and never answers would otherwise hold the step, and a sign-in nobody sees would too. Killing git alone
// leaves its git-remote-https running with the pipes open, so at the limit the whole tree is stopped, by its process id:
// this file runs itself as a small child that can do that while the caller waits.
// netGit(cwd, args, { timeoutMs }) -> { status, stdout, stderr, timedOut }; a timeout has status 124, never an answer.
import { spawn, spawnSync, execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
export const NET = new Set(["ls-remote", "fetch", "push"]);
const LIMIT = { "ls-remote": 15_000, fetch: 120_000, push: 300_000 };
export function netGit(cwd, args, { timeoutMs = LIMIT[args[0]] ?? 60_000 } = {}) {
  const r = spawnSync(process.execPath, [SELF, String(timeoutMs), cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true, timeout: timeoutMs + 20_000, maxBuffer: 1 << 26 });
  const status = r.error ? 124 : r.status;
  return { status, stdout: r.stdout ?? "", stderr: status === 124 ? `fatal: the server didn't answer within ${Math.round(timeoutMs / 1000)} s` : r.stderr ?? "", timedOut: status === 124 };
}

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
