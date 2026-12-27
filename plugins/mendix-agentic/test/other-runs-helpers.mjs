// Other test runs on this machine (SPB-236): screen-demo-live's line-up test waits while they run their files.
import { execFile } from "node:child_process";

// The test files other test runs on this machine are running now (SPB-236): node processes that name one *.test.mjs
// file, not this run's own (children of this run's runner, or the runner itself), not a runner (`node --test ...`,
// which only starts its files and waits on them, so it is never idle before its own screen-demo-live ends), and not
// another run's screen-demo-live (it waits on that file's lock). procs: [{ pid, ppid, cmd }].
// Known limits: it sees only node processes, and counts only a *.test.mjs named last on the command line. So it misses
// a run with --test-isolation=none (its files run inside the runner, which is skipped), .test.js or .test.cjs files, a
// file with arguments after it, a process whose command line can't be read (null, another user's), and load that isn't
// a test file (a build, a browser, Studio Pro). This run's own files are left out on purpose: a run alone is the baseline.
// A file process counts only while its parent (the runner that started it, a node process) is in the list: a file left
// behind by a runner that has died would otherwise hold every line-up test for the whole wait.
export function otherRunFiles(procs, { self = process.pid, parent = process.ppid } = {}) {
  const alive = new Set(procs.map((p) => p.pid));
  return procs
    .filter((p) => p.pid !== self && p.pid !== parent && p.ppid !== parent && alive.has(p.ppid) && !/(^|\s)--test(\s|$)/.test(p.cmd || ""))
    .map((p) => (String(p.cmd || "").match(/([^\s"\\/]+\.test\.mjs)"?\s*$/) || [])[1])
    .filter((f) => f && f !== "screen-demo-live.test.mjs");
}
// The machine's node processes, [{ pid, ppid, cmd }], or null when they can't be listed in timeoutMs. Asynchronous, so
// the caller's timers (screen-demo-live's lock heartbeat) keep running while Windows answers.
export function nodeProcesses(timeoutMs = 60000) {
  const run = (cmd, args) => new Promise((done) => {
    execFile(cmd, args, { encoding: "utf8", timeout: timeoutMs, windowsHide: true, maxBuffer: 1 << 26 }, (err, stdout) => done(err ? null : stdout));
  });
  if (process.platform === "win32") {
    const ps = "@(Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | ForEach-Object { [pscustomobject]@{ pid = $_.ProcessId; ppid = $_.ParentProcessId; cmd = $_.CommandLine } }) | ConvertTo-Json -Compress";
    return run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps]).then((out) => {
      if (out === null) return null;
      try { const v = JSON.parse(out.trim() || "[]"); return Array.isArray(v) ? v : [v]; } catch { return null; }
    });
  }
  return run("ps", ["-A", "-o", "pid=,ppid=,args="]).then((out) => out === null ? null
    : out.split("\n").map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter((m) => m && /node/.test(m[3])).map((m) => ({ pid: +m[1], ppid: +m[2], cmd: m[3] })));
}
// Wait, up to `max` ms, while other test runs' files are running. Playwright's recorder (1.61) places each frame at its
// stamp counted from the first frame's stamp, and writes the frame before it again for each slot in between; a frame
// stamped earlier than the one before it is written nowhere at first, then repeated over slots already written, which
// adds frames: what follows lands later in the video. Under load the picture moves later in steps around page
// changes (the sign-in, the title card) and holds between them (2026-12-18, three other full runs going, six
// recordings: 0.04 to 0.10 s before the sign-in; after demo-lib's correction at the title card the steps after it
// were still 0.28 to 0.52 s off; planning/reviews/SPB-236-evidence/probe-under-load.txt). A lag measured at one point
// can't hold past the next step, and the page has nothing on screen to measure it again by. The screencast capture (the
// default) sorts its own frames and is not affected. So screen-demo-live's line-up test waits here, holding that
// file's lock, until the other runs' files are done (their own screen-demo-live waits on the lock, and is not counted).
// A line on stderr every minute names them. The wait ends by `max`: each listing gets the time left, at most 60 s, and
// each pause no more than the time left. A listing that fails (or throws) is tried again at the next pause; but when
// none has succeeded yet, three failures in a row end the wait ("unknown"), so a machine that can't list its processes
// doesn't wait the whole time. At `max` the last good listing decides: other runs in it, "load" (the recording is made
// anyway, and a line says under load); none ever, "unknown". Returns "quiet", "load" or "unknown". list, pause, log,
// now and sleep are for the tests.
export async function waitForOtherRuns(max, { list = nodeProcesses, pause = 15000, log = (m) => process.stderr.write(m), now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const until = now() + max;
  let said = 0, waited = false, last = null, failures = 0;
  for (;;) {
    const left = until - now();
    if (left <= 0) break;
    let procs = null;
    try { procs = await list(Math.min(left, 60000)); } catch { procs = null; }
    if (procs) {
      failures = 0;
      last = otherRunFiles(procs);
      if (!last.length) { if (waited) log("screen-demo-live: no other test run's files are running now; recording\n"); return "quiet"; }
    } else if (!last && ++failures >= 3) break;
    if (now() >= until) break;
    if (last && now() - said >= 60000) { said = now(); log(`screen-demo-live: waiting for other test runs to finish ${last.length} file(s) before recording (${[...new Set(last)].slice(0, 5).join(", ")}${last.length > 5 ? ", ..." : ""}) (SPB-236)\n`); }
    waited = true;
    await sleep(Math.max(0, Math.min(pause, until - now())));
  }
  if (!last) { log("screen-demo-live: the machine's processes could not be listed; not waiting for other test runs\n"); return "unknown"; }
  const mins = max >= 60000 ? `${Math.round(max / 60000)} min` : `${Math.round(max / 1000)} s`;
  log(`screen-demo-live: other test runs were still running ${last.length} file(s) when last listed, after ${mins}; recording anyway, UNDER LOAD: a line-up miss here may be the machine (SPB-236)\n`);
  return "load";
}
