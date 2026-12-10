// SessionStart (new sessions only): when this workspace's app isn't open and answering in Studio Pro, get it opened on
// the project's MCP port through open-studio-pro's launcher and its checks. Three modes of one file:
//
//   (no flag)  the synchronous hook. Quiet unless this is a suite workspace with an mcpPort,
//              isn't false, this isn't a hands-off run (MENDIX_AUTONOMOUS_RUN: kickoff opens Studio Pro with the run's
//              own arguments), and the port doesn't serve the app (mcp-ping.mjs: initialize, tools/list, list_modules;
//              the server answers before the app has finished opening). If a launch is already running, says
//              so. Otherwise runs the launcher's dry run (open-studio-pro.ps1 -WhatIf, about 2 s) and tells the session
//              either what is in the way (nothing closed or started) or to start `--launch` in the background now.
//              Either way it leaves a note for this session's --wake: whether a launch was asked for.
//   --wake     the async twin (asyncRewake). Waits for this session's note; when a launch was asked for, wakes the
//              session at once (exit 2, the command on stderr) so it starts before Josh types anything. Else exit 0.
//   --launch   run by the session as a background command. Takes the Studio Pro version's launch lock (lockPath; created exclusively;
//              only a lock whose launcher has exited, or older than LOCK_MS, is cleared), runs the launcher with its
//              output to the console and .claude/state/open-on-start.log, and drops the lock if it is still its own.
//              A second launch while one runs is refused, so two sessions told to launch together open it once.
//              The launcher runs holding the machine-wide input lock Global\agentic-input (through
//              open-studio-pro/scripts/locked-launch.mjs), released however the launch ends: while another agent
//              (studio-agentic's AI Studio driver, a hands-off run) holds it, nothing is opened or focused, exit 3,
//              and the output says why. Josh's own /open-studio-pro at the keyboard doesn't take it.
//
// Why the session runs the launch and the hook doesn't: Claude Code ends every process a hook starts when the hook
// exits, detached or started through Start-Process (tested), while a session's own background commands live on.
// A hook can't hold startup until the server answers (tested: 30 s held still left the session without the tool). But
// in Claude Code 2.1.326 a session reconnects a failed HTTP MCP server when it searches for that server's tools
// (SPB-035, proven interactively on the throwaway), so after the launch the session loads the mendix tools with
// ToolSearch itself; /mcp is only the fallback.
// Plain stdout on SessionStart is added to Claude's context.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readEvent, projectDir, loadProject, stateDir } from "./lib.mjs";
import { lockedLaunch, LOCK_HELD_EXIT, TEST_LOCK_NAME } from "../skills/open-studio-pro/scripts/locked-launch.mjs";
import { sideBySide } from "../skills/open-studio-pro/scripts/launch.mjs";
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
// The launcher waits up to 2 min for the version's launch lock (it holds the input lock), 5 min for the app's lock and
// 4 min for MCP, plus the side-by-side checks (revive.mjs REOPEN_STEPS_S, without the close); nothing holds the lock past this.
export const LOCK_MS = 30 * 60 * 1000;
export const WAKE_WAIT_S = Number(process.env.OPEN_ON_START_WAKE_WAIT_S) || 90; // the override is for the tests only
// OPEN_ON_START_INPUT_LOCK_NAME: a test mutex in place of Global\agentic-input, for the suite's tests only. Honoured
// only under node's test runner (NODE_TEST_CONTEXT) and only for a test mutex name (Global\agentic-input-test-...),
// so it can't switch the real lock off in a session (review round 1).
export const inputLockName = (env = process.env) => {
  const n = env.OPEN_ON_START_INPUT_LOCK_NAME;
  return n && env.NODE_TEST_CONTEXT && TEST_LOCK_NAME.test(n) ? n : null;
};

// The launch lock is per Studio Pro version, not per workspace: every Studio Pro of a version shares one MCP port
// setting, so two workspaces on one version (Brookfield and the throwaway on 11.12.6) must not launch at once.
// On a side-by-side version (launch.mjs SIDE_BY_SIDE_VERSIONS, 11.17.0: SPB-049) two apps may be open together, so the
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

// Why this session shouldn't try at all, or null when it should check the port.
export function skipReason(project, env = process.env) {
  if (!project) return "not a suite workspace";
  if (env.MENDIX_AUTONOMOUS_RUN) return "a hands-off run";
  if (!project.mcpPort) return "no mcpPort";
  return null;
}

// The REFUSE lines of a dry run's output, without the prefix.
export function refusals(output) {
  return String(output || "").split(/\r?\n/).map((l) => l.match(/^\s*REFUSE\s+(.*)$/)).filter(Boolean).map((m) => m[1].trim());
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
export const noteFile = (dir, session) => path.join(dir, ".claude", "state", `open-on-start.${String(session || "session").replace(/[^\w.-]/g, "_")}.json`);

// What the session is told. After Studio Pro answers, the session connects by searching for the mendix tools
// (SPB-035: Claude Code 2.1.326 reconnects a failed HTTP MCP server then); /mcp is only the fallback.
export const pingCommand = (port) => `node ${shq(PING.split(path.sep).join("/"))} ${port}`;
const connect = (port) => `Wait until the app answers: run ${pingCommand(port)} (it answers when the command exits 0, and its JSON line has no "error"; while it exits 1, run it again every 20 seconds, for up to 5 minutes). Then use ToolSearch (query "mendix") to load the mendix tools yourself and carry on, without asking Josh to type /mcp: a session connects to a server that came up after it started when it searches for its tools (SPB-035). If no mendix tools come back, wait 30 seconds and search once more. Only if they still don't come back, ask Josh to reconnect with /mcp (mendix > Reconnect).`;
export const say = {
  refused: (name, reasons, port) => `${name} isn't answering in Studio Pro, and it was not opened automatically at session start, because:
${reasons.map((r) => `- ${r}`).join("\n")}
Tell Josh this in your first reply, in plain words, and carry on without the app. Nothing was closed or started. Once he has cleared it, /open-studio-pro opens the app. If the app is in fact open and still loading: ${connect(port)}`,
  failed: (name, detail) => `${name} isn't answering in Studio Pro, and the automatic open at session start couldn't run its checks (${detail}). Tell Josh in your first reply and carry on without the app; /open-studio-pro opens it by hand.`,
  launch: (name, port, version, cmd) => `${name} isn't open in Studio Pro, and the launch checks passed. Open it now, without waiting for Josh: run this as a background shell command (Bash with run_in_background), exactly as written:
${cmd}
It opens ${name} in Studio Pro ${version} on MCP port ${port} and takes a few minutes; tell Josh in one line that Studio Pro is opening. Start it once only. When it finishes, act on what it printed:
- Last line starts "Open.": ${connect(port)}
- It says another launch is already running: ${connect(port)}
- It says another agent is using the mouse and keyboard: tell Josh nothing was opened, and that /open-studio-pro opens it once that agent has finished.
- Anything else: tell Josh in plain words what it says.`,
  wake: (cmd) => `Session start found the app closed and asked you to open Studio Pro. Do it now, once, as a background shell command (Bash with run_in_background), exactly as written:
${cmd}
and tell Josh in one line that Studio Pro is opening. Skip this if you have already started it.`,
  already: (name, port) => `Another session is already opening ${name} in Studio Pro. ${connect(port)}`,
};

async function main(event) {
  const dir = projectDir(event);
  const project = loadProject(dir);
  if (skipReason(project)) return;
  let noted = false;
  const note = (launch) => { noted = true; try { stateDir(dir); fs.writeFileSync(noteFile(dir, event.session_id), JSON.stringify({ launch, at: Date.now() })); } catch {} };
  // notes a wake-up never read (it gave up, or the session ended first): cleared after a day
  try {
    const state = path.join(dir, ".claude", "state");
    for (const f of fs.readdirSync(state).filter((n) => /^open-on-start\..+\.json$/.test(n))) {
      const p = path.join(state, f);
      if (Date.now() - fs.statSync(p).mtimeMs > 24 * 3600 * 1000) fs.rmSync(p, { force: true });
    }
  } catch {}
  try {
    if (await appAnswers(project.mcpPort)) return;
    const name = project.name || path.basename(dir);
    if (liveLock(lockPath(project.studioProVersion, dir))) { process.stdout.write(say.already(name, project.mcpPort)); return; }
    const dry = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", LAUNCHER, "-Workspace", dir, "-WhatIf"], { encoding: "utf8", timeout: 60000, windowsHide: true });
    const out = `${dry.stdout || ""}${dry.stderr || ""}`;
    if (dry.status !== 0) {
      const why = refusals(out);
      process.stdout.write(why.length ? say.refused(name, why, project.mcpPort) : say.failed(name, (out.trim().split(/\r?\n/).pop() || dry.error?.message || `exit ${dry.status}`).slice(0, 400)));
      return;
    }
    note(true);
    process.stdout.write(say.launch(name, project.mcpPort, project.studioProVersion, launchCommand(dir)));
  } finally {
    if (!noted) note(false);
  }
}

// --wake: wake the session when its own hook asked for a launch.
async function wake(event) {
  const dir = projectDir(event);
  if (skipReason(loadProject(dir))) return 0;
  const file = noteFile(dir, event.session_id);
  for (let i = 0; i < WAKE_WAIT_S; i++) {
    const raw = readRaw(file);
    if (raw) {
      try { fs.unlinkSync(file); } catch {}
      let n = null; try { n = JSON.parse(raw); } catch {}
      if (n?.launch) { process.stderr.write(say.wake(launchCommand(dir))); return 2; }
      return 0;
    }
    await sleep(1000);
  }
  return 0;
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
  if (argv.includes("--launch")) {
    const i = argv.indexOf("--workspace");
    const dir = i >= 0 ? argv.at(i + 1) : (process.env.CLAUDE_PROJECT_DIR || process.cwd());
    let code = 1;
    try { code = await launch(dir); } catch (e) { console.log(`The launch failed: ${e.message}`); }
    process.exit(code);
  }
  const event = readEvent();
  const fresh = event && (!event.source || event.source === "startup");
  if (argv.includes("--wake")) { let code = 0; try { if (fresh) code = await wake(event); } catch {} process.exit(code); }
  try { if (fresh) await main(event); } catch (e) { process.stdout.write(`mendix-agentic: opening Studio Pro at session start failed (${e.message}). Tell Josh; /open-studio-pro opens it by hand.`); }
  process.exit(0);
}
