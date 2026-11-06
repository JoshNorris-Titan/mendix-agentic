#!/usr/bin/env node
// Creates <workspace>/mirror/ from the suite's mirror (mendix-agentic mirror/template), and checks what the mirror
// needs before `npm install` and `npm run generate` can work. Copies files only: it never runs
// git, npm, or anything against the Mendix checkout or Studio Pro.
//
//   node create-mirror.mjs --workspace <path> [--template <path>] [--check-only] [--before-build] [--no-remote]
//
// --before-build: the app has not been built yet (a setup helper copying early); the "app built"
// check is NOT RUN instead of FAILED, and generate waits for the first app run.
// --no-remote: the kickoff said `no remote` (or `no mirror git`). Records it as mirror.remote: false in the
// workspace's .claude/mendix-project.json (SPB-136), so the mirror engine and every later session know the mirror
// never gets a remote and is never pushed. Done even with --check-only; it is the one write outside mirror/.
//
// The project file is read through the suite's settings reader (scripts/project-settings.mjs), so the checkout,
// mirror.mendixInstall and the rest get the suite's defaults.
// Template: --template, else the suite's mirror/template (found through scripts/suite.mjs). After the copy,
// the suite's mirror/engine.mjs records the engine files as the suite's (.mendix-agentic/engine.json). Prints one line per check, PASSED / FAILED / NOT RUN; exit 1 when
// any check failed.
import { cpSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readProjectSettings, setProjectSetting } from "../../../scripts/project-settings.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = resolve(HERE, "..", "..", "..");
// EXTRACTION.md is the template maintainer's notes, not part of an app's mirror.
const SKIP = new Set(["node_modules", "out", ".cache", "test-results", "playwright-report", "EXTRACTION.md"]);

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const checkOnly = argv.includes("--check-only");
const beforeBuild = argv.includes("--before-build");
const noRemote = argv.includes("--no-remote");
const workspaceArg = opt("--workspace");
if (!workspaceArg) {
  console.error("usage: node create-mirror.mjs --workspace <path> [--template <path>] [--check-only] [--before-build] [--no-remote]");
  process.exit(2);
}
const workspace = resolve(workspaceArg);
const results = [];
const report = (status, what, detail = "") => {
  results.push(status);
  console.log(`${status.padEnd(8)} ${what}${detail ? ` - ${detail}` : ""}`);
};

// 1. The project file every mirror script reads.
const projectFile = join(workspace, ".claude", "mendix-project.json");
let project;
let projectOk = false;
{
  const r = readProjectSettings(workspace);
  if (r.error) report("FAILED", "project file", `cannot read ${projectFile}: ${r.error}`);
  else {
    project = r.settings;
    // Missing: not set at all. A field set to a value of the wrong kind falls back to its default (null) and is
    // named by the reader's own problem line ("<field> in ... must be ..."), so it isn't called missing too.
    const named = (k) => project.problems.some((p) => p.startsWith(`${k} in `));
    const missing = ["name", "mcpPort", "studioProVersion"].filter((k) => project[k] == null && !named(k));
    const issues = [...(missing.length ? [`${projectFile} has no ${missing.join(", ")}`] : []), ...project.problems];
    if (issues.length) report("FAILED", "project file", issues.join("; "));
    else {
      projectOk = true;
      report("PASSED", "project file", `${project.name}, checkout ${project.checkout}, port ${project.mcpPort}, Studio Pro ${project.studioProVersion}`);
    }
  }
}

// 1b. No remote: recorded in the settings, where the mirror engine reads it (mirror.remote).
if (noRemote) {
  // Never written into a file that failed its check: fix the file first, then run again.
  if (!projectOk) report("NOT RUN", "record no remote", "the project file check failed; nothing written");
  else {
    try {
      const changed = setProjectSetting(workspace, "mirror.remote", false);
      const after = readProjectSettings(workspace);
      if (after.error || after.settings.mirror.remote !== false) report("FAILED", "record no remote", after.error || "mirror.remote does not read back false");
      else report("PASSED", "record no remote", `mirror.remote: false in ${projectFile}${changed ? "" : " (already)"}`);
    } catch (e) {
      report("FAILED", "record no remote", e.message);
    }
  }
}

// 2. Node version (package.json engines: >= 22.22.2).
{
  const [maj, min, pat] = process.versions.node.split(".").map(Number);
  const ok = maj > 22 || (maj === 22 && (min > 22 || (min === 22 && pat >= 2)));
  report(ok ? "PASSED" : "FAILED", "node", `${process.versions.node}${ok ? "" : " (needs >= 22.22.2)"}`);
}

// 3. The Mendix install the mirror loads the client, widgets and Sass from.
if (project?.studioProVersion) {
  const install = project.mirror.mendixInstall ?? join("C:\\Program Files\\Mendix", project.studioProVersion);
  const pkg = join(install, "modeler", "tools", "node", "node_modules", "mendix");
  const sass = join(install, "modeler", "tools", "sass", "win-x64", "dart.exe");
  const ok = existsSync(pkg) && existsSync(sass);
  report(ok ? "PASSED" : "FAILED", "mendix install", ok ? install : `${install} has no modeler/tools/node/node_modules/mendix or Sass`);
} else report("NOT RUN", "mendix install", "no studioProVersion");

// 4. The checkout has been built (an app run) at least once: the mirror reads its compiled pages.
if (beforeBuild) report("NOT RUN", "app built", "--before-build: check again before npm run generate");
else if (project?.checkoutDir) {
  const checkout = project.checkoutDir;
  const pages = join(checkout, "deployment", "web", "pages");
  const n = existsSync(pages) ? readdirSync(pages).filter((f) => f.endsWith(".js")).length : 0;
  const css = existsSync(join(checkout, "theme-cache", "web", "theme.compiled.css"));
  if (n > 0 && css) report("PASSED", "app built", `${n} compiled pages, compiled theme present`);
  else report("FAILED", "app built", `${checkout}: ${n} compiled pages, compiled theme ${css ? "present" : "missing"} - run the app once: the mendix-agentic suite's studio-pro-authoring/scripts/app-run.mjs --restart`);
} else report("NOT RUN", "app built", "no checkout");

// 5. The workspace repo ignores the nested mirror repo.
{
  const gi = join(workspace, ".gitignore");
  const ok = existsSync(gi) && readFileSync(gi, "utf8").split(/\r?\n/).some((l) => /^\/?mirror\/?$/.test(l.trim()));
  report(ok ? "PASSED" : "FAILED", "workspace ignores mirror/", ok ? "" : `add "/mirror/" to ${gi}`);
}

// 6. Copy the template: the suite's mirror (mirror/template), then record the engine as the suite's
// (mirror/engine.mjs upgrade), so later suite versions can upgrade it and edits to it are caught.
const target = join(workspace, "mirror");
let suiteRoot = null;
{
  const r = spawnSync(process.execPath, [join(PLUGIN, "scripts", "suite.mjs"), "--root"], { encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: workspace } });
  if (r.status === 0 && r.stdout.trim()) suiteRoot = r.stdout.trim();
}
const template = [opt("--template"), suiteRoot && join(suiteRoot, "mirror", "template")]
  .filter(Boolean)
  .map((p) => resolve(p))
  .find((p) => existsSync(join(p, "package.json")) && existsSync(join(p, "scripts", "generate.mjs")));
if (checkOnly) report("NOT RUN", "copy template", "--check-only");
else if (!template) report("FAILED", "copy template", "no mirror template found: the mendix-agentic suite has no mirror/template (pass --template <path>)");
else if (existsSync(target) && readdirSync(target).length > 0) report("FAILED", "copy template", `${target} exists and is not empty; nothing copied`);
else if (results.includes("FAILED")) report("NOT RUN", "copy template", "a check above failed");
else {
  cpSync(template, target, { recursive: true, filter: (src) => !SKIP.has(src.split(/[\\/]/).pop()) });
  report("PASSED", "copy template", `${template} -> ${target}`);
  const engine = join(dirname(template), "engine.mjs");
  if (opt("--template") || !existsSync(engine)) report("NOT RUN", "record engine", "a template from --template is not the suite's; no engine record");
  else {
    const r = spawnSync(process.execPath, [engine, "upgrade", "--mirror", target], { encoding: "utf8" });
    const last = (r.stdout || r.stderr || "").trim().split(/\r?\n/).pop();
    report(r.status === 0 ? "PASSED" : "FAILED", "record engine", last);
  }
}

const failed = results.filter((r) => r === "FAILED").length;
console.log(`create-mirror: ${results.filter((r) => r === "PASSED").length} passed, ${failed} failed, ${results.filter((r) => r === "NOT RUN").length} not run`);
process.exit(failed ? 1 : 0);
