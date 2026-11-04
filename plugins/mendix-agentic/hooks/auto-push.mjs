// Stop hook (runs in the background): commit everything changed in the workspace repo
// and push it to its private remote, so the workspace is its own backup.
//
// Runs only where the project turns it on (`backup.autoPush: true` in .claude/mendix-project.json;
// off by default since suite 1.5.0, SPB-109) or when called with --enabled. Refuses outright in a repo whose root holds a .mpr, so it can never
// commit a Mendix checkout. Refuses to commit files that look like secrets or are too
// big; those are reported and left unstaged. Never blocks the session.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, reply } from "./lib.mjs";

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

const event = readEvent() || {};
const dir = projectDir(event);
const enabled = process.argv.includes("--enabled") || loadProject(dir)?.backup?.autoPush === true;
if (!enabled) process.exit(0);

// stderr is captured, not inherited: expected failures (no upstream yet on the first push)
// would otherwise print to the session. Real failures surface through the summary below.
const gitRaw = (...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] });
const git = (...args) => gitRaw(...args).trim();
const notes = [];

try {
  const root = git("rev-parse", "--show-toplevel");
  if (fs.readdirSync(root).some((n) => n.toLowerCase().endsWith(".mpr"))) {
    reply({ systemMessage: `auto-push refused: ${root} is a Mendix checkout. Only the workspace repo is backed up.` });
    process.exit(0);
  }

  // Paths with changes (porcelain -z: "XY path\0", renames carry a second path).
  // Not trimmed: the first entry's status can start with a space (" M path").
  const raw = gitRaw("status", "--porcelain", "-z", "--untracked-files=all");
  const entries = raw.split("\0").filter(Boolean);
  const changed = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    changed.push(e.slice(3));
    if (e[0] === "R" || e[0] === "C") i++;
  }

  // Never part of the backup, even if the .gitignore is missing or wrong: the Mendix
  // checkout, any other nested repo (the mirror), and the hooks' own state.
  const project = loadProject(dir);
  const neverStage = [".claude/state"];
  if (project) neverStage.push(path.relative(root, project.checkoutDir).replace(/\\/g, "/"));
  const excluded = (rel) => {
    const r = rel.replace(/\\/g, "/").replace(/\/$/, "");
    return neverStage.some((n) => n && (r === n || r.startsWith(n + "/")));
  };

  const skip = [];
  const silent = [];
  for (const rel of changed) {
    const abs = path.join(root, rel);
    if (excluded(rel)) { silent.push(rel); continue; }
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

  const toStage = changed.filter((rel) => !silent.includes(rel) && !skip.some((s) => s.startsWith(rel + " ")));
  if (toStage.length) {
    git("add", "-A", "--", ...toStage);
    const staged = git("diff", "--cached", "--name-only");
    if (staged) {
      const names = staged.split("\n").slice(0, 5).join(" ");
      git("commit", "-q", "-m", `Auto-update: ${names}`, "-m", "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>");
    }
  }
  if (skip.length) notes.push(`not backed up, check before committing by hand: ${skip.join("; ")}`);

  // Push whenever the branch is ahead of its upstream (covers commits made by hand too).
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  let ahead = true;
  try { ahead = git("log", `origin/${branch}..HEAD`, "--oneline") !== ""; } catch {}
  if (ahead) {
    // Never push a commit someone else authored: a stray commit from a test or a tool would
    // otherwise go up under a made-up identity. Report it and leave it for Josh.
    const me = (() => { try { return git("config", "user.email").toLowerCase(); } catch { return ""; } })();
    let foreign = [];
    try {
      const range = (() => { try { git("rev-parse", "--verify", "-q", `origin/${branch}`); return `origin/${branch}..HEAD`; } catch { return "HEAD"; } })();
      foreign = git("log", range, "--format=%h %ae %s").split("\n").filter(Boolean)
        .filter((l) => me && l.split(" ")[1].toLowerCase() !== me);
    } catch {}
    if (foreign.length) {
      notes.push(`not pushed: ${foreign.length} unpushed commit(s) not authored by ${me}: ${foreign.join("; ")}. Josh decides whether to keep or undo them.`);
    } else {
      try { git("push", "-q", "-u", "origin", branch); } catch (e) { notes.push(`push failed: ${String(e.stderr || e.message).split("\n")[0]}`); }
    }
  }
} catch (e) {
  notes.push(`auto-push error: ${String(e.stderr || e.message).split("\n")[0]}`);
}

if (notes.length) reply({ systemMessage: `Workspace backup: ${notes.join(" | ")}` });
process.exit(0);
