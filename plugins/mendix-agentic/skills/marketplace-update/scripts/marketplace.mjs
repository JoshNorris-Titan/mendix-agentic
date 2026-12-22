#!/usr/bin/env node
// Marketplace modules of the workspace's app: which are behind, and updating one with the project's own changes to it
// kept (SPB-191). See ../SKILL.md for the order and what to tell Josh. Commands:
//
//   list [--json] [--for <version>]    (--for: judged for that Studio Pro, not the app's own) every Marketplace module: installed, newest that works here, behind or not. Reads only.
//   plan <Module> [--to <version>]     what an update would change, and what the project changed inside it. Reads only
//                                      (downloads the two packages to a cache); update needs it.
//   update <Module> [--keep a,b]       Studio Pro 11.17+, open on the app, nothing uncommitted. Updates, resolves the
//                                      conflicts, repairs doubled roles, gives user roles back what they lost, checks.
//                                      --keep: documents both sides changed that stay as the project has them; every
//                                      such document must be in --keep or --take.
//   update ... --take c,d              the ones that become the publisher's version (the project's change is redone after)
//                                      Run again after it stopped half way, it goes on with the choices made then.
//   widgets                            closes Studio Pro and runs Mendix's own `mx update-widgets`; open the app again after
//   check                              compares errors, access, stored ids and files with before the update
//   finish --message "<text>" [--accept "<name>,..."]   check (--accept: problems Josh knows about, by their [name]), then the update's commit in Studio Pro (local, never pushed)
//   cancel                             Studio Pro's Cancel update; confirms the app is back at the commit from before
//   token <file>                       stores the Marketplace token from a text file, encrypted for this Windows user
//
// Exit: 0 done, 1 something needs a decision or repair (the lines say what), 2 refused or failed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findWorkspace, readProject, parseArgs } from "../../studio-pro-authoring/scripts/lib/workspace.mjs";
import { parseMxCheck } from "../../studio-pro-authoring/scripts/mx-check.mjs";
import { proveApp, portOwner, NETSH_SLOW_MS } from "../../studio-pro-authoring/scripts/lib/app-identity.mjs";
import { installDir } from "../../open-studio-pro/scripts/launch.mjs";
import { mxPath, runMx } from "../../../lib/mx-path.mjs";
import { settleMpr } from "../../../lib/mpr-settle.mjs";
import { connect, resultText } from "../../../lib/mcp-rpc.mjs";
import { checkBefore } from "../../../lib/direct-vc.mjs";
import * as C from "./core.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOCAL = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".local"), "mendix-agentic");
const TOKEN = path.join(LOCAL, "marketplace.token");
const CACHE = path.join(LOCAL, "marketplace");
const API = "https://marketplace-api.mendix.com/v1/content";
class Stop extends Error { constructor(m, code = 2) { super(m); this.code = code; } }
const say = (s = "") => console.log(s);

// ---- the token: never printed, never on a command line ----
const powershell = (script, { input, env } = {}) => {
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", input, env: { ...process.env, ...env }, windowsHide: true });
  if (r.status !== 0) throw new Stop(`PowerShell failed: ${(r.stderr || "").split("\n")[0]}`);
  return r.stdout.trim();
};
function readToken() {
  if (!fs.existsSync(TOKEN)) throw new Stop(`No Marketplace token on this machine. Josh makes one once: https://user-settings.mendix.com > Developer Settings > Personal Access Tokens, with only the scope mx:marketplace-content:read; he saves it in a text file, then: node "${fileURLToPath(import.meta.url)}" token "<that file>"`);
  return powershell("$s=(Get-Content -LiteralPath $env:MX_TOKEN_FILE -Raw).Trim()|ConvertTo-SecureString;$b=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s);try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b)}", { env: { MX_TOKEN_FILE: TOKEN } });
}
function storeToken(file) {
  if (!file || !fs.existsSync(file)) throw new Stop(`no such file: ${file}`);
  const t = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").trim();
  if (!t || /\s/.test(t)) throw new Stop("that file should hold the token and nothing else");
  fs.mkdirSync(LOCAL, { recursive: true });
  const enc = powershell("$t=[Console]::In.ReadToEnd().Trim();ConvertTo-SecureString $t -AsPlainText -Force|ConvertFrom-SecureString", { input: t });
  fs.writeFileSync(TOKEN, enc);
  say(`stored, encrypted for this Windows user. The text file is no longer needed; Josh can delete it.`);
}

// ---- the Marketplace ----
async function versionsOf(contentId, token) {
  const all = [];
  for (let offset = 0; offset < 1000; offset += 100) {
    let r;
    try { r = await fetch(`${API}/${encodeURIComponent(contentId)}/versions?limit=100&offset=${offset}`, { headers: { Authorization: `MxToken ${token}` }, signal: AbortSignal.timeout(30000) }); }
    catch (e) { return { error: `the Marketplace didn't answer (${e.name === "TimeoutError" ? "30 s" : e.message})` }; }
    if (r.status === 401 || r.status === 403) throw new Stop("the Marketplace refused the token (expired, or without the scope mx:marketplace-content:read). Josh makes a new one.");
    if (r.status === 404) return { error: "the Marketplace doesn't know it (private, or withdrawn)" };
    if (!r.ok) return { error: `the Marketplace answered ${r.status}` };
    const items = (await r.json()).items || [];
    all.push(...items);
    if (items.length < 100) break;
  }
  return all;
}
const safe = (s) => String(s).replace(/[^\w.-]/g, "_");
async function download(contentId, version, token) {
  const file = path.join(CACHE, safe(contentId), `${safe(version.versionNumber)}.mpk`);
  if (fs.existsSync(file)) return file;
  const url = new URL(version.downloadUrl);
  if (url.protocol !== "https:" || !/(^|\.)mendix\.com$/i.test(url.hostname)) throw new Stop(`an unexpected download address: ${url.hostname}`);
  let r = await fetch(url, { headers: { Authorization: `MxToken ${token}` }, redirect: "manual", signal: AbortSignal.timeout(120000) });
  if (r.status >= 300 && r.status < 400) {   // the file's own address gets no token
    const to = new URL(r.headers.get("location"), url);
    if (to.protocol !== "https:") throw new Stop("the download was sent to an address without https");
    r = await fetch(to, { signal: AbortSignal.timeout(300000) });
  }
  if (!r.ok) throw new Stop(`downloading ${version.versionNumber} failed: ${r.status}`);
  const bytes = Buffer.from(await r.arrayBuffer());
  if (bytes.subarray(0, 2).toString() !== "PK") throw new Stop(`the download of ${version.versionNumber} isn't a module package`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.part`, bytes); fs.renameSync(`${file}.part`, file);
  return file;
}
// the package unpacked in a temporary folder with its model converted to this Studio Pro, so it compares like for like
async function unpack(ws, mpk, moduleName) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-module-"));
  const tar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
  const r = spawnSync(tar, ["-xf", mpk, "-C", dir], { encoding: "utf8", windowsHide: true });
  const drop = () => fs.rmSync(dir, { recursive: true, force: true });
  try {
    if (r.status !== 0) throw new Stop(`couldn't unpack ${path.basename(mpk)}: ${(r.stderr || "").split("\n")[0]}`);
    const xml = fs.readFileSync(path.join(dir, "package.xml"), "utf8");
    const model = fs.mkdtempSync(path.join(dir, "model-"));
    fs.copyFileSync(path.join(dir, "project.mpr"), path.join(model, "project.mpr"));
    if (fs.existsSync(path.join(dir, "mprcontents"))) fs.cpSync(path.join(dir, "mprcontents"), path.join(model, "mprcontents"), { recursive: true });
    const c = runMx(ws.mx, ["convert", "--in-place", "--skip-error-check", model], { windowsHide: true });
    const units = c.error ? null : C.moduleUnits(await C.readModel(model), moduleName);
    if (!units) throw new Stop(`couldn't read the module in ${path.basename(mpk)}${c.status ? ` (mx convert: ${c.out.split("\n").pop()})` : ""}`);
    return { dir, units, files: C.packageFiles(xml), drop };
  } catch (e) { drop(); throw e; }
}

// a widget package's own version, from inside it
function widgetVersion(file) {
  const tar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
  const r = spawnSync(tar, ["-xOf", file, "package.xml"], { encoding: "utf8", windowsHide: true });
  return r.status === 0 ? r.stdout.match(/<clientModule\b[^>]*\bversion="([^"]+)"/)?.[1] ?? null : null;
}

// ---- the workspace ----
function workspace() {
  const root = findWorkspace();
  if (!root) throw new Stop("No .claude/mendix-project.json found from here up.");
  const project = readProject(root);
  if (project.problems?.length && !project.checkoutDir) throw new Stop(project.problems[0]);
  const mpr = project.mprPath;
  if (!mpr || !fs.existsSync(mpr)) throw new Stop(`no .mpr at ${mpr || project.checkoutDir}`);
  const m = mxPath({ installed: path.join(installDir(project), "modeler", "mx.exe") });
  return { root, project, mpr, dir: project.checkoutDir, mx: m.mx, mxMissing: m.missing, version: project.studioProVersion };
}
const needMx = (ws) => { if (ws.mxMissing) throw new Stop(`mx can't run: ${ws.mxMissing}`); };
const git = (ws, ...a) => execFileSync("git", ["-C", ws.dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1e8 }).trim();
const notesFile = (ws) => path.join(ws.root, ".claude", "marketplace-versions.json");
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "")); } catch { return null; } };
const stateFile = (ws) => path.join(ws.root, ".claude", "state", "marketplace-update.json");
const saveState = (ws, s) => { fs.mkdirSync(path.dirname(stateFile(ws)), { recursive: true }); fs.writeFileSync(stateFile(ws), JSON.stringify(s)); };
const openState = (ws) => { const s = readJson(stateFile(ws)); if (!s || s.step !== "updating") throw new Stop("no module update is under way here (run update first)"); return s; };
function mxCheck(ws) {
  needMx(ws);
  const r = runMx(ws.mx, ["check", ws.mpr], { windowsHide: true, maxBuffer: 1e8 });
  const p = parseMxCheck(r.out, r.status);
  if (r.error || p.status === "UNKNOWN") throw new Stop(`the error check didn't finish: ${r.error || r.out.split("\n").slice(-2).join(" ")}`);
  return p.lines;
}
function studioProOpen(ws) {
  const pid = readJson(`${ws.mpr}.lock`)?.ProcessId;
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}
function ui(ws, action, args = {}) {
  const tmp = [], extra = [];
  try {
    for (const [k, v] of Object.entries(args)) {
      if (v == null) continue;
      if (/File$/.test(k)) { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mx-ui-")), "in.txt"); fs.writeFileSync(f, v); tmp.push(path.dirname(f)); extra.push(`-${k}`, f); } else extra.push(`-${k}`, v);
    }
    const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(HERE, "module-ui.ps1"), "-Do", action, "-Mpr", ws.mpr, ...extra], { encoding: "utf8", windowsHide: true, timeout: 900000 });
    const lines = (r.stdout || "").split(/\r?\n/).filter(Boolean);
    for (const l of lines) if (l !== "OK") say(`  ${l}`);
    if (r.status !== 0 || lines.at(-1) !== "OK") throw new Stop(`Studio Pro step '${action}' didn't finish${lines.some((l) => l.startsWith("FAILED")) ? "" : `: ${(r.stderr || r.error?.message || "no reason given").split("\n")[0]}`}`);
    return lines;
  } finally { for (const d of tmp) fs.rmSync(d, { recursive: true, force: true }); }
}
function refuseHandsOff() {
  if (process.env.MENDIX_AUTONOMOUS_RUN) throw new Stop("a hands-off run doesn't update Marketplace modules: Josh approves each one");
}

// ---- commands ----
async function list(opts) {
  const ws = workspace(), token = readToken(), notes = readJson(notesFile(ws)) || {};
  if (typeof opts.for === "string") ws.version = opts.for;
  const mods = C.marketplaceModules(await C.readModel(ws.dir, path.basename(ws.mpr)));
  const rows = await Promise.all(mods.map(async (m) => C.judgeModule(m, m.contentId ? await versionsOf(m.contentId, token) : null, ws.version, notes[m.name])));
  if (opts.json) return say(JSON.stringify(rows.map(({ target, original, ...r }) => ({ ...r, target: target?.versionNumber || null, originalAvailable: !!original })), null, 1));
  say(`${ws.project.name || ws.root}, Studio Pro ${ws.version}: ${mods.length} Marketplace modules, ${rows.filter((r) => r.state === "behind").length} behind`);
  for (const r of rows) {
    if (r.state === "unknown") say(`  UNKNOWN  ${r.name} ${r.installed || "?"}: ${r.why}`);
    else if (r.state === "current") say(`  CURRENT  ${r.name} ${r.installed}${C.compareVersions(r.newest, r.installed) > 0 ? ` (${r.newest} needs a newer Studio Pro)` : ""}`);
    else say(`  BEHIND   ${r.name} ${r.installed} -> ${r.target.versionNumber}${r.newest !== r.target.versionNumber ? ` (${r.newest} needs a newer Studio Pro)` : ""}${r.original ? "" : "; the Marketplace no longer has the installed version, so an update can't keep changes"}`);
  }
  if (!C.canUpdate(ws.version)) say(`Updating them from here needs Studio Pro ${C.UPDATE_FROM} or newer; on ${ws.version} this list is all there is.`);
}

async function plan(name, opts) {
  const ws = workspace(); needMx(ws);
  if (!C.canUpdate(ws.version)) throw new Stop(`updating a module with its changes kept needs Studio Pro ${C.UPDATE_FROM} or newer; this app is on ${ws.version}`);
  if (git(ws, "status", "--porcelain")) throw new Stop("the checkout has uncommitted changes; commit them first (Studio Pro refuses an update otherwise, and undoing one goes back to the last commit)");
  const token = readToken(), model = await C.readModel(ws.dir, path.basename(ws.mpr));
  const mod = C.marketplaceModules(model).find((m) => m.name.toLowerCase() === String(name || "").toLowerCase());
  if (!mod) throw new Stop(`${name} isn't a Marketplace module of this app (list shows them)`);
  const versions = mod.contentId ? await versionsOf(mod.contentId, token) : null;
  const j = C.judgeModule(mod, versions, ws.version, (readJson(notesFile(ws)) || {})[mod.name]);
  if (j.state === "unknown") throw new Stop(`${mod.name} can't be updated from here: ${j.why}`);
  const target = opts.to ? versions.find((v) => v.versionNumber === opts.to) : j.target;
  if (!target) throw new Stop(opts.to ? `the Marketplace has no ${mod.name} ${opts.to}` : `${mod.name} ${j.installed} is already the newest that works on Studio Pro ${ws.version}`);
  if (C.compareVersions(target.versionNumber, j.installed) <= 0) throw new Stop(`${target.versionNumber} isn't newer than the installed ${j.installed}`);
  if (target.minSupportedMendixVersion && C.compareVersions(target.minSupportedMendixVersion, ws.version) > 0) throw new Stop(`${mod.name} ${target.versionNumber} needs Studio Pro ${target.minSupportedMendixVersion}`);
  if (!j.original) throw new Stop(`the Marketplace no longer has ${mod.name} ${j.installed}, and an update that keeps changes needs that package`);
  const [oldMpk, newMpk] = [await download(mod.contentId, j.original, token), await download(mod.contentId, target, token)];
  const from = await unpack(ws, oldMpk, mod.name);
  try {
    const to = await unpack(ws, newMpk, mod.name);
    try {
      const here = C.moduleUnits(model, mod.name);
      // what the project already has just as the new version does needs no choice
      const notNew = new Set(C.changedUnits(to.units, here).map((x) => x.label));
      const ours = C.changedUnits(from.units, here).filter((x) => notNew.has(x.label)), theirs = C.changedUnits(from.units, to.units);
      const { local, both } = C.decideConflicts(ours, theirs);
      const added = to.files.filter((f) => !from.files.includes(f));
      const ourFiles = [...C.changedFiles(from.dir, ws.dir, from.files), ...C.ownFiles(to.dir, ws.dir, added)].filter((x) => !C.sameFile(to.dir, ws.dir, x.file));
      const theirFiles = [...C.changedFiles(from.dir, to.dir, from.files), ...added.map((file) => ({ file, how: "added" }))];
      const files = C.decideFiles(ourFiles, theirFiles, (f) => ({ ours: widgetVersion(path.join(ws.dir, f)), theirs: widgetVersion(path.join(to.dir, f)) }));
      const patches = [path.join(ws.dir, "docs", "marketplace-patches.md"), path.join(ws.root, "docs", "marketplace-patches.md")].find((f) => fs.existsSync(f)) || null;
      saveState(ws, { step: "planned", module: mod.name, from: j.installed, to: target.versionNumber, contentId: mod.contentId, head: git(ws, "rev-parse", "HEAD"), local: [...local, ...files.keep], both: [...both, ...files.ask], takeFiles: files.take, ourFiles: ourFiles.map((x) => x.file), removedFiles: ourFiles.filter((x) => x.how === "removed").map((x) => x.file), ourUnits: ours, shared: C.sharedNames([here, to.units], [...here, ...to.units].map((x) => x.label)), oldMpk, newMpk });
      say(`PLAN     ${mod.name} ${j.installed} -> ${target.versionNumber}`);
      say(`\nThe project changed inside it (compared with the published ${j.installed}):`);
      if (!ours.length && !ourFiles.length) say("  nothing");
      for (const o of ours) say(`  ${o.how.padEnd(8)} ${o.label} (${o.type.split("$").pop()})${both.includes(o.label) ? "  <- the publisher changed it too" : ""}`);
      for (const f of ourFiles) say(`  ${f.how.padEnd(8)} ${f.file}${files.ask.includes(f.file) ? "  <- the publisher changed it too" : files.take.includes(f.file) ? "  (an older widget: the module's newer one comes in)" : /\.mpk$/i.test(f.file) ? "  (stays: not older than the module's)" : ""}`);
      say(patches ? `  The project's own list of such changes: ${patches}. Check each entry for ${mod.name} is above.` : "  (the project has no docs/marketplace-patches.md)");
      say(`\nThe publisher changed ${theirs.length} document(s) and ${theirFiles.length} file(s):`);
      for (const t of theirs) say(`  ${t.how.padEnd(8)} ${t.label} (${t.type.split("$").pop()})`);
      const ask = [...both, ...files.ask], shared = C.sharedNames([here, to.units], ours.map((x) => x.label));
      if (shared.length) say(`\nSHARED NAME: more than one document is called ${shared.join(", ")}. Studio Pro's list doesn't say which is which, so keep or take goes for all of that name.`);
      if (ask.length) say(`\nJOSH DECIDES, for each: ${ask.join(", ")}\n  Studio Pro takes a whole document or file from one side. --keep it (the project's version; the publisher's changes to it are missed) or --take the new one (the project's change is redone after: a document by hand in Studio Pro, since the connection can't change a Marketplace module; a file by Claude).`);
      return ask.length ? 1 : 0;
    } finally { to.drop(); }
  } finally { from.drop(); }
}

const split = (v) => (typeof v === "string" ? v.split(",").map((x) => x.trim()).filter(Boolean) : []);
async function update(name, opts) {
  refuseHandsOff();
  const ws = workspace(); needMx(ws);
  const s = readJson(stateFile(ws));
  if (s?.step === "updating") {
    if (s.module.toLowerCase() !== String(name || "").toLowerCase()) throw new Stop(`an update of ${s.module} is already under way (finish or cancel it)`);
    if (!studioProOpen(ws)) throw new Stop("Studio Pro doesn't have the app open; open it, then run this again to go on");
    if (!ui(ws, "state").some((l) => /yes$/.test(l))) throw new Stop("Studio Pro has no update open any more. Run cancel, which checks the app is as it was before");
    say(`going on with the update of ${s.module}, with the choices made then`);
    return carryOn(ws, s);
  }
  if (!s || s.step !== "planned" || s.module.toLowerCase() !== String(name || "").toLowerCase()) throw new Stop(`run plan ${name || "<Module>"} first, and update once Josh has approved it`);
  if (!s.ourUnits) throw new Stop("the plan was made by an older version of this command; run plan again");
  if (git(ws, "rev-parse", "HEAD") !== s.head) throw new Stop("the app has new commits since the plan; run plan again");
  if (git(ws, "status", "--porcelain")) throw new Stop("the checkout has uncommitted changes; commit them first");
  if (!studioProOpen(ws)) throw new Stop("Studio Pro doesn't have the app open; open it with the session's normal launch command");
  const keep = split(opts.keep), take = split(opts.take), ask = s.both;
  const undecided = ask.filter((l) => !keep.includes(l) && !take.includes(l)), odd = [...keep, ...take].filter((l) => !ask.includes(l)), twice = keep.filter((l) => take.includes(l));
  if (undecided.length) throw new Stop(`both sides changed ${undecided.join(", ")}: name each in --keep or --take, as Josh decided`);
  if (odd.length || twice.length) throw new Stop(`--keep and --take name the documents both sides changed, once each (${ask.join(", ") || "none here"}); not ${[...odd, ...twice].join(", ")}`);
  const lost = [...s.local, ...keep].filter((f) => s.ourFiles.includes(f) && !s.removedFiles.includes(f) && fromHead(ws, s, f) === null);
  if (lost.length) throw new Stop(`git doesn't have ${lost.join(", ")} (ignored?), so the project's version couldn't be put back; commit it first`);
  await proven(ws);
  say(`errors before: ${(s.errors = mxCheck(ws)).length}`);
  const model = await C.readModel(ws.dir, path.basename(ws.mpr));
  s.before = C.snapshot(model);
  // the documents that stay as they are, so check can tell they did
  s.mine = C.staying(C.moduleUnits(model, s.module) || [], s.ourUnits, [...s.local, ...keep]);
  s.keep = keep; s.take = take; s.step = "updating"; saveState(ws, s);
  try { ui(ws, "start", { Module: s.module, Original: s.oldMpk, New: s.newMpk }); }
  catch (e) {
    // a question left open, or work still going on, can still become an update: then it stays "updating"
    let open = true; try { open = ui(ws, "state").some((l) => /yes$|^window open/.test(l)); } catch {}
    if (!open && !git(ws, "status", "--porcelain")) { s.step = "planned"; saveState(ws, s); throw new Stop(`${e.message}. Nothing changed`); }
    throw new Stop(`${e.message}. Look at Studio Pro; then run update again to go on, or cancel to put the app back`);
  }
  return carryOn(ws, s);
}
// everything after Studio Pro has taken the packages; each step does only what is still to do, so it can be run again
async function carryOn(ws, s) {
  try {
    const stay = [...s.local, ...s.keep];
    ui(ws, "resolve", { KeepFile: stay.filter((x) => !s.ourFiles.includes(x)).join("\n"), SharedFile: (s.shared || []).join("\n") });
    putBackFiles(ws, s, stay.filter((x) => s.ourFiles.includes(x)));
    await settle(ws);
    let now = C.snapshot(await C.readModel(ws.dir, path.basename(ws.mpr)));
    if (C.doubledRoles(now.roles[s.module]).length) {
      // who may open what just before, new documents too: those aren't in the picture from before the update
      if (!s.access) { s.access = now.access; saveState(ws, s); }
      ui(ws, "roles", { Module: s.module, OldRolesFile: (s.before.roles[s.module] || []).map((r) => `${r.name}\t${r.doc.replace(/\s+/g, " ")}`).join("\n"),
        UserRolesFile: C.doubledRoles(now.roles[s.module]).map((r) => `${r}\t${Object.values(now.userRoles).filter((held) => held.includes(`${s.module}.${r}`)).length}`).join("\n") });
      await settle(ws);
      now = C.snapshot(await C.readModel(ws.dir, path.basename(ws.mpr)));
    }
    await giveBack(ws, s, now);
  } catch (e) { throw new Stop(`${e.message}. The update is half done: run update again to go on, or cancel to put the app back`); }
  return check();
}
const settle = (ws) => settleMpr(ws.mpr, { stillMs: 3000, maxMs: 30000 });
async function proven(ws) {
  const r = await proveApp(ws.project, { owner: (port) => portOwner(port, undefined, NETSH_SLOW_MS) });
  if (r.status !== "proven") throw new Stop(`the connection on port ${ws.project.mcpPort} isn't proven to be this app (which-app.mjs says why)`);
}
// a file as the commit from before has it, null when git can't give it
function fromHead(ws, s, f) {
  const r = spawnSync("git", ["-C", ws.dir, "cat-file", "--filters", `${s.head}:${f}`], { maxBuffer: 1e9, windowsHide: true });
  return r.status === 0 ? r.stdout : null;
}
// the files that stay the project's, as they were in the commit from before (Studio Pro took the new version of each)
function putBackFiles(ws, s, files) {
  for (const f of files) {
    const at = path.join(ws.dir, f);
    if (s.removedFiles.includes(f)) { if (fs.existsSync(at)) { fs.rmSync(at); say(`  removed again, as the project had: ${f}`); } continue; }
    const was = fromHead(ws, s, f);
    if (was === null) throw new Stop(`couldn't read the project's ${f} from the commit before`);
    if (fs.existsSync(at) && fs.readFileSync(at).equals(was)) continue;
    fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, was);
    say(`  kept the project's: ${f}`);
  }
}
// the module roles the app's user roles lost with the doubled ones, where the module still has a role of that name
async function giveBack(ws, s, now) {
  const has = new Set((now.roles[s.module] || []).map((r) => `${s.module}.${r.name}`));
  const back = C.losses(s.before, now).userRoles.map((u) => ({ role: u.role, lost: u.lost.filter((x) => has.has(x)) })).filter((u) => u.lost.length);
  if (!back.length) return;
  await proven(ws);
  const { rpc } = await connect(ws.project.mcpPort, { client: "mendix-agentic", timeoutMs: 60000 });
  const run = async (script) => { const r = await rpc("tools/call", { name: "lisp_run_script", arguments: { script } }); const t = resultText(r); if (r.isError || /error:/i.test(t.split("element-shapes")[0].slice(0, 400))) throw new Stop(`the connection refused: ${t.slice(0, 300)}`); return t; };
  const text = await run("(read (Security$ProjectSecurity nil :depth 2))");
  const ids = new Map([...text.matchAll(/\(UserRole \(id "([0-9a-f]+)"\) "((?:[^"\\]|\\.)*)"/g)].map((m) => [m[2], m[1]]));
  const missing = back.filter((u) => !ids.has(u.role));
  if (missing.length) throw new Stop(`couldn't find the user role(s) ${missing.map((u) => u.role).join(", ")} over the connection`);
  await run(`(update Security$ProjectSecurity nil ${back.flatMap((u) => u.lost.map((m) => `(insert (into (id "${ids.get(u.role)}") moduleRoles) "${m}")`)).join(" ")})`);
  await settle(ws);
  for (const u of back) say(`  gave the user role ${u.role} back: ${u.lost.join(", ")}`);
}

// each problem has a short name, so Josh can accept one he knows about: finish --accept "<name>,<name>"
async function check(opts = {}) {
  const ws = workspace(), s = openState(ws), accepted = split(opts.accept);
  await settle(ws);
  const model = await C.readModel(ws.dir, path.basename(ws.mpr)), now = C.snapshot(model);
  const errors = mxCheck(ws), fresh = C.newErrors(s.errors, errors), lost = C.losses(s.before, now), all = [];
  const problem = (name, text) => all.push({ name, text });
  if (C.fingerprint([s.before]) === C.fingerprint([now]) && !git(ws, "status", "--porcelain")) problem("nothing-updated", "the app is exactly as before the update: nothing was updated");
  const units = C.moduleUnits(model, s.module) || [];
  for (const { label } of C.strayed(units, s.mine)) {
    problem(label, `${label} was to stay as the project had it, but it is different now${s.both.includes(label) ? " (both sides changed it and Studio Pro may have merged them)" : ""}: compare it with the commit from before`);
  }
  for (const { label } of C.cameBack(units, s, s.take || [])) problem(label, `${label} is back, though the project had deleted it`);
  for (const r of (s.before.roles[s.module] || []).filter((x) => !(now.roles[s.module] || []).some((y) => y.name === x.name))) problem(`${s.module}.${r.name}`, `the module role ${s.module}.${r.name} is gone`);
  const doubled = C.doubledRoles(now.roles[s.module]);
  say(`\nCHECK    ${s.module} ${s.from} -> ${s.to}`);
  say(`errors: ${s.errors.length} before, ${errors.length} now, ${fresh.length} new`);
  const widget = fresh.filter((l) => /CE0463/.test(l));   // the same long sentence for every widget: only where
  if (widget.length) say(`  ${widget.length} x CE0463, a widget's definition changed: ${widget.map((l) => l.split('" at ').pop()).join(", ")}`);
  for (const l of fresh) if (!widget.includes(l)) say(`  ${l}`);
  if (fresh.length) problem("errors", `${fresh.length} new error(s)`);
  if (widget.length) say("  For CE0463: run widgets (it closes Studio Pro), open the app again, then check");
  if (doubled.length) problem("doubled-roles", `doubled module roles: ${doubled.join(", ")}`);
  for (const u of lost.userRoles) problem(u.role, `the user role ${u.role} lost ${u.lost.join(", ")}`);
  for (const a of s.access ? C.losses({ userRoles: {}, stored: {}, access: s.access }, now).access : []) if (!lost.access.some((x) => x.what === a.what)) lost.access.push(a);
  for (const a of lost.access) problem(a.what, `${a.what} is no longer open to ${a.lost.join(", ")}`);
  for (const d of lost.stored) problem(d.what, `STORED DATA: ${d.what}: ${d.how}. Its data would be lost: cancel, unless Josh knows the publisher removed it on purpose`);
  const to = await unpack(ws, s.newMpk, s.module);
  try {
    const wrong = C.changedFiles(to.dir, ws.dir, to.files).map((x) => x.file);
    for (const f of wrong.filter((x) => !s.ourFiles.includes(x))) problem(f, `the file ${f} isn't the new version's`);
    const taken = [...s.takeFiles, ...(s.take || [])];
    for (const f of s.ourFiles.filter((x) => to.files.includes(x))) {
      if (!taken.includes(f) && !wrong.includes(f)) problem(f, `the project's change in ${f} is gone (the new version's file is there); put it back`);
    }
  } finally { to.drop(); }
  if (s.take?.length) say(`the project's change to redo (the publisher's version was taken): ${s.take.join(", ")}`);
  for (const r of lost.rules) say(`LOOK     the access rules of ${r} are different now (the publisher's change, or a merge): compare them before finishing`);
  const problems = all.filter((p) => !accepted.includes(p.name));
  for (const p of all) say(`${problems.includes(p) ? "PROBLEM " : "ACCEPTED"} [${p.name}] ${p.text}`);
  if (!problems.length) say(`CLEAN    ${all.length ? "nothing but what was accepted" : "nothing new is broken, nobody lost a role or a page, no stored data was lost"}. Next: Josh tries the module, then finish --message "..."`);
  return problems.length ? 1 : 0;
}

async function widgets() {
  refuseHandsOff();
  const ws = workspace(); openState(ws); needMx(ws);
  if (studioProOpen(ws)) ui(ws, "close");
  for (let i = 0; i < 20 && studioProOpen(ws); i++) await new Promise((r) => setTimeout(r, 500));
  if (studioProOpen(ws)) throw new Stop("Studio Pro still has the app open");
  const r = runMx(ws.mx, ["update-widgets", path.resolve(ws.mpr)], { windowsHide: true, maxBuffer: 1e8 });   // a bare file name fails
  if (r.error || r.status !== 0) throw new Stop(`mx update-widgets failed: ${r.error || r.out.split("\n")[0]}`);
  say("widgets updated. Open the app again with the session's normal launch command, then run check.");
}

async function finish(opts) {
  refuseHandsOff();
  const ws = workspace(), s = openState(ws);
  if (typeof opts.message !== "string") throw new Stop('finish needs --message "<ticket key>: <what changed>"');
  if (!studioProOpen(ws)) throw new Stop("Studio Pro doesn't have the app open; the update is committed from there");
  // an earlier finish whose commit landed though a click after it failed: only the notes are left to do
  if (git(ws, "rev-parse", "HEAD") !== s.head) {
    if (ui(ws, "state").some((l) => /yes$/.test(l)) || git(ws, "rev-parse", "HEAD~1") !== s.head) throw new Stop("the app has a commit that isn't this update's; look at Studio Pro");
    return done(ws, s);
  }
  if (await check(opts)) throw new Stop("the check found problems (above): fix them, or cancel", 1);
  const before = checkBefore({ handler: "vc_commit", payload: { message: opts.message }, project: ws.project });
  if (!before.ok) throw new Stop(before.reason);
  try { ui(ws, "commit", { MessageFile: opts.message }); }
  catch (e) {
    if (git(ws, "rev-parse", "HEAD") === s.head) throw e;
    say(`the commit was made, though a step after it failed (${e.message}): look at Studio Pro`);
  }
  if (git(ws, "rev-parse", "HEAD") === s.head) throw new Stop("Studio Pro closed its window but there is no new commit: look at Studio Pro");
  return done(ws, s);
}
async function done(ws, s) {
  const head = git(ws, "rev-parse", "HEAD");
  const left = git(ws, "status", "--porcelain");
  const label = C.marketplaceModules(await C.readModel(ws.dir, path.basename(ws.mpr))).find((m) => m.name === s.module)?.label ?? null;
  const notes = readJson(notesFile(ws)) || {};
  notes[s.module] = { version: s.to, label };
  fs.writeFileSync(notesFile(ws), JSON.stringify(notes, null, 2) + "\n");
  fs.rmSync(stateFile(ws), { force: true });
  say(`\nDONE     ${s.module} is at ${s.to}, committed as ${head.slice(0, 8)} on this machine, not pushed.${left ? " Some files are still uncommitted: " + left.split("\n").length : ""}`);
  if (label !== s.to) say(`Studio Pro shows ${label ? `it as ${label} (the publisher's own label)` : "no Marketplace version for it now"}; .claude/marketplace-versions.json notes the real version. Commit that file with the workspace.`);
}

async function cancel() {
  refuseHandsOff();
  const ws = workspace(), s = openState(ws);
  if (!studioProOpen(ws)) throw new Stop("Studio Pro doesn't have the app open; open it, then cancel");
  if (git(ws, "rev-parse", "HEAD") !== s.head) throw new Stop("the app has a new commit since the update began, so cancelling wouldn't go back to before it. If that commit is the update, run finish again");
  const state = ui(ws, "state"), window = state.find((l) => l.startsWith("window open"));
  if (window) throw new Stop(`Studio Pro has a ${window}. Answer or close it (or wait for it), then cancel again`);
  if (state.some((l) => /yes$/.test(l))) ui(ws, "cancel");
  await settle(ws);
  const left = git(ws, "status", "--porcelain");
  if (left) throw new Stop(`the update is closed, but the checkout still differs from the commit before it:\n${left.split("\n").slice(0, 10).join("\n")}`);
  s.step = "planned"; saveState(ws, s);
  say(`PUT BACK the app matches ${s.head.slice(0, 8)}, the commit from before; ${s.module} is at ${s.from}.`);
}

const COMMANDS = { list, plan, update, widgets, check, finish, cancel, token: storeToken };
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const { opts, rest } = parseArgs(process.argv.slice(2), ["json"]);
  const f = COMMANDS[rest[0]];
  if (!f) { say("usage: marketplace.mjs list | plan <Module> | update <Module> | widgets | check | finish --message <text> | cancel | token <file>"); process.exit(2); }
  try { process.exitCode = (await (["plan", "update"].includes(rest[0]) ? f(rest[1], opts) : rest[0] === "token" ? f(rest[1]) : f(opts))) || 0; }
  catch (e) { if (!(e instanceof Stop)) throw e; say(`STOPPED  ${e.message}`); process.exitCode = e.code; }
}
