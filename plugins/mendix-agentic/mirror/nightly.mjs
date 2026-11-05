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

/** The task as Windows has it: null when there is none, else { time, command }. */
export function queryTask(name, { exec = run } = {}) {
  const r = exec("schtasks", ["/Query", "/TN", name, "/XML"]);
  if (r.code !== 0) return null;
  const time = (/<StartBoundary>[^<]*T(\d\d:\d\d)/.exec(r.out) || [])[1] ?? null;
  const command = (/<Command>([^<]*)<\/Command>/.exec(r.out) || [])[1] ?? null;
  return { time, command: command && command.replace(/&quot;/g, '"').replace(/^"|"$/g, "") };
}

/**
 * Makes the task match the settings. Returns { action: "none" | "created" | "updated" | "removed" | "unsupported"
 * | "failed", message }. `settings` is lib/settings.mjs's resolved settings.
 */
export function sync(settings, { exec = run, platform = process.platform, fsImpl = fs, localAppData } = {}) {
  const on = settings?.mirror?.nightly === true;
  const mirrorDir = settings?.mirrorDir;
  const lad = localAppData ? { localAppData } : {};
  if (platform !== "win32") {
    return on && mirrorDir ? { action: "unsupported", message: `The mirror's nightly check is on (mirror.nightly), but the scheduled job is only built for Windows, so nothing runs it here.` } : { action: "none", message: "" };
  }
  // No mirror any more: the job this workspace scheduled is found by the workspace its record names.
  if (!mirrorDir) return removeOrphans(settings, { exec, fsImpl, lad });
  const name = taskName(settings?.name, mirrorDir);
  const have = queryTask(name, { exec });
  if (!on) {
    if (!have) return { action: "none", message: "" };
    const r = exec("schtasks", ["/Delete", "/TN", name, "/F"]);
    if (r.code !== 0) return { action: "failed", message: `The mirror's nightly check is off, but its scheduled job "${name}" couldn't be removed: ${r.out.trim()}` };
    if (have.command) for (const f of [have.command, markerPath(have.command)]) { try { fsImpl.rmSync(f, { force: true }); } catch { /* already gone */ } }
    return { action: "removed", message: `The mirror's nightly check is off (mirror.nightly), so its scheduled job "${name}" was removed.` };
  }
  if (!fsImpl.existsSync(mirrorDir)) return { action: "failed", message: `The mirror's nightly check is on, but the mirror folder ${mirrorDir} doesn't exist, so it isn't scheduled.` };
  // cmd expands %…% even inside quotes, so the launcher could cd somewhere else.
  if (/[%"]/.test(mirrorDir)) return { action: "failed", message: `The mirror's nightly check is on, but the mirror folder ${mirrorDir} holds a % or " that a scheduled job can't use, so it isn't scheduled.` };
  const launcher = launcherPath(settings.name, mirrorDir, lad);
  const text = launcherText(mirrorDir);
  let current = null;
  try { current = fsImpl.readFileSync(launcher, "utf8"); } catch { /* not written yet */ }
  if (current !== text) {
    fsImpl.mkdirSync(path.dirname(launcher), { recursive: true });
    fsImpl.writeFileSync(launcher, text);
  }
  const time = settings.mirror.nightlyTime || "02:00";
  if (have && have.time === time && have.command && path.resolve(have.command).toLowerCase() === path.resolve(launcher).toLowerCase()) return { action: "none", message: "" };
  const r = exec("schtasks", ["/Create", "/F", "/TN", name, "/SC", "DAILY", "/ST", time, "/TR", `"${launcher}"`]);
  if (r.code !== 0) return { action: "failed", message: `The mirror's nightly check is on, but its scheduled job couldn't be ${have ? "updated" : "created"}: ${r.out.trim()}` };
  fsImpl.writeFileSync(markerPath(launcher), JSON.stringify({ scheduledAt: new Date().toISOString(), workspace: settings.workspace ?? null, mirrorDir, time }) + "\n");
  return {
    action: have ? "updated" : "created",
    message: `The mirror's nightly check is on: scheduled job "${name}" ${have ? "updated" : "created"}, daily at ${time}, while Josh is signed in to Windows. Its result is ${path.join(mirrorDir, "out", "verify", "nightly.json")}.`,
  };
}

/** Removes the jobs this workspace scheduled for a mirror it no longer has. */
function removeOrphans(settings, { exec, fsImpl, lad }) {
  const dir = path.dirname(launcherPath("x", "x", lad));
  let names = [];
  try { names = fsImpl.readdirSync(dir).filter((f) => f.endsWith(".json")); } catch { return { action: "none", message: "" }; }
  const removed = [];
  for (const f of names) {
    let m = null;
    try { m = JSON.parse(fsImpl.readFileSync(path.join(dir, f), "utf8")); } catch { continue; }
    if (!m?.workspace || !settings?.workspace || path.resolve(m.workspace).toLowerCase() !== path.resolve(settings.workspace).toLowerCase()) continue;
    const name = `${TASK_PREFIX} - ${f.slice(0, -".json".length)}`;
    if (queryTask(name, { exec })) {
      const r = exec("schtasks", ["/Delete", "/TN", name, "/F"]);
      if (r.code !== 0) return { action: "failed", message: `This project has no mirror any more, but its nightly job "${name}" couldn't be removed: ${r.out.trim()}` };
    }
    for (const x of [path.join(dir, f), path.join(dir, f.replace(/\.json$/, ".cmd"))]) { try { fsImpl.rmSync(x, { force: true }); } catch { /* already gone */ } }
    removed.push(name);
  }
  return removed.length
    ? { action: "removed", message: `This project has no mirror any more, so its nightly job${removed.length > 1 ? "s" : ""} ${removed.map((n) => `"${n}"`).join(", ")} ${removed.length > 1 ? "were" : "was"} removed.` }
    : { action: "none", message: "" };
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
      return [`The mirror's nightly check is on and was scheduled ${marker.scheduledAt}, but it has never written a result: the job fails before the check starts (npm not found, the folder moved, no npm install?). Tell Josh; run the job's launcher by hand to see why.`];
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
  }
  if (on && at && now - Date.parse(at) > 3 * 24 * 60 * 60 * 1000) {
    lines.push(`The mirror's nightly check is on, but its last run was ${at}: the scheduled job isn't running it (the computer off or signed out at that time?).`);
  }
  return lines;
}

/** The session start's lines: the task made to match the setting, then the last run's result. */
export function sessionLines(settings, opts = {}) {
  // No mirrorDir still syncs: a project that dropped its mirror has its job removed.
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
    const name = taskName(settings.name, settings.mirrorDir);
    const t = process.platform === "win32" ? queryTask(name) : null;
    console.log(`mirror.nightly: ${settings.mirror.nightly ? "on" : "off"}, at ${settings.mirror.nightlyTime}`);
    console.log(`scheduled job "${name}": ${t ? `daily at ${t.time}, runs ${t.command}` : "none"}`);
    for (const l of lastRunLines(settings)) console.log(l);
    return 0;
  }
  console.error("usage: node nightly.mjs status|sync|remove [--workspace <dir>]");
  return 2;
}

const real = (p) => { try { return fs.realpathSync(path.resolve(p)).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) process.exit(await main(process.argv.slice(2)));
