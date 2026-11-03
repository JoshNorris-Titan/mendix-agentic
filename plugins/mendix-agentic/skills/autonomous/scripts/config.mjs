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

// Studio Pro versions every no-person route here has been proven on (studio-pro-box SPB-011 to SPB-073 on 11.12.6;
// SPB-087 on 11.12.2, a copy of Titan Time). kickoff.ps1 and run.mjs refuse a hands-off run on any other until a
// project's onboarding proves it and adds it.
export const PROVEN_VERSIONS = ["11.12.6", "11.12.2"];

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
  const project = JSON.parse(fs.readFileSync(path.join(workspace, ".claude", "mendix-project.json"), "utf8"));
  const auto = project.autonomous;
  if (!auto) throw new Error(`${workspace} hasn't switched the autonomous mode on (no "autonomous" in .claude/mendix-project.json); run setup.mjs`);
  const version = project.studioProVersion;
  const checkout = path.resolve(workspace, project.checkout ?? "main");
  const mpr = path.join(checkout, project.mpr ?? fs.readdirSync(checkout).find((f) => f.endsWith(".mpr")));
  const state = path.join(workspace, ".claude", "state", "autonomous");
  const install = (project.mirror?.mendixInstall ?? `C:/Program Files/Mendix/${version}`).replace(/\\/g, "/");
  // a project with its own way of working names it in a "workflow" block: its rules files, its mirror folder and the
  // names of its own steps for plan, mirror, build, review, verify and summary (reference/run.md); without one, the
  // starter's gates and its mirror at <workspace>/mirror
  const workflow = project.workflow ?? null;
  const STEPS = ["plan", "mirror", "build", "review", "verify", "summary"];
  if (workflow && !(workflow.rules?.length && workflow.mirror && STEPS.every((s) => workflow.steps?.[s]))) {
    throw new Error(`the "workflow" block in .claude/mendix-project.json needs rules, mirror and steps for ${STEPS.join(", ")} (reference/run.md)`);
  }
  if (workflow?.tests !== undefined && !(typeof workflow.tests === "string" && workflow.tests)) throw new Error("workflow.tests in .claude/mendix-project.json must be a folder name");
  if (workflow?.roleScreens !== undefined && typeof workflow.roleScreens !== "boolean") throw new Error("workflow.roleScreens in .claude/mendix-project.json must be true or false");
  if (auto.runConfiguration !== undefined && !(typeof auto.runConfiguration === "string" && auto.runConfiguration)) throw new Error("autonomous.runConfiguration in .claude/mendix-project.json must be a run configuration's name");
  if (auto.commitVia && !["git", "studio-pro"].includes(auto.commitVia)) {
    throw new Error(`autonomous.commitVia is "${auto.commitVia}"; it can be "git" or "studio-pro"`);
  }
  return {
    workspace, checkout, mpr, version, app: auto.app, workflow,
    mirrorDir: path.resolve(workspace, workflow?.mirror ?? "mirror"),
    // a project's own end-to-end test repo (workflow.tests), which a run writes new tests in on its own branch
    // (side-repos.mjs); and whether its verify step signs in to the local app as each role (role-screens.mjs)
    testsDir: workflow?.tests ? path.resolve(workspace, workflow.tests) : null,
    roleScreens: workflow?.roleScreens ?? true,
    // the run configuration Studio Pro is set to before a run opens it (set-run-config.mjs), for a project with several
    runConfiguration: auto.runConfiguration ?? null,
    commitVia: auto.commitVia ?? "git",
    // a workspace that doesn't enable the plugin itself (so Josh's own sessions there never load it) has the kickoff
    // load it into the run's sessions only
    loadPlugin: !!auto.loadPlugin,
    mcpPort: project.mcpPort, modelPort: auto.modelPort, reviewPort: auto.reviewPort,
    studioPro: `${install}/modeler/studiopro.exe`, mx: `${install}/modeler/mx.exe`,
    studioProArgs: auto.studioProArgs ?? ["--enable-automation-mode"],
    stateDir: state, servedDir: path.join(state, "served"), currentTicketFile: path.join(state, "current-ticket"),
    links: { review: auto.reviewLink ?? `http://127.0.0.1:${auto.reviewPort}` },
    proven: PROVEN_VERSIONS.includes(version),
  };
}

const cli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
let loaded;
try { loaded = load(); }
catch (e) {
  // a script that imports this can't run without settings; on the command line, say why in one line
  if (!cli) throw e;
  console.error(`REFUSED: ${e.message}`); process.exit(1);
}
export const cfg = loaded;
export const cfgPath = path.join(cfg.workspace, ".claude", "mendix-project.json");

if (cli) {
  const out = process.argv[2] === "apps"
    ? { studioPro: cfg.studioPro, version: cfg.version, workspace: cfg.workspace, app: cfg.app, proven: cfg.proven,
        loadPlugin: cfg.loadPlugin, runConfiguration: cfg.runConfiguration,
        apps: { [cfg.app]: { mpr: cfg.mpr, port: cfg.mcpPort, args: cfg.studioProArgs, modelPort: cfg.modelPort } } }
    : cfg;
  console.log(JSON.stringify(out));
}
