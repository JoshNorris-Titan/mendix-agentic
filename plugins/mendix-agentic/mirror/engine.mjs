#!/usr/bin/env node
// The mirror's engine as a managed copy (SPB-110). The suite holds the engine (./template, with
// ./machinery.json saying which of its files are engine); this installs or upgrades it in a project's
// mirror, records the suite version and a fingerprint of each engine file in the mirror's
// .mendix-agentic/engine.json, and checks that no engine file has been edited inside the project.
// A project's own files (screens, sample data, look, generated flows, overrides, baselines, anything the
// suite doesn't ship) are never read for writing, overwritten or deleted.
//
//   node engine.mjs status  [--mirror <dir> | --workspace <dir>]     what is installed, what an upgrade would do
//   node engine.mjs check   [--mirror <dir> | --workspace <dir>]     exit 1 when an engine file was edited here
//   node engine.mjs upgrade [--mirror <dir> | --workspace <dir>] [--dry-run] [--take-suite <path,path|all>]
//
// The mirror is --mirror, else the project's mirror folder from its settings (workflow.mirror), for
// --workspace, else CLAUDE_PROJECT_DIR, else the current folder.
//
// upgrade refuses, and writes nothing, when any engine file would replace something the project changed:
//   - an engine file edited (or deleted) in the project since the suite installed it;
//   - on the first install (no record yet), an engine file that differs from the suite's;
//   - a file the project made itself at a path where the suite now ships an engine file.
// Each is listed. The fix is to send the change to the suite, or move it into the project's own files
// (an override, a proposed page, DIVERGENCES.md), and then upgrade again. `--take-suite` names the
// listed files to replace with the suite's anyway, once that decision has been made.
//
// Fingerprints ignore line endings (CRLF and LF fingerprint the same), so a checkout's line-ending
// setting is never mistaken for an edit. scripts/engine-check.mjs in the mirror uses the same rule.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SUITE_ROOT = path.resolve(HERE, "..");
export const TEMPLATE = path.join(HERE, "template");
export const MANIFEST = path.join(HERE, "machinery.json");
export const LOCK = path.join(".mendix-agentic", "engine.json");

export function suiteVersion(suiteRoot = SUITE_ROOT) {
  return JSON.parse(fs.readFileSync(path.join(suiteRoot, ".claude-plugin", "plugin.json"), "utf8")).version;
}

/** sha256 of a file; text with CRLF read as LF. Null when the file doesn't exist. */
export function fingerprint(file) {
  let buf;
  try { buf = fs.readFileSync(file); } catch { return null; }
  const data = buf.includes(0) ? buf : Buffer.from(buf.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
  return crypto.createHash("sha256").update(data).digest("hex");
}

function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") { re += ".*"; i++; if (glob[i + 1] === "/") i++; }
    else if (c === "*") re += "[^/]*";
    else re += c.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

export function readManifest(file = MANIFEST) {
  const m = JSON.parse(fs.readFileSync(file, "utf8"));
  const any = (list) => { const res = (list ?? []).map(globToRegExp); return (p) => res.some((r) => r.test(p)); };
  return { raw: m, isMachinery: any(m.machinery), isContent: any(m.content), notInstalled: new Set(m.notInstalled ?? []) };
}

function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".git") continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, base, out);
    else out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out;
}

/** Every file in the template, sorted into engine, content (starting point only) and not installed. */
export function classify(template = TEMPLATE, manifest = readManifest()) {
  const engine = [], content = [], skipped = [];
  for (const p of walk(template).sort()) {
    if (manifest.notInstalled.has(p)) skipped.push(p);
    else if (manifest.isMachinery(p) && !manifest.isContent(p)) engine.push(p);
    else content.push(p);
  }
  return { engine, content, skipped };
}

export function readLock(mirror) {
  try { return JSON.parse(fs.readFileSync(path.join(mirror, LOCK), "utf8")); } catch { return null; }
}

/** Engine files edited or deleted in the mirror since the suite installed them. */
export function check(mirror) {
  const lock = readLock(mirror);
  if (!lock) return { managed: false, edited: [], deleted: [] };
  const edited = [], deleted = [];
  for (const [p, fp] of Object.entries(lock.files ?? {})) {
    const now = fingerprint(path.join(mirror, p));
    if (now == null) deleted.push(p);
    else if (now !== fp) edited.push(p);
  }
  return { managed: true, version: lock.version, edited, deleted };
}

/**
 * What an upgrade would do. Never writes. `takeSuite` is a Set of paths, or "all".
 * Returns { version, from, add, update, remove, adopt, keep, conflicts: [{ path, why }] }.
 */
export function plan(mirror, { template = TEMPLATE, manifest = readManifest(), version = suiteVersion(), takeSuite = new Set() } = {}) {
  const lock = readLock(mirror);
  const locked = lock?.files ?? {};
  const { engine } = classify(template, manifest);
  const taken = (p) => takeSuite === "all" || takeSuite.has(p);
  const r = { version, from: lock?.version ?? null, add: [], update: [], remove: [], adopt: [], keep: [], conflicts: [] };
  const conflict = (p, why) => (taken(p) ? null : r.conflicts.push({ path: p, why }));
  for (const p of engine) {
    const suite = fingerprint(path.join(template, p));
    const here = fingerprint(path.join(mirror, p));
    if (p in locked) {
      const changedHere = here !== locked[p];
      if (here == null) { if (changedHere && !taken(p)) conflict(p, "deleted in the project since the suite installed it"); else r.add.push(p); continue; }
      if (changedHere && here !== suite) { conflict(p, "edited in the project since the suite installed it"); if (taken(p)) r.update.push(p); continue; }
      if (here === suite) r.keep.push(p); else r.update.push(p);
    } else if (here == null) r.add.push(p);
    else if (here === suite) r.adopt.push(p);
    else {
      conflict(p, lock ? "the project has its own file where the suite now ships an engine file" : "differs from the suite's engine file");
      if (taken(p)) r.update.push(p);
    }
  }
  const now = new Set(engine);
  for (const p of Object.keys(locked)) {
    if (now.has(p)) continue;
    const here = fingerprint(path.join(mirror, p));
    if (here == null) continue;
    if (here !== locked[p]) { conflict(p, "edited in the project, and the suite no longer ships it"); if (taken(p)) r.remove.push(p); }
    else r.remove.push(p);
  }
  return r;
}

/** Applies a plan with no conflicts and writes the record. */
export function apply(mirror, p, { template = TEMPLATE } = {}) {
  if (p.conflicts.length) throw new Error(`refused: ${p.conflicts.length} conflict(s)`);
  for (const f of [...p.add, ...p.update]) {
    const to = path.join(mirror, f);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(template, f), to);
  }
  for (const f of p.remove) fs.rmSync(path.join(mirror, f), { force: true });
  const files = {};
  for (const f of [...p.add, ...p.update, ...p.adopt, ...p.keep].sort()) files[f] = fingerprint(path.join(mirror, f));
  const lock = {
    $comment: "Written by the mendix-agentic suite (mirror/engine.mjs). The engine files below are the suite's: change them in the suite, not here. `npm run engine:check` (and every `npm run sync`) refuses when one was edited.",
    suite: "mendix-agentic",
    version: p.version,
    installed: new Date().toISOString(),
    files,
  };
  fs.mkdirSync(path.join(mirror, path.dirname(LOCK)), { recursive: true });
  fs.writeFileSync(path.join(mirror, LOCK), JSON.stringify(lock, null, 2) + "\n");
  return lock;
}

export const HOW_TO_FIX =
  "Send the change to the suite (mendix-agentic's mirror/template), where every project gets it, or move it into the " +
  "project's own files (a behaviour override in src/flows/overrides/, a proposed page, DIVERGENCES.md). Then put the " +
  "suite's file back with `engine.mjs upgrade --take-suite <path>`.";

/** One or two lines for the session start; empty when there is nothing to say. */
export function sessionLines(mirror) {
  if (!mirror || !fs.existsSync(mirror)) return [];
  const c = check(mirror);
  if (!c.managed) return [];
  const bad = [...c.edited, ...c.deleted];
  if (!bad.length) return [];
  return [
    `The mirror's engine was changed in this project (${bad.join(", ")}), so the mirror step (Gate 3) will refuse to run. ${HOW_TO_FIX}`,
  ];
}

async function mirrorFrom(argv) {
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  if (opt("--mirror")) return path.resolve(opt("--mirror"));
  const ws = path.resolve(opt("--workspace") ?? process.env.CLAUDE_PROJECT_DIR ?? process.cwd());
  const { readSettings } = await import(pathToFileURL(path.join(SUITE_ROOT, "lib", "settings.mjs")).href);
  const s = readSettings(ws);
  if (!s || s.error) throw new Error(`no readable .claude/mendix-project.json in ${ws}; pass --mirror <dir>`);
  if (!s.mirrorDir) throw new Error(`${ws} has no mirror (workflow.mirror is not set and there is no mirror/ folder)`);
  return s.mirrorDir;
}

function list(label, items) {
  if (items.length) console.log(`${label} (${items.length}):\n${items.map((x) => `  ${x}`).join("\n")}`);
}

async function main(argv) {
  const cmd = argv[0];
  if (!["status", "check", "upgrade"].includes(cmd)) {
    console.error("usage: node engine.mjs status|check|upgrade [--mirror <dir> | --workspace <dir>] [--dry-run] [--take-suite <path,path|all>]");
    return 2;
  }
  let mirror;
  try { mirror = await mirrorFrom(argv); } catch (e) { console.log(`REFUSED: ${e.message}`); return 1; }
  if (!fs.existsSync(mirror)) { console.log(`REFUSED: ${mirror} does not exist`); return 1; }

  if (cmd === "check") {
    const c = check(mirror);
    if (!c.managed) { console.log(`not managed: ${mirror} has no ${LOCK.split(path.sep).join("/")}; the suite has never installed its engine here`); return 0; }
    const bad = [...c.edited.map((p) => `${p} (edited)`), ...c.deleted.map((p) => `${p} (deleted)`)];
    if (!bad.length) { console.log(`engine OK: suite ${c.version}, no engine file changed in ${mirror}`); return 0; }
    console.log(`REFUSED: the mirror's engine was changed in this project:\n${bad.map((x) => `  ${x}`).join("\n")}\n${HOW_TO_FIX}`);
    return 1;
  }

  const ts = (() => { const i = argv.indexOf("--take-suite"); if (i < 0) return new Set(); const v = argv[i + 1] ?? ""; return v === "all" ? "all" : new Set(v.split(",").map((s) => s.trim().replace(/\\/g, "/")).filter(Boolean)); })();
  const p = plan(mirror, { takeSuite: ts });
  console.log(`mirror: ${mirror}`);
  console.log(`engine: ${p.from ? `suite ${p.from}` : "not managed yet"} -> suite ${p.version}`);
  list("add", p.add); list("update", p.update); list("remove", p.remove);
  console.log(`unchanged: ${p.keep.length + p.adopt.length}${p.adopt.length && !p.from ? ` (${p.adopt.length} already identical to the suite's)` : ""}`);
  if (p.conflicts.length) {
    console.log(`REFUSED: ${p.conflicts.length} engine file(s) would replace a change the project made; nothing was written:`);
    for (const c of p.conflicts) console.log(`  ${c.path}: ${c.why}`);
    console.log(HOW_TO_FIX);
    return 1;
  }
  if (cmd === "status" || argv.includes("--dry-run")) { console.log("dry run: nothing written"); return 0; }
  apply(mirror, p);
  console.log(`installed: suite ${p.version} engine, ${p.add.length + p.update.length + p.adopt.length + p.keep.length} files recorded in ${LOCK.split(path.sep).join("/")}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.error(e.stack || e.message); process.exit(2); });
}
