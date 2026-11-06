// The mirror's nightly check as a scheduled job (mirror/nightly.mjs, SPB-164): the task made to match
// mirror.nightly, and the session-start lines for a red, dead, overdue or never-run job. schtasks is faked; nothing
// is scheduled. Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const N = await import(pathToFileURL(path.join(PLUGIN, "mirror", "nightly.mjs")).href);
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));

/** A fake schtasks holding any number of tasks by name. */
function fakeSchtasks(initial = {}) {
  const tasks = { ...initial };
  const calls = [];
  const arg = (args, k) => args[args.indexOf(k) + 1];
  const exec = (cmd, args) => {
    calls.push([cmd, ...args]);
    const name = arg(args, "/TN");
    if (args[0] === "/Query") {
      const t = tasks[name];
      // What Windows reads back: the stored definition (with its own escaping of the quotes round the command).
      return t ? { code: 0, out: t.xml.replace(/<Command>"([^<]*)"<\/Command>/, "<Command>&quot;$1&quot;</Command>") } : { code: 1, out: "ERROR: The system cannot find the file specified." };
    }
    if (args[0] === "/Create") {
      // The suite hands schtasks a UTF-16 definition file: read the time and command back out of it, as Windows does.
      const xml = fs.readFileSync(arg(args, "/XML")).toString("utf16le").replace(/^\uFEFF/, "");
      tasks[name] = { time: /T(\d\d:\d\d):00</.exec(xml)[1], command: /<Command>"([^<]*)"<\/Command>/.exec(xml)[1].replace(/&amp;/g, "&"), xml };
      return { code: 0, out: "SUCCESS" };
    }
    if (args[0] === "/Delete") { delete tasks[name]; return { code: 0, out: "SUCCESS" }; }
    return { code: 1, out: "?" };
  };
  return { exec, calls, tasks };
}
const settings = (mirrorDir, mirror = {}, extra = {}) => ({ name: "Titan Time", workspace: mirrorDir ? path.dirname(mirrorDir) : null, mirrorDir, mirror: { nightly: false, nightlyTime: "02:00", ...mirror }, ...extra });

test("the task name and launcher are per project and mirror folder, outside every repository", () => {
  const a = N.taskName("Titan Time", "C:\\w\\ui"), b = N.taskName("Titan Time", "C:\\proof\\ui");
  assert.match(a, /^mendix-agentic nightly - Titan Time [0-9a-f]{8}$/);
  assert.notEqual(a, b, "two workspaces with the same name get two jobs");
  assert.equal(N.taskName("Titan Time", "C:\\W\\UI"), a, "the same folder in another case is the same job");
  assert.match(N.taskName("A/B:C", "x"), /^mendix-agentic nightly - A-B-C [0-9a-f]{8}$/);
  assert.equal(N.launcherPath("Titan Time", "C:\\w\\ui", { localAppData: "C:\\L" }), path.join("C:\\L", "mendix-agentic", "nightly", `${a.slice("mendix-agentic nightly - ".length)}.cmd`));
  const text = N.launcherText("C:\\m\\ui");
  assert.match(text, /cd \/d "C:\\m\\ui"/);
  assert.match(text, /call npm run nightly > "out\\verify\\nightly\.log" 2>&1/);
});

test("a task made with Windows' battery defaults is made again", () => {
  const m = tmp("nightly-m-");
  const lad = tmp("nightly-l-");
  const launcher = N.launcherPath("Titan Time", m, { localAppData: lad });
  const name = N.taskName("Titan Time", m);
  const calls = [];
  const exec = (cmd, args) => {
    calls.push(args[0]);
    if (args[0] === "/Query") return { code: 0, out: `<Task><StartBoundary>2026-11-05T02:00:00</StartBoundary><DisallowStartIfOnBatteries>true</DisallowStartIfOnBatteries><Command>&quot;${launcher}&quot;</Command></Task>` };
    return { code: 0, out: "SUCCESS" };
  };
  fs.mkdirSync(path.dirname(launcher), { recursive: true });
  fs.writeFileSync(launcher, N.launcherText(m));
  assert.equal(N.sync(settings(m, { nightly: true }), { exec, platform: "win32", localAppData: lad }).action, "updated");
  assert.ok(calls.includes("/Create"), name);
  // The definition it handed over runs on battery, and a sync of that task changes nothing more.
  const xml = fs.readFileSync(launcher.replace(/\.cmd$/, ".xml")).toString("utf16le");
  assert.match(xml, /<DisallowStartIfOnBatteries>false</);
  const f = fakeSchtasks({ [name]: { time: "02:00", command: launcher, xml: xml.replace(/^\uFEFF/, "") } });
  assert.equal(N.sync(settings(m, { nightly: true }), { exec: f.exec, platform: "win32", localAppData: lad }).action, "none");
});

test("a run still going after three hours is named as probably stuck", () => {
  const m = tmp("nightly-m-");
  fs.mkdirSync(path.join(m, "out", "verify"), { recursive: true });
  fs.writeFileSync(path.join(m, "out", "verify", "nightly.json"), JSON.stringify({ status: "RUNNING", startedAt: "2026-11-05T02:00:00Z", pid: 4242 }));
  assert.match(N.lastRunLines(settings(m), { now: Date.parse("2026-11-05T05:30:00Z"), alive: () => true })[0], /still running .* after three hours/);
  assert.deepEqual(N.lastRunLines(settings(m), { now: Date.parse("2026-11-05T03:00:00Z"), alive: () => true }), []);
});

test("off by default: nothing is scheduled, and a leftover task is removed with its launcher", () => {
  const m = tmp("nightly-m-");
  const lad = tmp("nightly-l-");
  const f = fakeSchtasks();
  assert.deepEqual(N.sync(settings(m), { exec: f.exec, platform: "win32", localAppData: lad }), { action: "none", message: "" });
  assert.equal(f.calls.filter((c) => c[1] !== "/Query").length, 0);
  assert.equal(N.sync(settings(m, { nightly: true }), { exec: f.exec, platform: "win32", localAppData: lad }).action, "created");
  const launcher = N.launcherPath("Titan Time", m, { localAppData: lad });
  const r = N.sync(settings(m), { exec: f.exec, platform: "win32", localAppData: lad });
  assert.equal(r.action, "removed");
  assert.deepEqual(f.tasks, {});
  assert.ok(!fs.existsSync(launcher), "the launcher goes with the task");
});

test("turned on: the launcher and its record are written and the task created; a second sync changes nothing; a new time updates it", () => {
  const m = tmp("nightly-m-");
  const lad = tmp("nightly-l-");
  const f = fakeSchtasks();
  const on = settings(m, { nightly: true });
  const r = N.sync(on, { exec: f.exec, platform: "win32", localAppData: lad });
  assert.equal(r.action, "created");
  assert.match(r.message, /daily at 02:00/);
  const launcher = N.launcherPath("Titan Time", m, { localAppData: lad });
  assert.equal(fs.readFileSync(launcher, "utf8"), N.launcherText(m));
  const record = JSON.parse(fs.readFileSync(launcher.replace(/\.cmd$/, ".json"), "utf8"));
  assert.equal(record.workspace, path.dirname(m));
  const t = f.tasks[N.taskName("Titan Time", m)];
  assert.deepEqual({ time: t.time, command: t.command }, { time: "02:00", command: launcher });
  // Windows' defaults would keep it from ever starting on a laptop on battery.
  assert.match(t.xml, /<DisallowStartIfOnBatteries>false<\/DisallowStartIfOnBatteries>/);
  assert.match(t.xml, /<StopIfGoingOnBatteries>false<\/StopIfGoingOnBatteries>/);
  assert.match(t.xml, /<StartWhenAvailable>true<\/StartWhenAvailable>/);
  assert.equal(N.sync(on, { exec: f.exec, platform: "win32", localAppData: lad }).action, "none");
  assert.equal(N.sync(settings(m, { nightly: true, nightlyTime: "03:30" }), { exec: f.exec, platform: "win32", localAppData: lad }).action, "updated");
  assert.equal(f.tasks[N.taskName("Titan Time", m)].time, "03:30");
});

test("a missing mirror keeps the job; switching off removes this workspace's jobs, and only its own", () => {
  const lad = tmp("nightly-l-");
  const f = fakeSchtasks();
  const mirrorIn = (ws) => { const d = path.join(ws, "mirror"); fs.mkdirSync(d); return d; };
  const mine = mirrorIn(tmp("nightly-w-")), other = mirrorIn(tmp("nightly-w-"));
  N.sync(settings(mine, { nightly: true }), { exec: f.exec, platform: "win32", localAppData: lad });
  N.sync(settings(other, { nightly: true }), { exec: f.exec, platform: "win32", localAppData: lad });
  assert.equal(Object.keys(f.tasks).length, 2);
  // The folder gone for a moment (re-cloned, or no workflow.mirror and no mirror/ yet): kept, and said.
  const gone = { ...settings(mine, { nightly: true }), mirrorDir: null };
  const k = N.sync(gone, { exec: f.exec, platform: "win32", localAppData: lad });
  assert.equal(k.action, "failed");
  assert.match(k.message, /no mirror folder.*kept.*nightly\.mjs remove/);
  assert.equal(Object.keys(f.tasks).length, 2);
  // Switched off (what `nightly.mjs remove` does): this workspace's job goes, the other workspace's stays.
  const r = N.sync({ ...gone, mirror: { ...gone.mirror, nightly: false } }, { exec: f.exec, platform: "win32", localAppData: lad });
  assert.equal(r.action, "removed");
  assert.deepEqual(Object.keys(f.tasks), [N.taskName("Titan Time", other)]);
  assert.deepEqual(N.workspaceJobs(path.dirname(mine), { localAppData: lad }), []);
});

test("a project renamed, or its mirror moved, has its old job replaced, never two jobs at once", () => {
  const lad = tmp("nightly-l-");
  const f = fakeSchtasks();
  const ws = tmp("nightly-w-");
  const a = path.join(ws, "mirror"), b = path.join(ws, "ui");
  fs.mkdirSync(a); fs.mkdirSync(b);
  N.sync(settings(a, { nightly: true }), { exec: f.exec, platform: "win32", localAppData: lad });
  const renamed = N.sync({ ...settings(a, { nightly: true }), name: "Titan Time 2" }, { exec: f.exec, platform: "win32", localAppData: lad });
  assert.equal(renamed.action, "created");
  assert.match(renamed.message, /renamed or its mirror moved, so its scheduled job .* was removed/);
  assert.deepEqual(Object.keys(f.tasks), [N.taskName("Titan Time 2", a)]);
  N.sync({ ...settings(b, { nightly: true }), name: "Titan Time 2", workspace: ws }, { exec: f.exec, platform: "win32", localAppData: lad });
  assert.deepEqual(Object.keys(f.tasks), [N.taskName("Titan Time 2", b)]);
  assert.equal(N.workspaceJobs(ws, { localAppData: lad }).length, 1);
});

test("a mirror another workspace already runs nightly is not scheduled twice, and that workspace's job is left alone", () => {
  const lad = tmp("nightly-l-");
  const f = fakeSchtasks();
  const ws1 = tmp("nightly-w-"), ws2 = tmp("nightly-w-");
  const shared = path.join(ws1, "mirror");
  fs.mkdirSync(shared);
  assert.equal(N.sync({ ...settings(shared, { nightly: true }), workspace: ws1 }, { exec: f.exec, platform: "win32", localAppData: lad }).action, "created");
  const other = N.sync({ ...settings(shared, { nightly: true }), workspace: ws2 }, { exec: f.exec, platform: "win32", localAppData: lad });
  assert.equal(other.action, "failed");
  assert.match(other.message, /already runs this mirror/);
  assert.equal(N.sync({ ...settings(shared), workspace: ws2 }, { exec: f.exec, platform: "win32", localAppData: lad }).action, "none", "switching off in the other workspace removes nothing");
  assert.equal(Object.keys(f.tasks).length, 1);
});

test("a task whose query fails for another reason is not taken for gone: its record stays", () => {
  const lad = tmp("nightly-l-");
  const ws = tmp("nightly-w-");
  const m = path.join(ws, "mirror");
  fs.mkdirSync(m);
  const f = fakeSchtasks();
  N.sync(settings(m, { nightly: true }), { exec: f.exec, platform: "win32", localAppData: lad });
  const denied = (cmd, args) => ({ code: 1, out: "ERROR: Access is denied." });
  const r = N.sync(settings(m), { exec: denied, platform: "win32", localAppData: lad });
  assert.equal(r.action, "failed");
  assert.match(r.message, /Access is denied/);
  assert.equal(N.workspaceJobs(ws, { localAppData: lad }).length, 1, "the record stays, so a later session can still remove it");
});

test("on but not schedulable: a missing mirror folder, a % in its path, another platform, a schtasks failure are said", () => {
  const f = fakeSchtasks();
  assert.equal(N.sync(settings(path.join(os.tmpdir(), "no-such-mirror-xyz"), { nightly: true }), { exec: f.exec, platform: "win32" }).action, "failed");
  const pct = path.join(tmp("nightly-p-"), "a%PATH%b");
  fs.mkdirSync(pct);
  const p = N.sync(settings(pct, { nightly: true }), { exec: f.exec, platform: "win32", localAppData: tmp("nightly-l-") });
  assert.equal(p.action, "failed");
  assert.match(p.message, /holds a % or "/);
  assert.equal(N.sync(settings(tmp("nightly-m-"), { nightly: true }), { exec: f.exec, platform: "linux" }).action, "unsupported");
  const failing = (cmd, args) => (args[0] === "/Query" ? { code: 1, out: "" } : { code: 1, out: "Access is denied." });
  const r = N.sync(settings(tmp("nightly-m-"), { nightly: true }), { exec: failing, platform: "win32", localAppData: tmp("nightly-l-") });
  assert.equal(r.action, "failed");
  assert.match(r.message, /Access is denied/);
});

test("the session start names a red nightly run, one that died, one overdue, and a job that never wrote a result", () => {
  const m = tmp("nightly-m-");
  const lad = tmp("nightly-l-");
  const write = (body) => { fs.mkdirSync(path.join(m, "out", "verify"), { recursive: true }); fs.writeFileSync(path.join(m, "out", "verify", "nightly.json"), JSON.stringify(body)); };
  const now = Date.parse("2026-11-05T09:00:00Z");
  assert.deepEqual(N.lastRunLines(settings(m), { now, localAppData: lad }), []);
  // Switched on and scheduled two days ago, but no result was ever written.
  const launcher = N.launcherPath("Titan Time", m, { localAppData: lad });
  fs.mkdirSync(path.dirname(launcher), { recursive: true });
  fs.writeFileSync(launcher.replace(/\.cmd$/, ".json"), JSON.stringify({ scheduledAt: "2026-11-03T08:00:00Z", workspace: path.dirname(m), mirrorDir: m }));
  assert.match(N.lastRunLines(settings(m, { nightly: true }), { now, localAppData: lad })[0], /there is no result from it/);
  assert.deepEqual(N.lastRunLines(settings(m, { nightly: true }), { now: Date.parse("2026-11-03T20:00:00Z"), localAppData: lad }), [], "not before its first night has passed");
  write({ status: "PASS", startedAt: "2026-11-05T02:00:00Z", finishedAt: "2026-11-05T02:04:00Z", results: [] });
  assert.deepEqual(N.lastRunLines(settings(m, { nightly: true }), { now }), []);
  write({ status: "PENDING", finishedAt: "2026-11-05T02:04:00Z", results: [{ step: "oracle", status: "PENDING", detail: "no Studio Pro" }] });
  assert.deepEqual(N.lastRunLines(settings(m), { now }), [], "pending is not red");
  write({ status: "FAIL", finishedAt: "2026-11-05T02:04:00Z", results: [{ step: "tests:nightly", status: "FAIL", detail: "exit 1 — 2 failed, 40 passed" }] });
  assert.match(N.lastRunLines(settings(m), { now })[0], /last nightly check is RED .*tests:nightly \(exit 1 — 2 failed, 40 passed\)/);
  write({ status: "RUNNING", startedAt: "2026-11-05T02:00:00Z", pid: 99999 });
  assert.match(N.lastRunLines(settings(m), { now, alive: () => false })[0], /stopped before writing a verdict/);
  assert.deepEqual(N.lastRunLines(settings(m), { now: Date.parse("2026-11-05T03:00:00Z"), alive: () => true }), [], "still running an hour in: nothing to say");
  write({ status: "PASS", finishedAt: "2026-10-30T02:04:00Z", results: [] });
  assert.match(N.lastRunLines(settings(m, { nightly: true }), { now })[0], /last run was 2026-10-30/);
  assert.deepEqual(N.lastRunLines(settings(m), { now }), [], "overdue only matters when it is switched on");
});
