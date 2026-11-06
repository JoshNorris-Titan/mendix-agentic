// The session-start version check (hooks/suite-version.mjs) and the upgrade (skills/upgrade-suite).
// A local git repo stands in for GitHub (MENDIX_AGENTIC_REPO), a temp folder for ~/.claude
// (CLAUDE_CONFIG_DIR), and a small script for the `claude` command (MENDIX_AGENTIC_CLAUDE).
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { headlines, newsLine, sectionsBetween } from "../hooks/suite-release.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = path.join(ROOT, "hooks", "suite-version.mjs");
const RELEASE = path.join(ROOT, "hooks", "suite-release.mjs");
const UPGRADE = path.join(ROOT, "skills", "upgrade-suite", "scripts", "upgrade.mjs");
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();

const CHANGELOG_100 = "# Changelog\n\n## 1.0.0 (2026-11-03)\n\n- **The split.** Old news.\n";
const CHANGELOG_110 =
  "# Changelog\n\n## 1.1.0 (2026-11-04)\n\n- **Projects hear when they are behind.** A session start says so.\n" +
  "- The upgrade is one step: a long tail that is not a bold lead. Second sentence.\n\n" +
  "## 1.0.0 (2026-11-03)\n\n- **The split.** Old news.\n";

function setup({ installed = "1.0.0", inCache = true, recorded, source = { source: "github", repo: "JoshNorris-Titan/mendix-agentic", ref: "release" }, starter = false } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mx-suite-"));
  const remote = path.join(tmp, "remote");
  fs.mkdirSync(path.join(remote, "plugins", "mendix-agentic"), { recursive: true });
  git(remote, "init", "-q", "-b", "main");
  git(remote, "config", "user.email", "t@example.com");
  git(remote, "config", "user.name", "Test");
  const log = path.join(remote, "plugins", "mendix-agentic", "CHANGELOG.md");
  fs.writeFileSync(log, CHANGELOG_100);
  git(remote, "add", "-A"); git(remote, "commit", "-qm", "1.0.0"); git(remote, "tag", "mendix-agentic--v1.0.0");
  fs.writeFileSync(log, CHANGELOG_110);
  git(remote, "commit", "-qam", "1.1.0"); git(remote, "tag", "mendix-agentic--v1.1.0");
  git(remote, "tag", "mendix-starter--v9.0.0");

  const config = path.join(tmp, "config");
  const plugin = inCache ? path.join(config, "plugins", "cache", "mendix-agentic", "mendix-agentic", installed) : path.join(tmp, "repo", "plugins", "mendix-agentic");
  fs.mkdirSync(path.join(plugin, ".claude-plugin"), { recursive: true });
  fs.writeFileSync(path.join(plugin, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "mendix-agentic", version: installed }));

  const proj = path.join(tmp, "proj");
  fs.mkdirSync(path.join(proj, ".claude"), { recursive: true });
  const pj = { _comment: "keep me", name: "Demo" };
  if (recorded) pj.suite = recorded;
  fs.writeFileSync(path.join(proj, ".claude", "mendix-project.json"), JSON.stringify(pj, null, 2) + "\n");
  fs.writeFileSync(path.join(proj, ".claude", "settings.json"), JSON.stringify({ extraKnownMarketplaces: { "mendix-agentic": { source } } }, null, 2));
  const entry = (v) => ({ scope: "project", projectPath: proj, installPath: plugin, version: v });
  const plugins = { "mendix-agentic@mendix-agentic": [entry(installed)] };
  if (starter) plugins["mendix-starter@mendix-agentic"] = [entry("1.0.0")];
  fs.mkdirSync(path.join(config, "plugins"), { recursive: true });
  fs.writeFileSync(path.join(config, "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins }, null, 2));

  // Stand-in for `claude`: logs its arguments; `plugin update mendix-agentic@...` moves the install to FAKE_TO.
  const fake = path.join(tmp, "fake-claude.mjs");
  fs.writeFileSync(fake, `
import fs from "node:fs"; import path from "node:path";
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(path.join(tmp, "claude-calls.txt"))}, args.join(" ") + "\\n");
if (args[0] === "plugin" && args[1] === "update" && args[2] === "mendix-agentic@mendix-agentic" && process.env.FAKE_TO) {
  const f = path.join(process.env.CLAUDE_CONFIG_DIR, "plugins", "installed_plugins.json");
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  j.plugins["mendix-agentic@mendix-agentic"][0].version = process.env.FAKE_TO;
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
  };
  return {
    tmp, proj, env, remote,
    calls: () => { try { return fs.readFileSync(path.join(tmp, "claude-calls.txt"), "utf8"); } catch { return ""; } },
    projectFile: () => JSON.parse(fs.readFileSync(path.join(proj, ".claude", "mendix-project.json"), "utf8")),
    done: () => fs.rmSync(tmp, { recursive: true, force: true }),
  };
}

// What the background refresh does, run in the foreground so the hook run after it sees the result.
function refresh(w) {
  const r = spawnSync("node", [RELEASE, "--refresh"], { encoding: "utf8", env: w.env });
  assert.equal(r.status, 0, r.stderr);
}

function hook(w, { refreshFirst = true, source = "startup" } = {}) {
  if (refreshFirst) refresh(w);
  const r = spawnSync("node", [HOOK], { input: JSON.stringify({ source }), encoding: "utf8", env: w.env });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
}

function upgrade(w, ...args) {
  return spawnSync("node", [UPGRADE, ...args], { encoding: "utf8", env: w.env });
}

test("a project behind the newest release is told so, with what the newer release brings", () => {
  const w = setup();
  try {
    const out = hook(w);
    assert.match(out.systemMessage, /this project is on 1\.0\.0; 1\.1\.0 is out/);
    // SPB-116: the version is named once, and a headline drops the colon that ended it
    assert.match(out.systemMessage, /New in 1\.1\.0: Projects hear when they are behind; The upgrade is one step\. To move up/);
    assert.equal(out.systemMessage.match(/1\.1\.0/g).length, 2, out.systemMessage);
    assert.equal(out.hookSpecificOutput.hookEventName, "SessionStart");
    assert.match(out.hookSpecificOutput.additionalContext, /## 1\.1\.0 \(2026-11-04\)/);
    assert.doesNotMatch(out.hookSpecificOutput.additionalContext, /Old news/);
    assert.match(out.hookSpecificOutput.additionalContext, /Don't upgrade unless he asks/);
  } finally { w.done(); }
});

test("SPB-116: the news names each version once, drops a bold lead's colon, and never puts a version before 'and N more'", () => {
  const log =
    "## 1.2.0 (x)\n\n- **Projects stay on their version.** a\n- **Upgrading is one step:** b\n" +
    "- **What a project must do:** c\n- **A fourth.** d\n- **A fifth.** e\n\n" +
    "## 1.1.1 (y)\n\n- A plain bullet that runs on: and on. Second.\n\n## 1.1.0 (z)\n\n- **Old.** o\n";
  const line = newsLine(sectionsBetween(log, "1.1.0", "1.2.0"));
  assert.equal(line,
    "New in 1.2.0: Projects stay on their version; Upgrading is one step; What a project must do; and 2 more. " +
    "In 1.1.1: A plain bullet that runs on.");
  assert.doesNotMatch(line, /:;|\d: and \d+ more/);
  assert.deepEqual(headlines("- **Lead:** x\n- **Lead.** y\n"), ["Lead", "Lead"]);
  // review: an abbreviation keeps its period, "?" and "!" stay, and nothing gets a period after them
  assert.deepEqual(
    headlines("- **Pages, flows, etc.** x\n- **Why upgrade?** y\n- **Done!** z\n- Use one, e.g. the starter. More.\n- **Wait...** w\n"),
    ["Pages, flows, etc.", "Why upgrade?", "Done!", "Use one, e.g. the starter", "Wait..."]);
  assert.equal(newsLine([{ version: "1.3.0", body: "- **Plain.** a\n- **Why upgrade?** y\n" }]), "New in 1.3.0: Plain; Why upgrade?");
  assert.equal(newsLine([{ version: "1.3.0", body: "- **Done!** a\n" }]), "New in 1.3.0: Done!");
  assert.equal(newsLine([{ version: "1.3.0", body: "- **Pages, flows, etc.** a\n" }]), "New in 1.3.0: Pages, flows, etc.");
  assert.equal(newsLine([]), "");
  const many = [5, 4, 3, 2, 1].map((n) => ({ version: `1.${n}.0`, body: "- **X.** y" }));
  assert.equal(newsLine(many), "New in 1.5.0: X. In 1.4.0: X. In 1.3.0: X. And 2 earlier releases.");
});

test("a project on the newest release hears nothing", () => {
  const w = setup({ installed: "1.1.0", recorded: "1.1.0" });
  try { assert.equal(hook(w), null); } finally { w.done(); }
});

test("a test copy running the repository's files hears nothing", () => {
  const w = setup({ inCache: false });
  try { assert.equal(hook(w), null); } finally { w.done(); }
});

test("an unreachable repository is silent, not an error", () => {
  const w = setup();
  try {
    w.env.MENDIX_AGENTIC_REPO = path.join(w.tmp, "no-such-repo");
    assert.equal(hook(w), null);
  } finally { w.done(); }
});

test("the newest release is remembered between session starts", () => {
  const w = setup();
  try {
    assert.match(hook(w).systemMessage, /1\.1\.0 is out/);
    git(w.remote, "tag", "mendix-agentic--v1.2.0");
    assert.match(hook(w, { refreshFirst: false }).systemMessage, /1\.1\.0 is out/);
  } finally { w.done(); }
});

test("with nothing remembered, a session start says nothing and refreshes in the background", async () => {
  const w = setup();
  try {
    assert.equal(hook(w, { refreshFirst: false }), null);
    const log = path.join(w.tmp, "data", "changelog-mendix-agentic--v1.1.0.md");
    for (let i = 0; i < 100 && !fs.existsSync(log); i++) await new Promise((r) => setTimeout(r, 200));
    const cache = JSON.parse(fs.readFileSync(path.join(w.tmp, "data", "newest-release.json"), "utf8"));
    assert.equal(cache.release.version, "1.1.0");
    assert.match(hook(w, { refreshFirst: false }).systemMessage, /1\.1\.0 is out\. New in 1\.1\.0: Projects hear/);
  } finally { w.done(); }
});

test("a recorded version that isn't the loaded one is pointed out", () => {
  const w = setup({ installed: "1.1.0", recorded: "1.0.0" });
  try {
    const out = hook(w);
    assert.match(out.systemMessage, /records suite 1\.0\.0 .* but 1\.1\.0 is loaded/);
    assert.doesNotMatch(out.systemMessage, /is out/);
  } finally { w.done(); }
});

test("--check says what an upgrade would do and changes nothing", () => {
  const w = setup({ recorded: "1.0.0" });
  try {
    const r = upgrade(w, "--check");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Installed: mendix-agentic 1\.0\.0\. Recorded: 1\.0\.0\. Newest release: 1\.1\.0\./);
    assert.match(r.stdout, /Projects hear when they are behind/);
    assert.equal(w.calls(), "");
    assert.equal(w.projectFile().suite, "1.0.0");
  } finally { w.done(); }
});

test("upgrade updates the install, records the version and shows what it brings", () => {
  const w = setup({ starter: true });
  try {
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(w.calls(), [
      "plugin marketplace update mendix-agentic",
      "plugin update mendix-agentic@mendix-agentic --scope project",
      "plugin update mendix-starter@mendix-agentic --scope project",
      "",
    ].join("\n"));
    const pj = w.projectFile();
    assert.equal(pj.suite, "1.1.0");
    assert.equal(pj._comment, "keep me");
    assert.match(r.stdout, /Upgraded mendix-agentic 1\.0\.0 -> 1\.1\.0 \(and mendix-starter\)/);
    assert.match(r.stdout, /## 1\.1\.0 \(2026-11-04\)/);
    assert.doesNotMatch(r.stdout, /Old news/);
  } finally { w.done(); }
});

test("upgrade refuses when the install didn't move, and records nothing", () => {
  const w = setup({ recorded: "1.0.0" });
  try {
    w.env.FAKE_TO = "";
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /installed at 1\.0\.0, not 1\.1\.0/);
    assert.equal(w.projectFile().suite, "1.0.0");
  } finally { w.done(); }
});

test("upgrade refuses a test copy that loads the suite from a folder", () => {
  const w = setup({ source: { source: "directory", path: "C:/x/mendix-agentic" } });
  try {
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /nothing to upgrade/);
    assert.equal(w.calls(), "");
  } finally { w.done(); }
});

test("a project still declaring a laptop-folder marketplace is told to switch, not to upgrade", () => {
  const w = setup({ source: { source: "directory", path: "C:/x/mendix-agentic" } });
  try {
    const out = hook(w);
    assert.match(out.systemMessage, /declares the suite's marketplace as C:\/x\/mendix-agentic, not the GitHub release branch/);
    assert.doesNotMatch(out.systemMessage, /is out/);
  } finally { w.done(); }
});

test("a project that doesn't declare the marketplace hears nothing", () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.proj, ".claude", "settings.json"), "{}");
    assert.equal(hook(w), null);
  } finally { w.done(); }
});

test("an unreachable repository is remembered, so the next start doesn't wait on it", () => {
  const w = setup();
  try {
    w.env.MENDIX_AGENTIC_REPO = path.join(w.tmp, "no-such-repo");
    assert.equal(hook(w), null);
    const cache = JSON.parse(fs.readFileSync(path.join(w.tmp, "data", "newest-release.json"), "utf8"));
    assert.equal(cache.release, null);
  } finally { w.done(); }
});

test("the version is recorded in a one-line project file too, at the top level", () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.proj, ".claude", "mendix-project.json"), '{"name":"x","tests":{"suite":"Core"}}');
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    const pj = w.projectFile();
    assert.equal(pj.suite, "1.1.0");
    assert.equal(pj.tests.suite, "Core");
  } finally { w.done(); }
});

test("only the project-scope install counts", () => {
  const w = setup();
  try {
    const f = path.join(w.env.CLAUDE_CONFIG_DIR, "plugins", "installed_plugins.json");
    const j = JSON.parse(fs.readFileSync(f, "utf8"));
    j.plugins["mendix-agentic@mendix-agentic"].unshift({ scope: "local", projectPath: w.proj, version: "0.9.0" });
    fs.writeFileSync(f, JSON.stringify(j));
    const r = upgrade(w, "--check");
    assert.match(r.stdout, /Installed: mendix-agentic 1\.0\.0\./);
  } finally { w.done(); }
});

test("a project already on the newest release just gets it recorded", () => {
  const w = setup({ installed: "1.1.0" });
  try {
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /already on the newest release, 1\.1\.0/);
    assert.equal(w.projectFile().suite, "1.1.0");
    assert.equal(w.calls(), "");
  } finally { w.done(); }
});
