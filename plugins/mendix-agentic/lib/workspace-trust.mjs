// Trusts a project workspace in Claude Code (SPB-105). Every project workspace is trusted by default; a project opts
// out with "trustWorkspace": false in .claude/mendix-project.json. A proof copy (the throwaway, a *-proof copy:
// settings.mjs isProofCopy, by the workspace folder's name) is opted out unless its file sets "trustWorkspace": true
// (SPB-115). Trust is what lets a session there use the
// project's own permissions.allow (and permissions.additionalDirectories): claude drops them in a folder that was
// never trusted, and a `claude -p` session never shows the dialog that would grant it (SPB-084,
// planning/reviews/spb-084-evidence/finding.md). kickoff.ps1 runs this before it starts a run's session.
//
// Trust lives in Claude Code's own config, ~/.claude.json ($CLAUDE_CONFIG_DIR/.claude.json when that is set), as
// projects["<folder>"].hasTrustDialogAccepted. Josh approved this one write there (SPB-103, SPB-105). It:
//   - changes only the workspace's own entry; every other project's entry and every other field keep their values.
//     The file is written back in its own encoding (UTF-8, with its byte-order mark if it had one, or UTF-16 with
//     its mark), line end (CRLF, LF or a lone CR), indentation (the leading blanks of its first line that isn't
//     only a closing bracket, none and over 10 spaces included; a file on one line stays on one line) and exact
//     ending (blank lines and spaces after the JSON) (SPB-116), so a file claude wrote itself comes back
//     byte-for-byte apart from the entry. Not kept: a mix of line ends (all become the first kind), a layout other
//     than JSON.stringify's (spacing round ':' and ',', an object or array on one line inside a multi-line file,
//     uneven indentation), and a UTF-16 file's odd last byte. Nor what JSON.parse can't carry over: a number too
//     long for a JavaScript number (it comes back rounded), a key repeated in one object (the last one is kept),
//     escapes written differently from JSON.stringify's (\u00e9 for é) and the place of a key that is a whole
//     number (it moves to the front of its object). The backups below keep the exact bytes.
//   - holds <file>.lock while it works, the lock folder claude's own config writes take (a mkdir lock). It waits up
//     to 10 s for a held lock; one untouched for 30 s is stale and is cleared. If it can't get the lock in time it
//     gives up and writes nothing; it never waits longer than that, whatever goes wrong clearing a stale lock
//   - just before it replaces the file, checks the file's bytes are still the ones it read; if another process wrote
//     meanwhile it reads again and redoes the change (3 tries), and if the file keeps changing it writes nothing
//   - after the rename, checks the file holds the entry and everything else as read, and redoes it if not
//   - writes nothing when the workspace, or a folder above it, is already trusted (claude counts a folder under a
//     trusted one as trusted), when the project opts out, or when the config file is missing or doesn't parse
//   - backs the file up before its first change: <file>.mendix-agentic.bak is the file as the suite first found it
//     and is never overwritten; each call also keeps the file as that call first read it in
//     <file>.mendix-agentic.<time>.bak, and only the last 5 of those are kept. A retry never rewrites a backup.
//     Then it writes a temp file and renames it over the original
//   - never takes trust away: an opted-out workspace that is already trusted is reported, and left for Josh
// The key is the folder path with forward slashes and an upper-case drive letter, as claude writes it; on Windows a
// key matches whatever its case. A key that isn't an absolute path is ignored.
//
// On the command line:
//   node lib/workspace-trust.mjs [--workspace <dir>] [--config <file>] [--check]
//     --workspace  the workspace (default: the nearest folder up with .claude/mendix-project.json)
//     --config     Claude Code's config file (default as above; tests point it at a temp file)
//     --check      say whether the workspace is trusted, write nothing
//   One line, starting "trust: ". Exit 0 when the workspace ends up as its setting asks (trusted, or opted out),
//   1 when it couldn't be trusted (the line says why), 2 for a bad command line.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodeText, findWorkspace, readSettings } from "./settings.mjs";

export const BACKUP_SUFFIX = ".mendix-agentic.bak";
const TRIES = 3;

// Claude Code's global config file.
export function claudeConfigFile(env = process.env, home = os.homedir()) {
  return env.CLAUDE_CONFIG_DIR ? path.join(env.CLAUDE_CONFIG_DIR, ".claude.json") : path.join(home, ".claude.json");
}

// The projects key for a folder: absolute, forward slashes, no trailing slash, upper-case drive letter.
export function trustKey(dir) {
  let k = path.resolve(dir).replace(/\\/g, "/");
  if (k.length > 1) k = k.replace(/\/+$/, "");
  return k.replace(/^([a-z]):/, (_, d) => `${d.toUpperCase()}:`);
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
// a key is a folder only when it is an absolute path for the platform; anything else is never matched
const isAbsKey = (k, win) => (win ? /^([A-Za-z]:[\\/]|[\\/]{2}[^\\/])/.test(k) : k.startsWith("/"));
const norm = (k, win) => (win ? trustKey(k).toLowerCase() : trustKey(k));
// the trusted entry that covers the key: the key itself or a folder above it
function coveringTrust(projects, key, win) {
  return coveringTrustAll(projects, key, win)[0] ?? null;
}
// Every key that trusts the folder, in the file's order: its own entry (under any case claude wrote it in, so there
// can be more than one on Windows) and every folder above it.
function coveringTrustAll(projects, key, win) {
  const want = norm(key, win);
  const all = [];
  for (const [k, v] of Object.entries(projects)) {
    if (!isAbsKey(k, win) || !isObj(v) || v.hasTrustDialogAccepted !== true) continue;
    const have = norm(k, win);
    if (want === have || want.startsWith(have.endsWith("/") ? have : `${have}/`)) all.push(k);
  }
  return all;
}

function parseConfig(file, bytes) {
  const text = decodeText(bytes);
  try {
    const cfg = JSON.parse(text.replace(/^﻿/, ""));
    if (!isObj(cfg)) return { error: `${file} isn't a JSON object` };
    if (cfg.projects !== undefined && !isObj(cfg.projects)) return { error: `projects in ${file} isn't a JSON object` };
    return { cfg, text, bytes };
  } catch (e) { return { error: `${file} doesn't parse (${e.message})` }; }
}
// The file's layout, read from its bytes, so a rewrite keeps it: encoding (and byte-order mark), line end, indentation.
export function layoutOf(bytes, text) {
  const enc = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? "utf8bom"
    : bytes[0] === 0xff && bytes[1] === 0xfe ? "utf16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf16be" : "utf8";
  const body = text.replace(/^\uFEFF/, "");
  // the run of line ends (and blanks between them) the file ends with, kept exactly
  const tail = body.match(/\s*$/)[0];
  const main = body.slice(0, body.length - tail.length);
  const eol = main.includes("\r\n") ? "\r\n" : main.includes("\r") ? "\r" : main.includes("\n") ? "\n" : tail.includes("\r\n") ? "\r\n" : tail.includes("\r") ? "\r" : "\n";
  // a file on one line (apart from what it ends with) is written on one line; else with its own indentation, the
  // leading blanks of its first line that isn't only a closing bracket (none at all is kept as none)
  const multi = /[\r\n]/.test(main);
  const m = main.match(/[\r\n]([ \t]*)[^\s\]}]/);
  return { enc, eol, indent: multi ? (m ? m[1] : "  ") : undefined, tail };
}
// The config as JSON in the layout given, as bytes.
export function encodeConfig(value, { enc, eol, indent, tail }) {
  let out;
  if (indent === undefined) out = JSON.stringify(value);
  else {
    // indent with tabs, then swap each line's tabs for the file's own indentation: JSON.stringify escapes a tab inside a
    // string, so a raw tab is only ever indentation (this keeps no indentation, and one over JSON.stringify's 10)
    out = JSON.stringify(value, null, "\t").replace(/\n(\t+)/g, (_, t) => "\n" + indent.repeat(t.length));
  }
  // JSON.stringify writes a newline only between tokens (one inside a string is escaped), so this changes line ends only
  if (eol !== "\n") out = out.replace(/\n/g, eol);
  out += tail;
  if (enc === "utf8") return Buffer.from(out, "utf8");
  if (enc === "utf8bom") return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(out, "utf8")]);
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(out, "utf16le")]);
  return enc === "utf16le" ? le : le.swap16();
}

function readConfig(file) {
  let bytes;
  try { bytes = fs.readFileSync(file); } catch (e) {
    if (e.code === "ENOENT") return { missing: true };
    return { error: `can't read ${file} (${e.message})` };
  }
  return parseConfig(file, bytes);
}
const readBytes = (file) => { try { return fs.readFileSync(file); } catch { return null; } };

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// <file>.lock, the mkdir lock claude's config writes use. Returns a release function, or null if it stayed held.
// staleMs is well past waitMs, so a lock a live claude holds is waited on, never taken over. Every way round the loop
// checks the deadline and pauses, so a stale lock that can't be removed ends in null, not a spin.
export const LOCK_WAIT_MS = 10000, LOCK_STALE_MS = 30000;
export function takeLock(file, { waitMs = LOCK_WAIT_MS, staleMs = LOCK_STALE_MS } = {}) {
  const lock = `${file}.lock`;
  const end = Date.now() + waitMs;
  for (;;) {
    try { fs.mkdirSync(lock); return () => { try { fs.rmSync(lock, { recursive: true, force: true }); } catch {} }; } catch (e) {
      if (e.code !== "EEXIST") return null;
    }
    try { if (Date.now() - fs.statSync(lock).mtimeMs > staleMs) fs.rmSync(lock, { recursive: true, force: true }); } catch {}
    if (Date.now() >= end) return null;
    pause(100);
  }
}

// The call's own backup, <file>.mendix-agentic.<time>.bak, keeping the last 5; the first-ever <file>.mendix-agentic.bak
// is written only when there is none. Returns the call's backup path; throws if it can't be written.
export const KEEP_BACKUPS = 5;
const TIMED = /^\d{8}-\d{9}(-\d+)?\.bak$/;
function writeBackups(file, bytes) {
  const first = file + BACKUP_SUFFIX;
  if (!fs.existsSync(first)) fs.writeFileSync(first, bytes, { flag: "wx" });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").replace(/\.(\d+)Z$/, "$1");
  let mine = `${file}.mendix-agentic.${stamp}.bak`;
  for (let n = 2; fs.existsSync(mine); n++) mine = `${file}.mendix-agentic.${stamp}-${n}.bak`;
  fs.writeFileSync(mine, bytes, { flag: "wx" });
  const dir = path.dirname(file), base = path.basename(file) + ".mendix-agentic.";
  const timed = fs.readdirSync(dir).filter((n) => n.startsWith(base) && TIMED.test(n.slice(base.length))).sort();
  for (const old of timed.slice(0, Math.max(0, timed.length - KEEP_BACKUPS))) { try { fs.rmSync(path.join(dir, old), { force: true }); } catch {} }
  return mine;
}

// Whether the workspace is trusted: { trusted, by, own, parents } or { missing } / { error }. by: the first key that
// trusts it; own: every entry for the folder itself that does (more than one when claude wrote it in two cases);
// parents: every folder above it that does.
export function trustState(workspace, { file = claudeConfigFile(), platform = process.platform } = {}) {
  const r = readConfig(file);
  if (r.missing || r.error) return r;
  const win = platform === "win32", key = trustKey(workspace);
  const all = coveringTrustAll(isObj(r.cfg.projects) ? r.cfg.projects : {}, key, win);
  const own = all.filter((k) => norm(k, win) === norm(key, win));
  return { trusted: all.length > 0, by: all[0] ?? null, own, parents: all.filter((k) => !own.includes(k)) };
}

// For a workspace that opts out but is still trusted (SPB-115): which entries trust it, that the suite never takes
// trust away, and what Josh can do by hand. An entry for the folder itself can be untrusted on its own; a folder
// above it can't be untrusted without untrusting every project under that folder, so the workspace can't be
// untrusted on its own while that folder is trusted. st: trustState's answer, with trusted true.
export function stillTrustedNote(st, file) {
  const list = (a) => a.map((k) => `"${k}"`).join(", ");
  const parts = [];
  if (st.own.length) parts.push(`its own ${st.own.length > 1 ? "entries" : "entry"} ${list(st.own)} in ${file} ${st.own.length > 1 ? "trust" : "trusts"} it`);
  if (st.parents.length) parts.push(`${st.parents.length > 1 ? "the folders" : "the folder"} above it ${list(st.parents)} ${st.parents.length > 1 ? "trust" : "trusts"} it, and everything under ${st.parents.length > 1 ? "them" : "it"}`);
  let fix = "";
  if (st.own.length) fix += ` To untrust it by hand, take hasTrustDialogAccepted out of ${st.own.length > 1 ? "each of those entries" : "that entry"}.`;
  if (st.parents.length) fix += ` It can't be untrusted on its own while ${list(st.parents)} ${st.parents.length > 1 ? "are" : "is"} trusted: untrusting ${st.parents.length > 1 ? "those folders" : "that folder"} would untrust every project under ${st.parents.length > 1 ? "them" : "it"} too.`;
  return `still trusted in Claude Code: ${parts.join("; ")}. The suite never takes trust away; Josh may remove it by hand.${fix}`;
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Trusts the workspace. Returns { status, key, file, backup?, by?, message }; status is
//   "already"   trusted already (by its own entry or a folder above it); nothing written
//   "trusted"   its entry now has hasTrustDialogAccepted: true
//   "skipped"   no config file, so nothing written (claude makes the file on its first run)
//   "error"     the file can't be read, parsed, locked or written, or kept changing; nothing of ours is in it
// test: { beforeRename(attempt) } runs just before the bytes check, for tests that write the file meanwhile.
export function trustWorkspace(workspace, { file = claudeConfigFile(), platform = process.platform, lockWaitMs, test = {} } = {}) {
  const win = platform === "win32";
  const key = trustKey(workspace);
  const first = readConfig(file);
  if (first.missing) return { status: "skipped", key, file, message: `no Claude Code config at ${file}, so ${key} wasn't trusted; it will be at the next kickoff after claude has run once` };
  if (first.error) return { status: "error", key, file, message: `${first.error}; nothing was written, so ${key} isn't trusted` };
  const by0 = coveringTrust(first.cfg.projects || {}, key, win);
  if (by0) return { status: "already", key, by: by0, file, message: by0 === key ? `${key} is trusted in Claude Code` : `${key} is trusted in Claude Code (through ${by0})` };

  const release = takeLock(file, { waitMs: lockWaitMs });
  if (!release) return { status: "error", key, file, message: `${file}.lock stayed held (claude is writing its config); nothing was written, so ${key} isn't trusted. Rerun once claude is idle` };
  let backup = null;
  const tmp = `${file}.mendix-agentic.${process.pid}.tmp`;
  let backedUp = false;
  try {
    for (let attempt = 1; attempt <= TRIES; attempt++) {
      const r = readConfig(file);
      if (r.missing) return { status: "error", key, file, message: `${file} went away while ${key} was being trusted; nothing was written` };
      if (r.error) return { status: "error", key, file, message: `${r.error}; nothing was written, so ${key} isn't trusted` };
      const before = r.cfg;
      const projects = isObj(before.projects) ? before.projects : {};
      const by = coveringTrust(projects, key, win);
      if (by) return { status: "already", key, by, file, message: by === key ? `${key} is trusted in Claude Code` : `${key} is trusted in Claude Code (through ${by})` };
      // its own entry, under whatever case claude wrote it in; else a new one. One that isn't an object is replaced.
      const target = Object.keys(projects).find((k) => isAbsKey(k, win) && norm(k, win) === norm(key, win)) ?? key;
      const old = isObj(projects[target]) ? projects[target] : {};
      const after = structuredClone(before);
      after.projects = { ...(isObj(after.projects) ? after.projects : {}) };
      after.projects[target] = { ...old, hasTrustDialogAccepted: true };
      try {
        // the backup is the file as this call first found it; a retry keeps it
        if (!backedUp) { backup = writeBackups(file, r.bytes); backedUp = true; }
        fs.writeFileSync(tmp, encodeConfig(after, layoutOf(r.bytes, r.text)));
        if (test.beforeRename) test.beforeRename(attempt);
        // another writer since the read: start again from what it wrote, rather than put back the old file
        const nowBytes = readBytes(file);
        if (!nowBytes || !nowBytes.equals(r.bytes)) { fs.rmSync(tmp, { force: true }); continue; }
        fs.renameSync(tmp, file);
      } catch (e) {
        try { fs.rmSync(tmp, { force: true }); } catch {}
        return { status: "error", key, file, message: `couldn't write ${backedUp ? file : `a backup beside ${file}`} (${e.message}); nothing was changed, so ${key} isn't trusted` };
      }
      // the write holds only if the file now has the entry and everything else exactly as read
      const now = readConfig(file).cfg;
      const others = (c) => { const o = structuredClone(c); if (isObj(o.projects)) delete o.projects[target]; return o; };
      const strip = (e) => { const o = { ...(isObj(e) ? e : {}) }; delete o.hasTrustDialogAccepted; return o; };
      const held = now && isObj(now.projects) && isObj(now.projects[target]) && now.projects[target].hasTrustDialogAccepted === true &&
        sameJson(others(now), others(before)) && sameJson(strip(now.projects[target]), strip(old));
      if (held) return { status: "trusted", key: target, file, backup, message: `${target} is now trusted in Claude Code (${file}; the file as it was is in ${backup})` };
      // something rewrote the file right after the rename: read it again and redo
    }
    return { status: "error", key, file, message: `${file} kept changing while ${key} was being trusted, so it wasn't trusted (the file as this run first found it is in ${backup})` };
  } finally { release(); }
}

// Why a workspace's settings opt it out of trust, or null when they don't: its own false, a wrong value read as
// false, or a proof copy with trustWorkspace unset (SPB-115). s: settings.mjs's reading of its mendix-project.json.
export function optOutReason(s) {
  if (!s || s.trustWorkspace !== false) return null;
  if (s.trustWorkspaceFrom === "proof copy") return `it is a proof copy by its folder name, and trustWorkspace isn't set; set "trustWorkspace": true to trust it`;
  const raw = isObj(s.raw) ? s.raw.trustWorkspace : undefined;
  return raw === false ? "trustWorkspace is false" : `trustWorkspace is ${JSON.stringify(raw)}, which isn't true or false and counts as false`;
}

// The step kickoff runs: trust unless the project opts out. Returns { code, line }.
export function runStep({ workspace, file = claudeConfigFile(), check = false, platform = process.platform }) {
  const s = readSettings(workspace);
  if (!s) return { code: 1, line: `trust: ${workspace} has no .claude/mendix-project.json, so it wasn't trusted` };
  if (s.error) return { code: 1, line: `trust: ${s.error}; the workspace wasn't trusted` };
  const key = trustKey(workspace);
  // settings.mjs reads a value that isn't true or false as false, so a mistyped "false" never trusts
  // a proof copy with trustWorkspace unset is false too (SPB-115)
  if (s.trustWorkspace === false) {
    const st = trustState(workspace, { file, platform });
    const why = optOutReason(s);
    if (st.trusted) return { code: 0, line: `trust: ${key} opts out (${why}), so the suite didn't trust it, but it is ${stillTrustedNote(st, file)} While it stays trusted, the project's permissions.allow applies to an unattended session there` };
    return { code: 0, line: `trust: ${key} opts out (${why}), so it wasn't trusted. The project's permissions.allow doesn't apply to an unattended session there` };
  }
  if (check) {
    const st = trustState(workspace, { file, platform });
    if (st.missing) return { code: 1, line: `trust: no Claude Code config at ${file}` };
    if (st.error) return { code: 1, line: `trust: ${st.error}` };
    return { code: st.trusted ? 0 : 1, line: st.trusted ? `trust: ${key} is trusted (through ${st.by})` : `trust: ${key} isn't trusted yet` };
  }
  const r = trustWorkspace(workspace, { file, platform });
  return { code: r.status === "trusted" || r.status === "already" ? 0 : 1, line: `trust: ${r.message}` };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const val = (n) => { const i = args.indexOf(n); return i < 0 ? undefined : args[i + 1]; };
  const known = ["--workspace", "--config", "--check"];
  const bad = args.filter((a, i) => !known.includes(a) && !["--workspace", "--config"].includes(args[i - 1]));
  if (bad.length || (args.includes("--workspace") && !val("--workspace")) || (args.includes("--config") && !val("--config"))) {
    console.log(`trust: usage: node workspace-trust.mjs [--workspace <dir>] [--config <file>] [--check]`);
    process.exit(2);
  }
  const workspace = val("--workspace") ? path.resolve(val("--workspace")) : findWorkspace();
  if (!workspace) { console.log("trust: no workspace here (no .claude/mendix-project.json here or above); nothing was trusted"); process.exit(1); }
  const r = runStep({ workspace, file: val("--config") || claudeConfigFile(), check: args.includes("--check") });
  console.log(r.line);
  process.exit(r.code);
}
