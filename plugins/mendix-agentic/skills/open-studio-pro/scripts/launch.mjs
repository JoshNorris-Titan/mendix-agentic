// What a Studio Pro launch for one workspace needs, read from its .claude/mendix-project.json through the suite's
// one reader (lib/settings.mjs), and the read-only checks before it. Needs no "autonomous" block: Josh's own launch
// (open-studio-pro.ps1) adds no arguments, a hands-off run (autonomous/open-app.ps1, --hands-off) takes
// `autonomous.studioProArgs`. Josh's own launch of a project set up for the model service (`autonomous.app` and
// `autonomous.modelPort`) also turns that service on (launch-core.ps1 Get-ModelServiceArgs), so a session he drives
// reaches the scripts that write through it; a hands-off run's launch does that itself. Nothing here writes anything
// or starts anything.
//
//   node launch.mjs [--workspace <dir>] [--hands-off]
// prints one JSON line: { workspace, name, checkout, mpr, port, version, studioPro, args, modelApp, modelPort, branch, sideBySide, lockWaitMinutes,
// minFreeRamGB, savedBy, modelPortHolder, actualBranch, freeRamGB, portHolder, refuse: [...], warn: [...] }. Exit 0 with nothing to refuse,
// 1 with something to refuse (the JSON says what), 2 when there is no workspace or the settings can't be read.
// The workspace: --workspace, else MENDIX_WORKSPACE, else the nearest folder up from CLAUDE_PROJECT_DIR or here.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findWorkspace, readSettings, LOCK_WAIT_DEFAULT_MINUTES } from "../../../lib/settings.mjs";
import { fact, versionsWith } from "../../../lib/studio-pro-versions.mjs";
import { branchWarning, compareVersions } from "../../studio-pro-authoring/scripts/lib/checkout.mjs";
import { parseNetstat } from "../../studio-pro-authoring/scripts/lib/app-identity.mjs";

export { compareVersions, branchWarning };

// Where Studio Pro <version> is installed: always Mendix's default folder.
export function installDir(project) {
  return `C:/Program Files/Mendix/${project.studioProVersion}`;
}
// Josh's own launch: the branch the checkout should be on, and the free memory a launch needs. Fixed, not settings.
export const LAUNCH_BRANCH = "main";
export const MIN_FREE_RAM_GB = 1.5;
// Studio Pro versions on which two Studio Pros run side by side, each on its own MCP port (SPB-049 on 11.17.0, SPB-093 on 11.15.0 and 11.12.6:
// a running Studio Pro reads the port setting only as it starts, so a launch can write another app's port while one is
// open. The others from two apps open at once, each on its own port: each row's evidence). On these the launchers don't refuse because another Studio Pro of the version is open; every launch holds the
// version's launch lock (launch-core.ps1 Enter-VersionLaunch) from the port write until its MCP answers instead. Every
// other version keeps the refusal until a run has shown it too.
export const SIDE_BY_SIDE_VERSIONS = versionsWith("sideBySide"); // from lib/studio-pro-versions.mjs
export const sideBySide = (version) => fact(version, "sideBySide") === true;

// The launch settings for one read project (readSettings's result). `handsOff` picks the hands-off run's arguments.
// Returns { settings, problems }: problems are settings a launch can't go without.
export function launchSettings(project, { handsOff = false } = {}) {
  const problems = [];
  if (!project.studioProVersion) problems.push(`no "studioProVersion" in .claude/mendix-project.json`);
  if (!project.mcpPort) problems.push(`no "mcpPort" in .claude/mendix-project.json`);
  if (!project.mprPath) problems.push(`no .mpr in ${project.checkoutDir} (set "mpr" or "checkout" in .claude/mendix-project.json)`);
  const install = installDir(project);
  const args = handsOff ? (project.autonomous?.studioProArgs ?? ["--enable-automation-mode"]) : [];
  // the model service on Josh's own launch: only for a project set up for it, and only the service, not automation mode
  const auto = project.autonomous;
  const model = !handsOff && !!auto && typeof auto.app === "string" && !!auto.app && Number.isInteger(auto.modelPort) && auto.modelPort > 0
    && auto.modelPort !== project.mcpPort; // the same port as MCP would clash: no service, and plan() says so
  return {
    problems,
    settings: {
      workspace: project.workspace, name: project.name, checkout: project.checkoutDir, mpr: project.mprPath,
      port: project.mcpPort, version: project.studioProVersion, studioPro: `${install}/modeler/studiopro.exe`,
      mx: `${install}/modeler/mx.exe`, args,
      modelApp: model ? auto.app : null, modelPort: model ? auto.modelPort : null, branch: LAUNCH_BRANCH, minFreeRamGB: MIN_FREE_RAM_GB,
      sideBySide: sideBySide(project.studioProVersion),
      // how long the launch waits for the app's .mpr.lock (the project's launch.lockWaitMinutes, checked by the reader; SPB-227)
      lockWaitMinutes: project.launch?.lockWaitMinutes ?? LOCK_WAIT_DEFAULT_MINUTES,
    },
  };
}

// The Studio Pro version that last saved an .mpr, from its _MetaData table (_ProductVersion); null when there is none
// (a model kept in mprcontents/ still has the .mpr with this table). Never writes: DatabaseSync's `readOnly` option
// only exists from Node 22.12 (22.5 to 22.11 ignore it and open read-write, and would create a missing file), so a
// missing file is refused first and the connection is made query-only whatever the Node. This function's own source
// also runs in the child Node below, so it uses nothing from outside its arguments.
function readVersion(DatabaseSync, file, existsSync) {
  if (!existsSync(file)) throw new Error(`no such file: ${file}`);
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA query_only = ON");
    return db.prepare("select _ProductVersion as v from _MetaData").get()?.v ?? null;
  } finally { db.close(); }
}

// Read in a child Node with --experimental-sqlite, for Node 22.5 to 22.12, where node:sqlite exists only behind that
// flag. Exit 3: no node:sqlite even with the flag; exit 9: the flag unknown (before 22.5); exit 4: the file.
const CHILD_TIMEOUT_MS = 15000;
const CHILD_READ = `process.removeAllListeners("warning");
${readVersion.toString()}
let S; try { S = require("node:sqlite"); } catch { process.exit(3); }
try { process.stdout.write(String(readVersion(S.DatabaseSync, process.argv[1], require("node:fs").existsSync) ?? "")); }
catch (e) { process.stderr.write(String(e && e.message || e)); process.exit(4); }`;
const firstLine = (s) => String(s || "").trim().split("\n")[0];
export function readSavedByInChild(mpr, run = spawnSync) {
  const r = run(process.execPath, ["--experimental-sqlite", "--no-warnings", "-e", CHILD_READ, mpr], { encoding: "utf8", timeout: CHILD_TIMEOUT_MS, windowsHide: true });
  const via = "a child Node run with --experimental-sqlite to read it";
  if (r.error?.code === "ETIMEDOUT") return { savedBy: null, cause: `${via} didn't finish within ${CHILD_TIMEOUT_MS / 1000} s` };
  if (r.signal && !r.error) return { savedBy: null, cause: `${via} was ended by ${r.signal}` };
  if (r.error || r.status === null) {
    return { savedBy: null, cause: `${via} couldn't be started (${r.error ? r.error.code || r.error.message : "no exit code"})` };
  }
  if (r.status === 0) return { savedBy: r.stdout.trim() || null, cause: r.stdout.trim() ? null : "its _MetaData table names no version" };
  if (r.status === 4) return { savedBy: null, cause: `it couldn't be read (${firstLine(r.stderr)})` };
  if (r.status === 3 || r.status === 9) return { savedBy: null, cause: sqliteMissing() };
  return { savedBy: null, cause: `${via} failed with exit code ${r.status}${firstLine(r.stderr) ? ` (${firstLine(r.stderr)})` : ""}` };
}
const sqliteMissing = () => `this Node (${process.version}) has no node:sqlite, even with --experimental-sqlite: the check needs Node 22.5 or later (22.13 or later needs no flag)`;

// The version and, when there's none, why: so a warning can name the cause (an old Node, an unreadable file).
// `importSqlite` and `child` are seams for the tests.
export async function readSavedBy(mpr, { importSqlite = () => import("node:sqlite"), child = readSavedByInChild } = {}) {
  let DatabaseSync;
  try { ({ DatabaseSync } = await importSqlite()); }
  catch { return child(mpr); } // Node 22.5 to 22.12 without the flag: node:sqlite isn't there, so retry with it
  try {
    const v = readVersion(DatabaseSync, mpr, fs.existsSync);
    return { savedBy: v, cause: v ? null : "its _MetaData table names no version" };
  } catch (e) {
    return { savedBy: null, cause: `it couldn't be read (${firstLine(e && e.message || e)})` };
  }
}

// A model saved by another Studio Pro than the project's: opening it in this one would upgrade it (or refuse).
export function versionProblem(savedBy, want) {
  if (!savedBy || !want || compareVersions(savedBy, want) === 0) return null;
  const newer = compareVersions(savedBy, want) > 0;
  return `the model was last saved by Studio Pro ${savedBy}, and this project opens it in ${want} ("studioProVersion"). ${newer
    ? `${want} can't open a model saved by a newer version: if the project has moved to ${savedBy}, set "studioProVersion" to it; if not, find who saved it in ${savedBy}.`
    : `Opening it in ${want} would upgrade the model for everyone who pulls it. Upgrading is its own piece of work: change "studioProVersion" only as part of it.`}`;
}

// The apps Studio Pro <version> has opened on this machine: the keys of ProjectSpecificSettings in that version's row of
// %LOCALAPPDATA%\Mendix\Settings.sqlite (each an .mpr path). Read-only; [] when it can't be read (no file, an old Node).
export async function knownMprs(version, { file = path.join(process.env.LOCALAPPDATA ?? "", "Mendix", "Settings.sqlite"), importSqlite = () => import("node:sqlite") } = {}) {
  try {
    if (!fs.existsSync(file)) return [];
    const { DatabaseSync } = await importSqlite();
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      db.exec("PRAGMA query_only = ON");
      const row = db.prepare("select Settings from ModelerSettings where Version = ?").get(version);
      return row ? Object.keys(JSON.parse(row.Settings).ProjectSpecificSettings ?? {}) : [];
    } finally { db.close(); }
  } catch { return []; }
}

// Side by side, two workspaces on one version must have different mcpPorts: the "port already listening" check covers
// one that is open; this names a known one that isn't (SPB-049's dry-run note). Known: a workspace (a folder with
// .claude/mendix-project.json, found up from the .mpr) of an app Studio Pro <version> has opened. A warning each.
// `read` and `find` are seams for the tests.
export function sharedPortWarnings(settings, mprs, { find = findWorkspace, read = readSettings } = {}) {
  if (!settings.sideBySide) return [];
  const norm = (p) => path.resolve(String(p)).toLowerCase().replace(/[\\/]+$/, "");
  const seen = new Set([norm(settings.workspace)]);
  const out = [];
  for (const mpr of mprs) {
    if (norm(mpr) === norm(settings.mpr)) continue;
    const ws = find(path.dirname(String(mpr)));
    if (!ws || seen.has(norm(ws))) continue;
    seen.add(norm(ws));
    const other = read(ws);
    if (!other || other.error || other.studioProVersion !== settings.version || other.mcpPort !== settings.port) continue;
    out.push(`${other.name || path.basename(ws)} (${ws}) is on Studio Pro ${settings.version} with the same mcpPort ${settings.port}; side by side, each needs its own: give one of them another "mcpPort" before both are open`);
  }
  return out;
}

// The checks on the machine before a launch: the port must be free (a Studio Pro started while its port is taken
// doesn't serve on it; Mendix's 11.13.0 release note says it picks another port by itself, not seen here, SPB-260) and there must be free memory for one more Studio Pro. `portHolder` is the listening PID or null.
export function machineProblems({ port, portHolder, freeRamGB, minFreeRamGB }) {
  const refuse = [];
  if (portHolder) refuse.push(`port ${port} is already listening (pid ${portHolder}${portHolder === 4 ? ", Windows' HTTP listener, which serves every Studio Pro's connection: this app already open, another app on the same port, or a Studio Pro left running" : ""}). Close what holds it first: a Studio Pro started on a taken port doesn't serve on it.`);
  if (typeof freeRamGB === "number" && typeof minFreeRamGB === "number" && freeRamGB < minFreeRamGB) {
    refuse.push(`only ${freeRamGB.toFixed(1)} GB of memory is free and a launch needs ${minFreeRamGB} GB. Close browsers or another app first.`);
  }
  return refuse;
}

// The PID listening on a TCP port (4 is Windows' HTTP listener, which Studio Pro's connection uses), or null. On IPv4 or IPv6:
// "localhost" can be either, and "-p TCP" lists the IPv4 ones only (SPB-304).
export function portListener(port, run = execFileSync) {
  if (process.platform !== "win32") return null;
  try { return parseNetstat(run("netstat", ["-ano"], { encoding: "utf8", timeout: 8000 }), port); }
  catch { return null; }
}

function currentBranch(dir) {
  try { return execFileSync("git", ["-C", dir, "rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8", timeout: 8000, stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch { return null; }
}

// Everything a launch needs and every reason to refuse or warn, for one workspace.
export async function plan(workspace, { handsOff = false, facts = {} } = {}) {
  const project = readSettings(workspace);
  if (!project) return { error: `no .claude/mendix-project.json in ${workspace}` };
  if (project.error) return { error: project.error };
  const { settings, problems } = launchSettings(project, { handsOff });
  const refuse = [...problems];
  const warn = project.problems.map((p) => `settings: ${p}`);
  const out = { ...settings, savedBy: null, actualBranch: null, freeRamGB: null, portHolder: null, modelPortHolder: null, refuse, warn };
  if (problems.length) return out;
  const installed = facts.installed !== undefined ? facts.installed : fs.existsSync(settings.studioPro);
  if (!installed) refuse.push(`Studio Pro ${settings.version} isn't installed at ${settings.studioPro}`);
  const read = facts.savedBy !== undefined ? { savedBy: facts.savedBy, cause: facts.savedByCause ?? null } : await readSavedBy(settings.mpr, facts.readSavedBy);
  out.savedBy = read.savedBy;
  const v = versionProblem(out.savedBy, settings.version);
  if (v) refuse.push(v);
  else if (!out.savedBy) warn.push(`couldn't read which Studio Pro last saved ${path.basename(settings.mpr)}${read.cause ? `: ${read.cause}` : ""}; the version check was skipped, so check it by hand before opening`);
  out.portHolder = facts.portHolder !== undefined ? facts.portHolder : portListener(settings.port);
  out.freeRamGB = facts.freeRamGB !== undefined ? facts.freeRamGB : os.freemem() / 1024 ** 3;
  refuse.push(...machineProblems({ ...settings, portHolder: out.portHolder, freeRamGB: out.freeRamGB }));
  const auto = project.autonomous;
  if (!handsOff && auto?.app && auto.modelPort !== undefined && !(Number.isInteger(auto.modelPort) && auto.modelPort > 0)) warn.push(`autonomous.modelPort is ${JSON.stringify(auto.modelPort)}, not a port number, so the model service isn't started`);
  if (!handsOff && auto?.app && auto.modelPort && auto.modelPort === settings.port) warn.push(`autonomous.modelPort is ${auto.modelPort}, the same as mcpPort, so the model service isn't started; give it its own port (the default is mcpPort + 1000)`);
  if (settings.modelPort) {
    out.modelPortHolder = facts.modelPortHolder !== undefined ? facts.modelPortHolder : portListener(settings.modelPort);
    if (out.modelPortHolder) warn.push(`the model service's port ${settings.modelPort} is already listening (pid ${out.modelPortHolder}); Studio Pro will open, but the scripts that write through that service won't reach it until what holds the port is closed`);
  }
  if (settings.sideBySide) warn.push(...sharedPortWarnings(settings, facts.knownMprs !== undefined ? facts.knownMprs : await knownMprs(settings.version)));
  out.actualBranch = facts.actualBranch !== undefined ? facts.actualBranch : currentBranch(settings.checkout);
  const b = branchWarning(out.actualBranch, settings.branch);
  if (b) warn.push(b);
  return out;
}

const cli = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (cli) {
  const args = process.argv.slice(2);
  const wi = args.indexOf("--workspace");
  const start = wi >= 0 ? args[wi + 1] : process.env.MENDIX_WORKSPACE || undefined;
  const ws = findWorkspace(start);
  if (!ws) { console.log(JSON.stringify({ error: `no .claude/mendix-project.json from ${start || process.cwd()} up (or set MENDIX_WORKSPACE)` })); process.exit(2); }
  const r = await plan(ws, { handsOff: args.includes("--hands-off") });
  console.log(JSON.stringify(r));
  process.exit(r.error ? 2 : r.refuse.length ? 1 : 0);
}
