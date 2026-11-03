// Which suite version is running, which is the newest release, and what the releases in between
// say. Used by the session-start check (suite-version.mjs) and the upgrade (skills/upgrade-suite).
//
// Releases are the repository's `mendix-agentic--v<version>` tags. The newest one is read with
// `git ls-remote`, which uses the machine's stored GitHub credential and never prompts. The
// changelog of a release is read from that tag through a small bare repository kept in the
// plugin's data folder, so nothing touches Claude Code's own marketplace clone.
//
// MENDIX_AGENTIC_REPO overrides the repository (tests point it at a local git repo).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const SUITE = "mendix-agentic";
export const TAG_PREFIX = `${SUITE}--v`;
const HERE_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CHECK_TTL_MS = 6 * 60 * 60 * 1000;
const FAILED_TTL_MS = 60 * 60 * 1000;

export function pluginRoot() {
  return path.resolve(process.env.CLAUDE_PLUGIN_ROOT || HERE_ROOT);
}

function manifest(root = pluginRoot()) {
  return JSON.parse(fs.readFileSync(path.join(root, ".claude-plugin", "plugin.json"), "utf8"));
}

export function runningVersion(root = pluginRoot()) {
  return manifest(root).version;
}

// Always this file's own plugin: a script run from another plugin's process may carry that
// plugin's CLAUDE_PLUGIN_ROOT.
export function repoUrl(root = HERE_ROOT) {
  if (process.env.MENDIX_AGENTIC_REPO) return process.env.MENDIX_AGENTIC_REPO;
  const repo = manifest(root).repository;
  const url = typeof repo === "string" ? repo : repo && repo.url;
  return url ? url.replace(/\/?$/, "").replace(/(\.git)?$/, ".git") : null;
}

export function configDir() {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
}

// Installed from a marketplace means Claude Code copied the plugin into its cache. Anything else
// (a --plugin-dir session, a laptop-folder marketplace) runs the files in place: a test copy,
// which follows the repository and has no release to be behind on.
export function pluginsDir() {
  return process.env.CLAUDE_CODE_PLUGIN_CACHE_DIR || path.join(configDir(), "plugins");
}

export function isInstalledCopy(root = pluginRoot()) {
  const cache = path.join(pluginsDir(), "cache") + path.sep;
  return (path.resolve(root) + path.sep).toLowerCase().startsWith(cache.toLowerCase());
}

export function dataDir() {
  const dir = process.env.CLAUDE_PLUGIN_DATA || path.join(pluginsDir(), "data", "mendix-agentic-mendix-agentic");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const parts = (v) => String(v).split(/[.+-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);
export function compareVersions(a, b) {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

function git(args, timeout = 15000) {
  const r = spawnSync("git", args, {
    encoding: "utf8",
    timeout,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" },
    windowsHide: true,
  });
  if (r.status !== 0) throw new Error((r.stderr || r.error?.message || `git ${args[0]} failed`).trim());
  return r.stdout;
}

// The newest release: { version, tag }. Throws when the repository can't be reached.
export function newestRelease({ url = repoUrl(), timeout } = {}) {
  if (!url) throw new Error("the plugin names no repository");
  const versions = git(["ls-remote", "--tags", "--refs", url, `refs/tags/${TAG_PREFIX}*`], timeout)
    .split("\n")
    .map((line) => (line.match(new RegExp(`refs/tags/${TAG_PREFIX}(\\d+\\.\\d+\\.\\d+)$`)) || [])[1])
    .filter(Boolean)
    .sort(compareVersions);
  if (!versions.length) throw new Error(`no ${TAG_PREFIX}* tags in ${url}`);
  const version = versions[versions.length - 1];
  return { version, tag: `${TAG_PREFIX}${version}` };
}

// How a project declares the suite's marketplace: its source object, or null when it doesn't.
export function declaredSource(project) {
  for (const f of [".claude/settings.local.json", ".claude/settings.json"]) {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(project, f), "utf8"));
      const m = s.extraKnownMarketplaces && s.extraKnownMarketplaces[SUITE];
      if (m && m.source) return m.source;
    } catch {}
  }
  return null;
}

// The same, remembered for a few hours so a session start stays quick. null when GitHub can't be
// read (offline, or no stored credential for the private repo); a failure is remembered for an
// hour so every start doesn't wait on it again.
export function newestReleaseCached({ timeout = 6000 } = {}) {
  const file = path.join(dataDir(), "newest-release.json");
  const url = repoUrl();
  try {
    const c = JSON.parse(fs.readFileSync(file, "utf8"));
    if (c.url === url && Date.now() - c.checkedAt < (c.release ? CHECK_TTL_MS : FAILED_TTL_MS)) return c.release;
  } catch {}
  try {
    const release = newestRelease({ url, timeout });
    fs.writeFileSync(file, JSON.stringify({ url, checkedAt: Date.now(), release }));
    return release;
  } catch {
    try { fs.writeFileSync(file, JSON.stringify({ url, checkedAt: Date.now(), release: null })); } catch {}
    return null;
  }
}

// The suite's CHANGELOG.md as released in `tag`, cached per tag. null when it can't be read.
export function releasedChangelog(tag, { url = repoUrl(), timeout = 10000 } = {}) {
  const dir = dataDir();
  const cached = path.join(dir, `changelog-${tag}.md`);
  try { return fs.readFileSync(cached, "utf8"); } catch {}
  try {
    const bare = path.join(dir, "releases.git");
    if (!fs.existsSync(path.join(bare, "HEAD"))) git(["init", "--bare", "-q", bare]);
    git(["-C", bare, "fetch", "-q", "--depth", "1", url, `+refs/tags/${tag}:refs/tags/${tag}`], timeout);
    const text = git(["-C", bare, "show", `${tag}:plugins/${SUITE}/CHANGELOG.md`]);
    fs.writeFileSync(cached, text);
    return text;
  } catch {
    return null;
  }
}

// The changelog sections for versions after `from`, up to and including `to`, newest first.
export function sectionsBetween(changelog, from, to) {
  const out = [];
  const re = /^## (\d+\.\d+\.\d+)[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/gm;
  for (const m of changelog.matchAll(re)) {
    if (compareVersions(m[1], from) > 0 && compareVersions(m[1], to) <= 0) {
      out.push({ version: m[1], heading: m[0].split("\n")[0].replace(/^## /, ""), body: m[2].trim() });
    }
  }
  return out;
}

// One line per bullet: its bold lead if it has one, else its first sentence.
export function headlines(body, max = 6) {
  const bullets = body.split(/^- /m).slice(1).map((b) => b.replace(/\s+/g, " ").trim());
  const lines = bullets.map((b) => {
    const bold = b.match(/^\*\*(.+?)\*\*/);
    const text = bold ? bold[1] : b.split(/(?<=[.:;])\s/)[0];
    return text.length > 140 ? text.slice(0, 137) + "..." : text;
  });
  return lines.length > max ? [...lines.slice(0, max), `and ${lines.length - max} more`] : lines;
}
