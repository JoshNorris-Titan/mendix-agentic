// The mirror's nightly check as a scheduled job (mirror/nightly.mjs, SPB-164): the task made to match
// mirror.nightly, and the session-start lines for a red or overdue run. schtasks is faked; nothing is scheduled.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const N = await import(pathToFileURL(path.join(PLUGIN, "mirror", "nightly.mjs")).href);
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));

function fakeSchtasks(task = null) {
  const calls = [];
  const exec = (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === "/Query") return task ? { code: 0, out: `<Task><Triggers><CalendarTrigger><StartBoundary>2026-11-05T${task.time}:00</StartBoundary></CalendarTrigger></Triggers><Actions><Exec><Command>&quot;${task.command}&quot;</Command></Exec></Actions></Task>` } : { code: 1, out: "ERROR: The system cannot find the file specified." };
    if (args[0] === "/Create") { task = { time: args[args.indexOf("/ST") + 1], command: args[args.indexOf("/TR") + 1].replace(/"/g, "") }; return { code: 0, out: "SUCCESS" }; }
    if (args[0] === "/Delete") { task = null; return { code: 0, out: "SUCCESS" }; }
    return { code: 1, out: "?" };
  };
  return { exec, calls, get task() { return task; } };
}
const settings = (mirrorDir, mirror = {}) => ({ name: "Titan Time", mirrorDir, mirror: { nightly: false, nightlyTime: "02:00", ...mirror } });

test("the task name and launcher are per project and outside every repository", () => {
  assert.equal(N.taskName("Titan Time"), "mendix-agentic nightly - Titan Time");
  assert.equal(N.taskName("A/B:C"), "mendix-agentic nightly - A-B-C");
  assert.equal(N.launcherPath("Titan Time", { localAppData: "C:\\L" }), path.join("C:\\L", "mendix-agentic", "nightly", "Titan Time.cmd"));
  const text = N.launcherText("C:\\m\\ui");
  assert.match(text, /cd \/d "C:\\m\\ui"/);
  assert.match(text, /call npm run nightly > "out\\verify\\nightly\.log" 2>&1/);
});

test("off by default: nothing is scheduled, and a leftover task is removed", () => {
  const m = tmp("nightly-m-");
  const f = fakeSchtasks();
  assert.deepEqual(N.sync(settings(m), { exec: f.exec, platform: "win32" }), { action: "none", message: "" });
  assert.equal(f.calls.filter((c) => c[1] !== "/Query").length, 0);
  const g = fakeSchtasks({ time: "02:00", command: "C:\\x.cmd" });
  const r = N.sync(settings(m), { exec: g.exec, platform: "win32" });
  assert.equal(r.action, "removed");
  assert.equal(g.task, null);
});

test("turned on: the launcher is written and the task created; a second sync changes nothing; a new time updates it", () => {
  const m = tmp("nightly-m-");
  const lad = tmp("nightly-l-");
  const f = fakeSchtasks();
  const on = settings(m, { nightly: true });
  const r = N.sync(on, { exec: f.exec, platform: "win32", localAppData: lad });
  assert.equal(r.action, "created");
  assert.match(r.message, /daily at 02:00/);
  const launcher = N.launcherPath("Titan Time", { localAppData: lad });
  assert.equal(fs.readFileSync(launcher, "utf8"), N.launcherText(m));
  assert.deepEqual({ time: f.task.time, command: f.task.command }, { time: "02:00", command: launcher });
  assert.equal(N.sync(on, { exec: f.exec, platform: "win32", localAppData: lad }).action, "none");
  const later = settings(m, { nightly: true, nightlyTime: "03:30" });
  assert.equal(N.sync(later, { exec: f.exec, platform: "win32", localAppData: lad }).action, "updated");
  assert.equal(f.task.time, "03:30");
});

test("on but not schedulable: a missing mirror folder, another platform, a schtasks failure are said", () => {
  const f = fakeSchtasks();
  assert.equal(N.sync(settings(path.join(os.tmpdir(), "no-such-mirror-xyz"), { nightly: true }), { exec: f.exec, platform: "win32" }).action, "failed");
  assert.equal(N.sync(settings(tmp("nightly-m-"), { nightly: true }), { exec: f.exec, platform: "linux" }).action, "unsupported");
  const failing = (cmd, args) => (args[0] === "/Query" ? { code: 1, out: "" } : { code: 1, out: "Access is denied." });
  const r = N.sync(settings(tmp("nightly-m-"), { nightly: true }), { exec: failing, platform: "win32", localAppData: tmp("nightly-l-") });
  assert.equal(r.action, "failed");
  assert.match(r.message, /Access is denied/);
});

test("the session start names a red nightly run, one that died, and one overdue while switched on", () => {
  const m = tmp("nightly-m-");
  const write = (body) => { fs.mkdirSync(path.join(m, "out", "verify"), { recursive: true }); fs.writeFileSync(path.join(m, "out", "verify", "nightly.json"), JSON.stringify(body)); };
  const now = Date.parse("2026-11-05T09:00:00Z");
  assert.deepEqual(N.lastRunLines(settings(m), { now }), []);
  write({ status: "PASS", startedAt: "2026-11-05T02:00:00Z", finishedAt: "2026-11-05T02:04:00Z", results: [] });
  assert.deepEqual(N.lastRunLines(settings(m, { nightly: true }), { now }), []);
  write({ status: "PENDING", finishedAt: "2026-11-05T02:04:00Z", results: [{ step: "oracle", status: "PENDING", detail: "no Studio Pro" }] });
  assert.deepEqual(N.lastRunLines(settings(m), { now }), [], "pending is not red");
  write({ status: "FAIL", finishedAt: "2026-11-05T02:04:00Z", results: [{ step: "tests:nightly", status: "FAIL", detail: "exit 1 — 2 failed, 40 passed" }] });
  assert.match(N.lastRunLines(settings(m), { now })[0], /last nightly check is RED .*tests:nightly \(exit 1 — 2 failed, 40 passed\)/);
  write({ status: "RUNNING", startedAt: "2026-11-05T02:00:00Z", pid: 99999 });
  assert.match(N.lastRunLines(settings(m), { now, alive: () => false })[0], /stopped before writing a verdict/);
  assert.deepEqual(N.lastRunLines(settings(m), { now, alive: () => true }), []);
  write({ status: "PASS", finishedAt: "2026-10-30T02:04:00Z", results: [] });
  assert.match(N.lastRunLines(settings(m, { nightly: true }), { now })[0], /last run was 2026-10-30/);
  assert.deepEqual(N.lastRunLines(settings(m), { now }), [], "overdue only matters when it is switched on");
});
