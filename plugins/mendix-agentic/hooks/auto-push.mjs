// Stop hook (runs in the background): commit everything changed in the workspace repo
// and push it to its private remote, so the workspace is its own backup.
//
// Runs only where the project turns it on (`backup.autoPush: true` in .claude/mendix-project.json;
// off by default since suite 1.5.0, SPB-109) or when called with --enabled. Refuses outright in a repo whose root holds a .mpr, so it can never
// commit a Mendix checkout. Refuses to commit files that look like secrets or are too
// big; those are reported and left unstaged. Never blocks the session. The settings file may carry a UTF-8 or
// UTF-16 byte-order mark (lib/settings.mjs, SPB-262).
//
// Held during a release (SPB-262, the twin of studio-agentic SAG-087 and its two review rounds): while
// .claude/state/release.lock exists, or while a plugins/*/.claude-plugin/plugin.json carries a different version in the
// working tree, at HEAD or at the merge base of HEAD and the upstream (a bump not yet pushed), nothing under plugins/ is
// staged (a path staged by hand is unstaged; a rename into or out of plugins/, staged or a move matched by content, is
// held whole), and unpushed commits that touch plugins/
// are not pushed, so a half-finished release is never committed as an "Auto-update" or pushed early. Everything else
// is still backed up. On a detached HEAD nothing is committed or pushed.
// The lock is JSON written by the release (.claude/lib/release-lock.mjs in the mendix-agentic repository):
//   { "version": "X.Y.Z", "pid": <the releasing session's process id, optional>, "started": "<ISO time>",
//     "expires": "<ISO time, optional; default started + 2 h, capped at started + 24 h>" }
// With no upstream, the merge base with origin/HEAD (or origin/main) stands in.
// An expired lock, one whose pid is no longer running, or one that can't be read is reported, and plugins/ stays held
// until the lock is removed: only a person (or the release) decides the release is over.
// Tags are never pushed: the push names the branch only, with --no-follow-tags.
// The plugins/ check of unpushed commits measures against the push's destination (origin/<branch>, else the merge base
// with origin/HEAD or origin/main), not every remote ref: a bump already pushed to another branch is still held from
// this one. A move across plugins/ that can't be checked (a file that can't be read) is held on both sides.
// Known limits: only plugins/ is held (a release's .claude-plugin/marketplace.json at the top level is not); the lock
// is per checkout (.claude/state in each worktree), so a release from one worktree doesn't hold another's backup; an
// edited move across plugins/ (different bytes) isn't paired.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, reply } from "./lib.mjs";
import { decodeText } from "../lib/settings.mjs";

const MAX_BYTES = 5 * 1024 * 1024;
const SECRET_NAME = /(^|[\\/])(\.env(\..*)?|.*\.(pem|key|pfx|p12|jks|keystore)|id_(rsa|ed25519|ecdsa)|credentials(\.json)?|secrets?\.(json|ya?ml|txt))$/i;
const SECRET_CONTENT = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{60,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}\b/,
  /\bsk-ant-[A-Za-z0-9_-]{20,}\b/,
  /\bMxToken\s+[A-Za-z0-9._-]{20,}/,
  /\b(api[_-]?key|secret|password|passwd|token)\b["']?\s*[:=]\s*["'][^"'\s]{12,}["']/i,
];

// ---- Held during a release (SPB-262, see the top of this file) ----------------------------------------------------
const RELEASE_LOCK = ".claude/state/release.lock";
const LOCK_TTL_MS = 2 * 60 * 60 * 1000;
const LOCK_MAX_MS = 24 * 60 * 60 * 1000;
const PLUGIN_MANIFEST = /^plugins\/(?:[^/]+\/)+\.claude-plugin\/plugin\.json$/;
const isPluginPath = (rel) => rel.replace(/\\/g, "/").startsWith("plugins/");
// process.kill(pid, 0) only checks the process exists; EPERM means it exists but belongs to someone else.
const pidRunning = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
// The lock's state: null when there is none; { version, valid: true }, or { version, valid: false, why }.
function readReleaseLock(root, now = Date.now()) {
  let bytes;
  try { bytes = fs.readFileSync(path.join(root, ...RELEASE_LOCK.split("/"))); }
  catch (e) { return e.code === "ENOENT" ? null : { version: null, valid: false, why: `it can't be read (${e.code || e.message})` }; }
  let doc;
  try { doc = JSON.parse(decodeText(bytes)); } catch { return { version: null, valid: false, why: "it isn't valid JSON" }; }
  const version = typeof doc?.version === "string" && /^\d+\.\d+\.\d+$/.test(doc.version.trim()) ? doc.version.trim() : null;
  if (!version) return { version: null, valid: false, why: "it names no X.Y.Z version" };
  // A lock lasts until its expires time, never more than 24 h after it started, and can't start in the future.
  const started = Date.parse(doc.started);
  if (!Number.isFinite(started)) return { version, valid: false, why: "it has no readable started time" };
  if (started > now + 5 * 60 * 1000) return { version, valid: false, why: `it starts in the future (${new Date(started).toISOString()})` };
  const wanted = doc.expires != null ? Date.parse(doc.expires) : started + LOCK_TTL_MS;
  if (!Number.isFinite(wanted)) return { version, valid: false, why: "its expires time can't be read" };
  const expires = Math.min(wanted, started + LOCK_MAX_MS);
  if (expires <= now) return { version, valid: false, why: `it expired at ${new Date(expires).toISOString()}` };
  if (doc.pid != null) {
    if (!Number.isInteger(doc.pid) || doc.pid <= 0) return { version, valid: false, why: `its pid ${JSON.stringify(doc.pid)} isn't a process id` };
    if (!pidRunning(doc.pid)) return { version, valid: false, why: `its pid ${doc.pid} is no longer running` };
  }
  return { version, valid: true };
}

const event = readEvent() || {};
const dir = projectDir(event);
const enabled = process.argv.includes("--enabled") || loadProject(dir)?.backup?.autoPush === true;
if (!enabled) process.exit(0);

// stderr is captured, not inherited: expected failures (no upstream yet on the first push)
// would otherwise print to the session. Real failures surface through the summary below.
// core.quotePath=false and -z wherever names are read, so non-ASCII names come back as they are on disk.
// Every command runs in the workspace until the top level is known, then from the top level, where git's paths are rooted.
const gitOpts = { timeout: 60000, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 };
let gitCwd = dir;
const gitRaw = (...args) => execFileSync("git", ["-c", "core.quotePath=false", "-C", gitCwd, ...args], { encoding: "utf8", ...gitOpts });
const gitBuf = (...args) => execFileSync("git", ["-c", "core.quotePath=false", "-C", gitCwd, ...args], gitOpts);
const git = (...args) => gitRaw(...args).trim();
const names = (...args) => gitRaw(...args).split("\0").filter(Boolean);
const lit = (rel) => `:(literal)${rel}`; // a path handed to git is a file name, never a glob
const notes = [];
const list = (items) => items.slice(0, 20).join("; ") + (items.length > 20 ? `; and ${items.length - 20} more` : "");

try { work: {
  const root = git("rev-parse", "--show-toplevel");
  if (fs.readdirSync(root).some((n) => n.toLowerCase().endsWith(".mpr"))) {
    reply({ systemMessage: `auto-push refused: ${root} is a Mendix checkout. Only the workspace repo is backed up.` });
    process.exit(0);
  }
  gitCwd = root;

  // The branch this commits to and pushes. On a detached HEAD nothing is committed or pushed: a commit there belongs
  // to no branch, and `rev-parse --abbrev-ref` would answer "HEAD" (or a tag's name). The full ref, then the name:
  // --short would answer "heads/v1" when a tag is also called v1.
  const branch = (() => { try { const r = git("symbolic-ref", "-q", "HEAD"); return r.startsWith("refs/heads/") ? r.slice(11) : null; } catch { return null; } })();
  if (!branch) { notes.push("detached HEAD: nothing committed or pushed; check out a branch to back up"); break work; }
  const verifies = (ref) => { try { git("rev-parse", "--verify", "-q", ref); return true; } catch { return false; } };
  const upstream = verifies(`refs/remotes/origin/${branch}`) ? `origin/${branch}` : null;
  const hasHead = verifies("HEAD");

  // Paths with changes (porcelain -z: "XY path\0"). --no-renames: a staged rename shows as its deletion and its
  // addition, so the half under plugins/ can be held on its own. Not trimmed: the first entry's status can start
  // with a space (" M path").
  const entries = names("status", "--porcelain", "-z", "--untracked-files=all", "--no-renames");
  const changed = [];
  const stagedDeletes = new Set(); // "D " entries: the deletion is already in the index, and git add would fail on them
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e[0] === "R" || e[0] === "C") i++;
    changed.push(e.slice(3));
    if (e[0] === "D") stagedDeletes.add(e.slice(3));
  }

  // Never part of the backup, even if the .gitignore is missing or wrong: the Mendix
  // checkout, any other nested repo (a test repo), and the hooks' own state.
  const project = loadProject(dir);
  const neverStage = [".claude/state"];
  if (project) neverStage.push(path.relative(root, project.checkoutDir).replace(/\\/g, "/"));
  const excluded = (rel) => {
    const r = rel.replace(/\\/g, "/").replace(/\/$/, "");
    return neverStage.some((n) => n && (r === n || r.startsWith(n + "/")));
  };

  // Release hold: why plugins/ is held this turn, or null. Each plugin.json's version in the working tree, at HEAD
  // and where this branch last met the remote (the merge base of HEAD and the upstream): a bump left in the working
  // tree, or committed by hand but not yet pushed, holds plugins/. The merge base, not the upstream's tip: a release
  // fetched from elsewhere but not pulled, or a branch started from an older main, is not a local change (review
  // round 1). Read as raw JSON values, so a version that is turned into a number (or removed) counts as a change too.
  const versionIn = (bytes) => { try { const v = JSON.parse(decodeText(bytes))?.version; return v === undefined ? null : JSON.stringify(v); } catch { return "(unreadable)"; } };
  const versionAt = (ref, rel) => { try { return versionIn(gitBuf("show", `${ref}:${rel}`)); } catch { return null; } };
  // With no upstream (a new branch), the remote's default branch stands in: origin/HEAD, else origin/main.
  const remoteRef = upstream || ["refs/remotes/origin/HEAD", "refs/remotes/origin/main"].find(verifies) || null;
  const compareRef = remoteRef && hasHead ? (() => { try { return git("merge-base", "HEAD", remoteRef); } catch { return remoteRef; } })() : remoteRef;
  const manifests = new Set(changed.filter((r) => PLUGIN_MANIFEST.test(r)));
  if (compareRef && hasHead) { try { for (const r of names("diff", "--name-only", "-z", "--no-renames", compareRef, "HEAD")) if (PLUGIN_MANIFEST.test(r)) manifests.add(r); } catch {} }
  const versionMoves = [];
  for (const rel of manifests) {
    let now = null;
    try { now = versionIn(fs.readFileSync(path.join(root, rel))); } catch {}
    const head = hasHead ? versionAt("HEAD", rel) : null;
    const base = compareRef ? versionAt(compareRef, rel) : head;
    if (now !== head || now !== base || head !== base) versionMoves.push(`${rel}: ${base ?? "none"} -> ${now ?? "none"}${head !== base ? ` (committed, not pushed: ${head ?? "none"})` : ""}`);
  }
  const lock = readReleaseLock(root);
  let pluginHold = null;
  if (lock?.valid) {
    notes.push(`release ${lock.version} in progress (${RELEASE_LOCK}): plugins/ changes are left for the release to commit`);
    pluginHold = "release in progress";
  } else if (lock) {
    notes.push(`the release lock ${RELEASE_LOCK}${lock.version ? ` (release ${lock.version})` : ""} is stale: ${lock.why}. `
      + `plugins/ changes stay held until it is removed: finish the release, or delete the lock`);
    pluginHold = "stale release lock";
  } else if (versionMoves.length) {
    notes.push(`the plugin version changed with no release lock (${list(versionMoves)}): plugins/ changes are held, and commits `
      + `touching plugins/ are not pushed, until the version change is released and pushed`);
    pluginHold = "plugin version changed";
  }
  // A rename into or out of plugins/ is held whole: its other half isn't committed either. Staged renames are read from
  // the index; a move not staged (a file deleted on one side and the same bytes new on the other) is matched by
  // content (review round 1).
  const renamePartners = new Set();
  // A move that can't be checked (a file that can't be read, a git failure) is held on both sides (review round 2).
  if (pluginHold && hasHead) {
    const gone = [], added = [];
    for (const e of entries) {
      const rel = e.slice(3);
      if ((e[0] === "D" || e[1] === "D") && !fs.existsSync(path.join(root, rel))) gone.push(rel);
      else if (e.startsWith("??") || e[0] === "A") added.push(rel);
    }
    const goneIn = gone.filter(isPluginPath), goneOut = gone.filter((r) => !isPluginPath(r));
    const holdAcross = (rel) => { renamePartners.add(rel); for (const g of isPluginPath(rel) ? goneOut : goneIn) renamePartners.add(g); };
    // only new files on the other side of plugins/ from a deletion can be its partner
    const cands = [];
    for (const r of added) {
      if (!(isPluginPath(r) ? goneOut.length : goneIn.length)) continue;
      let st = null;
      try { st = fs.statSync(path.join(root, r)); } catch { holdAcross(r); continue; } // e.g. a dangling link
      if (st.isFile()) cands.push(r);
    }
    if (gone.length && cands.length) {
      try {
        const headBlob = new Map();
        const goneSet = new Set(gone);
        for (const x of names("ls-tree", "-r", "-z", "HEAD")) { const tab = x.indexOf("\t"); if (goneSet.has(x.slice(tab + 1))) headBlob.set(x.slice(tab + 1), x.slice(0, tab).split(" ")[2]); }
        const hashes = execFileSync("git", ["-C", root, "hash-object", "--stdin-paths"], { ...gitOpts, stdio: ["pipe", "pipe", "pipe"], input: cands.join("\n") + "\n", encoding: "utf8" }).trim().split(/\r?\n/);
        if (hashes.length !== cands.length) throw new Error("hash-object answered for a different number of files");
        for (const g of gone) {
          for (let i = 0; i < cands.length; i++) {
            if (isPluginPath(g) === isPluginPath(cands[i]) || hashes[i] !== headBlob.get(g)) continue;
            renamePartners.add(g); renamePartners.add(cands[i]);
          }
        }
      } catch { for (const r of cands) holdAcross(r); }
    }
  }
  if (pluginHold && hasHead) {
    try {
      const st = names("diff", "--cached", "--name-status", "-z", "-M");
      for (let i = 0; i < st.length; i++) {
        if (!/^[RC]/.test(st[i])) { i++; continue; }
        const from = st[i + 1], to = st[i + 2];
        i += 2;
        if (isPluginPath(from) || isPluginPath(to)) { renamePartners.add(from); renamePartners.add(to); }
      }
    } catch {}
  }
  const heldWithPlugins = (rel) => !!pluginHold && (isPluginPath(rel) || renamePartners.has(rel));
  const pluginHeld = [];

  const skip = [];
  const silent = [];
  for (const rel of changed) {
    if (excluded(rel)) { silent.push(rel); continue; }
    if (heldWithPlugins(rel)) { pluginHeld.push(rel); continue; }
    const abs = path.join(root, rel);
    let st;
    try { st = fs.statSync(abs); } catch { continue; } // deleted: fine to stage
    if (st.isDirectory()) {
      if (fs.existsSync(path.join(abs, ".git"))) skip.push(`${rel} (a separate git repo; add it to .gitignore)`);
      continue;
    }
    if (!st.isFile()) continue;
    if (SECRET_NAME.test(rel)) { skip.push(`${rel} (looks like a secret file)`); continue; }
    if (st.size > MAX_BYTES) { skip.push(`${rel} (over 5 MB)`); continue; }
    try {
      const text = fs.readFileSync(abs, "utf8");
      if (SECRET_CONTENT.some((re) => re.test(text))) skip.push(`${rel} (contains what looks like a key or password)`);
    } catch {}
  }

  const toStage = changed.filter((rel) => !silent.includes(rel) && !pluginHeld.includes(rel) && !skip.some((s) => s.startsWith(rel + " "))
    && !(stagedDeletes.has(rel) && !fs.existsSync(path.join(root, rel))));
  // Batched: Windows caps a command line at about 32K characters.
  for (let i = 0; i < toStage.length; i += 100) git("add", "-A", "--", ...toStage.slice(i, i + 100).map(lit));
  // While plugins/ is held, a plugins/ path staged by hand (or half of a staged rename) is unstaged; the rest goes in.
  if (pluginHold) {
    for (const rel of names("diff", "--cached", "--name-only", "-z", "--no-renames")) {
      if (!heldWithPlugins(rel)) continue;
      try { if (hasHead) git("restore", "--staged", "--", lit(rel)); else throw new Error("no HEAD"); }
      catch { try { git("rm", "--cached", "-q", "-r", "--", lit(rel)); } catch {} }
      if (!pluginHeld.includes(rel)) pluginHeld.push(rel);
    }
  }
  const staged = names("diff", "--cached", "--name-only", "-z", "--no-renames");
  if (staged.length) {
    git("commit", "-q", "-m", `Auto-update: ${staged.slice(0, 5).join(" ")}`, "-m", "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>");
  }
  if (pluginHeld.length) notes.push(`plugins/ held (${pluginHold}), not committed: ${list(pluginHeld)}`);
  if (skip.length) notes.push(`not backed up, check before committing by hand: ${skip.join("; ")}`);

  // Push whenever the branch is ahead of its upstream (covers commits made by hand too).
  let ahead = true;
  try { ahead = git("log", upstream ? `${upstream}..HEAD` : "HEAD", "-1", "--oneline") !== ""; } catch {}
  if (ahead) {
    // What a push would publish: commits not already on any remote ref.
    const unpushed = ["HEAD", "--not", "--remotes"];
    // Never push a commit someone else authored: a stray commit from a test or a tool would
    // otherwise go up under a made-up identity. Report it and leave it for Josh.
    const me = (() => { try { return git("config", "user.email").toLowerCase(); } catch { return ""; } })();
    let foreign = [];
    try {
      foreign = git("log", "--format=%h %ae %s", ...unpushed).split("\n").filter(Boolean)
        .filter((l) => me && l.split(" ")[1].toLowerCase() !== me);
    } catch {}
    // Unpushed commits that touch plugins/ (added, changed or deleted), "<commit> <path>": not pushed while plugins/
    // is held. -c: a merge only shows a file that differs from every parent; --root: the first commit's files too.
    // Output: "\x01<hash>\0" then "\n<path>\0<path>\0..." for each commit.
    const pluginTouched = [];
    // Measured against where this push goes, not every remote ref (review round 2): a plugins/ commit already on
    // origin/feat is still new to origin/<branch>, so merging a pushed branch during a hold doesn't push the bump.
    // With no upstream, against the merge base with origin/HEAD or origin/main; with no remote branch at all, all of HEAD.
    const toDestination = upstream ? ["HEAD", "--not", `refs/remotes/origin/${branch}`] : compareRef ? ["HEAD", "--not", compareRef] : ["HEAD"];
    if (pluginHold) {
      try {
        for (const chunk of gitRaw("log", "-z", "--name-only", "--root", "--no-renames", "-c", "--format=%x01%H", ...toDestination).split("\x01")) {
          const cut = chunk.indexOf("\0");
          if (cut < 0) continue;
          const c = chunk.slice(0, cut).trim();
          for (const raw of chunk.slice(cut + 1).split("\0")) {
            const rel = raw.replace(/^\n+/, "");
            if (rel && isPluginPath(rel) && pluginTouched.length < 50 && !pluginTouched.some((x) => x.endsWith(` ${rel}`))) pluginTouched.push(`${c.slice(0, 7)} ${rel}`);
          }
        }
      } catch (e) { pluginTouched.push(`(the unpushed commits could not be read: ${String(e.stderr || e.message).split("\n")[0]})`); }
    }
    if (pluginTouched.length) {
      notes.push(`not pushed: plugins/ is held (${pluginHold}) and unpushed commits touch it: ${list(pluginTouched)}. `
        + `Push them by hand once the release is complete${lock ? " (and the lock removed)" : ""}`);
    } else if (foreign.length) {
      notes.push(`not pushed: ${foreign.length} unpushed commit(s) not authored by ${me}: ${foreign.join("; ")}. Josh decides whether to keep or undo them.`);
    } else {
      // The branch only, never a tag: --no-follow-tags overrides push.followTags, and the refspec names the branch
      // ref so a tag with the branch's name (or a configured tag push refspec) can't be picked instead.
      try { git("push", "-q", "--no-follow-tags", "-u", "origin", `refs/heads/${branch}:refs/heads/${branch}`); } catch (e) {
        const lines = String(e.stderr || e.message).split("\n").map((l) => l.trim()).filter(Boolean);
        notes.push(`push failed: ${lines.find((l) => /rejected|error|fatal/i.test(l)) || lines[0] || "unknown error"}`);
      }
    }
  }
} } catch (e) {
  notes.push(`auto-push error: ${String(e.stderr || e.message).split("\n")[0]}`);
}

if (notes.length) reply({ systemMessage: `Workspace backup: ${notes.join(" | ")}` });
process.exit(0);
