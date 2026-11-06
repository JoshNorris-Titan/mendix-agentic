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
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const SUITE = "mendix-agentic";
export const TAG_PREFIX = `${SUITE}--v`;
const HERE_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// The check runs in the background, so it can be frequent: a release reaches the session after
// the first check that sees it, within about an hour.
const CHECK_TTL_MS = 60 * 60 * 1000;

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

function git(args, timeout = 30000) {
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

// GitHub is slow from here (about 6 s to list tags, 15 s or more to read a changelog), so a session
// start never waits on it. The hook reads what an earlier refresh remembered and, when that is
// stale (an hour old), starts a detached refresh (`node suite-release.mjs --refresh`) for the next
// start to use.
const cacheFile = () => path.join(dataDir(), "newest-release.json");

export function cachedRelease() {
  try {
    const c = JSON.parse(fs.readFileSync(cacheFile(), "utf8"));
    if (c.url !== repoUrl()) return { release: null, stale: true };
    return { release: c.release, stale: Date.now() - c.checkedAt >= CHECK_TTL_MS };
  } catch {
    return { release: null, stale: true };
  }
}

export function cachedChangelog(tag) {
  try { return fs.readFileSync(path.join(dataDir(), `changelog-${tag}.md`), "utf8"); } catch { return null; }
}

// Looks the newest release up now, remembers it (or the failure), and reads its changelog.
export function refresh({ timeout = 30000 } = {}) {
  const url = repoUrl();
  let release = null;
  let failed = false;
  try { release = newestRelease({ url, timeout }); } catch { failed = true; }
  // a failed look-up keeps what was known, so one bad check doesn't hide a "behind" notice
  if (failed) { const known = cachedRelease(); release = known.release; }
  fs.writeFileSync(cacheFile(), JSON.stringify({ url, checkedAt: Date.now(), release, failed }));
  if (release) releasedChangelog(release.tag, { url });
  return release;
}

// Starts refresh() in a detached process, at most once every ten minutes.
export function refreshInBackground() {
  const lock = path.join(dataDir(), "refresh-started");
  try { if (Date.now() - fs.statSync(lock).mtimeMs < 10 * 60 * 1000) return; } catch {}
  try {
    fs.writeFileSync(lock, String(Date.now()));
    spawn(process.execPath, [fileURLToPath(import.meta.url), "--refresh"], {
      detached: true, stdio: "ignore", windowsHide: true, env: process.env,
    }).unref();
  } catch {}
}

// The suite's CHANGELOG.md as released in `tag`, cached per tag. null when it can't be read. Only
// that one file's contents are downloaded (a partial fetch), not the release's other files.
export function releasedChangelog(tag, { url = repoUrl(), timeout = 120000 } = {}) {
  const cached = cachedChangelog(tag);
  if (cached) return cached;
  try {
    const bare = path.join(dataDir(), "releases.git");
    if (!fs.existsSync(path.join(bare, "HEAD"))) git(["init", "--bare", "-q", bare]);
    // configured every time, so a repo left half set up (an interrupted first run) recovers
    try { git(["-C", bare, "remote", "set-url", "origin", url]); } catch { git(["-C", bare, "remote", "add", "origin", url]); }
    git(["-C", bare, "config", "remote.origin.promisor", "true"]);
    git(["-C", bare, "config", "remote.origin.partialclonefilter", "blob:none"]);
    git(["-C", bare, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", `+refs/tags/${tag}:refs/tags/${tag}`], timeout);
    const text = git(["-C", bare, "show", `${tag}:plugins/${SUITE}/CHANGELOG.md`], timeout);
    // written whole, then renamed, so a killed refresh never leaves half a changelog behind
    const file = path.join(dataDir(), `changelog-${tag}.md`);
    fs.writeFileSync(`${file}.part`, text);
    fs.renameSync(`${file}.part`, file);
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

// A period that ends a sentence, not one that ends an abbreviation ("e.g.", "i.e.", "etc.") or an ellipsis.
const FULL_STOP = String.raw`(?<!\.|\b[A-Za-z]\.[A-Za-z]|\b(?:etc|vs|al|approx|incl|cf))\.`;
// One line per bullet: its bold lead if it has one, else its first sentence, without the colon, semicolon,
// comma or full stop that ends it (a list joins them with "; ", and "Upgrading is one step:;" reads badly).
// A "?" or "!" stays, and so does an abbreviation's period.
export function headlines(body, max = 6) {
  const bullets = body.split(/^- /m).slice(1).map((b) => b.replace(/\s+/g, " ").trim());
  const lines = bullets.map((b) => {
    const bold = b.match(/^\*\*(.+?)\*\*/);
    const first = bold ? bold[1] : b.split(new RegExp(`(?<=[:;?!]|${FULL_STOP})\\s`))[0];
    const text = first.replace(/\s*[:;,]+$/, "").replace(new RegExp(`${FULL_STOP}$`), "");
    return text.length > 140 ? text.slice(0, 137) + "..." : text;
  });
  return lines.length > max ? [...lines.slice(0, max), `and ${lines.length - max} more`] : lines;
}

// What the newer releases bring, as one sentence per version, each naming its version once:
// "New in 1.1.0: A; B; and 2 more. In 1.0.1: C." ("" when there's nothing to say.) At most
// `perVersion` headlines from each and `versions` versions (newest first); further versions become
// one "And N earlier releases." (SPB-116)
export function newsLine(sections, { perVersion = 3, versions = 3 } = {}) {
  const parts = sections
    .map((s) => ({ version: s.version, lines: headlines(s.body, perVersion) }))
    .filter((s) => s.lines.length)
    .map((s, i) => `${i ? "In" : "New in"} ${s.version}: ${s.lines.join("; ")}`.replace(/([^.?!])$/, "$1."));
  if (parts.length <= versions) return parts.join(" ");
  const rest = parts.length - versions;
  return [...parts.slice(0, versions), `And ${rest} earlier release${rest === 1 ? "" : "s"}.`].join(" ");
}

const real = (p) => { try { return fs.realpathSync(p).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
if (process.argv[2] === "--refresh" && process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) refresh();
