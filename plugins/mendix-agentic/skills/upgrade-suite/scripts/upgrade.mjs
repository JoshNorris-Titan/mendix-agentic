#!/usr/bin/env node
// Moves this project to the newest mendix-agentic release and shows what that brings.
//
//   node upgrade.mjs            upgrade, record the new version, print what changed
//   node upgrade.mjs --check    say what an upgrade would do, change nothing
//   --project <dir>             the project (default CLAUDE_PROJECT_DIR, else the current folder)
//
// Steps: refresh the mendix-agentic marketplace (its `release` branch), update the project-scope
// install of mendix-agentic (and mendix-starter, if this project has it), check the install is now
// the newest release, and write that version to .claude/mendix-project.json ("suite"). Committing
// that file is left to Josh. Only a project that loads the suite from GitHub can be upgraded; a
// test copy that runs the repository's files is refused, since it already follows the repository.
//
// MENDIX_AGENTIC_CLAUDE overrides the command used to run `claude` (tests use a stand-in).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { SUITE, pluginsDir, declaredSource, newestRelease, releasedChangelog, sectionsBetween, compareVersions } from "../../../hooks/suite-release.mjs";

const STARTER = "mendix-starter";
const argv = process.argv.slice(2);
const check = argv.includes("--check");
const pi = argv.indexOf("--project");
if (pi >= 0 && !argv[pi + 1]) {
  console.error("REFUSED: --project needs the project's folder.");
  process.exit(2);
}
const project = path.resolve(pi >= 0 ? argv[pi + 1] : process.env.CLAUDE_PROJECT_DIR || process.cwd());

function refuse(msg) {
  console.error(`REFUSED: ${msg}`);
  process.exit(2);
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

const source = declaredSource(project);
if (!source) refuse(`${project} doesn't declare the ${SUITE} marketplace in .claude/settings.json or .claude/settings.local.json.`);
if (source.source !== "github") {
  refuse(`${project} loads the suite from ${source.path || source.url || source.source}, not a GitHub release. A test copy follows the repository's files, so there is nothing to upgrade.`);
}

function installed(plugin) {
  const all = (readJson(path.join(pluginsDir(), "installed_plugins.json")) || {}).plugins || {};
  const mine = (all[`${plugin}@${SUITE}`] || []).filter(
    (e) => e.scope === "project" && e.projectPath && path.resolve(e.projectPath).toLowerCase() === project.toLowerCase(),
  );
  return mine[0] || null;
}

const suiteNow = installed(SUITE);
if (!suiteNow) refuse(`${SUITE} isn't installed for ${project}. Run: claude plugin install ${SUITE}@${SUITE} --scope project`);
const hasStarter = !!installed(STARTER);

let newest;
try { newest = newestRelease(); } catch (e) { refuse(`the newest release couldn't be read from GitHub: ${e.message}`); }

const projectFile = path.join(project, ".claude", "mendix-project.json");
const recorded = (readJson(projectFile) || {}).suite || null;
const from = suiteNow.version;

function whatsNew(to) {
  if (compareVersions(to, from) <= 0) return "";
  const log = releasedChangelog(`${SUITE}--v${to}`);
  if (!log) return "(the release's changelog couldn't be read)";
  return sectionsBetween(log, from, to).map((s) => `## ${s.heading}\n${s.body}`).join("\n\n");
}

// Writes the top-level "suite": "<version>" into the project file, keeping the rest of the file as
// it is where it can (a top-level key sits at two spaces), else rewriting it as standard JSON.
function record(version) {
  if (!fs.existsSync(projectFile)) {
    fs.mkdirSync(path.dirname(projectFile), { recursive: true });
    fs.writeFileSync(projectFile, `{\n  "suite": "${version}"\n}\n`);
    return;
  }
  const text = fs.readFileSync(projectFile, "utf8");
  const top = /^  "suite"\s*:\s*"[^"]*"/m;
  let next = top.test(text)
    ? text.replace(top, `  "suite": "${version}"`)
    : text.replace(/^\{(\r?\n)/, (m, nl) => `{${nl}  "suite": "${version}",${nl}`);
  let ok = false;
  try { ok = JSON.parse(next).suite === version; } catch {}
  if (!ok) next = JSON.stringify({ ...JSON.parse(text), suite: version }, null, 2) + "\n";
  fs.writeFileSync(projectFile, next);
}

const behind = compareVersions(newest.version, from) > 0;
if (check) {
  console.log(`Project: ${project}`);
  console.log(`Installed: ${SUITE} ${from}${hasStarter ? `, with ${STARTER}` : ""}. Recorded: ${recorded || "(none)"}. Newest release: ${newest.version}.`);
  console.log(behind ? `An upgrade would move it to ${newest.version}.\n\n${whatsNew(newest.version)}` : "Already on the newest release.");
  process.exit(0);
}

if (!behind) {
  if (recorded !== from) record(from);
  console.log(`${SUITE} is already on the newest release, ${from}.${recorded !== from ? ` Recorded it in .claude/mendix-project.json (was ${recorded || "not recorded"}); commit that file.` : ""}`);
  process.exit(0);
}

function claude(args) {
  const cmd = `${process.env.MENDIX_AGENTIC_CLAUDE || "claude"} ${args.join(" ")}`;
  const r = spawnSync(cmd, { cwd: project, encoding: "utf8", shell: true, windowsHide: true, timeout: 300000 });
  return { ok: r.status === 0, out: `${r.stdout || ""}${r.stderr || ""}`.trim() || r.error?.message || "" };
}

const steps = [["plugin", "marketplace", "update", SUITE], ["plugin", "update", `${SUITE}@${SUITE}`, "--scope", "project"]];
for (const args of steps) {
  const r = claude(args);
  if (!r.ok) {
    const now = installed(SUITE);
    if (now && now.version !== from) record(now.version);
    refuse(`\`claude ${args.join(" ")}\` failed:\n${r.out}\n${SUITE} is installed at ${now ? now.version : "nothing"}${now && now.version !== from ? ", recorded" : ", unchanged"}.`);
  }
}

const after = installed(SUITE);
if (!after || after.version !== newest.version) {
  refuse(`after the update, ${SUITE} is installed at ${after ? after.version : "nothing"}, not ${newest.version}. Is the release branch on GitHub at ${SUITE}--v${newest.version}?`);
}
record(newest.version);

let starterNote = "";
if (hasStarter) {
  const r = claude(["plugin", "update", `${STARTER}@${SUITE}`, "--scope", "project"]);
  if (!r.ok) {
    console.error(`REFUSED: ${SUITE} moved to ${newest.version} and is recorded, but \`claude plugin update ${STARTER}@${SUITE} --scope project\` failed:\n${r.out}\nRun that command again.`);
    process.exit(2);
  }
  starterNote = ` (and ${STARTER})`;
}

console.log(`Upgraded ${SUITE} ${from} -> ${newest.version}${starterNote} for ${project}.`);
console.log(`Recorded "suite": "${newest.version}" in .claude/mendix-project.json.`);
console.log(`Next: run /reload-plugins (or start a new session) to load it, then commit .claude/mendix-project.json.\n`);
console.log(`What ${newest.version} brings:\n\n${whatsNew(newest.version)}`);
