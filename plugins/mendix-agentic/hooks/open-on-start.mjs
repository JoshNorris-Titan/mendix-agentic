// SessionStart (new sessions only): when this workspace's Studio Pro isn't answering, open the app in it on the
// project's MCP port, through open-studio-pro's launcher and its checks (SPB-250).
//   1. Quiet unless this is a suite workspace with an mcpPort, `launch.onSessionStart` isn't false, and the port
//      doesn't answer an MCP initialize within 3 s.
//   2. Runs the launcher's dry run (open-studio-pro.ps1 -WhatIf, about 2 s). If it refuses, tells the session what is
//      in the way and stops: nothing is closed, nothing is started.
//   3. Otherwise starts the real launcher detached, its output in .claude/state/open-on-start.log, and tells the
//      session Studio Pro is opening. A session connects to its MCP server once, alongside this hook, not after it
//      (SPB-250's test: a hook that held startup 30 s until the server answered still left the session without the
//      tool), so this session has no mendix tools until Josh reconnects with /mcp once Studio Pro answers.
// A second session started while one launch is still running doesn't start another (a lock file, 10 minutes).
// Plain stdout on SessionStart is added to Claude's context.
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readEvent, projectDir, loadProject, stateDir } from "./lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LAUNCHER = path.join(HERE, "..", "skills", "open-studio-pro", "scripts", "open-studio-pro.ps1");
export const LOCK_MS = 10 * 60 * 1000;

// Whether something answers an MCP initialize on the port within `ms`.
export async function answers(port, ms = 3000) {
  try {
    const r = await fetch(`http://localhost:${port}/mcp`, {
      method: "POST", signal: AbortSignal.timeout(ms),
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "mendix-agentic-open-on-start", version: "1" } } }),
    });
    return r.ok;
  } catch { return false; }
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

// A launch another session started less than LOCK_MS ago and that is still running: its lock, else null.
export function liveLock(file, now = Date.now(), alive = pidAlive) {
  try {
    const l = JSON.parse(fs.readFileSync(file, "utf8"));
    if (now - l.at < LOCK_MS && alive(l.pid)) return l;
  } catch {}
  return null;
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

// What the session is told.
export const say = {
  refused: (name, reasons) => `Studio Pro isn't open on ${name}, and it was not opened automatically at session start, because:\n${reasons.map((r) => `- ${r}`).join("\n")}\nTell Josh this in your first reply, in plain words, and carry on without the app: this session has no mendix tools. Nothing was closed or started. Once he has cleared it, /open-studio-pro opens the app and /mcp reconnects.`,
  failed: (name, detail) => `Studio Pro isn't open on ${name}, and the automatic open at session start couldn't run its checks (${detail}). Tell Josh in your first reply and carry on without the app; /open-studio-pro opens it by hand.`,
  opening: (name, port, version, log) => `Studio Pro wasn't open on ${name}, so it is being opened now, in the background, in Studio Pro ${version} on MCP port ${port} (the launcher's output: ${log}). It takes a few minutes. This session started before it answered, so it has no mendix tools yet: in your first reply tell Josh Studio Pro is opening. You'll get a reminder when it answers; then tell him to reconnect with /mcp (mendix > Reconnect). If he asks for model work first, read the log's last line and tell him where it is.`,
  already: (name, log) => `Another session is already opening ${name} in Studio Pro (the launcher's output: ${log}). This session has no mendix tools until it answers: tell Josh to reconnect with /mcp once it shows the app.`,
};

// The last non-empty line of the launcher's log.
export function lastLine(file) {
  try { return fs.readFileSync(file, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || ""; } catch { return ""; }
}

// --wait, the second SessionStart hook (async, asyncRewake): waits for a launch to finish, then wakes the session
// (exit 2, message on stderr) to say whether Josh can reconnect. Quiet (exit 0) when no launch is running.
export const WAIT_MS = 9 * 60 * 1000;
async function wait() {
  const event = readEvent();
  if (!event || (event.source && event.source !== "startup")) return 0;
  const dir = projectDir(event);
  const project = loadProject(dir);
  if (skipReason(project)) return 0;
  const state = path.join(dir, ".claude", "state");
  const lockFile = path.join(state, "open-on-start.lock");
  const log = path.join(state, "open-on-start.log");
  const name = project.name || path.basename(dir);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // the first hook runs alongside this one: give it time to check the port, run the dry run and write the lock
  let lock = null;
  for (let i = 0; i < 20 && !lock; i++) { lock = liveLock(lockFile); if (!lock) await sleep(1000); }
  if (!lock) return 0;
  const end = Date.now() + WAIT_MS;
  while (Date.now() < end) {
    if (await answers(project.mcpPort)) {
      process.stderr.write(`Studio Pro now answers on port ${project.mcpPort} for ${name}. Tell Josh, in one line, to reconnect with /mcp (mendix > Reconnect) so this session gets the mendix tools.`);
      return 2;
    }
    if (!pidAlive(lock.pid)) break;
    await sleep(5000);
  }
  const last = lastLine(log);
  process.stderr.write(`The automatic open of ${name} in Studio Pro didn't end with it answering on port ${project.mcpPort}. The launcher's last line: "${last || "(nothing)"}" (full output: ${log}). Tell Josh in plain words; this session still has no mendix tools.`);
  return 2;
}

async function main() {
  const event = readEvent();
  if (!event || (event.source && event.source !== "startup")) return;
  const dir = projectDir(event);
  const project = loadProject(dir);
  if (skipReason(project)) return;
  const port = project.mcpPort;
  if (await answers(port)) return;

  const name = project.name || path.basename(dir);
  const state = stateDir(dir);
  const log = path.join(state, "open-on-start.log");
  const lockFile = path.join(state, "open-on-start.lock");
  if (liveLock(lockFile)) { process.stdout.write(say.already(name, log)); return; }

  const ps = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", LAUNCHER, "-Workspace", dir];
  const dry = spawnSync("powershell", [...ps, "-WhatIf"], { encoding: "utf8", timeout: 60000, windowsHide: true });
  const out = `${dry.stdout || ""}${dry.stderr || ""}`;
  if (dry.status !== 0) {
    const why = refusals(out);
    process.stdout.write(why.length ? say.refused(name, why) : say.failed(name, (out.trim().split(/\r?\n/).pop() || dry.error?.message || `exit ${dry.status}`).slice(0, 400)));
    return;
  }

  const fd = fs.openSync(log, "w");
  fs.writeSync(fd, `# open-on-start ${new Date().toISOString()}\n`);
  const child = spawn("powershell", ps, { detached: true, stdio: ["ignore", fd, fd], windowsHide: true });
  child.unref();
  fs.closeSync(fd);
  fs.writeFileSync(lockFile, JSON.stringify({ pid: child.pid, at: Date.now() }));
  process.stdout.write(say.opening(name, port, project.studioProVersion, log));
}

// Run as the hook, not imported by a test. Compared as real paths: the plugin may be reached through a link.
const real = (p) => { try { return fs.realpathSync(path.resolve(p)).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
const isMain = process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url));
if (isMain && process.argv.includes("--wait")) { let code = 0; try { code = await wait(); } catch {} process.exit(code); }
if (isMain) { try { await main(); } catch (e) { process.stdout.write(`mendix-agentic: opening Studio Pro at session start failed (${e.message}). Tell Josh; /open-studio-pro opens it by hand.`); } process.exit(0); }
