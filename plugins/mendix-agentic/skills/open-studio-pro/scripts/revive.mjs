// Checks that this workspace's Studio Pro still answers on its MCP port and, when it doesn't, restarts it on the
// same app and port, so a setup or a build carries on without Josh (SPB-114). Studio Pro 11.12.6 has twice gone
// silent on a brand-new app's first session, right after its third module was created: every connection call timed
// out, the window couldn't be read, and only closing it helped. It could not be made to happen again on purpose, so
// the defence is this check after each risky write.
//
// What it does:
//   1. Pings the MCP port (mcp-ping.mjs: initialize, tools/list, list_modules; 15 s per step), twice, 10 s apart.
//      Either answer: prints "answering" and exits 0. Nothing else happens.
//   2. Otherwise finds the Studio Pro holding this app's .mpr.lock (never "the first studiopro": another app may
//      be open beside it), asks it to close, and after 30 s force-stops that one process and its children. A hung
//      Studio Pro doesn't close when asked. Anything not yet saved in it is lost; writes over the connection are
//      already on disk.
//   3. Opens the app again with open-studio-pro.ps1 (every launch check, the same port), or in a hands-off run
//      (MENDIX_AUTONOMOUS_RUN, with an "autonomous" block) with autonomous/scripts/open-app.ps1 and the run's own
//      arguments, and pings once more.
// A session's connection picks the reopened Studio Pro up by itself: same port, no /mcp needed (proven
// 2026-11-04 on 11.12.6 with a headless Claude Code session).
//
//   node revive.mjs [--workspace <dir>] [--dry-run]
// Exit 0: answering, or answering again after the restart. 1: still not answering, or it couldn't restart.
// 2: no workspace or settings. --dry-run pings and says what it would do, and closes and starts nothing.
import fs from "node:fs";
import path from "node:path";
import { spawnSync, execFile, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findWorkspace, readSettings } from "../../../lib/settings.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PING = path.join(HERE, "..", "..", "autonomous", "scripts", "mcp-ping.mjs");
const OPEN = path.join(HERE, "open-studio-pro.ps1");
const OPEN_RUN = path.join(HERE, "..", "..", "autonomous", "scripts", "open-app.ps1");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One ping: { ok, line }. Asynchronous, so the caller's own process keeps running while it waits.
export function ping(port) {
  return new Promise((resolve) => {
    execFile(process.execPath, [PING, String(port)], { encoding: "utf8", timeout: 60000 }, (err, stdout, stderr) => {
      resolve({ ok: !err, line: String(stdout || stderr || "").trim().split("\n").pop() || "(no answer)" });
    });
  });
}

// The pid named in the app's .mpr.lock, or null.
export function lockPid(mpr) {
  try { return JSON.parse(fs.readFileSync(`${mpr}.lock`, "utf8").replace(/^﻿/, "")).ProcessId ?? null; } catch { return null; }
}

// True when pid is a running studiopro.exe.
export function isStudioPro(pid, run = execFileSync) {
  if (!pid) return false;
  try {
    const out = run("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return /^"studiopro\.exe"/im.test(out);
  } catch { return false; }
}

async function closeStudioPro(pid, say) {
  spawnSync("powershell", ["-NoProfile", "-Command", `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { $null = $p.CloseMainWindow() }`], { stdio: "ignore", timeout: 30000 });
  for (let i = 0; i < 15 && isStudioPro(pid); i++) await sleep(2000);
  if (!isStudioPro(pid)) { say(`closed: studiopro pid ${pid}`); return true; }
  say(`studiopro pid ${pid} didn't close when asked; force-stopping it and its children`);
  spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", timeout: 30000 });
  for (let i = 0; i < 15 && isStudioPro(pid); i++) await sleep(2000);
  if (isStudioPro(pid)) { say(`studiopro pid ${pid} is still running after the force-stop`); return false; }
  say(`force-stopped: studiopro pid ${pid}`);
  return true;
}

export async function revive(ws, { dryRun = false, say = console.log, pause = 10000 } = {}) {
  const project = readSettings(ws);
  if (!project) { say(`no .claude/mendix-project.json in ${ws}`); return 2; }
  if (project.error) { say(project.error); return 2; }
  const port = project.mcpPort;
  if (!port || !project.mprPath) { say(`no "mcpPort" or no .mpr in ${ws}'s .claude/mendix-project.json`); return 2; }

  let p = await ping(port);
  if (!p.ok) { await sleep(pause); p = await ping(port); }
  if (p.ok) { say(`answering: port ${port}`); return 0; }
  say(`not answering: port ${port} (${p.line})`);

  const pid = lockPid(project.mprPath);
  const holder = isStudioPro(pid) ? pid : null;
  if (dryRun) {
    say(holder ? `dry run: would close studiopro pid ${holder} (force-stopping it after 30 s), then open the app again with open-studio-pro.ps1`
               : `dry run: ${path.basename(project.mprPath)} isn't open in Studio Pro; would open it with open-studio-pro.ps1`);
    return 1;
  }
  if (holder && !(await closeStudioPro(holder, say))) return 1;
  if (!holder) say(`${path.basename(project.mprPath)} isn't open in Studio Pro; opening it`);
  // a hands-off run reopens with its own arguments (autonomous.studioProArgs), as it opened
  const handsOff = !!process.env.MENDIX_AUTONOMOUS_RUN && !!project.autonomous;
  const open = handsOff
    ? spawnSync("powershell", ["-NoProfile", "-File", OPEN_RUN], { cwd: ws, encoding: "utf8", timeout: 600000 })
    : spawnSync("powershell", ["-NoProfile", "-File", OPEN, "-Workspace", ws], { encoding: "utf8", timeout: 600000 });
  for (const line of String(open.stdout || "").split(/\r?\n/)) if (line.trim() && !/reconnect it with \/mcp/.test(line)) say(`  ${line}`);
  if (open.status !== 0) { say(`reopening failed: ${String(open.stderr || "").trim().split("\n")[0] || `exit ${open.status}`}`); return 1; }
  p = await ping(port);
  if (!p.ok) { say(`still not answering after the restart: port ${port} (${p.line})`); return 1; }
  say(`restarted: answering again on port ${port}; a running session's connection picks it up by itself`);
  return 0;
}

const cli = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (cli) {
  const args = process.argv.slice(2);
  const wi = args.indexOf("--workspace");
  const start = wi >= 0 ? args[wi + 1] : process.env.MENDIX_WORKSPACE || undefined;
  const ws = findWorkspace(start);
  if (!ws) { console.log(`no .claude/mendix-project.json from ${start || process.cwd()} up (or set MENDIX_WORKSPACE)`); process.exit(2); }
  process.exit(await revive(ws, { dryRun: args.includes("--dry-run") }));
}
