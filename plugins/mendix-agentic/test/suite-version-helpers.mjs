// Shared by the suite-version test files (suite-version.test.mjs and suite-version-review.test.mjs).
// Not a test file itself. A local git repo stands in for GitHub (MENDIX_AGENTIC_REPO), a temp folder for ~/.claude
// (CLAUDE_CONFIG_DIR), and a small script for the `claude` command (MENDIX_AGENTIC_CLAUDE). Nothing here reaches
// GitHub.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const HOOK = path.join(ROOT, "hooks", "suite-version.mjs");
export const RELEASE = path.join(ROOT, "hooks", "suite-release.mjs");
export const UPGRADE = path.join(ROOT, "skills", "upgrade-suite", "scripts", "upgrade.mjs");
export const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();

export const CHANGELOG_100 = "# Changelog\n\n## 1.0.0 (2026-11-03)\n\n- **The split.** Old news.\n";
export const CHANGELOG_110 =
  "# Changelog\n\n## 1.1.0 (2026-11-04)\n\n- **Projects hear when they are behind.** A session start says so.\n" +
  "- The upgrade is one step: a long tail that is not a bold lead. Second sentence.\n\n" +
  "## 1.0.0 (2026-11-03)\n\n- **The split.** Old news.\n";
export const CHANGELOG_120 = CHANGELOG_110.replace("# Changelog\n\n", "# Changelog\n\n## 1.2.0 (2026-11-05)\n\n- **Even newer.** x\n\n");

export const GITHUB_SOURCE = { source: "github", repo: "JoshNorris-Titan/mendix-agentic", ref: "release" };

// The two releases, made once for a test file and copied for each test: some 20 git commands that a busy machine took most of
// a minute over, all tests together (SPB-311).
let releases = null;
function releasesRepo(remote) {
  if (!releases) {
    releases = fs.mkdtempSync(path.join(os.tmpdir(), "mx-suite-releases-"));
    process.on("exit", () => fs.rmSync(releases, { recursive: true, force: true, maxRetries: 5 }));
    makeReleases(releases);
  }
  fs.cpSync(releases, remote, { recursive: true });
}
function makeReleases(remote) {
  fs.mkdirSync(path.join(remote, "plugins", "mendix-agentic"), { recursive: true });
  git(remote, "init", "-q", "-b", "main");
  git(remote, "config", "user.email", "t@example.com");
  git(remote, "config", "user.name", "Test");
  git(remote, "config", "commit.gpgsign", "false");
  git(remote, "config", "tag.gpgsign", "false");
  git(remote, "config", "core.autocrlf", "false");
  const log = path.join(remote, "plugins", "mendix-agentic", "CHANGELOG.md");
  fs.writeFileSync(log, CHANGELOG_100);
  git(remote, "add", "-A"); git(remote, "commit", "-qm", "1.0.0"); git(remote, "tag", "mendix-agentic--v1.0.0");
  fs.writeFileSync(log, CHANGELOG_110);
  git(remote, "commit", "-qam", "1.1.0"); git(remote, "tag", "mendix-agentic--v1.1.0");
  git(remote, "tag", "mendix-starter--v9.0.0");
}

export function setup({ installed = "1.0.0", inCache = true, recorded, source = GITHUB_SOURCE, starter = false, starterVersion = "1.0.0", projectJson } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mx-suite-"));
  const remote = path.join(tmp, "remote"), log = path.join(remote, "plugins", "mendix-agentic", "CHANGELOG.md");
  releasesRepo(remote);

  const config = path.join(tmp, "config");
  const plugin = inCache ? path.join(config, "plugins", "cache", "mendix-agentic", "mendix-agentic", installed) : path.join(tmp, "repo", "plugins", "mendix-agentic");
  fs.mkdirSync(path.join(plugin, ".claude-plugin"), { recursive: true });
  fs.writeFileSync(path.join(plugin, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "mendix-agentic", version: installed }));

  const proj = path.join(tmp, "proj");
  fs.mkdirSync(path.join(proj, ".claude"), { recursive: true });
  const pj = { _comment: "keep me", name: "Demo" };
  if (recorded) pj.suite = recorded;
  const pjFile = path.join(proj, ".claude", "mendix-project.json");
  fs.writeFileSync(pjFile, projectJson ?? JSON.stringify(pj, null, 2) + "\n");
  fs.writeFileSync(path.join(proj, ".claude", "settings.json"), JSON.stringify({ extraKnownMarketplaces: { "mendix-agentic": { source } } }, null, 2));
  const entry = (v) => ({ scope: "project", projectPath: proj, installPath: plugin, version: v });
  const plugins = { "mendix-agentic@mendix-agentic": [entry(installed)] };
  if (starter) plugins["mendix-starter@mendix-agentic"] = [entry(starterVersion)];
  fs.mkdirSync(path.join(config, "plugins"), { recursive: true });
  fs.writeFileSync(path.join(config, "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins }, null, 2));

  // Stand-in for `claude`: logs its arguments and what it was started with; `plugin update mendix-agentic@...`
  // moves the install to FAKE_TO, and the starter's to FAKE_STARTER_TO; FAKE_FAIL names a subcommand ("marketplace" or "update") that fails.
  const fake = path.join(tmp, "fake-claude.mjs");
  fs.writeFileSync(fake, `
import fs from "node:fs"; import path from "node:path";
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(path.join(tmp, "claude-calls.txt"))}, args.join(" ") + "\\n");
fs.appendFileSync(${JSON.stringify(path.join(tmp, "claude-env.txt"))}, JSON.stringify({ cwd: process.cwd(), GIT_DIR: process.env.GIT_DIR ?? null, GIT_WORK_TREE: process.env.GIT_WORK_TREE ?? null, NoDefaultCurrentDirectoryInExePath: process.env.NoDefaultCurrentDirectoryInExePath ?? null, GIT_TERMINAL_PROMPT: process.env.GIT_TERMINAL_PROMPT ?? null, GCM_INTERACTIVE: process.env.GCM_INTERACTIVE ?? null }) + "\\n");
if (process.env.FAKE_FAIL && args[1] === process.env.FAKE_FAIL) { console.error("stand-in failure"); process.exit(1); }
if (args[0] === "plugin" && args[1] === "update" && args[2] === "mendix-agentic@mendix-agentic" && process.env.FAKE_TO) {
  const f = path.join(process.env.CLAUDE_CONFIG_DIR, "plugins", "installed_plugins.json");
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  j.plugins["mendix-agentic@mendix-agentic"][0].version = process.env.FAKE_TO;
  fs.writeFileSync(f, JSON.stringify(j));
}
if (args[0] === "plugin" && args[1] === "update" && args[2] === "mendix-starter@mendix-agentic" && process.env.FAKE_STARTER_TO) {
  const f = path.join(process.env.CLAUDE_CONFIG_DIR, "plugins", "installed_plugins.json");
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  if (process.env.FAKE_STARTER_TO === "GONE") delete j.plugins["mendix-starter@mendix-agentic"];
  else j.plugins["mendix-starter@mendix-agentic"][0].version = process.env.FAKE_STARTER_TO;
  fs.writeFileSync(f, JSON.stringify(j));
}
`);
  const env = {
    ...process.env,
    CLAUDE_CONFIG_DIR: config,
    CLAUDE_PLUGIN_ROOT: plugin,
    CLAUDE_PLUGIN_DATA: path.join(tmp, "data"),
    CLAUDE_PROJECT_DIR: proj,
    MENDIX_AGENTIC_REPO: remote,
    MENDIX_AGENTIC_CLAUDE: `node "${fake}"`,
    FAKE_TO: "1.1.0",
    FAKE_STARTER_TO: "9.0.0",
  };
  delete env.CLAUDE_CODE_PLUGIN_CACHE_DIR;
  delete env.MENDIX_AGENTIC_CLAUDE_TIMEOUT_MS;
  return {
    tmp, proj, env, remote, log, pjFile, plugin, fake,
    data: path.join(tmp, "data"),
    cacheFile: path.join(tmp, "data", "mendix-agentic-newest-release.json"),
    calls: () => { try { return fs.readFileSync(path.join(tmp, "claude-calls.txt"), "utf8"); } catch { return ""; } },
    claudeEnv: () => { try { return fs.readFileSync(path.join(tmp, "claude-env.txt"), "utf8").trim().split("\n").map((l) => JSON.parse(l)); } catch { return []; } },
    // releases 1.2.0: the changelog commit and its tag
    release120: () => {
      fs.writeFileSync(log, CHANGELOG_120);
      git(remote, "commit", "-qam", "1.2.0"); git(remote, "tag", "mendix-agentic--v1.2.0");
    },
    projectText: () => fs.readFileSync(pjFile, "utf8"),
    projectFile: () => JSON.parse(fs.readFileSync(pjFile, "utf8").replace(/^﻿/, "")),
    // a background refresh may still hold the data folder for a moment
    done: () => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }),
  };
}

// What the background refresh does, run in the foreground so the hook run after it sees the result.
export function refresh(w) {
  const r = spawnSync(process.execPath, [RELEASE, "--refresh"], { encoding: "utf8", env: w.env });
  assert.equal(r.status, 0, r.stderr);
}

export function hook(w, { refreshFirst = true, source = "startup" } = {}) {
  if (refreshFirst) refresh(w);
  const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ source }), encoding: "utf8", env: w.env });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
}

export const upgrade = (w, ...args) => spawnSync(process.execPath, [UPGRADE, ...args], { encoding: "utf8", env: w.env });

export const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
