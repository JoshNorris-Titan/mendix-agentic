#!/usr/bin/env node
// Moves the workspace's app to a newer Studio Pro, on a branch of its own (SPB-192). See ../SKILL.md. Commands:
//
//   ready --to <version>   what the move would meet: a trial conversion of a throwaway copy, the modules that are
//                          behind there, Java, deprecations. Changes nothing in the checkout.
//   convert                Studio Pro closed, after ready and Josh's yes. Converts, updates the widgets and commits in a
//                          copy beside the app, and only then switches the app to that commit on its own branch and
//                          moves studioProVersion. Until the switch nothing in the app's folder is touched.
//   opened                 after the first opening in the new Studio Pro: commits the files it refreshed by itself
//   check                  the errors now against those from before
//   page [--notes <file>] [--out <file>]   the result page (notes: see core.mjs resultPage)
//   done                   the upgrade is finished here (merged, or left to its branch): nothing in the app changes, and
//                          studioProVersion is what the app in the checkout is
//   back                   gives the upgrade up, or clears up one that was cut off: the branch it came from, and
//                          studioProVersion to match; the upgrade's branch is kept. Studio Pro closed. Never throws
//                          away work: uncommitted changes stop it.
//
// Exit: 0 done, 1 something needs a decision or repair, 2 refused or failed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findWorkspace, readProject, parseArgs } from "../../studio-pro-authoring/scripts/lib/workspace.mjs";
import { installDir, readSavedBy } from "../../open-studio-pro/scripts/launch.mjs";
import { mxPath, runMx } from "../../../lib/mx-path.mjs";
import { settleMpr } from "../../../lib/mpr-settle.mjs";
import * as C from "./core.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MARKET = path.join(HERE, "..", "..", "marketplace-update", "scripts", "marketplace.mjs");
const LIMIT = { windowsHide: true, maxBuffer: 1e8, timeout: 15 * 60000, stdio: ["ignore", "pipe", "pipe"] };
class Stop extends Error { constructor(m, code = 2) { super(m); this.code = code; } }
const say = (s = "") => console.log(s);
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "")); } catch { return null; } };

function workspace() {
  const root = findWorkspace();
  if (!root) throw new Stop("No .claude/mendix-project.json found from here up.");
  const project = readProject(root);
  if (project.problems?.length && !project.checkoutDir) throw new Stop(project.problems[0]);
  if (!project.mprPath || !fs.existsSync(project.mprPath)) throw new Stop(`no .mpr at ${project.mprPath || project.checkoutDir}`);
  if (!project.studioProVersion) throw new Stop('no "studioProVersion" in .claude/mendix-project.json');
  return { root, project, dir: project.checkoutDir, mpr: project.mprPath, version: project.studioProVersion, settings: path.join(root, ".claude", "mendix-project.json") };
}
const mxOf = (version) => { const m = mxPath({ installed: path.join(installDir({ studioProVersion: version }), "modeler", "mx.exe") }); if (m.missing) throw new Stop(`mx can't run: ${m.missing}`); return m.mx; };
const git = (ws, ...a) => gitRaw(ws, ...a).trim();
function gitRaw(ws, ...a) {
  try { return execFileSync("git", ["-C", ws.dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1e8, windowsHide: true }); }
  catch (e) {
    const said = String(e.stderr || e.message).trim(), lock = said.match(/'([^']*index\.lock)'/)?.[1];
    throw new Stop(lock ? `git is busy here, or was cut off: when neither git nor Studio Pro is at work on the app, delete ${lock} and run this again` : `git ${a[0]}: ${said.split("\n").slice(0, 3).join(" ")}`);
  }
}
// with the server: never waits for a sign-in window. Null when it didn't work.
const remoteGit = (ws, ...a) => { try { return execFileSync("git", ["-C", ws.dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" } }).trim(); } catch { return null; } };
const tryGit = (ws, ...a) => { try { return git(ws, ...a); } catch { return null; } };
// every change, new files too, whatever status.showUntrackedFiles says
const dirty = (ws) => gitRaw(ws, "status", "--porcelain", "--untracked-files=all").split("\n").filter(Boolean);
const branchNow = (ws) => tryGit(ws, "symbolic-ref", "--short", "-q", "HEAD");
const has = (ws, ref, commit) => tryGit(ws, "merge-base", "--is-ancestor", commit, ref) !== null;
// The commit a server's branch is at: asked of the server, "" when it has no such branch, null when it doesn't answer. What
// the last fetch noted can be about a branch deleted since, or miss one that another machine pushed.
function onServer(ws, branch, remote) { const l = remoteGit(ws, "ls-remote", remote, `refs/heads/${branch}`); return l === null ? null : l.split(/\s/)[0]; }
const remotes = (ws) => (tryGit(ws, "remote") || "").split("\n").filter(Boolean);
// where a branch is already: here, on a server, or null
function whereBranch(ws, branch) {
  if (tryGit(ws, "rev-parse", "-q", "--verify", `refs/heads/${branch}`) !== null) return "on this machine";
  for (const r of remotes(ws)) {
    const at = onServer(ws, branch, r);
    if (at || (at === null && tryGit(ws, "rev-parse", "-q", "--verify", `refs/remotes/${r}/${branch}`) !== null)) return `on the server${at ? "" : ", as of the last fetch"}`;
  }
  return null;
}
const stateFile = (ws) => path.join(ws.root, ".claude", "state", "studio-upgrade.json");
// whole or not at all: a power cut in the middle of a write would leave an empty file
function writeWhole(file, text) {
  const tmp = `${file}.${process.pid}.tmp`, fd = fs.openSync(tmp, "w");
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  for (let i = 0; ; i++) {
    try { return fs.renameSync(tmp, file); }
    catch (e) { if (i === 9) { fs.rmSync(tmp, { force: true }); throw e; } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200); }
  }
}
const save = (ws, s) => { fs.mkdirSync(path.dirname(stateFile(ws)), { recursive: true }); writeWhole(stateFile(ws), JSON.stringify(s)); };
// The upgrade as it stands: null, or its step: ready, converting (cut off before the app was switched) or converted.
function load(ws) {
  if (!fs.existsSync(stateFile(ws))) return null;
  const s = readJson(stateFile(ws));
  if (!s?.step) throw new Stop(`${stateFile(ws)} can't be read, so this can't tell how far the upgrade was. Look at which branch the checkout is on, set "studioProVersion" in ${ws.settings} to that branch's Studio Pro, and delete the file; the app itself doesn't depend on it`);
  if (s.step === "converting") {
    // a process number from before the machine started says nothing
    let alive = false; if (s.pid && s.at > Date.now() - os.uptime() * 1000) { try { process.kill(s.pid, 0); alive = true; } catch (e) { alive = e.code === "EPERM"; } }
    if (alive) throw new Stop(`a conversion is still running here (process ${s.pid}); wait for it`);
    if (s.commit && has(ws, `refs/heads/${s.branch}`, s.commit)) s.step = "converted";   // cut off just after the switch
  }
  return s;
}
function converted(ws) {
  const s = load(ws);
  if (s?.step === "converting") throw new Stop("the conversion was cut off; back clears it up");
  if (s?.step !== "converted") throw new Stop("no upgrade is under way here");
  return s;
}
// saved by this version or a newer one: an upgraded app can have had a patch since
const reached = (v, to) => !!v && C.compareVersions(v, to) >= 0;
const same = (a, b) => !!a && !!b && (a === b || a.startsWith(`${b}.`));
// the Studio Pro that last saved this .mpr, or null when it can't be told
async function versionOf(s, mpr) {
  const v = (await readSavedBy(mpr)).savedBy; if (v) return v;
  try { return savedByOf(mxOf(s.to), mpr).match(/^\d+(\.\d+){2,3}$/)?.[0] ?? null; } catch { return null; }
}
// the same for a branch that isn't checked out. A merge can squash or rebase, so its commits can't tell whether it has the upgrade.
async function versionAt(ws, s, ref) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-upgrade-look-")), file = path.join(dir, path.basename(ws.mpr)), fd = fs.openSync(file, "w");
  try {
    let r; try { r = spawnSync("git", ["-C", ws.dir, "cat-file", "--filters", `${ref}:${path.relative(ws.dir, ws.mpr).replace(/\\/g, "/")}`], { stdio: ["ignore", fd, "ignore"], windowsHide: true }); } finally { fs.closeSync(fd); }
    return r.status === 0 ? await versionOf(s, file) : null;
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}
// Whether the branch it came from has the upgrade: here, on the server (a merge there that wasn't pulled yet), or neither.
// null for a place it couldn't be told.
async function mainHas(ws, s) {
  const up = tryGit(ws, "for-each-ref", "--format=%(upstream)", `refs/heads/${s.branch0}`), own = tryGit(ws, "config", `branch.${s.branch0}.remote`);
  if (own && own !== "." && remoteGit(ws, "fetch", "-q", own) === null) say(`KNOW     the server didn't answer, so whether ${s.branch0} has the upgrade there is as of the last fetch`);
  const at = async (ref) => { const v = await versionAt(ws, s, ref); return v ? reached(v, s.to) : tryGit(ws, "rev-parse", "-q", "--verify", ref) !== null && s.commit && has(ws, ref, s.commit) ? true : null; };
  return { here: await at(`refs/heads/${s.branch0}`), server: up ? await at(up) : null };
}
// studioProVersion follows the app that is in the checkout; read again right before it is written, so nobody's edit is lost
async function matchSetting(ws, s, known = null) {
  const is = known ?? await versionOf(s, ws.mpr), want = [s.from, s.to].find((v) => same(is, v));
  if (!want) { say(`KNOW     couldn't tell which Studio Pro the app in the checkout is from (${is ?? "unreadable"}), so "studioProVersion" stays ${ws.version}`); return ws.version; }
  if (want === ws.version) return want;
  const x = C.setVersion(fs.readFileSync(ws.settings, "utf8"), ws.version, want);
  if (x) writeWhole(ws.settings, x); else say(`BUT      "studioProVersion" couldn't be changed in ${ws.settings}: set it to ${want}`);
  return want;
}
// Files another program held open while git switched stay as the branch before had them (`was`), and git only warns. Puts them
// right, and only those: a file that is anything else is somebody's work. Returns the ones still held.
function mend(ws, was, ms = 8000) {
  const until = Date.now() + ms;
  for (;;) {
    const held = [];
    for (const l of gitRaw(ws, "status", "--porcelain", "-z", "--no-renames", "--untracked-files=all").split("\0").filter(Boolean)) {
      const f = l.slice(3), full = path.join(ws.dir, f), there = fs.existsSync(full), old = tryGit(ws, "rev-parse", "-q", "--verify", `${was}:${f}`);
      if (there ? !old : old) continue;
      const is = there ? tryGit(ws, "hash-object", "--", full) : null;
      if (there && is === null) { held.push(f); continue; }   // held so tightly that it can't even be read
      if (there && is !== old) continue;
      try { if (l.startsWith("??")) fs.rmSync(full); else git(ws, "restore", "--staged", "--worktree", "--", f); } catch { held.push(f); }
    }
    if (!held.length || Date.now() > until) return held;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
  }
}
const heldWords = (held, then) => `${held.length} file(s) are held open by another program and still as they were before the switch (${held.slice(0, 3).join(", ")}): close it, then run ${then}`;
// what an earlier switch had to leave: first thing every command does once the app was switched
function settleSwitch(ws, s, then) {
  if (s.leaving && !dirty(ws).length) { s.leaving = false; save(ws, s); }   // whatever changes from here on is work
  if (!s.was) return;
  const held = mend(ws, s.was); if (held.length) throw new Stop(heldWords(held, then));
  s.was = null; save(ws, s);
}
// Switches the checkout, and never over work: git refuses for changes it can see, and this for those it was told not to see.
// s.was is the commit switched from, until every file is over. Returns the files that aren't.
function switchTo(ws, s, branch, commit = null) {
  const target = commit ?? git(ws, "rev-parse", `refs/heads/${branch}`);
  const unseen = new Set(git(ws, "ls-files", "-v", "-z").split("\0").filter((x) => /^([a-z]|S) /.test(x)).map((x) => x.slice(2)));
  const hit = unseen.size ? git(ws, "diff", "--name-only", "--no-renames", "-z", "HEAD", target).split("\0").filter((x) => unseen.has(x)) : [];
  if (hit.length) throw new Stop(`git was told not to look at ${hit.join(", ")} (assume-unchanged or skip-worktree), and this would write over it: take that mark off first`);
  let why = null; s.was = git(ws, "rev-parse", "HEAD"); save(ws, s);
  try { git(ws, "switch", "-q", "--no-overwrite-ignore", ...(commit ? ["-c", branch, commit] : [branch])); } catch (e) { why = e; }
  // a hook that complains afterwards makes git say it failed, though it switched
  if (branchNow(ws) !== branch || git(ws, "rev-parse", "HEAD") !== target) { s.was = null; throw why ?? new Stop(`git didn't switch to ${branch}`); }
  const held = mend(ws, s.was); if (!held.length) s.was = null;
  save(ws, s); return held;
}
// what a switch that was cut off left half done, kept in git's stash: there can be work of the user's among it
function setAside(ws, s) {
  const n = dirty(ws).length; if (!n) return "";
  git(ws, "stash", "push", "-q", "-u", "-m", `cut-off upgrade to Studio Pro ${s.to}`);
  if (dirty(ws).length) throw new Stop("the half-switched files couldn't all be set aside; look with git status");
  return ` ${n} file(s) that a cut-off switch left half done are in git's stash ("cut-off upgrade to Studio Pro ${s.to}"): if you had changed anything since, it is in there.`;
}
function openHere(ws) {
  const pid = readJson(`${ws.mpr}.lock`)?.ProcessId;
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}
// open, or still opening it: the lock file comes only once the app is loaded, and a Studio Pro that failed to load it has none
function inUse(ws) {
  if (openHere(ws)) return true;
  if (process.platform !== "win32") return false;
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", "@(Get-CimInstance Win32_Process -Filter \"Name='studiopro.exe'\" -ErrorAction Stop | ForEach-Object { $_.CommandLine }) -join [char]10; 'ASKED'"], { encoding: "utf8", windowsHide: true, timeout: 60000 });
  if (!/ASKED\s*$/.test(r.stdout || "")) throw new Stop("couldn't tell whether a Studio Pro has the app open; look, then try again");
  return C.namesApp(r.stdout, ws.mpr);
}
function handsOff() { if (process.env.MENDIX_AUTONOMOUS_RUN) throw new Stop("a hands-off run doesn't move an app to another Studio Pro: Josh approves it"); }

function problemsOf(mx, mpr) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-problems-")), out = path.join(dir, "p.json");
  try {
    const r = runMx(mx, ["check", "-w", "-d", "-j", out, mpr], LIMIT);
    const p = C.readProblems(readJson(out));
    if (r.error || !p) throw new Stop(`the error check didn't finish: ${r.error || r.out.split("\n").slice(-2).join(" ")}`);
    return p;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const lastWord = (r) => (r.error || r.out).trim().split(/\r?\n/).pop().trim();
// the reason in mx's output: the lines before its stack trace, else its last line
const reason = (r) => { const l = (r.error || r.out).trim().split(/\r?\n/).map((x) => x.trim()).filter(Boolean), at = l.findIndex((x) => /^at \S+\(/.test(x) || /^at Mendix\./.test(x)); return at > 0 ? l.slice(Math.max(0, at - 2), at).join(" ") : l.at(-1) ?? "no reason given"; };
const javaOf = (mx, mpr) => runMx(mx, ["show-java-version", mpr], LIMIT).out.match(/^\s*(\d+)\s*$/m)?.[1] ?? null;
const savedByOf = (mx, mpr) => lastWord(runMx(mx, ["show-version", mpr], LIMIT));
// converts the app in `dir`, and refreshes its widgets where the new Studio Pro asks for that
function convertIn(mx, dir, mpr, to) {
  const r = runMx(mx, ["convert", "--in-place", dir], LIMIT);
  const now = savedByOf(mx, mpr);
  if (r.error || r.status !== 0 || now !== to) throw new Stop(`the conversion failed (${r.error || `exit ${r.status}`}; the app says ${now}): ${reason(r)}`);
  let p = problemsOf(mx, mpr), widgets = false;
  if (p.errors.some((e) => e.code === "CE0463")) {
    const w = runMx(mx, ["update-widgets", mpr], LIMIT);
    if (w.error || w.status !== 0) throw new Stop(`updating the widgets failed: ${reason(w)}`);
    widgets = true; p = problemsOf(mx, mpr);
  }
  return { problems: p, widgets };
}
function jdkFor(java) {
  const roots = ["C:/Program Files/Eclipse Adoptium", "C:/Program Files/Java", "C:/Program Files/Microsoft"];
  return roots.some((r) => { try { return fs.readdirSync(r).some((d) => new RegExp(`^jdk-?${java}(\\D|$)`, "i").test(d)); } catch { return false; } });
}
function modulesFor(ws, to) {
  const r = spawnSync(process.execPath, [MARKET, "list", "--json", "--for", to], { cwd: ws.root, encoding: "utf8", timeout: 180000, windowsHide: true, env: { ...process.env, CLAUDE_PROJECT_DIR: ws.root } });
  try { return { modules: JSON.parse(r.stdout), why: null }; }
  catch { return { modules: null, why: (r.stdout || r.stderr || "no answer").trim().split("\n")[0].replace(/^STOPPED\s+/, "") }; }
}
const lines = (groups, mend = true) => groups.forEach((g) => { say(`  ${String(g.count).padStart(3)} x ${g.code} ${g.message}`); say(`        in ${g.module}: ${g.documents.slice(0, 6).join("; ")}${g.documents.length > 6 ? `; and ${g.documents.length - 6} more` : ""}`); if (mend) say(`        ${g.mend}`); });

async function ready(opts) {
  const ws = workspace(), to = typeof opts.to === "string" ? opts.to : null, from = ws.version;
  const s0 = load(ws);
  if (s0?.step === "converting") throw new Stop("a conversion was cut off here; back clears it up");
  if (s0 && s0.step !== "ready") throw new Stop(`an upgrade to ${s0.to} is already under way here: done if it is finished, back to give it up`);
  const own = tryGit(ws, "rev-parse", "--show-toplevel");
  const isGit = !!own && fs.realpathSync.native(own).toLowerCase() === fs.realpathSync.native(ws.dir).toLowerCase();
  const reached = isGit && remoteGit(ws, "fetch", "-q") !== null;
  const behind = reached ? tryGit(ws, "rev-list", "--count", "HEAD..@{u}") : null;
  const saved = await readSavedBy(ws.mpr);
  const f = {
    from, to, mpr: path.resolve(ws.mpr), git: isGit, installed: !!to && fs.existsSync(path.join(installDir({ studioProVersion: to }), "modeler", "studiopro.exe")),
    savedBy: saved.savedBy, savedByWhy: saved.cause, dirty: isGit ? dirty(ws).length : 0, branchExists: isGit && to ? whereBranch(ws, C.branchFor(to)) : null,
    sameFolder: path.resolve(ws.root).toLowerCase() === path.resolve(ws.dir).toLowerCase(), ownMx: !!String(process.env.MENDIX_MX ?? "").trim(),
    behind: behind === null ? null : Number(behind),
  };
  const first = C.judge(f);
  if (first.stop.length) { first.stop.forEach((x) => say(`NOT YET  ${x}`)); return 1; }
  const oldMx = mxOf(from), newMx = mxOf(to), head = git(ws, "rev-parse", "HEAD");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mx-upgrade-trial-"));
  try {
    git(ws, "checkout-index", "-a", `--prefix=${tmp.replace(/\\/g, "/")}/`);
    const copy = path.join(tmp, path.relative(ws.dir, ws.mpr));
    // the copy against itself, so a save in the app meanwhile isn't counted; a failure is a line in the report, never its end
    let was = null; const count = (fn) => { try { fn(); } catch (e) { f.rewritesWhy = String(e.message).split("\n")[0]; } };
    count(() => { was = C.modelFiles(copy); });
    const before = problemsOf(oldMx, copy);
    f.javaBefore = javaOf(oldMx, copy);
    const t = convertIn(newMx, path.dirname(copy), copy, to);
    count(() => { if (was) Object.assign(f, C.rewritten(was, C.modelFiles(copy))); else if (!f.rewritesWhy) f.singleFile = true; });
    f.unmerged = C.openBranches((...a) => tryGit(ws, ...a), head);
    f.java = javaOf(newMx, copy); f.jdk = !!f.java && jdkFor(f.java);
    const { modules, why } = modulesFor(ws, to);
    const fresh = C.added(before.errors, t.problems.errors), dep = C.added(before.deprecations, t.problems.deprecations);
    save(ws, { step: "ready", from, to, head, before, modules });
    say(`READY    ${ws.project.name || ws.root}: Studio Pro ${from} -> ${to}, tried on a throwaway copy; the app itself is untouched`);
    say(`errors: ${before.errors.length} before, ${t.problems.errors.length} after, ${fresh.length} new${t.widgets ? " (after updating the widgets)" : ""}`);
    lines(C.group(fresh, modules));
    say(`newly deprecated (still works): ${dep.length}`); lines(C.group(dep), false);
    say(`Java: ${f.javaBefore ?? "?"} -> ${f.java ?? "?"}`);
    if (!modules) say(`Marketplace modules: couldn't tell which are behind (${why})`);
    else {
      const b = modules.filter((m) => m.state === "behind"), u = modules.filter((m) => m.state === "unknown");
      say(`Marketplace modules behind on ${to}: ${b.length} of ${modules.length}${b.length ? `: ${b.map((m) => `${m.name} ${m.installed} -> ${m.target}`).join(", ")}` : ""}`);
      if (u.length) say(`couldn't be looked up, so perhaps behind too: ${u.length}: ${u.map((m) => `${m.name} (${m.why || "no reason given"})`).join(", ")}`);
    }
    C.judge(f).know.forEach((x) => say(`KNOW     ${x}`));
    return 0;
  } finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); }
}

// The model's own half-written journals: a conversion stopped while saving leaves them in mprcontents, git ignores them, and
// the next program to open the app would play them into the model that was put back.
const journals = (ws) => {
  const dir = path.dirname(ws.mpr), inside = path.join(dir, "mprcontents"), base = path.basename(ws.mpr).toLowerCase();
  const names = (d, ok) => { try { return fs.readdirSync(d).filter(ok).map((n) => path.join(d, n)); } catch { return []; } };
  return [...names(inside, (n) => /^mprjournal/i.test(n)), ...names(dir, (n) => [`${base}-journal`, `${base}-wal`, `${base}-shm`].includes(n.toLowerCase()))];
};

// the copy a conversion runs in: a worktree of its own, in a folder this made
function dropCopy(ws, s) {
  if (!s.tmp || !path.basename(s.tmp).startsWith("mx-upgrade-convert-")) return;
  const copy = path.join(s.tmp, "app"), forget = () => tryGit(ws, "worktree", "remove", "--force", "--force", copy);
  forget();
  try { fs.rmSync(s.tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch { say(`KNOW     the copy the conversion ran in couldn't be deleted: ${s.tmp}`); }
  forget();   // git keeps a note of it when the folder went first
}
// why the checkout can't be switched to the conversion, or null; asked before it starts and again when it is ready
function unfit(ws, s) {
  if (inUse(ws)) return "a Studio Pro has the app open, or is opening it; close it first";
  if (journals(ws).length) return `the app has a half-written save beside it (${path.basename(journals(ws)[0])}): open and close it in Studio Pro ${s.from} first`;
  if (dirty(ws).length) return "the checkout has uncommitted changes; commit them first";
  const there = whereBranch(ws, C.branchFor(s.to)); if (there) return `the branch ${C.branchFor(s.to)} is already there (${there}); look at it first`;
  if (git(ws, "rev-parse", "HEAD") !== s.head) return "the app has a new commit since ready; run ready again";
  if (!branchNow(ws)) return "the checkout isn't on a branch";
  if (s.branch0 && branchNow(ws) !== s.branch0) return `the checkout was switched from ${s.branch0} to ${branchNow(ws)}`;
  return null;
}
// Studio Pro can't open an app on a branch the server doesn't have ("Unable to find 'system' property", 11.17.0): the
// branch's name goes up at the newest commit the server already has, so nothing goes up that wasn't there.
function putName(ws, s) {
  const own = tryGit(ws, "config", `branch.${s.branch0}.remote`), remote = own && own !== "." ? own : "origin", ref = `refs/heads/${s.branch}`;
  // the newest commit of this line the server has; an upstream that is a branch on this machine doesn't count
  // now: asked of the server, since the last fetch can note a branch that was deleted there since
  const heads = remoteGit(ws, "ls-remote", "--heads", remote), had = (heads ?? "").split("\n").filter(Boolean).map((x) => `^${x.split(/\s/)[0]}`);
  const own1 = had.length ? spawnSync("git", ["-C", ws.dir, "rev-list", "--ignore-missing", "--boundary", "--stdin"], { input: [s.head, ...had].join("\n") + "\n", encoding: "utf8", windowsHide: true, maxBuffer: 1e8 }) : null;
  const list = own1?.status === 0 ? own1.stdout.split("\n").filter(Boolean) : null;
  const base = !list ? null : list.some((x) => !x.startsWith("-")) ? list.find((x) => x.startsWith("-"))?.slice(1) : s.head;
  let at = onServer(ws, s.branch, remote);
  if (at && !has(ws, "HEAD", at)) return `BUT      the server has a branch ${s.branch} already, with a commit that isn't in this one (${at.slice(0, 8)}): somebody else has upgraded this app too. Settle whose goes on before anything else.`;
  if (at === "" && base && remoteGit(ws, "push", "-q", remote, `${base}:${ref}`) !== null) at = base;
  s.named = !!at;
  // by hand, not with --set-upstream-to: that needs a fetch rule covering the branch
  tryGit(ws, "config", `branch.${s.branch}.remote`, remote); tryGit(ws, "config", `branch.${s.branch}.merge`, ref);
  if (s.named) { remoteGit(ws, "fetch", "-q", remote, `+${ref}:refs/remotes/${remote}/${s.branch}`); return `The server has the branch's name, at a commit it already had: Studio Pro can't open the app on a branch it doesn't have.`; }
  return `BUT      the branch isn't on the server, and Studio Pro won't open the app until it is: git push ${remote} ${(base ?? s.head).slice(0, 8)}:${ref}${base ? "" : ` (this also sends any commits of ${s.branch0} the server doesn't have)`}`;
}
// asked again as long as it hasn't worked: convert can be cut off before it, or the server was away
function nameAgain(ws, s) { if (s.named || branchNow(ws) !== s.branch) return; const said = putName(ws, s); save(ws, s); say(said); }

async function convert() {
  handsOff();
  const ws = workspace(), s = load(ws);
  if (s?.step === "converting") throw new Stop("a conversion was cut off here; back clears it up");
  if (s?.step !== "ready") throw new Stop(s ? `an upgrade to ${s.to} is already under way here` : "run ready first");
  if (ws.version !== s.from) throw new Stop(`the settings say ${ws.version} now, not ${s.from}; run ready again`);
  s.branch0 = null;
  const no = unfit(ws, s); if (no) throw new Stop(no);
  if (!C.setVersion(fs.readFileSync(ws.settings, "utf8"), s.from, s.to)) throw new Stop(`couldn't find "studioProVersion": "${s.from}" in ${ws.settings}`);
  const mx = mxOf(s.to);
  Object.assign(s, { step: "converting", branch0: branchNow(ws), branch: C.branchFor(s.to), commit: null, named: false, switching: false, pid: process.pid, at: Date.now(), tmp: fs.mkdtempSync(path.join(os.tmpdir(), "mx-upgrade-convert-")) });
  save(ws, s);
  const copy = { dir: path.join(s.tmp, "app") }; copy.mpr = path.join(copy.dir, path.relative(ws.dir, ws.mpr));
  let c, held;
  try {
    try { git(ws, "worktree", "add", "-q", "--detach", copy.dir, s.head); } catch (e) { if (tryGit(copy, "rev-parse", "HEAD") !== s.head || dirty(copy).length) throw e; }
    c = convertIn(mx, path.dirname(copy.mpr), copy.mpr, s.to);
    if (journals(copy).length) throw new Stop(`the conversion left a half-written save (${path.basename(journals(copy)[0])})`);
    git(copy, "add", "-A"); git(copy, "commit", "-q", "-m", `Convert to Studio Pro ${s.to}`);
    s.commit = git(copy, "rev-parse", "HEAD");
    dropCopy(ws, s);
    const why = unfit(ws, s); if (why) throw new Stop(`converted, but the app changed in the meantime: ${why}`);
    s.switching = true; save(ws, s);
    held = switchTo(ws, s, s.branch, s.commit);
  } catch (e) {
    dropCopy(ws, s);
    if (s.commit && has(ws, `refs/heads/${s.branch}`, s.commit)) { s.step = "converted"; save(ws, s); throw new Stop(`${e.message}\nThe converted app is on ${s.branch}; back gives the upgrade up`); }
    if (s.switching && dirty(ws).length) throw new Stop(`${e.message}\nThe switch stopped half way: run back, which sets what it left aside`);
    s.step = "ready"; s.commit = null; save(ws, s);
    throw new Stop(`${e.message}\nUNTOUCHED the conversion ran in a copy, which is gone: the app, its branches and its settings are as they were.`);
  }
  s.step = "converted"; s.switching = false; save(ws, s);
  await matchSetting(ws, s, s.to);
  const name = putName(ws, s); save(ws, s);
  const fresh = C.added(s.before.errors, c.problems.errors);
  say(`CONVERTED to ${s.to} on the branch ${s.branch}, committed as ${s.commit.slice(0, 8)} on this machine, not pushed. ${s.branch0} is unchanged.`);
  say(name);
  if (held.length) say(`BUT      ${heldWords(held, "check, before the app is opened")}`);
  say(`errors: ${s.before.errors.length} before, ${c.problems.errors.length} now, ${fresh.length} new`);
  lines(C.group(fresh, s.modules));
  say("Next: open the app in the new Studio Pro, then run opened.");
  return fresh.length || held.length ? 1 : 0;
}

// Not part of the upgrade: an app is as good without it, so it is Josh's to say (SPB-310)
const offerGenerated = () => say("OFFER    the first run on a new version can write the app's generated Java and JavaScript action files anew. If Josh wants them brought up to date in a commit of their own: generated-files.mjs look before that run, commit after it (the skill's part 5)");
async function opened() {
  handsOff();
  const ws = workspace(), s = converted(ws);
  settleSwitch(ws, s, "opened again"); nameAgain(ws, s);
  if (!openHere(ws)) throw new Stop(`Studio Pro ${s.to} doesn't have the app open`);
  if (git(ws, "rev-parse", "HEAD") !== s.commit) throw new Stop("there is already a commit after the conversion; commit the rest the usual way");
  if (branchNow(ws) !== s.branch) throw new Stop(`the checkout isn't on ${s.branch}`);
  // it writes them some seconds after the app is there, so none yet is waited for, and then until no more come
  for (let i = 0, seen = "", still = 0; i < 30 && still < 4; i++) { const now = dirty(ws).join("\n"); still = now && now === seen ? still + 1 : 0; seen = now; await new Promise((ok) => setTimeout(ok, 2000)); }
  await settleMpr(ws.mpr, { stillMs: 4000, maxMs: 60000 });
  await matchSetting(ws, s);
  const files = dirty(ws);
  if (!files.length) { say("OPENED   nothing was refreshed within a minute. If git status shows a change later that nobody made, run opened again"); offerGenerated(); return 0; }
  git(ws, "add", "-A"); git(ws, "commit", "-q", "-m", `Files Studio Pro ${s.to} refreshed on opening`);
  s.commit = git(ws, "rev-parse", "HEAD"); save(ws, s);
  say(`OPENED   committed ${files.length} file(s) Studio Pro refreshed by itself:`); files.slice(0, 15).forEach((x) => say(`  ${x}`));
  offerGenerated(); return 0;
}

// the error check is about the upgraded app, so the checkout has to have it
async function upgraded(ws) {
  const s = converted(ws); settleSwitch(ws, s, "this again");
  const is = await versionOf(s, ws.mpr);
  if (is && !reached(is, s.to)) throw new Stop(`the checkout is on ${branchNow(ws) || "no branch"}, where the app is from Studio Pro ${is}; switch to ${s.branch} first`);
  await matchSetting(ws, s); nameAgain(ws, s);
  return s;
}
async function check() {
  const ws = workspace(), s = await upgraded(ws), now = problemsOf(mxOf(s.to), ws.mpr), fresh = C.added(s.before.errors, now.errors);
  say(`errors: ${s.before.errors.length} before the upgrade, ${now.errors.length} now, ${fresh.length} new`); lines(C.group(fresh, s.modules));
  return fresh.length ? 1 : 0;
}

async function page(opts) {
  const ws = workspace(), s = await upgraded(ws), now = problemsOf(mxOf(s.to), ws.mpr), main = await mainHas(ws, s);
  const notes = typeof opts.notes === "string" ? readJson(opts.notes) : {};
  if (!notes) throw new Stop(`${opts.notes} isn't a readable JSON file`);
  const out = path.resolve(typeof opts.out === "string" ? opts.out : path.join(ws.root, ".claude", "state", `studio-pro-${s.to}.html`));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, C.resultPage({ name: ws.project.name || "The app", from: s.from, to: s.to, branch: s.branch, main: s.branch0, merged: main.here || main.server ? true : main.here === null ? null : false, before: s.before, now, fresh: C.added(s.before.errors, now.errors), freshDeprecations: C.added(s.before.deprecations, now.deprecations), notes, modules: s.modules ?? [], date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) }));
  say(`PAGE     ${out}`);
  return 0;
}

async function done() {
  const ws = workspace(), s = converted(ws); settleSwitch(ws, s, "done again");
  const main = await mainHas(ws, s), now = await matchSetting(ws, s);
  fs.rmSync(stateFile(ws), { force: true });
  say(`DONE     the upgrade to ${s.to} is closed here; nothing in the app changed. The checkout is on ${branchNow(ws) || "no branch"}, and the settings say Studio Pro ${now}. ${main.here ? `${s.branch0} has the upgrade.` : main.server ? `${s.branch0} on the server has the upgrade; the one on this machine doesn't yet: pull it, then set "studioProVersion" to ${s.to}.` : main.here === null ? `Couldn't tell whether ${s.branch0} has it.` : `${s.branch0} doesn't have it yet${whereBranch(ws, s.branch) ? `: it is on ${s.branch}` : `, and the branch ${s.branch} is gone`}.`}`);
  return 0;
}

async function back() {
  handsOff();
  const ws = workspace(), s = load(ws);
  if (!s || s.step === "ready") throw new Stop("no upgrade is under way here");
  if (inUse(ws)) throw new Stop("a Studio Pro has the app open, or is opening it; close it first");
  const over = (what) => { fs.rmSync(stateFile(ws), { force: true }); say(`BACK     ${what}`); return 0; };
  if (s.step === "converting") {
    dropCopy(ws, s);
    const aside = s.switching ? setAside(ws, s) : "", now = await matchSetting(ws, s);
    return over(`the conversion was cut off before the app was switched to it, and its copy is gone. The checkout is on ${branchNow(ws) || "no branch"}, and the settings say Studio Pro ${now}.${aside}`);
  }
  if (tryGit(ws, "rev-parse", "-q", "--verify", `refs/heads/${s.branch0}`) === null) throw new Stop(`the branch it came from, ${s.branch0}, is gone. Switch to the branch you want, if you aren't on it, and run done`);
  settleSwitch(ws, s, "back again");
  const main = await mainHas(ws, s), on = branchNow(ws);
  if (main.here || main.server) throw new Stop(`${s.branch0}${main.here ? "" : " on the server"} has the upgrade in it already, so there is no going back this way. If it is finished, run done`);
  let aside = "";
  if (on === s.branch) {
    if (s.leaving) { aside = setAside(ws, s); if (aside) say(`KNOW    ${aside}`); s.leaving = false; save(ws, s); }   // said at once: what comes next can still stop
    const left = dirty(ws); if (left.length) throw new Stop(`there are uncommitted changes (${left.slice(0, 3).map((x) => x.slice(3)).join(", ")}${left.length > 3 ? ", ..." : ""}); commit them first, or they would be lost`);
    if (journals(ws).length) throw new Stop(`Studio Pro stopped while saving, and left ${path.basename(journals(ws)[0])}: open and close the app in Studio Pro ${s.to} first`);
    s.leaving = true; save(ws, s);
    let held;
    try { held = switchTo(ws, s, s.branch0); } catch (e) { if (branchNow(ws) === s.branch && !dirty(ws).length) s.leaving = false; save(ws, s); throw e; }
    if (held.length) { await matchSetting(ws, s, main.here === false ? s.from : null); throw new Stop(`the app is on ${s.branch0} again, but ${heldWords(held, "back again")}`); }
  } else if (reached(await versionOf(s, ws.mpr), s.to)) throw new Stop(`the checkout is on ${on || "no branch"}, which has the upgrade in it; switch to ${s.branch} or ${s.branch0} first`);
  const now = await matchSetting(ws, s), head = git(ws, "rev-parse", "HEAD");
  const here = tryGit(ws, "rev-parse", "-q", "--verify", `refs/heads/${s.branch}`) !== null, there = remotes(ws).some((x) => onServer(ws, s.branch, x)), left = dirty(ws).length;
  over(`the app is on ${branchNow(ws) || "no branch"} at ${head.slice(0, 8)}${head === s.head ? ", the commit from before" : ""}, on Studio Pro ${now}. The branch ${s.branch} is ${here ? `kept${there ? ", here and by name on the server" : " on this machine"}` : there ? "on the server only" : "gone"}.${left ? ` ${left} uncommitted change(s) in the checkout are left as they are.` : ""}`);
  say("If the app was run on the new version, its local database was moved up with it: the old version may refuse it, and then needs a fresh one or a backup.");
  return 0;
}

const COMMANDS = { ready, convert, opened, check, page, done, back };
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const { opts, rest } = parseArgs(process.argv.slice(2));
  const f = COMMANDS[rest[0]];
  if (!f) { say("usage: upgrade.mjs ready --to <version> | convert | opened | check | page [--notes <file>] [--out <file>] | done | back"); process.exit(2); }
  try { process.exitCode = await f(opts); }
  catch (e) { say(`STOPPED  ${e instanceof Stop ? e.message : e.stack}`); process.exitCode = e.code === 1 ? 1 : 2; }
}
