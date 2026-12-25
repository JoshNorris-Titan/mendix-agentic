// Checks that this workspace's Studio Pro still answers on its MCP port and, when it doesn't, restarts it on the
// same app and port, so a new app's setup carries on without Josh. Studio Pro 11.12.6 has twice gone
// silent on a brand-new app's first session, right after its third module was created: every connection call timed
// out, the window couldn't be read, and only closing it helped. It could not be made to happen again on purpose, so
// the defence is this check after each module creation in the starter's setup.
//
// It force-stops a Studio Pro (unless --no-force), so anything unsaved in it is lost. Only the starter's setup of a new
// app runs it on its own (after each module creation, at workspace check 3, on a resumed
// setup before Sitting A, and in the final pass); anywhere else it runs
// only when Josh asks for it.
//
// What it does:
//   1. Pings the MCP port (mcp-ping.mjs: initialize, tools/list, list_modules; 15 s per step) up to 3 times, 20 s
//      apart, so a Studio Pro that is only busy or still loading isn't taken for a hung one. Any answer: prints
//      "answering" and exits 0. Nothing else happens (with --model-service, the model service must answer too).
//   2. Finds the Studio Pro holding this app (sortOut: the .mpr.lock's pid, a Studio Pro of the project's version
//      that names this .mpr or no .mpr on its command line), and before touching anything checks it could open the
//      app again: launch.mjs's checks (the port only if something other than this Studio Pro or Windows' HTTP
//      listener holds it; free memory counting the hung Studio Pro's own as free), no other Studio Pro of the version
//      (except on a side-by-side version, launch.mjs SIDE_BY_SIDE_VERSIONS: SPB-049), and not the app open in another
//      version. Any refusal: exit 1, nothing closed. A hands-off run's own launcher has a few more checks
//      (its settings, the run configuration) that are not repeated here; the kickoff already passed them.
//   3. Asks the holder to close; after 20 s force-stops that process and its children (with --no-force it never force-stops: one
//      still open after 20 s is left as it is, nothing is reopened, exit 1; one that closed is reopened as usual). A hung Studio Pro doesn't
//      close when asked. This step holds the machine-wide input lock: while another agent holds it, it
//      says "input lock held by another agent", closes nothing and exits 1.
//   4. Opens the app again with open-studio-pro.ps1 (every launch check, the same port), or in a hands-off run
//      (MENDIX_AUTONOMOUS_RUN, with an "autonomous" block) with autonomous/scripts/open-app.ps1 and the run's own
//      arguments, for this workspace; then pings once more. The reopen holds the input lock too: nobody is
//      at the keyboard for it. Outside hands-off runs steps 3 and 4 are one PowerShell process holding the lock
//      throughout (locked-launch.mjs with closePid), so another agent can't take it between the close and the reopen.
//      In a hands-off run the close holds it, then open-app.ps1 takes it again itself: another agent taking it in
//      between leaves Studio Pro closed (a known limit). While another agent holds it, nothing is closed or opened and
//      it exits 1.
// A session's connection picks the reopened Studio Pro up by itself: same port, no /mcp needed (proven
// 2026-11-04 on 11.12.6 with a headless Claude Code session).
//
//   node revive.mjs [--workspace <dir>] [--dry-run] [--model-service] [--no-force]
// --no-force (the starter's final pass, SPB-097): close politely only. A Studio Pro still open after 20 s (a save prompt,
// or Josh still in it) is left as it is, nothing is reopened, and it says to hand it to Josh; exit 1.
// --model-service (the starter's setup, SPB-097): answering also means the model service answers (autonomous.app and
// autonomous.modelPort, its token from the suite's launch). A Studio Pro whose MCP answers but whose model service
// doesn't (Josh opened it himself, at the new app's kickoff) is closed and reopened the same way, which starts it.
// Exit 2 when the workspace has no model-service settings.
// Exit 0: answering, or answering again after the restart. 1: still not answering, it wouldn't close Studio Pro
// (a launch check refused), or it couldn't restart. 2: no workspace or settings. --dry-run pings and says what it
// would do, and closes and starts nothing. Worst case (reviveWorstCaseS, every step to its limit): about 46 minutes,
// 50 with --model-service (pings 3 x 50 s + 2 x 20 s; with --model-service the service's 3 x 15 s + 2 x 20 s and the
// app check; the process list 30 s; the launch checks; the reopen up to REOPEN_TIMEOUT_MS, where it is cut; the pings again),
// for a session Josh drives (the starter's path); a hands-off run's own close comes first and adds 2 (about 48). Usually a few
// minutes. The reopen is cut at REOPEN_TIMEOUT_MS (exit 1; it may still finish). Run it as a background command.
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { spawnSync, execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findWorkspace, readSettings, LOCK_WAIT_MAX_MINUTES } from "../../../lib/settings.mjs";
import { plan, sideBySide } from "./launch.mjs";
import { portOwner, proveApp, NETSH_SLOW_MS } from "../../studio-pro-authoring/scripts/lib/app-identity.mjs";
import { lockedLaunch, LOCK_HELD_EXIT, STILL_RUNNING_EXIT } from "./locked-launch.mjs";
import { readModelToken } from "../../../lib/model-token.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PING = path.join(HERE, "..", "..", "autonomous", "scripts", "mcp-ping.mjs");
const OPEN = path.join(HERE, "open-studio-pro.ps1");
const OPEN_RUN = path.join(HERE, "..", "..", "autonomous", "scripts", "open-app.ps1");
const PINGS = 3;
// The longest a reopen can take, in seconds, step by step (launch-core.ps1 and the launchers; review of SPB-049). Each
// wait loop can overrun its limit by one sleep and one check. REOPEN_TIMEOUT_MS outlasts the sum with room to spare,
// so the reopen is never killed while it holds the input lock; open-on-start's LOCK_MS (no close) does too.
const NETSH_S = NETSH_SLOW_MS / 1000;
export const REOPEN_STEPS_S = {
  close: 120,                        // the close and force-stop (closeStudioPro's own limit; in locked-launch ~45)
  powershell: 10,                    // starting PowerShell and dot-sourcing the launcher
  launchChecks: 2 * 45,              // launch.mjs before and again inside the lock (~39 s seen each)
  launchLock: 120 + 2,               // the version's launch lock under the input lock (Get-LaunchWaitSeconds), one poll over
  portsBefore: NETSH_S,              // the version's other Studio Pros' ports (Get-VersionMcpPorts)
  settings: 30,                      // the run configuration, the port, the model token
  appLock: LOCK_WAIT_MAX_MINUTES * 60 + 3, // the app's .mpr.lock (Start-AppInStudioPro, launch.lockWaitMinutes at its longest; SPB-227), one sleep over
  mcp: 240 + 5 + 45,                 // MCP with the app open (Wait-AppMcp), one sleep and one ping over
  guardStop: 10 + 5,                 // Stop-PortGuard's wait and kill
  owner: 3 * NETSH_S + 2 * 5,        // Test-PortServedBy: up to 3 reads, 5 s apart
  portsAfter: NETSH_S,               // the others' ports again
};
export const REOPEN_WORST_CASE_S = Object.values(REOPEN_STEPS_S).reduce((a, b) => a + b, 0);
export const REOPEN_TIMEOUT_MS = 40 * 60 * 1000;
// revive's own worst case in seconds, every wait to its limit (the docs quote it in minutes; a test keeps them equal)
const PING_S = 50, MODEL_PING_S = 15, PAUSE_S = 20, PROCESS_LIST_S = 30;
// handsOff: a hands-off run closes Studio Pro itself (closeStudioPro, up to REOPEN_STEPS_S.close) before the reopen,
// outside REOPEN_TIMEOUT_MS; a session Josh drives (the starter's path) closes inside the reopen.
export function reviveWorstCaseS({ modelService = false, handsOff = false } = {}) {
  const pings = PINGS * PING_S + (PINGS - 1) * PAUSE_S;
  const modelPings = modelService ? PINGS * MODEL_PING_S + (PINGS - 1) * PAUSE_S : 0;
  const prove = modelService ? NETSH_S + 8 + 2 * 8 : 0; // netsh, then netstat; tasklist for the lock's and the port's pid
  const reopenCheck = REOPEN_STEPS_S.launchChecks / 2 + NETSH_S; // one launch check and the side-by-side port owner
  // the reopen is cut at REOPEN_TIMEOUT_MS, so that is its ceiling (review round 3)
  const close = handsOff ? REOPEN_STEPS_S.close : 0;
  return pings + modelPings + prove + PROCESS_LIST_S + reopenCheck + close + REOPEN_TIMEOUT_MS / 1000 + PING_S + modelPings;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (p) => String(p || "").replace(/\//g, "\\").toLowerCase();

// One ping: { ok, line }. Asynchronous, so the caller's own process keeps running while it waits.
export function ping(port) {
  return new Promise((resolve) => {
    execFile(process.execPath, [PING, String(port)], { encoding: "utf8", timeout: PING_S * 1000 }, (err, stdout, stderr) => {
      resolve({ ok: !err, line: String(stdout || stderr || "").trim().split("\n").pop() || "(no answer)" });
    });
  });
}

// The pid named in the app's .mpr.lock, or null.
export function lockPid(mpr) {
  try { return JSON.parse(fs.readFileSync(`${mpr}.lock`, "utf8").replace(/^﻿/, "")).ProcessId ?? null; } catch { return null; }
}

// Every running studiopro: [{ pid, exe, cmd }] (exe null when it can't be read, e.g. one run as administrator).
// null when the list itself couldn't be read.
export function studioPros(run = spawnSync) {
  const ps = "@(Get-CimInstance Win32_Process -Filter \"Name='studiopro.exe'\" | ForEach-Object { [pscustomobject]@{ pid = $_.ProcessId; exe = $_.ExecutablePath; cmd = $_.CommandLine; ws = $_.WorkingSetSize } }) | ConvertTo-Json -Compress";
  const r = run("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8", timeout: 30000 }); // PROCESS_LIST_S
  if (r.status !== 0) return null;
  const text = String(r.stdout || "").trim();
  if (!text) return [];
  try { const j = JSON.parse(text); return (Array.isArray(j) ? j : [j]).map((p) => ({ pid: p.pid, exe: p.exe || null, cmd: p.cmd || "", ws: Number(p.ws) || 0 })); }
  catch { return null; }
}

// From the running studiopros: the one holding this app, and the reasons not to close it.
// The holder is the lock's pid, when that process is a Studio Pro of the project's version whose command line names
// this .mpr or names no .mpr at all (Josh's own launch from the Start menu, which then opened or created the app).
// One that names another .mpr is another app that reused a dead lock's pid: never stopped. A lock pid held by a
// Studio Pro of another version is the app open in the wrong version: refused, Josh closes it (as the launcher does).
// Another Studio Pro of the version open refuses, except on a side-by-side version (launch.mjs SIDE_BY_SIDE_VERSIONS,
// SPB-049), where the reopen's launcher holds the version's launch lock and checks the others kept their ports.
export function sortOut(procs, { pid, mpr, version }) {
  const problems = [];
  const atPid = procs.find((p) => p.pid === pid) || null;
  const ofVersion = (p) => !!p.exe && norm(p.exe).includes(`\\${version}\\`);
  const namesMpr = (p) => norm(p.cmd).includes(norm(mpr));
  const namesNoMpr = (p) => !/\.mpr\b/i.test(p.cmd);
  let holder = null;
  if (atPid && ofVersion(atPid) && (namesMpr(atPid) || namesNoMpr(atPid))) holder = atPid;
  else if (atPid && atPid.exe && !ofVersion(atPid) && (namesMpr(atPid) || namesNoMpr(atPid))) {
    problems.push(`the app is open in another Studio Pro version (pid ${atPid.pid}, ${atPid.exe}); Josh closes it there without saving`);
  }
  const others = procs.filter((p) => p !== holder && !(problems.length && p === atPid));
  for (const p of others) {
    if (!p.exe) problems.push(`a Studio Pro whose version can't be read is open (pid ${p.pid}; run as administrator?)`);
    else if (norm(p.exe).includes(`\\${version}\\`) && !sideBySide(version)) problems.push(`another Studio Pro ${version} is open (pid ${p.pid}); it shares the one MCP port setting, so the app couldn't be reopened`);
  }
  return { holder, problems };
}

// The close and force-stop run in one PowerShell process that holds the machine-wide input lock (the mutex
// Global\agentic-input shared with studio-agentic) for the whole step: closing a window changes what is in front, so it
// must not happen while another agent is using the mouse and keyboard. Held by another agent: nothing is closed.
// lockName and waitSeconds are for the tests only (a test mutex, a short wait).
const INPUT_LOCK = path.join(HERE, "..", "..", "autonomous", "scripts", "input-lock.ps1");
export function closeScript(pid, { lockName = null, waitSeconds = 20, polite = false } = {}) {
  // PowerShell also ends a single-quoted string at U+2018-U+201B, so those are doubled too (review round 1)
  const q = (s) => `'${String(s).replace(/['\u2018-\u201B]/g, "$&$&")}'`;
  const n = Math.max(1, Math.round(waitSeconds / 2));
  return [
    "$ErrorActionPreference = 'Stop'",
    `. ${q(INPUT_LOCK)}`,
    lockName ? `$script:InputLockName = ${q(lockName)}` : "",
    "try { Assert-UiInputLock } catch { if ($_.Exception.Message -like 'refused: another agent*') { 'LOCK-HELD'; exit 3 }; \"LOCK-ERROR $($_.Exception.Message)\"; exit 4 }",
    "try {",
    `  $id = ${Number(pid)}`,
    `  try { . ${q(path.join(path.dirname(INPUT_LOCK), "main-window.ps1"))} } catch {}`,   // the real main window, not a mouse hint (SPB-302)
    "  $alive = { [bool](Get-Process -Id $id -ErrorAction SilentlyContinue) }",
    "  $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if ($p) { $null = $p.CloseMainWindow() }",
    `  for ($i = 0; $i -lt ${n} -and (& $alive); $i++) { Start-Sleep -Seconds 2 }`,
    "  if (-not (& $alive)) { 'CLOSED'; exit 0 }",
    polite ? "  'NOT-CLOSED'; exit 1" : "",
    "  'FORCING'",
    "  $null = & taskkill.exe /PID $id /T /F 2>&1",
    `  for ($i = 0; $i -lt ${n} -and (& $alive); $i++) { Start-Sleep -Seconds 2 }`,
    "  if (-not (& $alive)) { 'FORCED'; exit 0 }",
    "  'STILL-RUNNING'; exit 1",
    "} finally { Exit-UiInputLock }",
  ].filter(Boolean).join("\n");
}

export async function closeStudioPro(pid, say, opts = {}) {
  const enc = Buffer.from(closeScript(pid, opts), "utf16le").toString("base64");
  const out = await new Promise((resolve) => execFile("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", enc],
    { windowsHide: true, timeout: 120000 }, (err, stdout) => resolve(String(stdout || ""))));
  const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.includes("LOCK-HELD")) { say(`not closing studiopro pid ${pid}: input lock held by another agent (another agent is using the mouse and keyboard)`); return false; }
  const err = lines.find((l) => l.startsWith("LOCK-ERROR"));
  if (err) { say(`not closing studiopro pid ${pid}: ${err.replace(/^LOCK-ERROR /, "")}`); return false; }
  if (lines.includes("CLOSED")) { say(`closed: studiopro pid ${pid}`); return true; }
  if (lines.includes("NOT-CLOSED")) { say(notClosed(pid)); return false; }
  if (lines.includes("FORCING")) say(`studiopro pid ${pid} didn't close when asked; force-stopped it and its children; any unsaved edit in it is lost`);
  if (lines.includes("FORCED")) { say(`force-stopped: studiopro pid ${pid}`); return true; }
  say(`studiopro pid ${pid} is still running after the force-stop${lines.length ? "" : " (the close step printed nothing)"}`);
  return false;
}

// Whether launch.mjs's "port already listening" refusal stands for a reopen. The port may be held by the hung Studio
// Pro itself: by its pid, or by pid 4, Windows' HTTP listener, which serves every Studio Pro's connection. On a version
// that isn't side by side, another Studio Pro of the version on pid 4 is caught by sortOut, so pid 4 is the hung one.
// On a side-by-side version another Studio Pro of the version may be open and serve the port, so pid 4 only counts as
// the hung one when the listener table names it (owner(port)); otherwise the refusal stands (review of SPB-049).
// Any other holder is a program the reopen would trip over: refused. Exported for tests.
export function portRefusalStands({ portHolder, port, sideBySide: side, holderPid, owner }) {
  if (!portHolder) return false;
  if (portHolder !== 4) return portHolder !== holderPid;
  if (!side) return false;
  return !(holderPid && owner(port) === holderPid);
}

// Launch refusals that would stop the reopen (portRefusalStands for the port). Free memory counts
// the hung Studio Pro's own as free (it goes with the close): a reopen that wouldn't fit even then is refused here,
// before anything is closed, rather than by the launcher after (1.5 GB free, nothing reopened).
async function reopenProblems(ws, handsOff, holder, { owner = (port) => portOwner(port, undefined, NETSH_SLOW_MS) } = {}) {
  const freeRamGB = (os.freemem() + (holder?.ws || 0)) / 1024 ** 3;
  const p = await plan(ws, { handsOff, facts: { freeRamGB } });
  if (p.error) return [p.error];
  if (portRefusalStands({ portHolder: p.portHolder, port: p.port, sideBySide: p.sideBySide, holderPid: holder?.pid, owner })) return p.refuse;
  return p.refuse.filter((x) => !/^port \d+ is already listening/.test(x));
}

// One read of the model service (SPB-097): the app's token file (lib/model-token.mjs), on the port the settings name,
// answering a list of modules. { ok, line }.
export async function modelPing(app, modelPort, { localAppData } = {}) {
  let port, token;
  try { ({ port, token } = readModelToken(app, localAppData)); } catch (e) { return { ok: false, line: e.message }; }
  if (port !== modelPort) return { ok: false, line: `the model-service token is for port ${port}, the settings say ${modelPort}` };
  try {
    const r = await fetch(`http://127.0.0.1:${port}/model/units?documentType=${encodeURIComponent("Projects$Module")}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(MODEL_PING_S * 1000) });
    const text = await r.text();
    if (!r.ok) return { ok: false, line: `the model service on ${port} answered ${r.status}` };
    return Array.isArray(JSON.parse(text)) ? { ok: true, line: `model service answering on ${port}` } : { ok: false, line: `the model service on ${port} didn't list the modules` };
  } catch (e) { return { ok: false, line: `the model service on ${port} didn't answer (${e.cause?.code ?? e.name})` }; }
}

// modelService (--model-service, the starter's setup only): the app's Studio Pro must also serve the model service.
// One Josh opened himself (the new app's kickoff) doesn't, so when MCP answers but the model service doesn't, it is
// closed and reopened through the suite's launcher exactly as a silent one is, which starts the service.
// The model service asked up to PINGS times, pause apart, as MCP is: a busy Studio Pro, or a service that starts a few
// seconds after MCP, isn't taken for one without it (review round 2). The last answer.
export async function pingModelPatiently(pingModel, service, pause) {
  let mp;
  for (let i = 0; i < PINGS; i++) {
    if (i) await sleep(pause);
    mp = await pingModel(service.app, service.modelPort);
    if (mp.ok) break;
  }
  return mp;
}

// In the MCP-answers path, the Studio Pro about to be closed must be this app's: the .mpr lock names a live Studio Pro
// and the MCP port is served by that same process (app-identity.mjs proveApp, lock and port only). A stale lock, or a
// port served by another process, refuses (review round 2).
async function proveHolder(project) {
  return proveApp({ ...project, identity: undefined }, { owner: (port) => portOwner(port, undefined, NETSH_SLOW_MS) });
}

// a polite close that didn't close: nothing was force-stopped or reopened, and it is handed to Josh
export const notClosed = (pid) => `studiopro pid ${pid} didn't close when asked (a save prompt, or someone still working in it); nothing was force-stopped or reopened. Hand it to Josh: answer Studio Pro's save prompt (Discard closes it; with no prompt showing, close it by hand), then run this again`;

export async function revive(ws, { dryRun = false, say = console.log, pause = 20000, procs = studioPros, reopenCheck = reopenProblems, modelService = false, pingModel = modelPing, prove = proveHolder, polite = false } = {}) {
  const project = readSettings(ws);
  if (!project) { say(`no .claude/mendix-project.json in ${ws}`); return 2; }
  if (project.error) { say(project.error); return 2; }
  const port = project.mcpPort;
  if (!port || !project.mprPath) { say(`no "mcpPort" or no .mpr in ${ws}'s .claude/mendix-project.json`); return 2; }
  const auto = project.autonomous;
  const service = modelService && auto && typeof auto.app === "string" && auto.app && Number.isInteger(auto.modelPort) && auto.modelPort > 0 ? auto : null;
  if (modelService && !service) { say(`no model-service settings in ${ws}'s .claude/mendix-project.json (autonomous.app and autonomous.modelPort; the suite's autonomous/scripts/setup.mjs writes them)`); return 2; }

  let p;
  for (let i = 0; i < PINGS; i++) {
    if (i) await sleep(pause);
    p = await ping(port);
    if (p.ok) break;
  }
  if (p.ok && !service) { say(`answering: port ${port}`); return 0; }
  if (p.ok) {
    const mp = await pingModelPatiently(pingModel, service, pause);
    if (mp.ok) { say(`answering: port ${port}; ${mp.line}`); return 0; }
    say(`answering: port ${port}, but not the model service (${mp.line}; ${PINGS} tries ${pause / 1000} s apart); Studio Pro was opened without it, so it is reopened through the suite`);
  } else say(`not answering: port ${port}, ${PINGS} tries ${pause / 1000} s apart (${p.line})`);

  // a hands-off run reopens with its own launcher and arguments (autonomous.studioProArgs), as it opened
  const handsOff = !!process.env.MENDIX_AUTONOMOUS_RUN && !!project.autonomous;
  const launcher = handsOff ? "autonomous/scripts/open-app.ps1" : "open-studio-pro.ps1";
  const list = procs();
  if (!list) { say("couldn't list the running Studio Pros; closing nothing"); return 1; }
  const { holder, problems } = sortOut(list, { pid: lockPid(project.mprPath), mpr: project.mprPath, version: project.studioProVersion });
  // MCP answers, so a Studio Pro is serving it: close it only once it is proven to be this app's
  if (p.ok) {
    const proof = await prove(project);
    if (proof.status !== "proven" || !holder || proof.lockPid !== holder.pid || proof.portPid !== holder.pid) {
      const why = proof.lines.filter((l) => !l.startsWith("ok")).map((l) => l.replace(/^\S+\s+/, "")).join("; ") || (holder ? `the proven Studio Pro is pid ${proof.lockPid}, not the holder pid ${holder.pid}` : "no Studio Pro holding this app was found");
      problems.push(`the Studio Pro answering on port ${port} isn't proven to be this app's (${why}), so it isn't closed`);
    }
  }
  problems.push(...(await reopenCheck(ws, handsOff, holder)));
  if (problems.length) {
    for (const r of problems) say(`  REFUSE  ${r}`);
    say(`not restarting: the app couldn't be reopened (${problems.length} reason(s) above); nothing was closed`);
    return 1;
  }
  const mprName = path.basename(project.mprPath);
  if (dryRun) {
    say(holder ? `dry run: would close studiopro pid ${holder.pid} (${polite ? "asking only, never force-stopping it" : "force-stopping it after 20 s"}), then open the app again with ${launcher}`
               : `dry run: ${mprName} isn't open in Studio Pro; would open it with ${launcher}`);
    return 1;
  }
  // A hands-off run closes (closeStudioPro, holding the lock) and then reopens with open-app.ps1, which takes the lock
  // again itself: another agent can take it in between and leave Studio Pro closed (a known limit). Outside hands-off
  // runs the close and the reopen are one locked PowerShell process (locked-launch.mjs with closePid, review round 2).
  if (handsOff && holder && !(await closeStudioPro(holder.pid, say, { polite }))) return 1;
  if (!holder) say(`${mprName} isn't open in Studio Pro; opening it`);
  // REOPEN_TIMEOUT_MS outlasts the whole reopen (REOPEN_WORST_CASE_S: the close, the launch lock, which waits only
  // 2 minutes under the input lock, the app's lock, MCP and the side-by-side checks), so the reopen isn't killed while
  // it holds the input lock (review rounds 1 and SPB-049).
  const locked = handsOff ? null : lockedLaunch(OPEN, ws, { closePid: holder ? holder.pid : null, polite });
  const open = handsOff
    ? spawnSync("powershell", ["-NoProfile", "-File", OPEN_RUN], { cwd: ws, env: { ...process.env, MENDIX_WORKSPACE: ws }, encoding: "utf8", timeout: REOPEN_TIMEOUT_MS })
    : spawnSync("powershell", locked.args, { env: { ...process.env, ...locked.env }, encoding: "utf8", timeout: REOPEN_TIMEOUT_MS, windowsHide: true });
  if (!handsOff && open.status === LOCK_HELD_EXIT) { say(`not ${holder ? `closing studiopro pid ${holder.pid}` : `opening ${mprName}`}: input lock held by another agent (another agent is using the mouse and keyboard); nothing was closed or started`); return 1; }
  for (const line of String(open.stdout || "").split(/\r?\n/)) {
    const l = line.trim();
    if (!l || /^Open\. A session started before this/.test(l)) continue;
    if (!handsOff && holder && l === "CLOSED") say(`closed: studiopro pid ${holder.pid}`);
    else if (!handsOff && holder && l === "NOT-CLOSED") say(notClosed(holder.pid));
    else if (!handsOff && holder && l === "FORCING") say(`studiopro pid ${holder.pid} didn't close when asked; force-stopped it and its children; any unsaved edit in it is lost`);
    else if (!handsOff && holder && l === "FORCED") say(`force-stopped: studiopro pid ${holder.pid}`);
    else if (!handsOff && holder && l === "STILL-RUNNING") say(`studiopro pid ${holder.pid} is still running after the force-stop`);
    else say(`  ${line}`);
  }
  if (!handsOff && open.status === STILL_RUNNING_EXIT) return 1;
  if (open.status !== 0) { say(`reopening failed: ${String(open.stderr || "").trim().split("\n")[0] || (open.error ? open.error.message : `exit ${open.status}`)}`); return 1; }
  p = await ping(port);
  if (!p.ok) { say(`still not answering after the restart: port ${port} (${p.line})`); return 1; }
  if (service) {
    const mp = await pingModelPatiently(pingModel, service, pause);
    if (!mp.ok) { say(`restarted and answering on port ${port}, but the model service still doesn't (${mp.line}; ${PINGS} tries ${pause / 1000} s apart)`); return 1; }
    say(`${mp.line}`);
  }
  say(`restarted: answering again on port ${port}; a running session's connection picks it up by itself`);
  return 0;
}

const cli = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (cli) {
  process.removeAllListeners("warning"); // the launch checks' node:sqlite read prints an "experimental" warning
  const args = process.argv.slice(2);
  const wi = args.indexOf("--workspace");
  const start = wi >= 0 ? args[wi + 1] : process.env.MENDIX_WORKSPACE || undefined;
  const ws = findWorkspace(start);
  if (!ws) { console.log(`no .claude/mendix-project.json from ${start || process.cwd()} up (or set MENDIX_WORKSPACE)`); process.exit(2); }
  process.exit(await revive(ws, { dryRun: args.includes("--dry-run"), modelService: args.includes("--model-service"), polite: args.includes("--no-force") }));
}
