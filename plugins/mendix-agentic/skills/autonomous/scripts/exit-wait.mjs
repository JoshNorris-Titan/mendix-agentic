// Runs a command and returns when its process exits, not when its output closes (SPB-113). A process it started and
// left running can hold a copy of its output pipe, and waiting for the pipe to close (as spawnSync does) then waits for
// that leftover too. Output is passed through as it comes and returned whole; after the exit, what is still in the pipe
// gets `graceMs` to arrive before the pipe is let go.
import { spawn } from "node:child_process";

export function runToExit(cmd, args, { graceMs = 2000, echo = true, ...opts } = {}) {
  return new Promise((resolve) => {
    let stdout = "";
    const child = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "inherit"] });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (d) => { stdout += d; if (echo) process.stdout.write(d); });
    let closed = false;
    child.stdout.on("close", () => { closed = true; });
    child.on("error", (e) => resolve({ status: null, stdout, error: e }));
    child.on("exit", (code) => {
      const done = () => { child.stdout.destroy(); resolve({ status: code, stdout }); };
      if (closed) return done();
      const t = setTimeout(done, graceMs);
      child.stdout.once("close", () => { clearTimeout(t); done(); });
    });
  });
}

// the "left running" lines session.ps1 prints, as the run record keeps them
export function leftRunning(out) {
  return [...(out ?? "").matchAll(/^left running, (stopped|not stopped): (\d+) (\S+) ?(.*)$/gm)]
    .map(([, s, pid, name, rest]) => ({ pid: Number(pid), name, command: rest.trim(), stopped: s === "stopped" }));
}

// seconds after its result that session.ps1 ended a session still running (waiting on a background command it started),
// or null when the session exited by itself (SPB-163)
export function endedByRun(out) {
  const m = /^session ended by the run: (\d+) s after its result$/m.exec(out ?? "");
  return m ? Number(m[1]) : null;
}
