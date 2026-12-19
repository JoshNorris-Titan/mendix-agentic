// Other test runs on this machine (SPB-236): screen-demo-live's line-up test waits while they run their files.
import { spawnSync } from "node:child_process";

// The test files other test runs on this machine are running now (SPB-236): node processes that name one *.test.mjs
// file, not this run's own (children of this run's runner, or the runner itself), not a runner (`node --test ...`,
// which only starts its files and waits on them, so it is never idle before its own screen-demo-live ends), and not
// another run's screen-demo-live (it waits on that file's lock). procs: [{ pid, ppid, cmd }].
export function otherRunFiles(procs, { self = process.pid, parent = process.ppid } = {}) {
  return procs
    .filter((p) => p.pid !== self && p.pid !== parent && p.ppid !== parent && !/(^|\s)--test(\s|$)/.test(p.cmd || ""))
    .map((p) => (String(p.cmd || "").match(/([^\s"\\/]+\.test\.mjs)"?\s*$/) || [])[1])
    .filter((f) => f && f !== "screen-demo-live.test.mjs");
}
export function nodeProcesses() {
  if (process.platform === "win32") {
    const ps = "@(Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | ForEach-Object { [pscustomobject]@{ pid = $_.ProcessId; ppid = $_.ParentProcessId; cmd = $_.CommandLine } }) | ConvertTo-Json -Compress";
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", timeout: 60000, windowsHide: true });
    if (r.status !== 0) return null;
    try { const v = JSON.parse(r.stdout.trim() || "[]"); return Array.isArray(v) ? v : [v]; } catch { return null; }
  }
  const r = spawnSync("ps", ["-A", "-o", "pid=,ppid=,args="], { encoding: "utf8", timeout: 60000 });
  if (r.status !== 0) return null;
  return r.stdout.split("\n").map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter((m) => m && /node/.test(m[3])).map((m) => ({ pid: +m[1], ppid: +m[2], cmd: m[3] }));
}
// Wait, up to `max` ms, while other test runs' files are running. Playwright's recorder (1.61) places each frame by
// its stamp counted from the frame before, and a frame stamped earlier than the one before it adds frames that were
// already there: what follows lands later in the video. Under load that happens through the whole recording
// (2026-12-18, three other full runs going: 0.23 to 0.54 s later by the title card's end, 0.41 to 0.87 s by the steps
// after it, against 0.07 to 0.10 s before the sign-in; one run alone: within 0.05 s), so a lag measured at one point
// can't hold for the rest, and the page has nothing on screen to measure it again by. The screencast capture (the
// default) sorts its own frames and is not affected. So screen-demo-live's line-up test waits here, holding that file's lock, until
// the other runs' files are done (their own screen-demo-live waits on the lock, and is not counted). A line on stderr
// every minute names them; past `max` it goes ahead and says so; a machine whose processes can't be listed doesn't wait.
export async function waitForOtherRuns(max) {
  const until = Date.now() + max;
  let said = 0, waited = false;
  for (;;) {
    const procs = nodeProcesses();
    if (!procs) { process.stderr.write("screen-demo-live: the machine's processes could not be listed; not waiting for other test runs\n"); return; }
    const files = otherRunFiles(procs);
    if (!files.length) { if (waited) process.stderr.write("screen-demo-live: no other test run's files are running now; recording\n"); return; }
    if (Date.now() >= until) { process.stderr.write(`screen-demo-live: other test runs are still running ${files.length} file(s) after ${Math.round(max / 60000)} min; recording anyway\n`); return; }
    if (Date.now() - said >= 60000) { said = Date.now(); process.stderr.write(`screen-demo-live: waiting for other test runs to finish ${files.length} file(s) before recording (${[...new Set(files)].slice(0, 5).join(", ")}${files.length > 5 ? ", ..." : ""}) (SPB-236)\n`); }
    waited = true;
    await new Promise((r) => setTimeout(r, 15000));
  }
}
