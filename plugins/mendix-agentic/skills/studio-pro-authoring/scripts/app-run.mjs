#!/usr/bin/env node
// Run the app locally through Studio Pro (the mendix_app handler on the connection), make sure
// it really started, and print the URL it answers on. Claude runs the app this way; Josh never
// presses F5. Needs allowRunApp: true in .claude/mendix-project.json for run and restart.
//
//   node app-run.mjs [--mcp-port 7790] [--restart] [--wait login|unittests] [--timeout 600]
//   node app-run.mjs --status [--mcp-port 7790]
//
// --status   read-only: what Studio Pro reports, the resolved URL, and whether it answers.
// (default)  if the app is not running, run it; if it is, use it as it is.
// --restart  stop it first (when running), then run it: use this after model changes.
// --wait     what "up" means: login (default) = GET <url>login.html answers 200;
//            unittests = <url>unittests/status answers (any HTTP status but 404 or 5xx).
//
// It confirms a fresh build after a run (files under <checkout>/deployment newer than the run)
// and sends run once more when neither a build nor a launch shows within 60 s: on 11.15.0
// Studio Pro twice ignored a run (seen on Ameristar Orion X). The URL comes from the status's
// appUrl, else the Default configuration's runtime port (read over the connection), else 8080:
// Studio Pro moves the port when 8080 is taken (8081 on Ameristar).
// Output: progress lines, then URL=<url> as the last line. The URL is also written to
// <workspace>/.claude/state/app-url, where run-unit-tests.mjs reads it.
// Studio Pro asks before a run whether to save a document that is open in a tab and changed, and starts nothing until it
// is answered: it is answered Save and continue, and the documents are named (SAVED). A question that was open before the
// run, or another one, is left alone and ends it (ASKED).
// Exit codes: 0 up; 1 did not come up (timeout, no build, ASKED); 2 refused, no connection, a Studio Pro whose
// connection has no execute_handler (as on 11.12.x: NO HANDLER, saying what runs the app there instead), or an
// unexpected failure (one FAILED: line, never a stack trace).

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findWorkspace, readProject, parseArgs } from "./lib/workspace.mjs";
import { connect, readDocument } from "./lib/mcp.mjs";
import { mprPath } from "./lib/app-identity.mjs";
import { whoServes } from "../../../lib/connection-owner.mjs";

const { opts } = parseArgs(process.argv.slice(2), ["status", "restart"]);
const root = findWorkspace();
const project = readProject(root);
function stop(code, msg) { console.log(msg); process.exit(code); }
// Another app's Studio Pro on the port (lib/connection-owner.mjs) is refused: it would run, stop or report that app.
// Without that handler the app is run through Studio Pro's Run menu instead.
const RUN_APP_PS1 = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "autonomous", "scripts", "run-app.ps1");
// What runs the app instead, from settings already read: run-app.ps1 needs the hands-off mode's settings
// (an "autonomous" block) and does no allowRunApp check of its own, so it is named only where both allow it.
function instead() {
  if (opts.status) return "it can't report the app's status here; check http://localhost:8080/ (or the configured port) in a browser.";
  if (project.allowRunApp !== true) return "REFUSED anyway: allowRunApp is not true in .claude/mendix-project.json. Ask Josh to run the app (F5).";
  if (!project.autonomous) return "ask Josh to run the app (F5): run-app.ps1 needs the hands-off mode's settings (no \"autonomous\" block here).";
  return `run the app with: powershell -File "${RUN_APP_PS1}" -Action start (or -Action stop).`;
}
// Anything unexpected ends in one line and exit 2, never a stack trace. A warning not yet printed (the handler's
// schema couldn't be read) goes into that same line instead of a line of its own.
let heldWarning = null;
const crash = (e) => stop(2, `FAILED: ${(e && e.message) || e}${heldWarning ? ` (before that: ${heldWarning})` : ""}`.replace(/\s+/g, " "));
process.on("uncaughtException", crash);
process.on("unhandledRejection", crash);
const say = (m) => console.log(m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const port = Number(opts["mcp-port"] || project.mcpPort);
if (!port) stop(2, "NO PORT: pass --mcp-port or set mcpPort in .claude/mendix-project.json.");
const waitFor = String(opts.wait || "login");
if (!["login", "unittests"].includes(waitFor)) stop(2, `BAD --wait ${waitFor}: use login or unittests.`);
const timeoutMs = Number(opts.timeout || 600) * 1000;
const checkout = root && project.checkout ? resolve(root, project.checkout) : null;

// ---- The connection (execute_handler is needed, so not the read-only lib; the settings read below uses that) -----
const mcpUrl = `http://localhost:${port}/mcp`;
let session = null; let nextId = 1;
async function post(body, ms = 120000) {
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", ...(session ? { "mcp-session-id": session } : {}) };
  const r = await fetch(mcpUrl, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  const text = await r.text();
  const data = text.includes("data:") ? text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("") : text;
  if (!session) session = r.headers.get("mcp-session-id");
  return data.trim() ? JSON.parse(data) : null;
}
async function tool(name, args, ms) {
  const res = await post({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } }, ms);
  if (!res || res.error) throw new Error(`${name}: ${JSON.stringify(res && res.error)}`);
  const text = res.result.content.map((c) => c.text ?? "").join("\n");
  if (res.result.isError) throw new Error(`${name}: ${text}`);
  return text;
}
// Only these three actions ever go to the handler. 11.17's run waits for the app up to timeoutSeconds (default 60),
// and a wait that long outlasts the connection's own limit on one call ("Request timed out", nothing started): where
// the handler takes timeoutSeconds, a run waits 30 s and the polling below does the rest.
let runWait = null;
async function app(action, ms) {
  if (!["status", "run", "stop"].includes(action)) throw new Error(`refused: ${action}`);
  const payload = action === "run" && runWait ? { action, timeoutSeconds: runWait } : { action };
  const text = await tool("execute_handler", { name: "mendix_app", payload }, ms);
  try { return JSON.parse(text); } catch { return { raw: text }; }
}

try {
  await post({ jsonrpc: "2.0", id: nextId++, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "mendix-agentic-app-run", version: "1" } } });
  await post({ jsonrpc: "2.0", method: "notifications/initialized" });
} catch (e) {
  stop(2, `NO CONNECTION on port ${port}: ${e.message}. Is Studio Pro open with this app?`);
}

const served = checkout ? whoServes(port, mprPath(checkout, project.mpr)) : { is: "unknown" };
if (served.is === "other") stop(2, `ANOTHER APP: ${served.text}. Nothing was run or stopped.`);

// Studio Pro 11.12.x's connection has no execute_handler (so no mendix_app handler): say so in one line.
// 11.17's connection reads the model through lisp_run_script instead of ped_read_document.
let scriptKind = false;
try {
  const list = await post({ jsonrpc: "2.0", id: nextId++, method: "tools/list", params: {} });
  const names = ((list && list.result && list.result.tools) || []).map((t) => t.name);
  scriptKind = names.includes("lisp_run_script");
  if (names.length && !names.includes("execute_handler")) stop(2, `NO HANDLER: this Studio Pro's connection has no execute_handler; ${instead()}`);
} catch {}

// The handler's argument shape, checked rather than assumed.
try {
  const det = JSON.parse(await tool("query_handlers", { operation: "getDetails", names: ["mendix_app"] }));
  const h = (det.handlers || [])[0];
  const actions = h && h.inputSchema && h.inputSchema.properties && h.inputSchema.properties.action && h.inputSchema.properties.action.enum;
  if (!h) stop(2, `NO HANDLER: this Studio Pro has no mendix_app handler (needs 11.15 or later); ${instead()}`);
  if (h && h.inputSchema && h.inputSchema.properties && h.inputSchema.properties.timeoutSeconds) runWait = 30;
  if (Array.isArray(actions) && !["run", "stop", "status"].every((a) => actions.includes(a))) stop(2, `HANDLER CHANGED: mendix_app actions are now ${actions.join(", ")}; update app-run.mjs.`);
} catch (e) {
  // Held until the first status call answers: if that fails too, the script ends in one FAILED line carrying it.
  if (!String(e.message).startsWith("NO ")) heldWarning = `could not read the mendix_app handler's schema (${e.message})`;
}

// ---- Helpers ------------------------------------------------------------------------------
function newestBuildFile() {
  if (!checkout) return 0;
  const dep = join(checkout, "deployment");
  let newest = 0;
  for (const sub of ["model", "web", "run", "log", "."]) {
    const d = join(dep, sub);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d)) {
      try { const s = statSync(join(d, f)); if (s.mtimeMs > newest) newest = s.mtimeMs; } catch {}
    }
  }
  return newest;
}

async function configuredPortUrl() {
  try {
    // readDocument, not a depth read of its own: a connection that refuses depth is read path by path (SPB-135)
    const settings = await readDocument(await connect(port), "Settings$ProjectSettings", null, { depth: scriptKind ? 4 : 3 });
    const parts = settings.settingsParts || [];
    const conf = parts.find((p) => p.$Type === "Settings$ConfigurationSettings");
    const c = conf && (conf.configurations || []).find((x) => x.name === "Default") || (conf && conf.configurations[0]);
    if (c && c.runtimePortNumber) return `http://localhost:${c.runtimePortNumber}/`;
  } catch {}
  return null;
}

async function resolveUrl(status) {
  let url = status && typeof status.appUrl === "string" && status.appUrl ? status.appUrl : null;
  const how = url ? "status appUrl" : null;
  if (!url) url = await configuredPortUrl();
  const src = how || (url ? "Default configuration's runtime port" : "fallback 8080");
  if (!url) url = "http://localhost:8080/";
  if (!url.endsWith("/")) url += "/";
  return { url, src };
}

async function answers(url) {
  try {
    if (waitFor === "login") {
      const r = await fetch(`${url}login.html`, { signal: AbortSignal.timeout(10000) });
      return { ok: r.status === 200, status: r.status };
    }
    const r = await fetch(`${url}unittests/status`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(10000) });
    return { ok: r.status !== 404 && r.status < 500, status: r.status };
  } catch (e) {
    return { ok: false, status: e.name === "TimeoutError" ? "timeout" : "no answer" };
  }
}

function remember(url) {
  if (!root) return;
  try {
    const dir = join(root, ".claude", "state");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "app-url"), `${url}\n`);
  } catch (e) { say(`WARNING   could not write .claude/state/app-url: ${e.message}`); }
}

// Studio Pro's question about unsaved documents, which it can ask instead of building (run-question.ps1, only in this
// project's own Studio Pro). lookFirst(), before anything is stopped or run: a question already open belongs to another
// step, so nothing is pressed and it ends here (ASKED). answered(), after a run nothing came of: Save and continue when
// that look was clear, else only a look. True: it was answered or has closed (SAVED, GONE), and the run goes on.
let clear = false;
function question(...args) {
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(dirname(RUN_APP_PS1), "run-question.ps1"), "-Mpr", resolve(checkout, project.mpr), "-Utf8", ...args], { encoding: "utf8", windowsHide: true, timeout: 240000 });
  // stopped halfway: it may have pressed, so neither "no question" nor another run is safe to go on with
  if (r.error?.code === "ETIMEDOUT") stop(1, "ASKED: Studio Pro didn't answer within 240 s when it was looked at for a question, so whether one is open is unknown: look at Studio Pro first.");
  // the input lock's refusal comes on stderr, wrapped over lines, with PowerShell's own position text after it
  const said = `${r.stdout ?? ""}`.trim() || `${r.stderr ?? ""}`.split(/\r?\n(?=At |\s*\+ )/)[0].replace(/\s+/g, " ").trim();
  if (r.status !== 0) { say(`note: ${said || `couldn't look for a question in Studio Pro${r.error ? `: ${r.error.message}` : ""}`}`); return null; }
  if (said.startsWith("ASKED:")) stop(1, said);
  if (said) say(said);
  return said;
}
const ours = process.platform === "win32" && checkout && project.mpr && port === Number(project.mcpPort);
const lookFirst = () => { if (ours) clear = question("-Look") !== null; };
const answered = () => !!ours && !!question(...(clear ? [] : ["-Look"]));

// ---- Status only ----------------------------------------------------------------------------
let status = await app("status");
if (heldWarning) { say(`WARNING   ${heldWarning}; going on.`); heldWarning = null; }
if (opts.status) {
  const { url, src } = await resolveUrl(status);
  const a = await answers(url);
  say(`STATUS    running=${status.running} launching=${status.launching} appUrl=${status.appUrl ?? "(none)"}`);
  say(`ANSWERS   ${url}${waitFor === "login" ? "login.html" : "unittests/status"} -> ${a.status} (${a.ok ? "up" : "not up"}); URL from ${src}`);
  say(`URL=${url}`);
  process.exit(status.running && a.ok ? 0 : 1);
}

if (project.allowRunApp !== true) stop(2, "REFUSED: allowRunApp is not true in .claude/mendix-project.json. Ask Josh to run the app, or set it.");

if (opts.restart || !status.running) lookFirst();
const started = Date.now();
if (opts.restart && (status.running || status.launching)) {
  say("STOPPING  the running app");
  await app("stop", 120000);
  for (;;) {
    await sleep(2000);
    status = await app("status");
    if (!status.running && !status.launching) break;
    if (Date.now() - started > 120000) stop(1, "TIMEOUT: the app did not stop within 120 s.");
  }
  say(`STOPPED   after ${Math.round((Date.now() - started) / 1000)} s`);
}

if (!status.running) {
  let tries = 0;
  let runAt = 0, sentAt = 0, late = false;
  async function run() {
    tries++;
    runAt = sentAt = Date.now(); late = false;
    // a first build can outlast the connection's limit on one call: the build goes on, and the polling below sees it (SPB-192)
    let r = null;
    try { r = await app("run", 300000); }
    catch (e) { if (!/timed out|timeout/i.test(e.message)) throw e; runAt = Date.now(); late = true; say("WAITING   the connection's call ran out of time; that isn't a failure, so watching the build"); }
    say(`RUN       sent (try ${tries})${r && r.appUrl ? `; Studio Pro says ${r.appUrl}` : ""}${r && r.raw ? `; ${String(r.raw).slice(0, 200)}` : ""}`);
    // 11.17 refuses a run while the model has errors, and says so: running again changes nothing
    if (r && /Cannot run the app[^.]*model error/i.test(String(r.raw ?? r.message ?? JSON.stringify(r)))) stop(1, `MODEL ERRORS: Studio Pro refuses to run the app until they are fixed (${String(r.raw ?? "").slice(0, 160)}). Run check-all or check-errors, fix them, then run again.`);
    if (r && r.appUrl) status.appUrl = r.appUrl;
    if (late && answered()) runAt = Date.now();
  }
  // what this start does to the generated action files is noted, before it and however it ends (start-record.mjs, SPB-299,
  // SPB-307); only a hands-off run's commit goes by it, so only there is a failure worth a warning
  if (project.autonomous) {
    const record = (step) => { const r = spawnSync(process.execPath, ["--no-warnings", resolve(dirname(RUN_APP_PS1), "start-record.mjs"), step], { cwd: root, encoding: "utf8" }); if (r.status === 0 && r.stderr) console.error(r.stderr.trim()); if (r.status !== 0 && process.env.MENDIX_AUTONOMOUS_RUN) console.error((r.stderr || r.error?.message || "warn: this start isn't recorded").trim()); return r.status === 0; };
    if (record("before")) process.on("exit", () => record("after"));
  }
  await run();
  let built = false;
  for (;;) {
    await sleep(3000);
    status = { ...status, ...(await app("status")) };
    if (!built && newestBuildFile() > sentAt) { built = true; say(`BUILD     fresh files under deployment/ (${Math.round((Date.now() - sentAt) / 1000)} s after run)`); }
    if (status.running) break;
    const quiet = !built && !status.launching;
    // a build whose call timed out gets longer before it is sent again: the first in a new version is slow and silent
    if (quiet && Date.now() - runAt > (late ? 180000 : 60000)) {
      if (answered()) { runAt = Date.now(); continue; }
      if (tries >= 2) stop(1, "NOT STARTED: no build and no launch after two runs. Check Studio Pro for a dialog or errors (the Errors pane), then try again.");
      say(`RETRY     no build and no launch within ${late ? 180 : 60} s; sending run once more`);
      await run();
    }
    if (Date.now() - started > timeoutMs) stop(1, `TIMEOUT: not running after ${Math.round(timeoutMs / 1000)} s (launching=${status.launching}).`);
  }
  if (!built) say("WARNING   running, but no file under deployment/ is newer than the run: it may be serving the previous build.");
  say(`RUNNING   after ${Math.round((Date.now() - started) / 1000)} s`);
} else {
  say("RUNNING   already (no restart asked); using it as it is");
}

const { url, src } = await resolveUrl(status);
say(`URL FROM  ${src}`);
for (;;) {
  const a = await answers(url);
  if (a.ok) { say(`ANSWERS   ${url}${waitFor === "login" ? "login.html" : "unittests/status"} -> ${a.status}`); break; }
  if (Date.now() - started > timeoutMs) stop(1, `TIMEOUT: ${url} did not answer (${a.status}) within ${Math.round(timeoutMs / 1000)} s.`);
  await sleep(3000);
}
remember(url);
say(`URL=${url}`);
