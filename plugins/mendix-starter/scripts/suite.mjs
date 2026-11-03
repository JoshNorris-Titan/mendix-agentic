#!/usr/bin/env node
// Runs a script from the mendix-agentic plugin (the suite) for the starter's setup steps, which
// need the suite's tools (app-run, read-unit, park, the unit-test runner, cloud-read, the hooks).
// The starter's own ${CLAUDE_PLUGIN_ROOT} is the starter, so it can't name a suite path directly.
//
//   node suite.mjs <path inside the suite> [args...]
//   node suite.mjs skills/studio-pro-authoring/scripts/app-run.mjs --restart
//   node suite.mjs --root            prints the suite's folder
//
// Where the suite is looked for, first match wins:
//   1. MENDIX_AGENTIC_ROOT
//   2. beside the starter in the repository (plugins/mendix-agentic)
//   3. the version this project chose, from installed_plugins.json: its project- or local-scope install
//      (CLAUDE_PROJECT_DIR), else a user-scope install
//   4. beside the starter in Claude Code's plugin cache (<cache>/<marketplace>/mendix-agentic/<version>),
//      highest version
//   5. any install path installed_plugins.json records for mendix-agentic
// stdin, stdout and stderr pass straight through, so a hook can be fed an event on stdin.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SUITE = "mendix-agentic";
const starterRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function isSuite(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, ".claude-plugin", "plugin.json"), "utf8")).name === SUITE;
  } catch {
    return false;
  }
}

const versionKey = (v) => v.split(/[.-]/).map((x) => (/^\d+$/.test(x) ? x.padStart(6, "0") : x)).join(".");

function fromCache() {
  const dir = path.join(starterRoot, "..", "..", SUITE);
  let names;
  try { names = fs.readdirSync(dir); } catch { return null; }
  const found = names.map((v) => path.join(dir, v)).filter(isSuite);
  found.sort((a, b) => versionKey(path.basename(b)).localeCompare(versionKey(path.basename(a))));
  return found[0] ?? null;
}

// onlyThisProject: the version this project chose: its project- or local-scope install (recorded with this
// projectPath), else a user-scope install (recorded with no projectPath). Otherwise any recorded install.
function fromInstalled(onlyThisProject) {
  const config = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
  let entries;
  try {
    const all = JSON.parse(fs.readFileSync(path.join(config, "plugins", "installed_plugins.json"), "utf8")).plugins ?? {};
    entries = Object.entries(all).filter(([key]) => key.split("@")[0] === SUITE).flatMap(([, list]) => list);
  } catch {
    return null;
  }
  const project = process.env.CLAUDE_PROJECT_DIR && path.resolve(process.env.CLAUDE_PROJECT_DIR).toLowerCase();
  const mine = entries.filter((e) => e.projectPath && path.resolve(e.projectPath).toLowerCase() === project);
  const userScope = entries.filter((e) => !e.projectPath);
  const pick = (onlyThisProject ? [...mine, ...userScope] : [...mine, ...entries]).find((e) => e.installPath && isSuite(e.installPath));
  return pick ? pick.installPath : null;
}

// A starter running from the repository (a directory marketplace, which Claude Code reads live) uses
// the suite beside it there. A starter running from the plugin cache uses the version this project
// installed before any other cached copy, so a newer copy left in the cache by an earlier install
// never runs in place of the version the project chose.
function findSuite() {
  const env = process.env.MENDIX_AGENTIC_ROOT;
  if (env && isSuite(env)) return path.resolve(env);
  const sibling = path.join(starterRoot, "..", SUITE);
  if (isSuite(sibling)) return path.resolve(sibling);
  return fromInstalled(true) ?? fromCache() ?? fromInstalled(false);
}

const [target, ...args] = process.argv.slice(2);
const root = findSuite();
if (!root) {
  console.error(`REFUSED: the ${SUITE} plugin was not found. The starter needs it: turn on ${SUITE}@${SUITE}, or set MENDIX_AGENTIC_ROOT to its folder.`);
  process.exit(2);
}
if (!target || target === "--root") {
  console.log(root);
  process.exit(target ? 0 : 1);
}
const script = path.join(root, target);
if (!path.resolve(script).startsWith(path.resolve(root) + path.sep) || !fs.existsSync(script)) {
  console.error(`REFUSED: ${target} is not a file in the ${SUITE} plugin (${root}).`);
  process.exit(2);
}
const result = spawnSync(process.execPath, [script, ...args], { stdio: "inherit" });
process.exit(result.status ?? 1);
