// SessionStart (new sessions only): when this workspace's app isn't open and answering in Studio Pro, get it opened on
// the project's MCP port through open-studio-pro's launcher and its checks (SPB-250). Three modes of one file:
//
//   (no flag)  the synchronous hook. Quiet unless this is a suite workspace with an mcpPort, `launch.onSessionStart`
//              isn't false, and the port doesn't serve the app (mcp-ping.mjs: initialize, tools/list, list_modules;
//              the server answers before the app has finished opening, SPB-017). Takes the workspace's launch lock
//              (created exclusively, so two sessions starting together can't both launch), runs the launcher's dry
//              run (open-studio-pro.ps1 -WhatIf, about 2 s), and tells the session either what is in the way (the
//              lock dropped; nothing closed or started) or to start `--launch` in the background now.
//   --wake     the async twin (asyncRewake). When this session's own hook asked for a launch, wakes the session at
//              once (exit 2) so it starts the launch before Josh types anything. Quiet (exit 0) otherwise.
//   --launch   run by the session as a background command: holds the lock with its own pid, runs the launcher, its
//              output to the console and .claude/state/open-on-start.log, drops the lock, exits with its code.
//
// Why the session runs the launch and the hook doesn't: Claude Code ends every process a hook starts when the hook
// exits, detached or started through Start-Process (tested), while a session's own background commands live on.
// And why the session must then reconnect: it connects to its MCP server once, alongside its start hooks, not after
// them (tested: a hook that held startup 30 s until the server answered still left the session without the tool).
// Plain stdout on SessionStart is added to Claude's context.
import fs from "node:fs";
import path from "node:path";
import { execFile, spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readEvent, projectDir, loadProject, stateDir } from "./lib.mjs";

const SELF = fileURLToPath(import.meta.url);
const HERE = path.dirname(SELF);
export const LAUNCHER = path.join(HERE, "..", "skills", "open-studio-pro", "scripts", "open-studio-pro.ps1");
export const PING = path.join(HERE, "..", "skills", "autonomous", "scripts", "mcp-ping.mjs");
// A launch the hook asked for holds the lock this long for the session to start it; a running launch holds it while
// its process runs (the launcher waits up to 5 min for the app's lock and 4 min for MCP), up to LOCK_MS.
export const WANT_MS = 3 * 60 * 1000;
export const LOCK_MS = 15 * 60 * 1000;

// Whether the port serves an open app (mcp-ping.mjs exits 0), within `ms`.
export function appAnswers(port, ms = 20000, ping = PING) {
  return new Promise((resolve) => {
    execFile(process.execPath, [ping, String(port)], { timeout: ms, windowsHide: true }, (err) => resolve(!err));
  });
}

// Why this session shouldn't try at all, or null when it should check the port.
export function skipReason(project) {
  if (!project) return "not a suite workspace";
  if (project.launch?.onSessionStart === false) return "launch.onSessionStart is false";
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

// The lock's content when it is live, else null. { state: "wanted" | "launching", pid, session, at }:
// "wanted" (the hook asked the session to launch) is live for WANT_MS, or while the hook that wrote it still runs;
// "launching" while its launcher process runs. Nothing is live past LOCK_MS.
export function liveLock(file, now = Date.now(), alive = pidAlive) {
  try {
    const l = JSON.parse(fs.readFileSync(file, "utf8"));
    const age = now - l.at;
    if (age >= LOCK_MS) return null;
    if (alive(l.pid)) return l;
    if (l.state === "wanted" && age < WANT_MS) return l;
  } catch {}
  return null;
}

// Take the lock: true when it is now this caller's. A lock that isn't live (or can't be read and isn't brand new) is
// replaced; `owns(lock)` lets the session's own "wanted" lock be taken over by its launch.
export function takeLock(file, content, { now = Date.now(), alive = pidAlive, owns = () => false } = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(file, "wx");
      fs.writeSync(fd, JSON.stringify({ ...content, at: now }));
      fs.closeSync(fd);
      return true;
    } catch (e) {
      if (e.code !== "EEXIST") return false;
      const live = liveLock(file, now, alive);
      if (live && !owns(live)) return false;
      try {
        // a lock being written this instant reads as empty: give its writer a moment before calling it stale
        if (!live && !fs.readFileSync(file, "utf8").trim() && now - fs.statSync(file).mtimeMs < 5000) return false;
        fs.unlinkSync(file);
      } catch { return false; }
    }
  }
  return false;
}

export const launchCommand = (dir) => `node "${SELF}" --launch --workspace "${dir}"`;

// What the session is told.
export const say = {
  refused: (name, reasons) => `${name} isn't open and answering in Studio Pro, and it was not opened automatically at session start, because:\n${reasons.map((r) => `- ${r}`).join("\n")}\nTell Josh this in your first reply, in plain words, and carry on without the app: this session has no mendix tools. Nothing was closed or started. Once he has cleared it, /open-studio-pro opens the app and /mcp reconnects.`,
  failed: (name, detail) => `${name} isn't open and answering in Studio Pro, and the automatic open at session start couldn't run its checks (${detail}). Tell Josh in your first reply and carry on without the app; /open-studio-pro opens it by hand.`,
  launch: (name, port, version, cmd) => `${name} isn't open in Studio Pro, and the launch checks passed. Open it now, without waiting for Josh: run this as a background shell command (Bash with run_in_background), exactly as written:\n${cmd}\nIt opens ${name} in Studio Pro ${version} on MCP port ${port} and takes a few minutes; tell Josh in one line that Studio Pro is opening. When it finishes: if its last line starts "Open.", tell him to reconnect with /mcp (mendix > Reconnect), because this session started before Studio Pro answered and has no mendix tools until then; otherwise tell him in plain words what it says. Start it once only.`,
  wake: () => `Session start asked you to open Studio Pro for this workspace. Do it now, as the session-start note says (one background command), and tell Josh in one line.`,
  already: (name) => `Another session is already opening ${name} in Studio Pro. This session has no mendix tools until it answers: tell Josh to reconnect with /mcp once Studio Pro shows the app.`,
};

async function main() {
  const event = readEvent();
  if (!event || (event.source && event.source !== "startup")) return;
  const dir = projectDir(event);
  const project = loadProject(dir);
  if (skipReason(project)) return;
  const port = project.mcpPort;
  if (await appAnswers(port)) return;

  const name = project.name || path.basename(dir);
  const lockFile = path.join(stateDir(dir), "open-on-start.lock");
  if (!takeLock(lockFile, { state: "wanted", pid: process.pid, session: event.session_id || null })) { process.stdout.write(say.already(name)); return; }

  const dry = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", LAUNCHER, "-Workspace", dir, "-WhatIf"], { encoding: "utf8", timeout: 60000, windowsHide: true });
  const out = `${dry.stdout || ""}${dry.stderr || ""}`;
  if (dry.status !== 0) {
    try { fs.unlinkSync(lockFile); } catch {}
    const why = refusals(out);
    process.stdout.write(why.length ? say.refused(name, why) : say.failed(name, (out.trim().split(/\r?\n/).pop() || dry.error?.message || `exit ${dry.status}`).slice(0, 400)));
    return;
  }
  // the hook's own pid is gone once it exits; the time limit (WANT_MS) is what keeps the lock live for the session
  fs.writeFileSync(lockFile, JSON.stringify({ state: "wanted", pid: 0, session: event.session_id || null, at: Date.now() }));
  process.stdout.write(say.launch(name, port, project.studioProVersion, launchCommand(dir)));
}

// --wake: wake the session when its own hook asked for a launch.
async function wake() {
  const event = readEvent();
  if (!event || (event.source && event.source !== "startup")) return 0;
  const dir = projectDir(event);
  const project = loadProject(dir);
  if (skipReason(project)) return 0;
  const lockFile = path.join(dir, ".claude", "state", "open-on-start.lock");
  // the hook runs alongside this one: give it time to ping (up to 20 s) and run the dry run
  for (let i = 0; i < 90; i++) {
    const l = liveLock(lockFile);
    const mine = l && (!event.session_id || l.session === event.session_id);
    if (mine && l.state === "wanted" && l.pid === 0) { process.stderr.write(say.wake()); return 2; }
    if (l && (!mine || l.state === "launching")) return 0; // another session's, or a launch already running
    if (i > 30 && !l) return 0; // refused or answered: the hook dropped the lock, or never took it after its ping
    await new Promise((r) => setTimeout(r, 1000));
  }
  return 0;
}

// --launch: the session's background command.
async function launch(dir) {
  const project = loadProject(dir);
  if (!project) { console.log(`Not a suite workspace: ${dir}`); return 2; }
  const name = project.name || path.basename(dir);
  const state = stateDir(dir);
  const lockFile = path.join(state, "open-on-start.lock");
  const log = path.join(state, "open-on-start.log");
  if (!takeLock(lockFile, { state: "launching", pid: process.pid }, { owns: (l) => l.state === "wanted" })) {
    console.log(`Another launch of ${name} is already running; not starting a second one.`);
    return 1;
  }
  try {
    fs.writeFileSync(log, `# open-on-start ${new Date().toISOString()}\n`);
    const child = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", LAUNCHER, "-Workspace", dir], { windowsHide: true });
    const both = (chunk) => { process.stdout.write(chunk); try { fs.appendFileSync(log, chunk); } catch {} };
    child.stdout.on("data", both);
    child.stderr.on("data", both);
    return await new Promise((resolve) => { child.on("close", (code) => resolve(code ?? 1)); child.on("error", (e) => { both(`${e.message}\n`); resolve(1); }); });
  } finally {
    try { fs.unlinkSync(lockFile); } catch {}
  }
}

// Run as the hook, not imported by a test. Compared as real paths: the plugin may be reached through a link.
const real = (p) => { try { return fs.realpathSync(path.resolve(p)).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
const isMain = process.argv[1] && real(process.argv[1]) === real(SELF);
if (isMain) {
  const argv = process.argv.slice(2);
  if (argv.includes("--launch")) {
    const i = argv.indexOf("--workspace");
    const dir = i >= 0 ? argv[i + 1] : (process.env.CLAUDE_PROJECT_DIR || process.cwd());
    let code = 1;
    try { code = await launch(dir); } catch (e) { console.log(`The launch failed: ${e.message}`); }
    process.exit(code);
  }
  if (argv.includes("--wake")) { let code = 0; try { code = await wake(); } catch {} process.exit(code); }
  try { await main(); } catch (e) { process.stdout.write(`mendix-agentic: opening Studio Pro at session start failed (${e.message}). Tell Josh; /open-studio-pro opens it by hand.`); }
  process.exit(0);
}
