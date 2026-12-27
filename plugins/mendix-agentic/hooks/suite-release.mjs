// Which suite version is running, which is the newest release, and what the releases in between
// say. Used by the session-start check (suite-version.mjs) and the upgrade (skills/upgrade-suite).
//
// Releases are the repository's `mendix-agentic--v<version>` tags. The newest one is read with
// `git ls-remote`, which uses the machine's stored GitHub credential and never prompts. The
// changelog of a release is read from that tag through a small bare repository kept in the
// plugin's data folder, so nothing touches Claude Code's own marketplace clone.
//
// MENDIX_AGENTIC_REPO overrides the repository (tests point it at a local git repo).
//
// This brought in the fixes studio-agentic's two review rounds made to its copy of this file (its SAG-055 and
// SAG-174): git runs without inherited GIT_* variables, a stale lock in the releases repository is recovered,
// versions are parsed strictly, and every file in the data folder is named for this plugin.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const SUITE = "mendix-agentic";
export const STARTER = "mendix-starter";
export const TAG_PREFIX = `${SUITE}--v`;
export const PROJECT_FILE = path.join(".claude", "mendix-project.json");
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

// This project's own install of a plugin ({ version, ... }, its version as the plain release), or null.
export function installedIn(project, plugin) {
  const all = (readJson(path.join(pluginsDir(), "installed_plugins.json")) || {}).plugins || {}, here = path.resolve(project).toLowerCase();
  const mine = (all[`${plugin}@${SUITE}`] || []).find((e) => e.scope === "project" && e.projectPath && path.resolve(e.projectPath).toLowerCase() === here);
  return mine ? { ...mine, version: plainVersion(mine.version) } : null;
}

// The plugin's data folder: CLAUDE_PLUGIN_DATA when it is an absolute path, else Claude Code's
// default for this plugin. A relative value would land in the project, so it is ignored. Every
// name this file keeps there starts with "mendix-agentic", so a data folder shared by mistake with
// another plugin (studio-agentic keeps studio-agentic-releases.git and the like) is never read,
// rewritten or deleted. Earlier releases used unprefixed names
// (newest-release.json, releases.git, changelog-<tag>.md); those are no longer read, and are left
// where they are.
export function dataDir() {
  const env = process.env.CLAUDE_PLUGIN_DATA;
  const dir = env && path.isAbsolute(env) ? env : path.join(pluginsDir(), "data", `${SUITE}-${SUITE}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
export const CACHE_NAME = `${SUITE}-newest-release.json`;
export const REFRESH_STAMP = `${SUITE}-refresh-started`;
export const RELEASES_REPO = `${SUITE}-releases.git`;
// Beside the releases repository, not inside it: written before `git init`, so a
// folder of that name that this code didn't make is never initialised over, fetched into or
// deleted, and a delete that stops halfway can't take the mark with it.
export const RELEASES_OWNER = `${SUITE}-releases.owner`;
// Held (created exclusively) while a reader uses the releases repository, so two refreshes never
// fetch into it or delete it at the same time.
export const RELEASES_LOCK = `${SUITE}-releases.lock`;
// A lock older than this, or whose process has gone, was left by a reader that died. Longer than a
// read can take (its git steps are capped at 30 s and 120 s each).
const LOCK_STALE_MS = 10 * 60 * 1000;

// "X.Y" or "X.Y.Z", optionally followed by "-pre" or "+build" (ignored), as three numbers; null
// when it isn't a version at all ("1.0" is 1.0.0; "abc", "1", "1-2" and "2026-11-07" are unknown,
// never equal to anything).
export function parseVersion(v) {
  const m = String(v ?? "").trim().match(/^v?(\d+)\.(\d+)(?:\.(\d+))?(?:[-+][0-9A-Za-z.+-]*)?$/);
  return m ? [m[1], m[2], m[3] ?? "0"].map(Number) : null;
}

// Exactly "X.Y.Z": the only form a project records as its "suite".
export const isStrictVersion = (v) => typeof v === "string" && /^\d+\.\d+\.\d+$/.test(v);

// The release an installed version is. A plugin another one depends on (the suite, once the starter is installed too) is picked by
// its release tag, and Claude Code records it with that commit's first 12 characters: 3.5.0-c8a6225ef04e is 3.5.0 (its docs,
// plugins/dependencies, "Confirm the resolved version"; SPB-274). Only that exact form is taken off: a pre-release (3.5.0-beta.1)
// stays as it is, so it never passes for the release or gets recorded as one. Anything else comes back unchanged.
export const plainVersion = (v) => (typeof v === "string" ? v.replace(/^(\d+\.\d+\.\d+)-[0-9a-f]{12}$/, "$1") : v);

// < 0, 0 or > 0 as a is older, the same as, or newer than b; NaN when either isn't a version, so
// every comparison with it (> 0, <= 0, === 0) is false.
export function compareVersions(a, b) {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  if (!x || !y) return NaN;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

// Whether an installed version is behind a release: lower, a pre-release of exactly that one, or not readable.
export const isBehind = (version, release) => {
  const c = compareVersions(release, version);
  return Number.isNaN(c) || c > 0 || (c === 0 && !isStrictVersion(version));
};

// A JSON file's text without a UTF-8 byte-order mark (Windows PowerShell 5.1 writes one).
export const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);
export function readJson(file) {
  try { return JSON.parse(stripBom(fs.readFileSync(file, "utf8"))); } catch { return null; }
}

// Environment variables that point git at a repository, its objects or its config, change how it
// finds one, or change the format of the repository `git init --bare` makes. A hook or script run
// from inside a git operation (a git hook, a rebase exec) inherits them, and git would then act on
// that repository instead of the one named on the command line (a refresh would rewrite another
// repository's origin and fetch tags into it). GIT_CONFIG_COUNT/KEY_n/VALUE_n and
// GIT_CONFIG_PARAMETERS inject config.
const GIT_REPO_VARS = new Set([
  "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_NAMESPACE", "GIT_CEILING_DIRECTORIES", "GIT_DISCOVERY_ACROSS_FILESYSTEM",
  "GIT_PREFIX", "GIT_SHALLOW_FILE", "GIT_QUARANTINE_PATH", "GIT_REPLACE_REF_BASE", "GIT_GRAFT_FILE",
  "GIT_NO_REPLACE_OBJECTS", "GIT_CONFIG", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT", "GIT_CONFIG_NOSYSTEM",
  "GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM", "GIT_INTERNAL_SUPER_PREFIX", "GIT_EXEC_PATH", "GIT_TEMPLATE_DIR",
  "GIT_DEFAULT_HASH", "GIT_DEFAULT_REF_FORMAT", "GIT_REF_STORAGE",
]);
// process.env without those (Windows names are case-insensitive, so compared upper-cased), for git
// and for anything that runs git (`claude plugin marketplace update`).
export function cleanGitEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    const K = k.toUpperCase();
    if (GIT_REPO_VARS.has(K) || /^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(K)) continue;
    out[k] = v;
  }
  return out;
}

function git(args, timeout = 30000) {
  const r = spawnSync("git", args, {
    encoding: "utf8",
    timeout,
    env: { ...cleanGitEnv(), GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" },
    windowsHide: true,
  });
  if (r.status !== 0) throw new Error((r.stderr || r.error?.message || `git ${args[0]} failed`).trim());
  return r.stdout;
}

// The newest release of the suite (or of another plugin in its repository): { version, tag }. Throws when the repository can't be reached.
export function newestRelease({ url = repoUrl(), timeout, plugin = SUITE } = {}) {
  const prefix = `${plugin}--v`;
  if (!url) throw new Error("the plugin names no repository");
  const versions = git(["ls-remote", "--tags", "--refs", url, `refs/tags/${prefix}*`], timeout)
    .split("\n")
    .map((line) => (line.trim().match(new RegExp(`refs/tags/${prefix}(\\d+\\.\\d+\\.\\d+)$`)) || [])[1])
    .filter(Boolean)
    .sort(compareVersions);
  if (!versions.length) throw new Error(`no ${prefix}* tags in ${url}`);
  const version = versions[versions.length - 1];
  return { version, tag: `${prefix}${version}` };
}

// How a project declares the suite's marketplace: its source object, or null when it doesn't.
export function declaredSource(project) {
  for (const f of [".claude/settings.local.json", ".claude/settings.json"]) {
    const s = readJson(path.join(project, f));
    const m = s && s.extraKnownMarketplaces && s.extraKnownMarketplaces[SUITE];
    if (m && m.source) return m.source;
  }
  return null;
}

// Readable for any declaration, including a bare string or an object with none of the usual fields.
export function describeSource(source) {
  if (typeof source === "string") return source;
  if (!source || typeof source !== "object") return JSON.stringify(source);
  const s = source.path || source.url || source.repo || source.source;
  return typeof s === "string" && s ? s : JSON.stringify(source);
}

// GitHub is slow from here (about 6 s to list tags, 15 s or more to read a changelog), so a session
// start never waits on it. The hook reads what an earlier refresh remembered and, when that is
// stale (an hour old), starts a detached refresh (`node suite-release.mjs --refresh`) for the next
// start to use.
const cacheFile = () => path.join(dataDir(), CACHE_NAME);
// "mendix-agentic--v1.2.0-changelog.md": starts with the plugin name like every other file here.
const changelogFile = (dir, tag) => path.join(dir, `${tag}-changelog.md`);

export function cachedRelease() {
  try {
    const c = JSON.parse(fs.readFileSync(cacheFile(), "utf8"));
    if (c.url !== repoUrl()) return { release: null, starter: null, stale: true };
    // no "starter" at all: written by a release that didn't look for it
    return { release: c.release, starter: c.starter ?? null, stale: c.starter === undefined || !(Date.now() - c.checkedAt < CHECK_TTL_MS) };
  } catch {
    return { release: null, starter: null, stale: true };
  }
}

export function cachedChangelog(tag) {
  try { return fs.readFileSync(changelogFile(dataDir(), tag), "utf8"); } catch { return null; }
}

// Looks the newest release up now, and the starter's, remembers them (or the failure), and reads the changelog.
export function refresh({ timeout = 30000 } = {}) {
  const url = repoUrl();
  let release = null;
  let failed = false;
  try { release = newestRelease({ url, timeout }); } catch { failed = true; }
  // a failed look-up keeps what was known, so one bad check doesn't hide a "behind" notice
  if (failed) release = cachedRelease().release;
  let starter = null;
  try { starter = newestRelease({ url, timeout, plugin: STARTER }); } catch { starter = cachedRelease().starter; }
  fs.writeFileSync(cacheFile(), JSON.stringify({ url, checkedAt: Date.now(), release, starter, failed }));
  if (release) releasedChangelog(release.tag, { url });
  return release;
}

// Starts refresh() in a detached process, at most once every ten minutes. Never throws: a data
// folder that can't be made only means no refresh, and the session start's other notices still
// print.
export function refreshInBackground() {
  try {
    const lock = path.join(dataDir(), REFRESH_STAMP);
    try { if (Date.now() - fs.statSync(lock).mtimeMs < 10 * 60 * 1000) return; } catch {}
    fs.writeFileSync(lock, String(Date.now()));
    spawn(process.execPath, [fileURLToPath(import.meta.url), "--refresh"], {
      detached: true, stdio: "ignore", windowsHide: true, env: process.env,
    }).unref();
  } catch {}
}

// The suite's CHANGELOG.md as released in `tag`, cached per tag. null when it can't be read. Only
// that one file's contents are downloaded (a partial fetch), not the release's other files. A
// failed read deletes the small bare repository and tries once more from scratch, so a stale lock
// file (shallow.lock, a ref's .lock, config.lock) or a damaged repository left by a killed refresh
// can't block every later read. Only a repository this code made (RELEASES_OWNER sits beside it) is
// ever used or deleted; a folder of that name that isn't empty and isn't ours is left alone, and
// the read gives null. The whole read holds RELEASES_LOCK: a reader that finds it held by a live
// reader gives null at once, never fetching into or deleting the repository under it. A delete
// first renames the repository out of the way, so one that can't finish (a file held open) never
// leaves a half-deleted repository behind under the real name.
export function releasedChangelog(tag, { url = repoUrl(), timeout = 120000 } = {}) {
  const cached = cachedChangelog(tag);
  if (cached) return cached;
  let dir;
  try { dir = dataDir(); } catch { return null; }
  const bare = path.join(dir, RELEASES_REPO);
  const lock = takeLock(dir);
  if (!lock) return null;
  try {
    // another reader may have finished while this one was starting
    const done = cachedChangelog(tag);
    if (done) return done;
    sweepDeleted(dir);
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!claimRepo(bare)) return null;
      try { return readChangelog(bare, tag, url, timeout); } catch {
        if (!removeRepo(bare)) return null;
      }
    }
    return null;
  } finally {
    releaseLock(dir, lock);
  }
}

// True when `bare` is ours to use: our owner file is beside it, or it is missing or empty and we
// write that file now.
function claimRepo(bare) {
  const owner = path.join(path.dirname(bare), RELEASES_OWNER);
  try {
    if (fs.existsSync(owner)) return true;
    if (fs.existsSync(bare) && fs.readdirSync(bare).length) return false;
    fs.writeFileSync(owner, `${RELEASES_REPO} beside this file is the ${SUITE} plugin's release changelog cache (suite-release.mjs)\n`);
    return true;
  } catch {
    return false;
  }
}

const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

// The lock file's token when this process now holds it, else null. A lock whose process has gone,
// or older than LOCK_STALE_MS, is cleared (renamed away first, so two readers can't both clear it
// and then both take it) and taken once more.
function takeLock(dir) {
  const file = path.join(dir, RELEASES_LOCK);
  const token = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(file, JSON.stringify({ pid: process.pid, at: Date.now(), token }), { flag: "wx" });
      return token;
    } catch (e) {
      if (e.code !== "EEXIST" || attempt > 0 || !lockIsStale(file)) return null;
      const gone = `${file}.stale-${token}`;
      try { fs.renameSync(file, gone); fs.rmSync(gone, { force: true }); } catch { /* another reader cleared it; try once */ }
    }
  }
  return null;
}

function lockIsStale(file) {
  let info = {};
  let mtime;
  try { mtime = fs.statSync(file).mtimeMs; } catch { return true; }
  try { info = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* being written: judged by its age */ }
  if (Date.now() - (Number(info.at) || mtime) > LOCK_STALE_MS) return true;
  return Number.isInteger(info.pid) && info.pid > 0 && !pidAlive(info.pid);
}

// Removes the lock only while it is still this reader's.
function releaseLock(dir, token) {
  const file = path.join(dir, RELEASES_LOCK);
  try { if (JSON.parse(fs.readFileSync(file, "utf8")).token === token) fs.rmSync(file, { force: true }); } catch {}
}

// Moves the repository to a new name, then deletes that. True when the real name is free. A
// repository that can't be moved (a file in it held open) stays where it is, still ours, and the
// read gives null; a moved one that can't be fully deleted is swept by a later read.
function removeRepo(bare) {
  const moved = `${bare}.deleted-${process.pid}-${Date.now()}`;
  try { fs.renameSync(bare, moved); } catch (e) { return e.code === "ENOENT"; }
  try { fs.rmSync(moved, { recursive: true, force: true, maxRetries: 3 }); } catch {}
  return true;
}

function sweepDeleted(dir) {
  try {
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith(`${RELEASES_REPO}.deleted-`)) { try { fs.rmSync(path.join(dir, name), { recursive: true, force: true }); } catch {} }
    }
  } catch {}
}

function readChangelog(bare, tag, url, timeout) {
  if (!fs.existsSync(path.join(bare, "HEAD"))) git(["init", "--bare", "-q", bare]);
  // configured every time, so a repo left half set up (an interrupted first run) recovers
  try { git(["-C", bare, "remote", "set-url", "origin", url]); } catch { git(["-C", bare, "remote", "add", "origin", url]); }
  git(["-C", bare, "config", "remote.origin.promisor", "true"]);
  git(["-C", bare, "config", "remote.origin.partialclonefilter", "blob:none"]);
  git(["-C", bare, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", `+refs/tags/${tag}:refs/tags/${tag}`], timeout);
  const text = git(["-C", bare, "show", `${tag}:plugins/${SUITE}/CHANGELOG.md`], timeout);
  // written whole, then renamed, so a killed refresh never leaves half a changelog behind
  const file = changelogFile(path.dirname(bare), tag);
  fs.writeFileSync(`${file}.part`, text);
  fs.renameSync(`${file}.part`, file);
  return text;
}

// The changelog sections for versions after `from`, up to and including `to`, newest first.
export function sectionsBetween(changelog, from, to) {
  const out = [];
  const re = /^## (\d+\.\d+\.\d+)[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/gm;
  for (const m of changelog.replace(/\r\n/g, "\n").matchAll(re)) {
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
// one "And N earlier releases."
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
