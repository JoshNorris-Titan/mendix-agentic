// The mirror's nightly check as a scheduled job on this machine (SPB-164). A cloud schedule can't reach this
// machine, so the nightly run is a Windows scheduled task that runs `npm run nightly` in the project's mirror.
// It is off until a project sets `mirror.nightly: true` in .claude/mendix-project.json (the time is
// `mirror.nightlyTime`, default 02:00, local).
//
// The session start (hooks/session-start.mjs) calls `sessionLines`: it makes the task match the setting (creates
// or updates it when on, removes it when off) and says so, and it names a nightly run whose last result is red.
//
//   node nightly.mjs status|sync|remove [--workspace <dir>]
//
// The task runs a small launcher kept outside every repository (%LOCALAPPDATA%\mendix-agentic\nightly\), which
// writes the run's console output to <mirror>/out/verify/nightly.log; the verdict is <mirror>/out/verify/nightly.json
// (scripts/verify.mjs). It runs only while Josh is signed in to Windows, as Josh.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

export const TASK_PREFIX = "mendix-agentic nightly";

/**
 * The scheduled task's name: the project's name (anything schtasks or a file name dislikes replaced) and a short hash
 * of its mirror folder, so two workspaces with the same name (a proof copy that kept it) never share a job.
 */
export function taskName(projectName, mirrorDir) {
  const safe = String(projectName || "project").replace(/[^A-Za-z0-9 ._-]/g, "-").trim() || "project";
  const id = createHash("sha256").update(path.resolve(String(mirrorDir || "")).toLowerCase()).digest("hex").slice(0, 8);
  return `${TASK_PREFIX} - ${safe} ${id}`;
}

export function launcherPath(projectName, mirrorDir, { localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local") } = {}) {
  return path.join(localAppData, "mendix-agentic", "nightly", `${taskName(projectName, mirrorDir).slice(TASK_PREFIX.length + 3)}.cmd`);
}
/** When the job was scheduled, kept beside the launcher: a job that never writes a result is named after a day. */
const markerPath = (launcher) => launcher.replace(/\.cmd$/, ".json");

/** The launcher's text: run the nightly check in the mirror, its output to out/verify/nightly.log. */
export function launcherText(mirrorDir) {
  return [
    "@echo off",
    "rem Written by the mendix-agentic suite (mirror/nightly.mjs). Rewritten at every session start; don't edit.",
    `cd /d "${mirrorDir}" || exit /b 1`,
    'if not exist "out\\verify" mkdir "out\\verify"',
    'call npm run nightly > "out\\verify\\nightly.log" 2>&1',
    "",
  ].join("\r\n");
}

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", windowsHide: true });
  return { code: r.status ?? (r.error ? -1 : 1), out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
};

/**
 * The task's definition. schtasks' own /SC DAILY leaves Windows' defaults, which never start a task on battery and
 * stop it when the laptop unplugs: on a laptop the nightly run would sit "Queued" and never run (seen 2026-11-05).
 * So the suite writes the whole task: it runs on battery, a night missed while the computer slept runs when it wakes,
 * one run at a time; as Josh, only while he is signed in. Task Scheduler ends the launcher after two hours, which
 * may leave the check it started running: a run still going after three hours is named at session start.
 */
export function taskXml(time, launcher) {
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return [
    '<?xml version="1.0" encoding="UTF-16"?>',
    '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
    "  <RegistrationInfo><Description>mendix-agentic: the mirror's nightly check (npm run nightly). Managed by the suite's mirror/nightly.mjs; turn it off with mirror.nightly in the project's settings.</Description></RegistrationInfo>",
    `  <Triggers><CalendarTrigger><StartBoundary>2026-01-01T${time}:00</StartBoundary><Enabled>true</Enabled><ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger></Triggers>`,
    '  <Principals><Principal id="Author"><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>',
    "  <Settings>",
    "    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>",
    "    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>",
    "    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>",
    "    <StartWhenAvailable>true</StartWhenAvailable>",
    "    <ExecutionTimeLimit>PT2H</ExecutionTimeLimit>",
    "    <Enabled>true</Enabled>",
    "  </Settings>",
    `  <Actions Context="Author"><Exec><Command>"${esc(launcher)}"</Command></Exec></Actions>`,
    "</Task>",
    "",
  ].join("\r\n");
}
const xmlPath = (launcher) => launcher.replace(/\.cmd$/, ".xml");

/** The task as Windows has it: null when there is none, else { time, command, outdated }. */
export function queryTask(name, { exec = run } = {}) {
  const r = exec("schtasks", ["/Query", "/TN", name, "/XML"]);
  if (r.code !== 0) return null;
  const time = (/<StartBoundary>[^<]*T(\d\d:\d\d)/.exec(r.out) || [])[1] ?? null;
  const command = (/<Command>([^<]*)<\/Command>/.exec(r.out) || [])[1] ?? null;
  // The settings the suite owns must read back as it wrote them; a task made with Windows' defaults (or changed by
  // hand in Task Scheduler) is made again.
  const outdated = !(/<DisallowStartIfOnBatteries>false</.test(r.out) && /<StopIfGoingOnBatteries>false</.test(r.out) && /<StartWhenAvailable>true</.test(r.out) && /<MultipleInstancesPolicy>IgnoreNew</.test(r.out));
  const unescape = (t) => t.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  return { time, command: command && unescape(command).replace(/^"|"$/g, ""), outdated };
}

/**
 * The jobs this workspace scheduled, found by the workspace their records name (never by the current task name, so
 * a project renamed or a mirror moved still finds its old job): [{ name, launcher, marker, record }].
 */
export function workspaceJobs(workspace, { fsImpl = fs, localAppData } = {}) {
  if (!workspace) return [];
  const dir = path.dirname(launcherPath("x", "x", localAppData ? { localAppData } : {}));
  let files = [];
  try { files = fsImpl.readdirSync(dir).filter((f) => f.endsWith(".json")); } catch { return []; }
  const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  const jobs = [];
  for (const f of files) {
    let record = null;
    try { record = JSON.parse(fsImpl.readFileSync(path.join(dir, f), "utf8")); } catch { continue; }
    if (!record?.workspace || !same(record.workspace, workspace)) continue;
    const base = f.slice(0, -".json".length);
    jobs.push({ name: `${TASK_PREFIX} - ${base}`, launcher: path.join(dir, `${base}.cmd`), marker: path.join(dir, f), record });
  }
  return jobs;
}

/**
 * Deletes a job's task, then its launcher and record. Returns null, or the error text. The delete is always tried:
 * a query that failed for another reason must not leave a task running whose record is gone.
 */
function removeJob(job, { exec, fsImpl }) {
  const r = exec("schtasks", ["/Delete", "/TN", job.name, "/F"]);
  if (r.code !== 0 && queryTask(job.name, { exec })) return r.out.trim() || `schtasks exit ${r.code}`;
  if (r.code !== 0 && !/cannot find|does not exist|not found/i.test(r.out)) return r.out.trim() || `schtasks exit ${r.code}`;
  for (const f of [job.launcher, job.marker, xmlPath(job.launcher)]) { try { fsImpl.rmSync(f, { force: true }); } catch { /* already gone */ } }
  return null;
}

/**
 * Makes this workspace's scheduled jobs match the settings: none when `mirror.nightly` is off, else exactly one, for
 * the mirror folder and time set now (a job under another name, from a renamed project or a moved mirror, is
 * removed). Returns { action: "none" | "created" | "updated" | "removed" | "unsupported" | "failed", message }.
 * When it is on but the mirror folder is missing, the jobs are kept (the folder may be on its way back) and that is
 * said: `node nightly.mjs remove` takes them away for good. `settings` is lib/settings.mjs's resolved settings.
 */
export function sync(settings, { exec = run, platform = process.platform, fsImpl = fs, localAppData } = {}) {
  const on = settings?.mirror?.nightly === true;
  const mirrorDir = settings?.mirrorDir;
  const lad = localAppData ? { localAppData } : {};
  if (platform !== "win32") {
    return on && mirrorDir ? { action: "unsupported", message: `The mirror's nightly check is on (mirror.nightly), but the scheduled job is only built for Windows, so nothing runs it here.` } : { action: "none", message: "" };
  }
  const mine = workspaceJobs(settings?.workspace, { fsImpl, ...lad });
  const removeAll = (jobs, why) => {
    const removed = [];
    for (const j of jobs) {
      const err = removeJob(j, { exec, fsImpl });
      if (err) return { action: "failed", message: `${why}, but its scheduled job "${j.name}" couldn't be removed: ${err}${removed.length ? ` (removed: ${removed.join(", ")})` : ""}` };
      removed.push(`"${j.name}"`);
    }
    return removed.length ? { action: "removed", message: `${why}, so its scheduled job${removed.length > 1 ? "s" : ""} ${removed.join(", ")} ${removed.length > 1 ? "were" : "was"} removed.` } : { action: "none", message: "" };
  };
  if (!on) return removeAll(mine, "The mirror's nightly check is off (mirror.nightly)");
  if (!mirrorDir || !fsImpl.existsSync(mirrorDir)) {
    const kept = mine.length ? ` Its job${mine.length > 1 ? "s are" : " is"} kept, in case the folder comes back; \`node mirror/nightly.mjs remove\` takes ${mine.length > 1 ? "them" : "it"} away for good.` : "";
    return { action: "failed", message: `The mirror's nightly check is on, but ${mirrorDir ? `the mirror folder ${mirrorDir} doesn't exist` : "this project has no mirror folder"}, so it isn't scheduled.${kept}` };
  }
  const name = taskName(settings?.name, mirrorDir);
  const stray = removeAll(mine.filter((j) => j.name !== name), "This project was renamed or its mirror moved");
  if (stray.action === "failed") return stray;
  // cmd expands %…% even inside quotes, so the launcher could cd somewhere else.
  if (/[%"]/.test(mirrorDir)) return { action: "failed", message: `The mirror's nightly check is on, but the mirror folder ${mirrorDir} holds a % or " that a scheduled job can't use, so it isn't scheduled.${stray.message ? ` ${stray.message}` : ""}` };
  const launcher = launcherPath(settings.name, mirrorDir, lad);
  // Another workspace already runs this mirror nightly (a proof copy pointing at the same folder): its job, not ours.
  let owner = null;
  try { owner = JSON.parse(fsImpl.readFileSync(markerPath(launcher), "utf8")).workspace ?? null; } catch { /* no record yet */ }
  if (owner && settings.workspace && path.resolve(owner).toLowerCase() !== path.resolve(settings.workspace).toLowerCase()) {
    return { action: "failed", message: `The mirror's nightly check is on, but the workspace ${owner} already runs this mirror (${mirrorDir}) nightly, so this one doesn't schedule it again.` };
  }
  const text = launcherText(mirrorDir);
  let current = null;
  try { current = fsImpl.readFileSync(launcher, "utf8"); } catch { /* not written yet */ }
  try {
    if (current !== text) {
      fsImpl.mkdirSync(path.dirname(launcher), { recursive: true });
      fsImpl.writeFileSync(launcher, text);
    }
  } catch (e) { return { action: "failed", message: `The mirror's nightly check is on, but its launcher couldn't be written (${launcher}): ${e.message}` }; }
  const time = settings.mirror.nightlyTime || "02:00";
  const have = queryTask(name, { exec });
  const marker = markerPath(launcher);
  const writeMarker = () => {
    try { fsImpl.writeFileSync(marker, JSON.stringify({ scheduledAt: new Date().toISOString(), workspace: settings.workspace ?? null, mirrorDir, time }) + "\n"); return ""; }
    catch (e) { return ` (its record couldn't be written: ${e.message}; a job that never runs won't be named)`; }
  };
  const strayNote = stray.message ? ` ${stray.message}` : "";
  if (have && !have.outdated && have.time === time && have.command && path.resolve(have.command).toLowerCase() === path.resolve(launcher).toLowerCase()) {
    // The job is right; a missing record (written by nothing yet, or deleted) is put back so the job stays findable.
    const note = fsImpl.existsSync(marker) ? "" : writeMarker();
    return strayNote || note ? { action: stray.action === "removed" ? "removed" : "none", message: `${strayNote.trim()}${note}`.trim() } : { action: "none", message: "" };
  }
  // schtasks reads a task definition as UTF-16 with its byte-order mark.
  try { fsImpl.writeFileSync(xmlPath(launcher), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(taskXml(time, launcher), "utf16le")])); }
  catch (e) { return { action: "failed", message: `The mirror's nightly check is on, but its task definition couldn't be written: ${e.message}` }; }
  const r = exec("schtasks", ["/Create", "/F", "/TN", name, "/XML", xmlPath(launcher)]);
  if (r.code !== 0) return { action: "failed", message: `The mirror's nightly check is on, but its scheduled job couldn't be ${have ? "updated" : "created"}: ${r.out.trim()}.${strayNote}` };
  const note = writeMarker();
  return {
    action: have ? "updated" : "created",
    message: `The mirror's nightly check is on: scheduled job "${name}" ${have ? "updated" : "created"}, daily at ${time} (a night missed while the computer slept runs when it wakes; on battery too), while Josh is signed in to Windows. Its result is ${path.join(mirrorDir, "out", "verify", "nightly.json")}.${note}${strayNote}`,
  };
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

/** One line when the last nightly run is red (or died, or is overdue while switched on); otherwise empty. */
export function lastRunLines(settings, { now = Date.now(), alive = pidAlive, fsImpl = fs, localAppData } = {}) {
  const mirrorDir = settings?.mirrorDir;
  if (!mirrorDir) return [];
  let r = null;
  try { r = JSON.parse(fsImpl.readFileSync(path.join(mirrorDir, "out", "verify", "nightly.json"), "utf8")); } catch { /* no run yet */ }
  const on = settings?.mirror?.nightly === true;
  if (!r) {
    // Switched on, scheduled over a day ago, and never a result: the job runs but fails before the check starts.
    if (!on) return [];
    let marker = null;
    try { marker = JSON.parse(fsImpl.readFileSync(markerPath(launcherPath(settings.name, mirrorDir, localAppData ? { localAppData } : {})), "utf8")); } catch { /* never scheduled */ }
    if (marker?.scheduledAt && now - Date.parse(marker.scheduledAt) > 26 * 60 * 60 * 1000) {
      return [`The mirror's nightly check is on and was scheduled ${marker.scheduledAt}, but there is no result from it (out/verify/nightly.json): the job may fail before the check starts (npm not found, no npm install?), or the result was deleted. Tell Josh; run the job's launcher by hand to see.`];
    }
    return [];
  }
  const at = r.finishedAt || r.startedAt;
  const lines = [];
  if (r.status === "FAIL") {
    const failed = (r.results ?? []).filter((x) => x.status === "FAIL").map((x) => `${x.step} (${x.detail})`);
    lines.push(`The mirror's last nightly check is RED (${at}): ${failed.join("; ") || "see out/verify/nightly.log"}. Tell Josh before other mirror work; the full output is ${path.join(mirrorDir, "out", "verify", "nightly.log")}.`);
  } else if (r.status === "RUNNING" && r.pid && !alive(r.pid) && now - Date.parse(r.startedAt) > 60 * 60 * 1000) {
    lines.push(`The mirror's last nightly check, started ${r.startedAt}, stopped before writing a verdict. Tell Josh; its output is ${path.join(mirrorDir, "out", "verify", "nightly.log")}.`);
  } else if (r.status === "RUNNING" && r.pid && alive(r.pid) && now - Date.parse(r.startedAt) > 3 * 60 * 60 * 1000) {
    // Task Scheduler ends the launcher at two hours, but not always what it started: a hung run can outlive it.
    lines.push(`The mirror's nightly check started ${r.startedAt} is still running (process ${r.pid}) after three hours: it is probably stuck. Tell Josh before other mirror work; its output so far is ${path.join(mirrorDir, "out", "verify", "nightly.log")}.`);
  }
  if (on && at && now - Date.parse(at) > 3 * 24 * 60 * 60 * 1000) {
    lines.push(`The mirror's nightly check is on, but its last run was ${at}: the scheduled job isn't running it (the computer off or signed out at that time?).`);
  }
  return lines;
}

/** The session start's lines: the task made to match the setting, then the last run's result. */
export function sessionLines(settings, opts = {}) {
  // No mirrorDir still syncs: switched off, a project without a mirror has its old job removed.
  if (!settings || settings.error) return [];
  const lines = [];
  try {
    const s = sync(settings, opts);
    if (s.message) lines.push(s.message);
  } catch (e) {
    lines.push(`The mirror's nightly check couldn't be scheduled: ${e.message}`);
  }
  lines.push(...lastRunLines(settings, opts));
  return lines;
}

async function main(argv) {
  const { readSettings, findWorkspace } = await import("../lib/settings.mjs");
  const i = argv.indexOf("--workspace");
  const ws = i >= 0 ? argv[i + 1] : findWorkspace();
  const settings = readSettings(ws);
  if (!settings || settings.error) { console.error(settings?.error ?? "no .claude/mendix-project.json found"); return 2; }
  const cmd = argv[0];
  if (cmd === "sync") { const r = sync(settings); console.log(r.message || `nothing to change (mirror.nightly is ${settings.mirror.nightly ? "on" : "off"})`); return r.action === "failed" ? 1 : 0; }
  if (cmd === "remove") { const r = sync({ ...settings, mirror: { ...settings.mirror, nightly: false } }); console.log(r.message || "no scheduled job"); return r.action === "failed" ? 1 : 0; }
  if (cmd === "status") {
    console.log(`mirror.nightly: ${settings.mirror.nightly ? "on" : "off"}, at ${settings.mirror.nightlyTime}`);
    const jobs = workspaceJobs(settings.workspace);
    if (!jobs.length) console.log("scheduled jobs for this workspace: none");
    for (const j of jobs) {
      const t = process.platform === "win32" ? queryTask(j.name) : null;
      console.log(`scheduled job "${j.name}": ${t ? `daily at ${t.time}, runs ${t.command}` : "its record is here but Windows has no such task"} (mirror ${j.record.mirrorDir})`);
    }
    for (const l of lastRunLines(settings)) console.log(l);
    return 0;
  }
  console.error("usage: node nightly.mjs status|sync|remove [--workspace <dir>]");
  return 2;
}

const real = (p) => { try { return fs.realpathSync(path.resolve(p)).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) process.exit(await main(process.argv.slice(2)));
