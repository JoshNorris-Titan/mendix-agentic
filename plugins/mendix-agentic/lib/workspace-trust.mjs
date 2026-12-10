// Trusts a project workspace in Claude Code (SPB-105). Every project workspace is trusted by default; a project opts
// out with "trustWorkspace": false in .claude/mendix-project.json. Trust is what lets a session there use the
// project's own permissions.allow (and permissions.additionalDirectories): claude drops them in a folder that was
// never trusted, and a `claude -p` session never shows the dialog that would grant it (SPB-084,
// planning/reviews/spb-084-evidence/finding.md). kickoff.ps1 runs this before it starts a run's session.
//
// Trust lives in Claude Code's own config, ~/.claude.json ($CLAUDE_CONFIG_DIR/.claude.json when that is set), as
// projects["<folder>"].hasTrustDialogAccepted. Josh approved this one write there (SPB-103, SPB-105). It:
//   - changes only the workspace's own entry; every other project's entry and every other field stay as they were
//     (checked after the write, which is redone once if something else rewrote the file meanwhile)
//   - writes nothing when the workspace, or a folder above it, is already trusted (claude counts a folder under a
//     trusted one as trusted), when the project opts out, or when the config file is missing or doesn't parse
//   - copies the file to <file>.mendix-agentic.bak first, then writes a temp file next to it and renames it over
//     the original, so a reader never sees half a file
//   - never takes trust away: an opted-out workspace that is already trusted is reported, and left for Josh
// The key is the folder path with forward slashes and an upper-case drive letter, as claude writes it; on Windows a
// key matches whatever its case.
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
const norm = (k, win) => (win ? trustKey(k).toLowerCase() : trustKey(k));
// the trusted entry that covers the key: the key itself or a folder above it
function coveringTrust(projects, key, win) {
  const want = norm(key, win);
  for (const [k, v] of Object.entries(projects)) {
    if (!isObj(v) || v.hasTrustDialogAccepted !== true) continue;
    const have = norm(k, win);
    if (want === have || want.startsWith(have.endsWith("/") ? have : `${have}/`)) return k;
  }
  return null;
}

function readConfig(file) {
  let text;
  try { text = decodeText(fs.readFileSync(file)); } catch (e) {
    if (e.code === "ENOENT") return { missing: true };
    return { error: `can't read ${file} (${e.message})` };
  }
  try {
    const cfg = JSON.parse(text.replace(/^﻿/, ""));
    if (!isObj(cfg)) return { error: `${file} isn't a JSON object` };
    if (cfg.projects !== undefined && !isObj(cfg.projects)) return { error: `projects in ${file} isn't a JSON object` };
    return { cfg, text };
  } catch (e) { return { error: `${file} doesn't parse (${e.message})` }; }
}

// Whether the workspace is trusted: { trusted, by } (by: the key that trusts it), or { missing } / { error }.
export function trustState(workspace, { file = claudeConfigFile(), platform = process.platform } = {}) {
  const r = readConfig(file);
  if (r.missing || r.error) return r;
  const by = coveringTrust(r.cfg.projects || {}, trustKey(workspace), platform === "win32");
  return { trusted: !!by, by };
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Trusts the workspace. Returns { status, key, file, backup?, by?, message }; status is
//   "already"   trusted already (by its own entry or a folder above it); nothing written
//   "trusted"   its entry now has hasTrustDialogAccepted: true
//   "skipped"   no config file, so nothing written (claude makes the file on its first run)
//   "error"     the file can't be read or parsed, or the write didn't hold; the message says which
export function trustWorkspace(workspace, { file = claudeConfigFile(), platform = process.platform } = {}) {
  const win = platform === "win32";
  const key = trustKey(workspace);
  for (let attempt = 1; attempt <= 2; attempt++) {
    const r = readConfig(file);
    if (r.missing) return { status: "skipped", key, file, message: `no Claude Code config at ${file}, so ${key} wasn't trusted; it will be at the next kickoff after claude has run once` };
    if (r.error) return { status: "error", key, file, message: `${r.error}; nothing was written, so ${key} isn't trusted` };
    const before = r.cfg;
    const projects = isObj(before.projects) ? before.projects : {};
    const by = coveringTrust(projects, key, win);
    if (by) return { status: "already", key, by, file, message: by === key ? `${key} is trusted in Claude Code` : `${key} is trusted in Claude Code (through ${by})` };
    // its own entry, under whatever case claude wrote it in; else a new one
    const target = Object.keys(projects).find((k) => norm(k, win) === norm(key, win)) ?? key;
    const after = structuredClone(before);
    after.projects = { ...(isObj(after.projects) ? after.projects : {}) };
    after.projects[target] = { ...(isObj(after.projects[target]) ? after.projects[target] : {}), hasTrustDialogAccepted: true };
    const backup = file + BACKUP_SUFFIX;
    const tmp = `${file}.mendix-agentic.${process.pid}.tmp`;
    try {
      fs.copyFileSync(file, backup);
      fs.writeFileSync(tmp, JSON.stringify(after, null, 2) + (r.text.endsWith("\n") ? "\n" : ""), "utf8");
      fs.renameSync(tmp, file);
    } catch (e) {
      try { fs.rmSync(tmp, { force: true }); } catch {}
      return { status: "error", key, file, message: `couldn't write ${file} (${e.message}); ${key} isn't trusted` };
    }
    // the write holds only if the file now has the entry and everything else exactly as read
    const check = readConfig(file);
    const now = check.cfg;
    const others = (c) => { const o = structuredClone(c); if (isObj(o.projects)) delete o.projects[target]; return o; };
    const held = now && isObj(now.projects) && isObj(now.projects[target]) && now.projects[target].hasTrustDialogAccepted === true &&
      sameJson(others(now), others(before)) && sameJson({ ...now.projects[target], hasTrustDialogAccepted: undefined }, { ...(projects[target] || {}), hasTrustDialogAccepted: undefined });
    if (held) return { status: "trusted", key: target, file, backup, message: `${target} is now trusted in Claude Code (${file}; the file as it was is in ${backup})` };
    // something else (a running claude) rewrote the file between the read and the check: read it again and redo
  }
  return { status: "error", key, file, message: `${file} kept changing while ${key} was being trusted; it isn't trusted (the file as it was is in ${file + BACKUP_SUFFIX})` };
}

// The step kickoff runs: trust unless the project opts out. Returns { code, line }.
export function runStep({ workspace, file = claudeConfigFile(), check = false, platform = process.platform }) {
  const s = readSettings(workspace);
  if (!s) return { code: 1, line: `trust: ${workspace} has no .claude/mendix-project.json, so it wasn't trusted` };
  if (s.error) return { code: 1, line: `trust: ${s.error}; the workspace wasn't trusted` };
  const key = trustKey(workspace);
  // any value but true (or unset) opts out: a mistyped "false" must never trust
  const raw = s.raw && typeof s.raw === "object" ? s.raw.trustWorkspace : undefined;
  if (raw !== undefined && raw !== null && raw !== true) {
    const st = trustState(workspace, { file, platform });
    const still = st.trusted ? `, but it is still trusted (${st.by} in ${file}); take that entry's hasTrustDialogAccepted out by hand to untrust it` : "";
    return { code: 0, line: `trust: ${key} opts out (trustWorkspace: false), so it wasn't trusted${still}. The project's permissions.allow doesn't apply to an unattended session there` };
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
