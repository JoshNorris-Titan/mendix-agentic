// What a Studio Pro launch for one workspace needs, read from its .claude/mendix-project.json through the suite's
// one reader (lib/settings.mjs), and the read-only checks before it. Needs no "autonomous" block: Josh's own launch
// (open-studio-pro.ps1) takes `launch.args`, a hands-off run (autonomous/open-app.ps1, --hands-off) takes
// `autonomous.studioProArgs`. Nothing here writes anything or starts anything.
//
//   node launch.mjs [--workspace <dir>] [--hands-off]
// prints one JSON line: { workspace, name, checkout, mpr, port, version, studioPro, args, branch, minFreeRamGB,
// savedBy, actualBranch, freeRamGB, portHolder, refuse: [...], warn: [...] }. Exit 0 with nothing to refuse,
// 1 with something to refuse (the JSON says what), 2 when there is no workspace or the settings can't be read.
// The workspace: --workspace, else MENDIX_WORKSPACE, else the nearest folder up from CLAUDE_PROJECT_DIR or here.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findWorkspace, readSettings } from "../../../lib/settings.mjs";
import { branchWarning, compareVersions } from "../../studio-pro-authoring/scripts/lib/checkout.mjs";
import { parseNetstat } from "../../studio-pro-authoring/scripts/lib/app-identity.mjs";

export { compareVersions, branchWarning };

// Where Studio Pro <version> is installed: `mirror.mendixInstall`, else Mendix's default folder.
export function installDir(project) {
  return (project.mirror?.mendixInstall ?? `C:/Program Files/Mendix/${project.studioProVersion}`).replace(/\\/g, "/");
}

// The launch settings for one read project (readSettings's result). `handsOff` picks the hands-off run's arguments.
// Returns { settings, problems }: problems are settings a launch can't go without.
export function launchSettings(project, { handsOff = false } = {}) {
  const problems = [];
  if (!project.studioProVersion) problems.push(`no "studioProVersion" in .claude/mendix-project.json`);
  if (!project.mcpPort) problems.push(`no "mcpPort" in .claude/mendix-project.json`);
  if (!project.mprPath) problems.push(`no .mpr in ${project.checkoutDir} (set "mpr" or "checkout" in .claude/mendix-project.json)`);
  const install = installDir(project);
  const args = handsOff ? (project.autonomous?.studioProArgs ?? ["--enable-automation-mode"]) : project.launch.args;
  return {
    problems,
    settings: {
      workspace: project.workspace, name: project.name, checkout: project.checkoutDir, mpr: project.mprPath,
      port: project.mcpPort, version: project.studioProVersion, studioPro: `${install}/modeler/studiopro.exe`,
      mx: `${install}/modeler/mx.exe`, args, branch: project.branch, minFreeRamGB: project.launch.minFreeRamGB,
    },
  };
}

// The Studio Pro version that last saved an .mpr, from its _MetaData table (_ProductVersion), opened read-only.
// null when it can't be read (a model kept in mprcontents/ still has the .mpr with this table).
export async function mprSavedBy(mpr) {
  try {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(mpr, { readOnly: true });
    try { return db.prepare("select _ProductVersion as v from _MetaData").get()?.v ?? null; }
    finally { db.close(); }
  } catch {
    return null;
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

// The checks on the machine before a launch: the port must be free (a Studio Pro started while its port is taken
// serves nothing) and there must be free memory for one more Studio Pro. `portHolder` is the listening PID or null.
export function machineProblems({ port, portHolder, freeRamGB, minFreeRamGB }) {
  const refuse = [];
  if (portHolder) refuse.push(`port ${port} is already listening (pid ${portHolder}${portHolder === 4 ? ", Windows' HTTP listener, which serves every Studio Pro's connection: this app already open, another app on the same port, or a Studio Pro left running" : ""}). Close what holds it first: a Studio Pro started on a taken port serves nothing.`);
  if (typeof freeRamGB === "number" && typeof minFreeRamGB === "number" && freeRamGB < minFreeRamGB) {
    refuse.push(`only ${freeRamGB.toFixed(1)} GB of memory is free and a launch needs ${minFreeRamGB} GB ("launch.minFreeRamGB"). Close browsers or another app first.`);
  }
  return refuse;
}

// The PID listening on a TCP port (4 is Windows' HTTP listener, which Studio Pro's connection uses), or null.
export function portListener(port, run = execFileSync) {
  if (process.platform !== "win32") return null;
  try { return parseNetstat(run("netstat", ["-ano", "-p", "TCP"], { encoding: "utf8", timeout: 8000 }), port); }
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
  const out = { ...settings, savedBy: null, actualBranch: null, freeRamGB: null, portHolder: null, refuse, warn };
  if (problems.length) return out;
  if (!fs.existsSync(settings.studioPro)) refuse.push(`Studio Pro ${settings.version} isn't installed at ${settings.studioPro} (set "mirror.mendixInstall" if it's elsewhere)`);
  out.savedBy = facts.savedBy !== undefined ? facts.savedBy : await mprSavedBy(settings.mpr);
  const v = versionProblem(out.savedBy, settings.version);
  if (v) refuse.push(v);
  else if (!out.savedBy) warn.push(`couldn't read which Studio Pro last saved ${path.basename(settings.mpr)}; the version check was skipped`);
  out.portHolder = facts.portHolder !== undefined ? facts.portHolder : portListener(settings.port);
  out.freeRamGB = facts.freeRamGB !== undefined ? facts.freeRamGB : os.freemem() / 1024 ** 3;
  refuse.push(...machineProblems({ ...settings, portHolder: out.portHolder, freeRamGB: out.freeRamGB }));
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
