// The autonomous mode's settings for one workspace, from its .claude/mendix-project.json and the `autonomous` block
// that setup.mjs writes there. Every script here reads them through this file (the Node scripts import `cfg`; the
// PowerShell ones run `node config.mjs apps`), so a workspace is the only thing that varies between projects.
// The workspace: MENDIX_WORKSPACE, else the nearest folder up from the current one that has
// .claude/mendix-project.json, else CLAUDE_PROJECT_DIR (so a command run in a workspace acts on that one). Run state
// (current ticket, run records, review pages) lives in <workspace>/.claude/state/autonomous/, which the workspace's .gitignore keeps out of its backup.
//   node config.mjs        prints the settings
//   node config.mjs apps   prints the app list the PowerShell scripts read (studioPro, version, apps.<app>)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSettings } from "../../../lib/settings.mjs";
import { mxPath } from "../../../lib/mx-path.mjs";
// Josh's own launch (open-studio-pro) reads the same settings without an "autonomous" block; the install path and the
// launch checks are shared from there, and only a hands-off run's own fields are read here
import { installDir } from "../../open-studio-pro/scripts/launch.mjs";

// Studio Pro versions every no-person route here has been proven on (studio-pro-box research on 11.12.6;
// on 11.12.2, a copy of Titan Time; on 11.17.0, a copy of Ameristar Orion X, SPB-076: plan to a pushed ticket branch with
// model writes as scripts and the commit and push through Studio Pro's connection). kickoff.ps1 and run.mjs refuse a
// hands-off run on any other until a project's onboarding proves it and adds it.
// this folder: the scripts that run as commands, and setup.mjs, which writes the "autonomous" block
const HERE = path.dirname(fileURLToPath(import.meta.url));

export const PROVEN_VERSIONS = ["11.12.6", "11.12.2", "11.17.0"];

const hasProject = (dir) => dir && fs.existsSync(path.join(dir, ".claude", "mendix-project.json"));
function findWorkspace() {
  if (hasProject(process.env.MENDIX_WORKSPACE)) return path.resolve(process.env.MENDIX_WORKSPACE);
  for (let dir = process.cwd(); ; dir = path.dirname(dir)) {
    if (hasProject(dir)) return dir;
    if (path.dirname(dir) === dir) break;
  }
  return hasProject(process.env.CLAUDE_PROJECT_DIR) ? path.resolve(process.env.CLAUDE_PROJECT_DIR) : null;
}

function load() {
  const workspace = findWorkspace();
  if (!workspace) throw new Error("no workspace: no .claude/mendix-project.json here or above (or set MENDIX_WORKSPACE)");
  // every project setting comes through the suite's one reader (lib/settings.mjs), with its defaults
  const project = readSettings(workspace);
  if (project.error) throw new Error(project.error);
  const auto = project.autonomous;
  if (!auto) throw new Error(`${workspace} hasn't switched the autonomous mode on: .claude/mendix-project.json has no "autonomous" block. Add it with node "${path.join(HERE, "setup.mjs")}" from the workspace root (the autonomous skill's SKILL.md, "Switching it on")`);
  const version = project.studioProVersion;
  const checkout = project.checkoutDir;
  if (!project.mprPath) throw new Error(`no .mpr in ${checkout} (set "mpr" or "checkout" in .claude/mendix-project.json)`);
  const mpr = project.mprPath;
  const state = path.join(workspace, ".claude", "state", "autonomous");
  const install = installDir(project);
  // mx.exe: MENDIX_MX when set, else the install folder's (lib/mx-path.mjs); mxMissing says why it can't run, or is null
  const mx = mxPath({ installed: `${install}/modeler/mx.exe` });
  // a run can't go on with a setting it can't read: the hooks fall back to the default, a run refuses
  if (project.problems.length) throw new Error(project.problems.join("; "));
  if (auto.runConfiguration !== undefined && !(typeof auto.runConfiguration === "string" && auto.runConfiguration)) throw new Error("autonomous.runConfiguration in .claude/mendix-project.json must be a run configuration's name");
  if (auto.commitVia && !["git", "studio-pro"].includes(auto.commitVia)) {
    throw new Error(`autonomous.commitVia is "${auto.commitVia}"; it can be "git" or "studio-pro"`);
  }
  return {
    workspace, checkout, mpr, version, app: auto.app, settings: project,
    skip: project.workflow.skip,
    // a project's own end-to-end test repo (workflow.tests), which a run writes new tests in on its own branch
    // (side-repos.mjs); and whether Gate 5 (prove) signs in to the local app as each role (role-screens.mjs)
    testsDir: project.workflow.tests ? path.resolve(workspace, project.workflow.tests) : null,
    roleScreens: project.workflow.roleScreens,
    // the run configuration Studio Pro is set to before a run opens it (set-run-config.mjs), for a project with several
    runConfiguration: auto.runConfiguration ?? null,
    commitVia: auto.commitVia ?? "git",
    // a workspace that doesn't enable the plugin itself (so Josh's own sessions there never load it) has the kickoff
    // load it into the run's sessions only
    loadPlugin: !!auto.loadPlugin,
    mcpPort: project.mcpPort, modelPort: auto.modelPort, reviewPort: auto.reviewPort,
    studioPro: `${install}/modeler/studiopro.exe`, mx: mx.mx, mxFrom: mx.from, mxMissing: mx.missing,
    studioProArgs: auto.studioProArgs ?? ["--enable-automation-mode"],
    stateDir: state, servedDir: path.join(state, "served"), currentTicketFile: path.join(state, "current-ticket"),
    links: { review: auto.reviewLink ?? `http://127.0.0.1:${auto.reviewPort}` },
    proven: PROVEN_VERSIONS.includes(version),
  };
}

// Windows paths compare without case; both sides as real paths, since argv[1] keeps a junction, symlink, 8.3 short
// name or subst drive that import.meta.url has already resolved
const same = (x, y) => (process.platform === "win32" ? x.toLowerCase() === y.toLowerCase() : x === y);
const real = (p) => { try { return fs.realpathSync.native(p); } catch { try { return fs.realpathSync(p); } catch { return p; } } };
const entry = process.argv[1] ? real(path.resolve(process.argv[1])) : "";
const cli = !!entry && same(entry, real(fileURLToPath(import.meta.url)));
// run as a command from this folder (config.mjs itself, or any script here that imports it, directly, through
// approvals.mjs or model.mjs, statically or not): settings that don't load end the command with one REFUSED line
// and exit 1, never a stack trace (SPB-237). Imported by anything else (a hook, a test, another skill's script), it
// throws as before, so a hook still decides for itself what a failed load means (require-approval blocks a run).
const command = !!entry && same(path.dirname(entry), real(HERE));
let loaded;
try { loaded = load(); }
catch (e) {
  if (!command) throw e;
  const line = String(e?.message ?? e).replace(/\s*\r?\n\s*/g, " ");
  console.error(/^REFUSED: /.test(line) ? line : `REFUSED: ${line}`); process.exit(1);
}
export const cfg = loaded;
export const cfgPath = path.join(cfg.workspace, ".claude", "mendix-project.json");

if (cli) {
  const out = process.argv[2] === "apps"
    ? { studioPro: cfg.studioPro, mx: cfg.mx, mxMissing: cfg.mxMissing, version: cfg.version, workspace: cfg.workspace, app: cfg.app, proven: cfg.proven,
        loadPlugin: cfg.loadPlugin, runConfiguration: cfg.runConfiguration,
        apps: { [cfg.app]: { mpr: cfg.mpr, port: cfg.mcpPort, args: cfg.studioProArgs, modelPort: cfg.modelPort } } }
    : cfg;
  console.log(JSON.stringify(out));
}
