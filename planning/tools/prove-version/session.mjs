// SPB-256: the test app a prove-version run works on: opened, closed, and put back exactly as it was found.
// Only ~/Mendix/throwaway-<version>, made by make-version-app.mjs, with its own bare remote beside it: anything else is
// refused before it is opened. The suite's scripts are run against it from a workspace made for the run (a folder with a
// .claude/mendix-project.json, as a project has), so what is tested is the code a project runs, not a copy of it.
import { spawn, execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { connect, resultText } from "../../../plugins/mendix-agentic/lib/mcp-rpc.mjs";
import { tokenFileFor } from "../../../plugins/mendix-agentic/lib/model-token.mjs";
import { fact } from "../../../plugins/mendix-agentic/lib/studio-pro-versions.mjs";
import { connect as reader, readDocument } from "../../../plugins/mendix-agentic/skills/studio-pro-authoring/scripts/lib/mcp.mjs";
import { Refused } from "./core.mjs";
import { homeDir, loadApps } from "../apps.mjs";
import { copyClient } from "../copy-client.mjs";

export const TOOLS = path.join(import.meta.dirname, "..");
export const SUITE = path.resolve(TOOLS, "../../plugins/mendix-agentic");
export const AUTO = path.join(SUITE, "skills/autonomous/scripts"), AUTHOR = path.join(SUITE, "skills/studio-pro-authoring/scripts");
// the copies of the suite a run makes in its own folder (vcSuite, besideSuite); taken away when it ends, and at the next run's start
export const COPIES = ["suite", "suite-beside", "suite-direct"];
export const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const same = (a, b) => samePath(a, b);
export const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// where a path really is, junctions and short names followed; one that isn't there, as given
export const realPath = (p) => { try { return fs.realpathSync.native(path.resolve(p)); } catch { return path.resolve(p); } };

// Why this app may not be tested, or null. home and the git answers are passed in by the test.
export function refusal(version, entry, { home = homeDir(), remote, push, exists = fs.existsSync, real = realPath } = {}) {
  if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) return `'${version}' isn't a Studio Pro version such as 11.12.6`;
  if (!entry) return `there is no test app for ${version}: node planning/tools/make-version-app.mjs ${version}`;
  if (entry.workspace) return `apps.json says throwaway-${version} is a project's checkout (it names a workspace); only a test app is proven on`;
  const dir = path.join(home, "Mendix", `throwaway-${version}`);
  if (!same(path.dirname(entry.mpr), dir)) return `throwaway-${version} points at ${path.dirname(entry.mpr)}, not ${dir}; only the version's own test app is proven on`;
  if (!exists(entry.mpr)) return `${entry.mpr} isn't there: node planning/tools/make-version-app.mjs ${version}`;
  // by where it really is too: a junction under that name would lead to a project's own files
  for (const p of [dir, entry.mpr, `${dir}-remote.git`]) { const at = path.join(real(home), "Mendix", path.relative(path.join(home, "Mendix"), p)); if (!same(real(p), at)) return `${p} is a link to ${real(p)}, not the version's own test app`; }
  if (entry.version !== version || !path.normalize(entry.studioPro ?? "").includes(`${path.sep}${version}${path.sep}`)) return `apps.json opens throwaway-${version} in Studio Pro ${entry.version ?? "(no version)"} (${entry.studioPro ?? "no studioPro"}), so its results wouldn't be ${version}'s`;
  // where it sends can be set apart from where it fetches
  for (const r of [remote ?? gitOut(dir, ["remote", "get-url", "--all", "origin"]), push ?? remote ?? gitOut(dir, ["remote", "get-url", "--push", "--all", "origin"])])
    if (!same(r, `${dir}-remote.git`)) return `${dir} pushes to ${r || "nothing"}, not to its own ${dir}-remote.git; nothing here may reach a team server`;
  return null;
}
const gitOut = (dir, args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", windowsHide: true, timeout: 120000, stdio: ["ignore", "pipe", "pipe"] }).trim();

// The Studio Pro a lock file names, or null: a process with that number that is no Studio Pro, or started after the lock was
// written, only has the number (they are used again, and all of them after a restart). look: name and start of a process, for the test
export const lookAt = (pid) => { const r = spawnSync("powershell", ["-NoProfile", "-Command", `$p = Get-CimInstance Win32_Process -Filter "ProcessId=${pid}"; if ($p) { "$($p.Name) $(([DateTimeOffset]$p.CreationDate).ToUnixTimeMilliseconds())" }`], { encoding: "utf8", windowsHide: true, timeout: 60000 }); if (r.status !== 0) throw new Error(`process ${pid} couldn't be looked at: ${(r.stderr || r.error?.message || "").slice(0, 200)}`); const [name, at] = r.stdout.trim().split(" "); return name ? { name, at: Number(at) } : null; };
const held = new Map();   // asked often, and the answer stays true for as long as the process does
export const processes = { look: lookAt };   // what Session asks, replaced by the test
export function heldBy(lock, look = processes.look) {
  let pid, wrote; try { pid = JSON.parse(fs.readFileSync(lock, "utf8")).ProcessId; wrote = fs.statSync(lock).mtimeMs; } catch { return null; }
  if (!Number.isInteger(pid) || pid <= 0) return null; try { process.kill(pid, 0); } catch (e) { if (e.code !== "EPERM") return null; }
  const k = `${lock} ${pid} ${wrote}`; if (held.get(k) > Date.now() - 60000) return pid;
  const p = look(pid); if (!p || !/^studiopro\.exe$/i.test(p.name) || p.at > wrote + 2000) return null; held.set(k, Date.now()); return pid;
}

// ---- what a git that was ended half way leaves ----
// The lock files git makes, in a repository's own folder: while one is there git refuses that repository.
const LOCKS = ["index.lock", "HEAD.lock", "config.lock", "packed-refs.lock", "shallow.lock", "objects/maintenance.lock"];
export function gitLocks(gitDir) {
  const refs = (d) => (fs.existsSync(path.join(gitDir, d)) ? fs.readdirSync(path.join(gitDir, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? refs(`${d}/${e.name}`) : e.isFile() && e.name.endsWith(".lock") ? [`${d}/${e.name}`] : [])) : []);
  return [...LOCKS.filter((f) => fs.existsSync(path.join(gitDir, f))), ...refs("refs")];
}
const gits = () => { const r = spawnSync("powershell", ["-NoProfile", "-Command", `ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -Filter "Name like 'git%.exe'" | Where-Object { $_.CreationDate } | ForEach-Object { @{ pid = $_.ProcessId; name = $_.Name; cmd = "$($_.CommandLine)"; at = ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } })`], { encoding: "utf8", windowsHide: true, timeout: 60000 }); if (r.status !== 0) throw new Error(`git's processes couldn't be listed: ${(r.stderr || r.error?.message || "").slice(0, 200)}`); return JSON.parse(r.stdout); };
// The git processes that can hold this lock: there when it was last written, and not on a command line for another folder.
// (Its creation date alone won't do: Windows gives a file made again under its old name the old date.)
export const holders = (list, dir, wrote) => list.filter((p) => /^git(-remote-\w+)?\.exe$/i.test(p.name) && p.at <= wrote + 2000 && !/\bfsmonitor--daemon\b/.test(p.cmd) && !((at) => at && path.isAbsolute(at) && !samePath(realPath(at), realPath(dir)))(((m) => m && (m[1] ?? m[2]))(p.cmd.match(/\s-C\s+(?:"([^"]+)"|(\S+))/))));
// Moves those of the version's own test app and its own bare remote aside, once nothing can hold them; says which. Any other
// folder is refused by where it really is, as refusal() does.
export async function clearGitLocks(app, to, { home = homeDir(), list = gits, seconds = 60 } = {}) {
  if (!/^throwaway-\d+\.\d+\.\d+$/.test(app)) throw new Error(`git's lock files are only moved in a version's own test app, not ${app}`);
  const moved = [];
  for (const [dir, git] of [[app, path.join(app, ".git")], [`${app}-remote.git`, `${app}-remote.git`]].map((x) => x.map((p) => path.join(home, "Mendix", p)))) {
    const at = (p) => path.join(realPath(home), "Mendix", path.relative(path.join(home, "Mendix"), p)); if (!same(realPath(git), at(git))) throw new Error(`${git} is really ${realPath(git)}, not the version's own test app, so nothing in it is touched`);
    for (const f of gitLocks(git)) {
      const from = path.join(git, f);
      for (let i = 0, left; ; i++) {
        let wrote; try { const x = fs.statSync(from); wrote = Math.max(x.ctimeMs, x.mtimeMs, x.birthtimeMs); } catch { break; }   // gone by itself: git was still going
        left = holders(list(), dir, wrote);
        if (!left.length) { const put = path.join(to, `${path.basename(dir)}-${f.replaceAll("/", "-")}-${Date.now()}`); fs.mkdirSync(to, { recursive: true }); try { fs.renameSync(from, put); moved.push(from); } catch (e) { if (e.code !== "ENOENT") throw e; } break; }
        if (i >= seconds) throw new Error(`${from} may be in use by ${left.map((p) => `${p.name} ${p.pid}`).join(", ")}, so it was left; once that has ended, run again with --restore`); await wait(1);
      }
    }
  }
  return moved;
}

const LAUNCH_WAIT = 3600;
// close-app.ps1's words for a Studio Pro of this app that hasn't got as far as having the app, or a window, yet
const STARTING = /doesn't hold its lock|has no main window to ask/i;
const nap = (s) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, s * 1000);

export class Session {
  constructor(version, { log = console.log, broken = null } = {}) {
    this.version = version; this.broken = broken; this.app = `throwaway-${version}`; this.log = log; this.faked = 0;
    const cfg = loadApps(); this.entry = cfg.apps[this.app];
    const no = refusal(version, this.entry); if (no) throw new Error(`REFUSED: ${no}`);
    this.dir = path.dirname(this.entry.mpr); this.remote = `${this.dir}-remote.git`; this.mpr = path.resolve(this.entry.mpr); this.port = this.entry.port;
    this.mx = `C:/Program Files/Mendix/${version}/modeler/mx.exe`;
    // not in %TEMP%: after a killed run this holds the only word on how the app was found
    this.ws = path.join(process.env.LOCALAPPDATA, "prove-version", version); this.warnings = [];
    fs.mkdirSync(path.join(this.ws, ".claude", "state"), { recursive: true });
    fs.writeFileSync(path.join(this.ws, ".claude", "mendix-project.json"), JSON.stringify({ name: this.app, checkout: this.dir, mpr: "Throwaway.mpr", mcpPort: this.port, studioProVersion: version,
      localAppUrl: "http://localhost:8080", allowRunApp: true, autonomous: { app: this.app, modelPort: this.entry.modelPort, reviewPort: this.entry.modelPort + 100 } }, null, 1));
    this.env = { ...process.env, CLAUDE_PROJECT_DIR: this.ws, MENDIX_WORKSPACE: this.ws };
  }
  git(...a) { return gitOut(this.dir, a); }
  refs(dir = this.dir) { return Object.fromEntries(gitOut(dir, ["for-each-ref", "--format=%(refname) %(objectname)"]).split("\n").filter(Boolean).map((l) => l.split(" ")).filter(([r]) => !r.startsWith("refs/remotes/"))); }

  // ---- as it was found ----
  baseline() {
    const dirty = this.git("status", "--porcelain");
    if (dirty) throw new Error(`REFUSED: ${this.dir} has changes that aren't this run's:\n${dirty.split("\n").slice(0, 10).join("\n")}\nLook at them first`);
    if (this.isOpen()) throw new Error(`REFUSED: ${this.app} is already open in Studio Pro; close it first`);
    // the app's own database: running the app and its tests writes in it
    const kept = path.join(this.ws, "data-kept"); fs.rmSync(kept, { recursive: true, force: true });
    const data = fs.existsSync(this.data); if (data) fs.cpSync(this.data, kept, { recursive: true });
    return { data, branch: this.git("symbolic-ref", "--short", "HEAD"), head: this.git("rev-parse", "HEAD"), refs: this.refs(), remote: this.refs(this.remote), ignored: this.ignored() };
  }
  get data() { return path.join(this.dir, "deployment", "data"); }
  // what git ignores (built files, caches): a module made here leaves its generated Java there, which git clean passes by.
  // New ones are taken away; ones that were there are Studio Pro's to rewrite, and their contents aren't compared.
  ignored() { return this.git("ls-files", "-o", "-i", "--exclude-standard", "--directory", "-z").split("\0").filter((p) => p && !p.endsWith(".lock")); }
  // the checkout, its branches and notes, and its remote, back to the baseline; says what it did, throws if it isn't so
  async restore(base) {
    if (this.isOpen()) throw new Error(`${this.app} is still open, so it can't be put back; close it in Studio Pro, then run again with --restore`);
    this.dropOthers();
    const locks = await clearGitLocks(this.app, path.join(this.ws, "git-locks")); if (locks.length) this.log(`moved out of the way, left by a git that was ended half way: ${locks.join(", ")}`);
    if (base.data !== undefined) {
      if (base.data && !fs.existsSync(path.join(this.ws, "data-kept"))) throw new Error(`the copy of the app's database (${path.join(this.ws, "data-kept")}) is gone, so ${this.data} is left as it is`);
      fs.rmSync(this.data, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); if (base.data) fs.cpSync(path.join(this.ws, "data-kept"), this.data, { recursive: true });
    }
    for (const op of ["merge", "rebase", "cherry-pick"]) spawnSync("git", ["-C", this.dir, op, "--abort"], { windowsHide: true });
    this.git("reset", "--hard", "-q"); this.git("clean", "-fdq"); this.git("checkout", "-q", "-B", base.branch, base.head); this.git("reset", "--hard", "-q", base.head); this.git("clean", "-fdq");
    for (const [dir, want] of [[this.dir, base.refs], [this.remote, base.remote]]) {
      const now = this.refs(dir);
      for (const r of Object.keys(now)) if (!want[r]) {
        gitOut(dir, ["update-ref", "-d", r]);
        // a branch that was pushed also left what it follows in the repository's settings
        if (r.startsWith("refs/heads/")) spawnSync("git", ["-C", dir, "config", "--remove-section", `branch.${r.slice(11)}`], { windowsHide: true });
      }
      for (const [r, h] of Object.entries(want)) if (now[r] !== h) gitOut(dir, ["update-ref", r, h]);
    }
    this.git("fetch", "-q", "--prune", "origin");
    const extra = () => this.ignored().filter((p) => !(base.ignored ?? this.ignored()).some((b) => p === b || (b.endsWith("/") && p.startsWith(b))));
    for (const p of extra().sort((a, b) => b.length - a.length)) fs.rmSync(path.join(this.dir, p), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    const left = [extra().length && `new built files are left: ${extra().join(", ")}`, this.git("status", "--porcelain") && "the checkout has changes", this.git("rev-parse", "HEAD") !== base.head && "HEAD moved",
      JSON.stringify(this.refs()) !== JSON.stringify(base.refs) && "its branches differ", JSON.stringify(this.refs(this.remote)) !== JSON.stringify(base.remote) && "its remote differs"].filter(Boolean);
    if (left.length) throw new Error(`the test app isn't as it was found: ${left.join(", ")}`);
    const now = this.ignored(), rebuilt = (base.ignored ?? []).filter((p) => !now.some((n) => n === p || (n.endsWith("/") && p.startsWith(n))));
    return `checkout, branches, remote and the app's own database are as found (${base.head.slice(0, 8)}); Studio Pro's built files are its own to rewrite${rebuilt.length ? `, and these are gone until it does: ${rebuilt.join(", ")}` : ""}`;
  }

  // ---- open and close ----
  // --break <name>: that tool, or that script of the suite's (never one of this command's own, such as close-app.ps1), says it worked and does nothing, so the checks that rest on it have to fail
  fake(name) { const yes = !!this.broken && this.broken === name; if (yes) this.faked++; return yes; }
  suites(file) { return [SUITE, ...COPIES.map((c) => path.join(this.ws, c))].some((d) => path.resolve(file).toLowerCase().startsWith(path.resolve(d).toLowerCase() + path.sep)); }
  ps(file, args, timeout = 900) {
    if (this.suites(file) && this.fake(path.basename(file))) return { status: 0, out: "done (broken on purpose: nothing was run)" };
    const r = spawnSync("powershell", ["-NoProfile", "-File", file, ...args], { cwd: this.ws, env: this.env, encoding: "utf8", windowsHide: true, timeout: timeout * 1000 });
    return { status: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ? `\n${r.error.message}` : ""}`.trim() };
  }
  node(file, args, { input, timeout = 300, cwd = this.ws, env = this.env } = {}) {
    if (this.suites(file) && this.fake(path.basename(file))) return { status: 0, stdout: "done (broken on purpose: nothing was run)", stderr: "", out: "done (broken on purpose: nothing was run)" };
    const r = spawnSync(process.execPath, [file, ...args], { cwd, env, input, encoding: "utf8", windowsHide: true, timeout: timeout * 1000 });
    return { status: r.status, stdout: (r.stdout ?? "").trim(), stderr: (r.stderr ?? "").trim(), out: `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ? r.error.message : ""}`.trim() };
  }
  // ---- version control with no saved sign-in ----
  // Studio Pro asks for a sign-in even for a local folder when this Windows user has none saved, and the suite's scripts
  // rightly stop there. Here the box is declined instead: the scripts run from a copy of the suite whose only change is
  // that (as SPB-190's proof did), and a watcher does it for the steps that go through the connection.
  // direct: from a copy that also says this version may commit and push over the connection. The table is what lets the
  // suite take that route, so without this no run could show it on a version whose answer isn't yes yet.
  vcSuite({ direct = false } = {}) {
    const to = path.join(this.ws, direct ? "suite-direct" : "suite"), ui = path.join(to, "skills/autonomous/scripts/ui.ps1"), was = "function Get-Dialogs($p) {";
    fs.rmSync(to, { recursive: true, force: true }); fs.cpSync(SUITE, to, { recursive: true });
    const text = fs.readFileSync(ui, "utf8"); if (text.split(was).length !== 2) throw new Error("ui.ps1's Get-Dialogs has changed, so the sign-in box can't be declined; update prove-version/session.mjs");
    fs.writeFileSync(ui, text.replace(was, () => `function Get-Dialogs($p) {
  @(Get-DialogsShipped $p | Where-Object { if ((Read-Uia $_ Name) -eq 'Sign In') { $c = Find-In $_ 'Cancel' $CT::Button; if ($c) { try { Press $c } catch {}; [Console]::Error.WriteLine('declined a Sign In box') }; $false } else { $true } })
}
function Get-DialogsShipped($p) {`));
    if (direct && fact(this.version, "directCommit") !== true) this.turnOn(to, "directCommit");
    return to;
  }
  // in a copy of the suite, the table's answer for this version and this one fact becomes yes; nothing else changes
  turnOn(to, name) {
    const table = path.join(to, "lib/studio-pro-versions.mjs"), text = fs.readFileSync(table, "utf8"), top = "export const VERSIONS = {";
    const row = new RegExp(`("${this.version.replaceAll(".", "\\.")}": \\{[^}]*?${name}: )(?:null|false)`);
    const now = row.test(text) ? text.replace(row, "$1true") : text.replace(top, () => `${top}\n  "${this.version}": { ${name}: true },`);
    if (now === text) throw new Error(`the suite's version table has changed, so ${name} can't be turned on for this try; update prove-version/session.mjs`);
    fs.writeFileSync(table, now);
  }
  // watch(): declines the box until the function it returns is called, which says how many there were
  watch() {
    const stop = path.join(this.ws, `stop-${Date.now()}`), out = `${stop}.txt`, fd = fs.openSync(out, "w");
    const c = spawn("powershell", ["-NoProfile", "-File", path.join(TOOLS, "prove-version", "decline-sign-in.ps1"), "-Mpr", this.mpr, "-Stop", stop], { stdio: ["ignore", fd, fd], windowsHide: true });
    c.unref(); fs.closeSync(fd);
    return () => { fs.writeFileSync(stop, ""); return (fs.readFileSync(out, "utf8").match(/declined a Sign In box/g) ?? []).length; };
  }
  // This app is closed while the part goes on without it (parts/rare.mjs together), so that it isn't open is no crash
  aside() { this.meant = true; return this.close(); }
  gone() { return !this.meant && !this.isOpen(); }
  isOpen() { return heldBy(`${this.mpr}.lock`) !== null; }
  heldOpen(o) { return heldBy(`${o.mpr}.lock`) !== null; }
  async open() {
    const t0 = Date.now(), r = await this.launch(["-App", this.app]);
    if (r.status !== 0) throw new Error(`open-app: ${r.out.slice(-900)}`);
    this.opened = Math.round((Date.now() - t0) / 1000); this.meant = false;
    await this.connect(); this.model = copyClient(this.app);
    return this.opened;
  }
  // planning's own opener, on the test app
  async launch(args) { return this.opening(path.join(TOOLS, "open-app.ps1"), args); }
  // Another Studio Pro just starting or stopping can't be read for a moment. A launcher may wait 30 min for another launch
  // of the version, 10 for the app's lock and 4 for its connection: it is given longer than that, since one ended half way
  // leaves a Studio Pro still starting.
  async opening(file, args) {
    // the port setting is the version's, shared by every app: kept before the first open can change it, put back at the end (portBack)
    const f = path.join(this.ws, "port-before"), was = this.portNow(); if (was && !fs.existsSync(f)) fs.writeFileSync(f, String(was));
    let r; for (let left = 4; ; await wait(20)) { r = this.ps(file, args, LAUNCH_WAIT); if (r.status === 0 || --left <= 0 || !/whose version can't be read is open/.test(r.out)) break; }
    // another program's Studio Pro that lost its port over this is never passed by in silence
    for (const m of r.out.match(/^\s*MOVED\b.*/gm) ?? []) { this.warnings.push(m.trim()); this.log(`  WARNING ${m.trim()}`); }
    return r;
  }
  portNow() {
    const db = new DatabaseSync(path.join(process.env.LOCALAPPDATA, "Mendix", "Settings.sqlite"), { readOnly: true });
    try { return Number(db.prepare("select Settings from ModelerSettings where Version = ?").get(this.version)?.Settings.match(/"McpServerPort":(\d+)/)?.[1]) || null; } finally { db.close(); }
  }
  portBack() {
    const f = path.join(this.ws, "port-before"); if (!fs.existsSync(f)) return;
    // set to something else since: another app's launch did that, and it isn't this run's to undo
    if (![this.port, this.second.port].includes(this.portNow())) { fs.rmSync(f); return; }
    const r = this.node(path.join(TOOLS, "set-mcp-port.mjs"), [this.version, fs.readFileSync(f, "utf8")]); if (r.status !== 0) throw new Error(`Studio Pro ${this.version}'s port setting wasn't put back to ${fs.readFileSync(f, "utf8")}: ${r.out}`);
    fs.rmSync(f);
  }
  async connect() {
    // just after opening, the first answer can time out on its own side (11.15.0); that is no result either
    for (let left = 4; ; await wait(15)) {
      try { this.rpc = (await connect(this.port, { timeoutMs: 120000, client: "prove-version" })).rpc; this.tools = (await this.rpc("tools/list", {})).tools; break; }
      catch (e) { if (--left <= 0 || !/timed out|timeout/i.test(e.message)) throw e; }
    }
    this.names = this.tools.map((t) => t.name); this.kind = this.names.includes("lisp_run_script") ? "script" : "documents";
  }
  nap(s) { nap(s); }
  close(app = this.app, extra = []) { // also asked when no lock is there: one still opening has none yet
    // left by a crash or a restart: its number may be another program's by now, another Studio Pro's even
    const mpr = app === this.app ? this.mpr : this.others.find((o) => o.app === app).mpr, lock = `${mpr}.lock`; if (fs.existsSync(lock) && heldBy(lock) === null) fs.rmSync(lock, { force: true });
    const go = () => this.ps(path.join(TOOLS, "close-app.ps1"), ["-App", app, ...extra], 300);
    let r = go(); if (app === this.app) this.rpc = this.model = null;
    // Studio Pro's own progress window after a combine ("Rebase") goes by itself; it is waited for, never answered
    // so does an app that was still starting when its launcher gave up: it is waited for, 10 minutes, then closed like any other
    for (let i = 0; r.status !== 0 && ((i < 12 && /another window \((Rebase|Merge|Pull|Push|Commit)\)/i.test(r.out)) || (i < 60 && STARTING.test(r.out))); i++) { this.nap(10); r = go(); }
    const answered = [];
    // a version that doesn't save by itself asks about the changes, and a commit that stopped short leaves its question or
    // warning up; they are test changes, put back from git next
    for (let i = 0; i < 3 && r.status !== 0 && /is asking: Question|another window \((Question|Warning|Error)\)|(is asking: |another window \()[^)\r\n]*Crash Report/.test(r.out); i++) {
      const d = this.ps(path.join(TOOLS, "prove-version", "discard-changes.ps1"), ["-Mpr", mpr], 300);
      if (d.status === 0) return `${r.out}\n${d.out}`;
      // more than one is up: a commit over an app with errors asks behind a second question, which discard-changes.ps1 leaves
      // alone. Both are answered No or Cancel (test apps only), or the run would end with its Studio Pro open (SPB-300)
      if (d.status !== 3 && /windows are open|another window \(Error\)/.test(`${d.out}\n${r.out}`)) { const b = this.ps(path.join(TOOLS, "prove-version", "commit-box.ps1"), ["-Mpr", mpr], 300); this.log(`  closing: ${b.out}`); if (/^\s*answered /m.test(b.out)) { answered.push(b.out.replace(/\s+/g, " ")); r = go(); continue; } }
      if (d.status !== 3) { r.out += `\n${d.out}`; break; }
      const did = d.out.split("\n")[0]; answered.push(did); this.log(`  closing: ${did}`);
      // Studio Pro crashed at some point before this, whoever asked for the close: that is in the result, not only on the screen
      if (/Crash Report/.test(did)) this.warnings.push(`Studio Pro showed a Crash Report box when ${app} was closed${this.part ? `, in or after ${this.part}` : ""}; ${did}`);
      r = go();
    }
    if (r.status !== 0) throw new Error(`close-app: ${r.out.slice(-600)}`);
    return answered.length ? `${r.out} (first ${answered.join("; ")})` : r.out;
  }

  // ---- the other apps (parts/rare.mjs together) ----
  // Each is a copy of the test app with a workspace of its own, as a project has: the second is opened beside the first, the
  // third names the first's port, so opening it has to be refused. The config file is written before anything of them is made
  // and goes last, so a run that is killed leaves it to be found.
  copyOf(letter, port, modelPort) { const dir = `${this.dir}-${letter}`; return { app: `${this.app}-${letter}`, dir, remote: `${dir}-remote.git`, mpr: path.join(dir, "Throwaway.mpr"), port, modelPort, ws: path.join(this.ws, `workspace-${letter}`), config: path.join(this.ws, "apps-b.json") }; }
  get second() { return this.copyOf("b", this.port + 300, this.entry.modelPort + 300); }
  get third() { return this.copyOf("c", this.port, this.entry.modelPort + 600); }
  get others() { return [this.second, this.third]; }
  makeOthers() {
    const git = (...a) => execFileSync("git", ["-c", "core.longpaths=true", ...a], { stdio: "pipe", windowsHide: true });
    for (const o of this.others) for (const d of [o.dir, o.remote]) if (fs.existsSync(d)) throw new Error(`${d} is already there, and no run of this made it; look at it first`);
    fs.writeFileSync(this.second.config, JSON.stringify({ apps: Object.fromEntries(this.others.map((o) => [o.app, { ...this.entry, mpr: o.mpr, port: o.port, modelPort: o.modelPort }])) }));
    for (const o of this.others) {
      git("clone", "-q", "--mirror", this.remote, o.remote); git("clone", "-q", "-c", "core.longpaths=true", o.remote, o.dir); git("-C", o.dir, "fetch", "-q", "origin", "refs/notes/mx_metadata:refs/notes/mx_metadata");
      this.workspaceFor(o);
    }
    return this.others;
  }
  workspaceFor(o) {
    fs.mkdirSync(path.join(o.ws, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(o.ws, ".claude", "mendix-project.json"), JSON.stringify({ name: o.app, checkout: o.dir, mpr: "Throwaway.mpr", mcpPort: o.port, studioProVersion: this.version, autonomous: { app: o.app, modelPort: o.modelPort } }, null, 1));
  }
  dropOthers() { // closes each that's open, however far it got, and only then deletes what makeOthers made
    for (const c of COPIES) fs.rmSync(path.join(this.ws, c), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    const { config } = this.second; if (!fs.existsSync(config)) return;
    const since = fs.statSync(config).mtimeMs;   // written before anything of them was made
    const made = Object.keys(JSON.parse(fs.readFileSync(config, "utf8")).apps);
    for (const o of this.others.filter((x) => made.includes(x.app))) {
      if (fs.existsSync(o.mpr)) this.close(o.app, ["-Config", config]);
      for (const d of [o.dir, o.remote, o.ws]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 1000 });
      // its model-service token too, when it was written since: one from before isn't this run's
      const token = this.tokenOf(o); if (fs.existsSync(token) && fs.statSync(token).mtimeMs >= since) fs.rmSync(token);
    }
    fs.rmSync(config);
  }
  tokenOf(o) { return tokenFileFor(o.app); }
  // The suite's own launcher, on that app's workspace: what a project runs. Its table lets a second app open only on a version
  // proven to take one, which is the question here, so on any other version it runs from a copy of the suite whose only change
  // is that answer (as vcSuite does for the sign-in box).
  get turnedOn() { return fact(this.version, "sideBySide") !== true; }
  besideSuite() {
    if (!this.turnedOn) return SUITE;
    const to = path.join(this.ws, "suite-beside");
    fs.rmSync(to, { recursive: true, force: true }); fs.cpSync(SUITE, to, { recursive: true }); this.turnOn(to, "sideBySide"); return to;
  }
  openAsProject(o) { return this.opening(path.join(this.besideSuite(), "skills/open-studio-pro/scripts/open-studio-pro.ps1"), ["-Workspace", o.ws]); }
  // the suite's own answer to "is this app the one on its port?", asked from that app's workspace
  whichApp(o) { return this.node(path.join(AUTHOR, "which-app.mjs"), [], { cwd: o.ws, env: { ...this.env, CLAUDE_PROJECT_DIR: o.ws, MENDIX_WORKSPACE: o.ws } }); }
  // a document's text by both ways into an app: its model service and its connection
  async textIn(o, type, name) {
    const c = copyClient(o.app), id = (await c.list(type)).find((x) => x.$QualifiedName === name).$ID;
    return { model: (await c.get(id)).documentation ?? "", connection: (await readDocument(await reader(o.port), type, name, { depth: 2 })).documentation ?? "" };
  }
  get first() { return { app: this.app, port: this.port, ws: this.ws }; }

  // ---- the connection ----
  // The answer's text, whatever it says. A first check after opening can still be running (11.15 up: "taking longer than
  // usual"; 11.12: no answer in time): neither is a result, so it is asked again.
  // Only a check or a read is asked again: a change that timed out may have landed.
  async raw(name, args, tries = name.includes("check") || (name === "lisp_run_script" && /^\s*\((check-errors|read|find)/.test(args.script)) ? 12 : 1) {
    const looks = tries > 1 || /read|list|find|schema|glob|query/.test(name);
    if (this.fake(name)) return { text: '("success")', error: false };
    for (;;) {
      let text, error = false;
      try { const r = await this.rpc("tools/call", { name, arguments: args }); text = resultText(r); error = !!r.isError; }
      catch (e) {
        // no answer in time, this side's limit or Studio Pro's own 30 s ("Request timed out"): the check fails, and says what to do
        if (e.name !== "TimeoutError" || tries <= 1) throw /timed out|timeout/i.test(e.message) ? new Error(`${name}: ${e.message}. ${looks ? "R" : "The change may still have landed; r"}un this part again (--parts ${this.part ?? "<name>"})`, { cause: e }) : e;
      }
      if (text !== undefined && !/checking is taking longer than usual/i.test(text)) return { text, error };
      if (--tries <= 0) throw new Error(`${name}: no result after waiting two minutes: ${text ?? "timed out"}`);
      await wait(10);
    }
  }
  // 11.12 answers a refused write with isError false and the refusal in the text (SPB-055)
  async call(name, args) {
    const { text, error } = await this.raw(name, args);
    if (error || /^ERROR:|failed \(\d+ of \d+\)|Validation errors|^\s*\(?["'(\\]*error:/im.test(text)) throw new Refused(`${name}: ${text.slice(0, 900)}`);
    return text;
  }
  disk() { // newest unit file, for "did it save itself?"
    let newest = 0, files = 0;
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (!/^mprjournal/i.test(e.name)) { const st = fs.statSync(p, { throwIfNoEntry: false }); if (st) { files++; newest = Math.max(newest, st.mtimeMs); } } } }; // Studio Pro's journal is a save still going on, and its files can go while this looks
    walk(path.join(this.dir, "mprcontents")); return { newest, files };
  }
  // what was changed since t0 is on disk: by itself, or through the suite's save where the version doesn't save itself
  async toDisk(t0) {
    for (let i = 0; i < 8; i++, await wait(1)) if (this.disk().newest > t0) { await wait(5); return; }
    const r = this.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", this.mpr, "-StateDir", path.join(this.ws, ".claude/state")]);
    for (let i = 0; i < 10 && this.disk().newest <= t0; i++) await wait(1);
    await wait(5);
    if (this.disk().newest <= t0) throw new Error(`the change isn't on disk, and saving didn't put it there: ${r.out}`);
  }
  // everything changed so far is on disk: a last small change of this run's own, then that
  async settle(w) { const t0 = Date.now(); await wait(1); await w.documentation("Microflows$Microflow", "MyFirstModule.SUB_Order_Target", `settled ${t0}`); await this.toDisk(t0); }
  // Studio Pro's own checker, from outside: independent of what the connection says. Needs what's written to be on disk.
  mxCheck() {
    const r = spawnSync(this.mx, ["check", this.mpr], { encoding: "utf8", windowsHide: true, timeout: 300000 }), t = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    if (!/Checking app for errors/.test(t) || !/The app contains:/.test(t)) throw new Error(`mx check didn't check the app: ${r.error?.message ?? t.slice(-400)}`);
    return { errors: t.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\[error\]/.test(l)), summary: t.match(/The app contains: .*/)[0] };
  }
}
