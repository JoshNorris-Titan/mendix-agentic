// Opening the app in Studio Pro when the session's work needs it, not at session start (SPB-107). Four modes of one file:
//
//   (no flag)  SessionStart (startup, resume, clear, compact). Quiet unless this is a suite workspace with an mcpPort,
//              this isn't a hands-off run (MENDIX_AUTONOMOUS_RUN: kickoff opens Studio Pro with the run's own
//              arguments), and the port doesn't serve the app (mcp-ping.mjs: initialize, tools/list, list_modules;
//              the server answers before the app has finished opening). If a launch is already running, says so.
//              Otherwise tells the session the app is closed and gives it the launch command, to run in the background
//              once its work needs the app (core.md, "Open Studio Pro only when the work needs it"). Starts nothing.
//   --need     PostToolUse on ToolSearch, the safety net: when the session searched for the mendix tools and none came
//              back, and the app isn't answering, tells it the app is closed and gives it the same launch command (or
//              says a launch is already running). Starts nothing.
//   --launch   run by the session as a background command. Takes the Studio Pro version's launch lock (lockPath; created exclusively;
//              only a lock whose launcher has exited, or older than LOCK_MS, is cleared), runs the launcher with its
//              output to the console and .claude/state/open-on-start.log, and drops the lock if it is still its own.
//              A second launch while one runs is refused, so two sessions told to launch together open it once.
//              The launcher runs its own checks first and refuses with REFUSE lines (nothing closed or started).
//              It runs holding the machine-wide input lock Global\agentic-input (through
//              open-studio-pro/scripts/locked-launch.mjs), released however the launch ends: while another agent
//              (studio-agentic's AI Studio driver, a hands-off run) holds it, nothing is opened or focused, exit 3,
//              and the output says why. Josh's own /open-studio-pro at the keyboard doesn't take it.
//   --wait-for-app <port> <minutes>   run by the session as a background command while the app opens: pings the port,
//              and after each ping that gets no answer pauses 20 s and pings again, until the app answers (exit 0,
//              "Answering.") or the minutes have passed (exit 1). Port: a whole number 1 to 65535; minutes: a whole number
//              1 to 60; anything else exits 2. The minutes are the launch's
//              whole budget (pingMinutes, SPB-235). Opens and starts nothing.
//
// Why the session runs the launch and the hook doesn't: Claude Code ends every process a hook starts when the hook
// exits, detached or started through Start-Process (tested), while a session's own background commands live on.
// In Claude Code 2.1.326 a session reconnects a failed HTTP MCP server when it searches for that server's tools
// (SPB-035, proven interactively on the throwaway), so after the launch the session loads the mendix tools with
// ToolSearch itself; /mcp is only the fallback. Claude Code 2.1.341 runs PostToolUse hooks on ToolSearch and adds
// their additionalContext to the session (SPB-107 probe); ReadMcpResourceTool isn't there to hook while no server
// offers resources.
// Plain stdout on SessionStart is added to Claude's context.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readEvent, projectDir, loadProject, stateDir } from "./lib.mjs";
import { lockedLaunch, LOCK_HELD_EXIT, TEST_LOCK_NAME } from "../skills/open-studio-pro/scripts/locked-launch.mjs";
import { sideBySide } from "../skills/open-studio-pro/scripts/launch.mjs";
import { REOPEN_STEPS_S } from "../skills/open-studio-pro/scripts/revive.mjs";
import { LOCK_WAIT_MAX_MINUTES } from "../lib/settings.mjs";
import crypto from "node:crypto";

const SELF = fileURLToPath(import.meta.url);
const HERE = path.dirname(SELF);
// OPEN_ON_START_LAUNCHER: a stand-in launcher, for the suite's tests only. Honoured only under node's test runner
// (NODE_TEST_CONTEXT) and only for a .ps1 inside the OS temp folder, where the tests write their stand-ins (review
// round 2); otherwise the real launcher. Not exported: nothing else may run it unlocked (input-lock.test.mjs).
export function launcherFor(env = process.env) {
  const given = env.OPEN_ON_START_LAUNCHER;
  if (given && env.NODE_TEST_CONTEXT) {
    const abs = path.resolve(given), tmp = path.resolve(os.tmpdir());
    if (abs.toLowerCase().startsWith(tmp.toLowerCase() + path.sep) && abs.toLowerCase().endsWith(".ps1")) return abs;
  }
  return path.join(HERE, "..", "skills", "open-studio-pro", "scripts", "open-studio-pro.ps1");
}
const LAUNCHER = launcherFor();
export const PING = path.join(HERE, "..", "skills", "autonomous", "scripts", "mcp-ping.mjs");
// The launcher waits up to 2 min for the version's launch lock (it holds the input lock), up to 15 min for the app's lock
// (launch.lockWaitMinutes at its longest; SPB-227) and 4 min for MCP, plus the side-by-side checks (revive.mjs REOPEN_STEPS_S, without the close); nothing holds the lock past this.
export const LOCK_MS = 40 * 60 * 1000;
// OPEN_ON_START_INPUT_LOCK_NAME: a test mutex in place of Global\agentic-input, for the suite's tests only. Honoured
// only under node's test runner (NODE_TEST_CONTEXT) and only for a test mutex name (Global\agentic-input-test-...),
// so it can't switch the real lock off in a session (review round 1).
export const inputLockName = (env = process.env) => {
  const n = env.OPEN_ON_START_INPUT_LOCK_NAME;
  return n && env.NODE_TEST_CONTEXT && TEST_LOCK_NAME.test(n) ? n : null;
};

// The launch lock is per Studio Pro version, not per workspace: every Studio Pro of a version shares one MCP port
// setting, so two workspaces on one version (Brookfield and the throwaway on 11.12.6) must not launch at once.
// On a side-by-side version (launch.mjs SIDE_BY_SIDE_VERSIONS, 11.12.6, 11.15.0 and 11.17.0: SPB-049, SPB-093) two apps may be open together, so the
// lock is per version and workspace: a session for app B isn't told "another launch is already running" because of
// app A's. Two sessions starting together still don't launch together: each launch holds the machine-wide input lock
// (locked-launch.mjs, Assert-UiInputLock, now or a refusal, never a wait), so while A's launch runs, B's is refused
// with "input lock held" and its session is told to open it with /open-studio-pro once A's has finished.
// OPEN_ON_START_LOCK_DIR: another folder, for the suite's tests only.
export function lockPath(version, workspace = null) {
  const dir = process.env.OPEN_ON_START_LOCK_DIR || path.join(process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || ".", "AppData", "Local"), "Mendix");
  fs.mkdirSync(dir, { recursive: true });
  const ws = workspace && sideBySide(version)
    ? `-${crypto.createHash("sha256").update(path.resolve(String(workspace)).toLowerCase().replace(/[\\/]+$/, "")).digest("hex").slice(0, 12)}` : "";
  return path.join(dir, `open-on-start-${String(version || "unknown").replace(/[^\w.-]/g, "_")}${ws}.lock`);
}

// Whether the port serves an open app (mcp-ping.mjs exits 0), within `ms`.
export function appAnswers(port, ms = 20000, ping = PING) {
  return new Promise((resolve) => {
    execFile(process.execPath, Array.of(ping, String(port)), { timeout: ms, windowsHide: true }, (err) => resolve(!err));
  });
}

// --wait-for-app: ping the port, pausing `every` ms after each ping that gets no answer (a ping itself can take up to 20 s,
// appAnswers), until the app answers (true) or `minutes` run out (false). A ping that
// would start past the window isn't started.
export async function waitForApp(port, minutes, { answers = appAnswers, every = 20000, now = Date.now, pause = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const end = now() + minutes * 60000;
  for (;;) {
    if (await answers(port)) return true;
    if (now() + every >= end) return false;
    await pause(every);
  }
}

// --wait-for-app's arguments, or null: the port a whole decimal number from 1 to 65535, the minutes a whole decimal
// number from 1 to WAIT_MAX_MINUTES (the longest launch budget is 30; review round 2 of SPB-235: Infinity never ended,
// 70000 isn't a port, and 0x1F read as 31).
export const WAIT_MAX_MINUTES = 60;
export function waitArgs([port, minutes] = []) {
  const whole = (v, lo, hi) => (/^\d{1,6}$/.test(String(v ?? "")) && Number(v) >= lo && Number(v) <= hi ? Number(v) : null);
  const p = whole(port, 1, 65535), m = whole(minutes, 1, WAIT_MAX_MINUTES);
  return p === null || m === null ? null : { port: p, minutes: m };
}

// Why this session shouldn't try at all, or null when it should check the port.
export function skipReason(project, env = process.env) {
  if (!project) return "not a suite workspace";
  if (env.MENDIX_AUTONOMOUS_RUN) return "a hands-off run";
  if (!project.mcpPort) return "no mcpPort";
  return null;
}

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

// The running launch's lock ({ pid, at, token }) while its launcher runs and it is younger than LOCK_MS, else null.
export function liveLock(file, now = Date.now(), alive = pidAlive) {
  try {
    const l = JSON.parse(fs.readFileSync(file, "utf8"));
    if (now - l.at < LOCK_MS && alive(l.pid)) return l;
  } catch {}
  return null;
}

const readRaw = (file) => { try { return fs.readFileSync(file, "utf8"); } catch { return null; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Take the lock for a launch: true when it is now this caller's. A lock that isn't live is cleared first, but only
// if it is still the same lock that was found dead (two callers clearing one dead lock can't clear each other's new
// one). Then, after `settle` ms, the lock must still be this caller's own token.
export async function takeLock(file, pid, { now = Date.now, alive = pidAlive, settle = 1000 } = {}) {
  const token = `${pid}-${Math.random().toString(36).slice(2)}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(file, "wx");
      fs.writeSync(fd, JSON.stringify({ pid, at: now(), token }));
      fs.closeSync(fd);
      if (settle) await sleep(settle);
      try { return JSON.parse(readRaw(file)).token === token ? token : false; } catch { return false; }
    } catch (e) {
      if (e.code !== "EEXIST") return false;
      const seen = readRaw(file);
      if (seen === null) continue;
      let l = null; try { l = JSON.parse(seen); } catch {}
      if (l && now() - l.at < LOCK_MS && alive(l.pid)) return false;
      // a lock being written this instant reads as empty: give its writer a moment before calling it dead
      if (!seen.trim()) { await sleep(500); if (readRaw(file) !== seen) return false; }
      if (readRaw(file) !== seen) return false;
      try { fs.unlinkSync(file); } catch {}
    }
  }
  return false;
}

// Drop the lock, if it is still `token`'s.
export function dropLock(file, token) {
  try { if (JSON.parse(readRaw(file)).token === token) fs.unlinkSync(file); } catch {}
}

// For Bash, single-quoted, a ' written as '\'' (review round 2: in double quotes $( ), backticks and $NAME in a
// folder name would expand).
const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
export const launchCommand = (dir) => `node ${shq(SELF)} --launch --workspace ${shq(dir)}`;

// What the session is told. After Studio Pro answers, the session connects by searching for the mendix tools
// (SPB-035: Claude Code 2.1.326 reconnects a failed HTTP MCP server then); /mcp is only the fallback.
export const pingCommand = (port) => `node ${shq(PING.split(path.sep).join("/"))} ${port}`;
// How long, in whole minutes, a session keeps pinging for the app: a launch's whole budget, every wait to its limit
// (revive.mjs REOPEN_STEPS_S without the close: the checks, the version's launch lock under the input lock, the app's
// lock at `lockWaitMinutes`, MCP, the port reads), rounded up. A launch can take that long and still open the app, so a
// session that gave up sooner (it was 5 minutes before SPB-235) would stop waiting on a launch still working. A value
// that isn't a whole number of minutes from 1 to the longest counts as the longest.
export function pingMinutes(lockWaitMinutes = LOCK_WAIT_MAX_MINUTES) {
  const wait = Number.isInteger(lockWaitMinutes) && lockWaitMinutes >= 1 && lockWaitMinutes <= LOCK_WAIT_MAX_MINUTES ? lockWaitMinutes : LOCK_WAIT_MAX_MINUTES;
  const { close, appLock, ...rest } = REOPEN_STEPS_S;
  const appLockOver = appLock - LOCK_WAIT_MAX_MINUTES * 60; // the one sleep the app's lock wait can overrun by
  return Math.ceil((Object.values(rest).reduce((a, b) => a + b, 0) + wait * 60 + appLockOver) / 60);
}
// The project's own launch waits its launch.lockWaitMinutes for the app's lock.
export const projectPingMinutes = (project) => pingMinutes(project?.launch?.lockWaitMinutes);
// One background command that waits for the app, in place of the session pinging by hand with 20 s pauses for up to half an
// hour (about 90 tool calls; review of SPB-235). It runs the same ping (appAnswers) until the app answers or the window
// runs out. The port and minutes are numbers; no path from the workspace goes into it.
export const waitCommand = (port, minutes) => `node ${shq(SELF.split(path.sep).join("/"))} --wait-for-app ${Number(port)} ${Number(minutes)}`;
const connect = (port, minutes = pingMinutes()) => `Wait until the app answers: run this as a background shell command (Bash with run_in_background), exactly as written, once only, and carry on with other work meanwhile:
${waitCommand(port, minutes)}
It runs ${pingCommand(port)}, and after each try that gets no answer pauses 20 seconds and tries again, for up to ${minutes} minutes (a launch can take that long and still open it); it ends as soon as the app answers. When it ends: if its last line starts "Answering.", use ToolSearch (query "mendix") to load the mendix tools yourself and carry on, without asking Josh to type /mcp: a session connects to a server that came up after it started when it searches for its tools (SPB-035). If no mendix tools come back, wait 30 seconds and search once more. Only if they still don't come back, ask Josh to reconnect with /mcp (mendix > Reconnect). If it says the app didn't answer, tell Josh in one line, and that /open-studio-pro opens it.`;
const howToLaunch = (name, port, version, cmd, minutes) => `run this as a background shell command (Bash with run_in_background), exactly as written:
${cmd}
It opens ${name} in Studio Pro ${version} on MCP port ${port} and takes a few minutes; tell Josh in one line that Studio Pro is opening, and carry on with work that doesn't need the app meanwhile. Start it once only. When it finishes, act on what it printed:
- Last line starts "Open.": ${connect(port, minutes)}
- It says another launch is already running: ${connect(port, pingMinutes())}
- It says another agent is using the mouse and keyboard: tell Josh nothing was opened, and that /open-studio-pro opens it once that agent has finished.
- REFUSE lines, or anything else: tell Josh in plain words what it says. Nothing was closed or started; once he has cleared it, run it again.`;
// The app may be open and still loading, or busy: the ping only knows it didn't answer (review round 1).
// Each case on its own line, so the open case's /mcp fallback doesn't read as a step before the closed case (review round 2).
const loading = (port, minutes) => `. One of two things is true:
* If Studio Pro is in fact open with it (still loading, or busy), don't launch: ${connect(port, minutes)}
* Otherwise it is closed.`;
export const say = {
  closed: (name, port, version, cmd, minutes = pingMinutes()) => `${name} isn't answering in Studio Pro${loading(port, minutes)} Don't open it yet: open it only once this session's work needs the app (a model read or write, running the app, an answer only the live app has), and as soon as that is clear, e.g. a Gate 1 that has to read the model, or an approved plan that changes it. Planning, docs and git don't need it. When it is needed, ${howToLaunch(name, port, version, cmd, minutes)}`,
  needed: (name, port, version, cmd, minutes = pingMinutes()) => `No mendix tools came back, and ${name} isn't answering in Studio Pro${loading(port, minutes)} If the work needs the app, open it now: ${howToLaunch(name, port, version, cmd, minutes)}`,
  // another launch's own wait isn't known (another app on the same version, or settings changed since it began): the longest
  already: (name, port) => `A launch of ${name} in Studio Pro is already running (this session's or another's). ${connect(port, pingMinutes())}`,
};

// What the session should be told about the app now, or null when it answers.
async function tell(dir, project, message) {
  if (await appAnswers(project.mcpPort)) return null;
  const name = project.name || path.basename(dir);
  if (liveLock(lockPath(project.studioProVersion, dir))) return say.already(name, project.mcpPort);
  return message(name, project.mcpPort, project.studioProVersion, launchCommand(dir), projectPingMinutes(project));
}

// SessionStart: say whether the app is open, and how to open it when the work needs it.
async function main(event) {
  const dir = projectDir(event);
  const project = loadProject(dir);
  if (skipReason(project)) return;
  const text = await tell(dir, project, say.closed);
  if (text) process.stdout.write(text);
}

// Did this ToolSearch look for the mendix tools and find none?
// A search counts when its query names the server or one of its tools (11.12/11.15 documents tools, 11.17's script tool).
export const MENDIX_QUERY = /mendix|\bped_|\bpg_|list_modules|lisp_run_script|vc_commit|vc_push/i;
export function searchedInVain(event) {
  if (event?.tool_name !== "ToolSearch") return false;
  const query = String(event.tool_input?.query ?? "");
  if (!MENDIX_QUERY.test(query)) return false;
  // the matches only: the response repeats the query, which can name a mendix tool itself (select:mcp__mendix__...)
  const r = event.tool_response;
  // any other shape (a text, content blocks) has the query taken out before looking (review round 1)
  const matches = r && typeof r === "object" && !Array.isArray(r) && "matches" in r;
  let text = JSON.stringify((matches ? r.matches : r) ?? "");
  if (!matches && query.includes("mcp__mendix__")) text = text.split(JSON.stringify(query).slice(1, -1)).join("");
  return !text.includes("mcp__mendix__");
}

// --need: PostToolUse on ToolSearch, the safety net.
async function need(event) {
  if (!searchedInVain(event)) return;
  const dir = projectDir(event);
  const project = loadProject(dir);
  if (skipReason(project)) return;
  const text = await tell(dir, project, say.needed);
  if (text) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: text } }));
}

// --launch: the session's background command.
async function launch(dir) {
  const project = loadProject(dir);
  if (!project) { console.log(`Not a suite workspace: ${dir}`); return 2; }
  const name = project.name || path.basename(dir);
  const state = stateDir(dir);
  const lockFile = lockPath(project.studioProVersion, dir);
  const log = path.join(state, "open-on-start.log");
  const token = await takeLock(lockFile, process.pid);
  if (!token) { console.log(sideBySide(project.studioProVersion) ? `Another launch of ${name} is already running; not starting a second one.` : `Another launch on Studio Pro ${project.studioProVersion} is already running (this app's or another on the same version, which shares its port setting); not starting a second one.`); return 1; }
  try {
    fs.writeFileSync(log, `# open-on-start ${new Date().toISOString()}\n`);
    const run = lockedLaunch(LAUNCHER, dir, { lockName: inputLockName() });
    const child = spawn("powershell", run.args, { windowsHide: true, env: { ...process.env, ...run.env } });
    const both = (chunk) => { process.stdout.write(chunk); try { fs.appendFileSync(log, chunk); } catch {} };
    child.stdout.on("data", both);
    child.stderr.on("data", both);
    const code = await new Promise((resolve) => { child.on("close", (c) => resolve(c ?? 1)); child.on("error", (e) => { both(`${e.message}\n`); resolve(1); }); });
    if (code === LOCK_HELD_EXIT) both(`${name} was not opened. Once the other agent has finished, /open-studio-pro opens it.\n`);
    return code;
  } finally {
    dropLock(lockFile, token);
  }
}

// Run as the hook, not imported by a test. Compared as real paths: the plugin may be reached through a link.
const real = (p) => { try { return fs.realpathSync(path.resolve(p)).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
const isMain = process.argv[1] && real(process.argv[1]) === real(SELF);
if (isMain) {
  const argv = process.argv.slice(2);
  if (argv[0] === "--wait-for-app") {
    const args = waitArgs(argv.slice(1));
    if (!args) { console.log(`Usage: open-on-start.mjs --wait-for-app <port 1-65535> <minutes 1-${WAIT_MAX_MINUTES}>`); process.exit(2); }
    const { port, minutes } = args;
    const ok = await waitForApp(port, minutes);
    console.log(ok ? `Answering. The app answers on MCP port ${port}.` : `The app didn't answer on MCP port ${port} in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
    process.exit(ok ? 0 : 1);
  }
  if (argv.includes("--launch")) {
    const i = argv.indexOf("--workspace");
    const dir = i >= 0 ? argv.at(i + 1) : (process.env.CLAUDE_PROJECT_DIR || process.cwd());
    let code = 1;
    try { code = await launch(dir); } catch (e) { console.log(`The launch failed: ${e.message}`); }
    process.exit(code);
  }
  const event = readEvent();
  if (argv.includes("--need")) { try { await need(event); } catch {} process.exit(0); }
  try { await main(event); } catch (e) { process.stdout.write(`mendix-agentic: checking whether Studio Pro is open failed (${e.message}). /open-studio-pro opens it by hand when the work needs it.`); }
  process.exit(0);
}
