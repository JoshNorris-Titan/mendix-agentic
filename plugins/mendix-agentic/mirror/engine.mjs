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
//   node engine.mjs upgrade [--mirror <dir> | --workspace <dir>] [--dry-run] [--take-suite <path,path|all>] [--allow-older]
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
// package.json is the project's, merged rather than locked: an upgrade sets the suite's npm scripts and adds any
// dependency the project lacks, and never changes a version the project set (the `mendix` package follows the
// project's Studio Pro version). A project script under a suite script's name is a conflict, named
// `package.json#scripts.<name>` for --take-suite. Run `npm install` after an upgrade that changed it.
//
// A few project files the engine imports (`seedIfMissing` in the manifest: the app's own widgets and specs, the
// planned pick lists and roles) are added as the template's empty starting copy when the mirror has none; an
// existing one is never read, replaced or recorded.
//
// Project files the suite now ships under another path (`superseded` in the manifest: a project's own copy of a
// test that became the suite's, SPB-164) are listed by an upgrade and left alone; `--take-suite <path>` deletes one,
// named by its path (never by `all`, which a project may pass to settle an unrelated conflict). An unlisted test
// fails the mirror's `npm run check`, so a leftover copy is never silently run twice or silently dropped.
//
// Every command also says when the mirror's `mendix` package (package.json, and the installed copy in node_modules) is
// not the project's Studio Pro version (studioProVersion in .claude/mendix-project.json, SPB-159): the golden tests and
// typecheck would run against the wrong client. It is a WARN line, never a refusal (the exit code is unchanged); the
// fix is the project's, since upgrade never changes a version the project set. With --mirror the settings are read
// from the mirror's parent folder when it is that workspace's mirror.
//
// upgrade also refuses a suite older than the one that installed the mirror's engine (--allow-older to go back).
// Problems that stop the command before any comparison (no settings, no mirror, a damaged record) print
// `CANNOT RUN:`, never `REFUSED:`, which always means an engine file the project changed.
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
  return { raw: m, isMachinery: any(m.machinery), isContent: any(m.content), notInstalled: new Set(m.notInstalled ?? []), merged: new Set(m.merged ?? []), superseded: m.superseded ?? {} };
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

/** Every file in the template, sorted into engine, merged, content (starting point only) and not installed. */
export function classify(template = TEMPLATE, manifest = readManifest()) {
  const engine = [], content = [], skipped = [], merged = [];
  const all = walk(template).sort();
  for (const p of all) {
    if (manifest.notInstalled.has(p)) skipped.push(p);
    else if (manifest.merged.has(p)) merged.push(p);
    else if (manifest.isMachinery(p) && !manifest.isContent(p)) engine.push(p);
    else content.push(p);
  }
  return { engine, content, skipped, merged, all };
}

export function readLock(mirror) {
  let lock;
  try { lock = JSON.parse(fs.readFileSync(path.join(mirror, LOCK), "utf8")); } catch { return null; }
  const outside = Object.keys(lock.files ?? {}).filter((p) => !inside(mirror, p));
  if (outside.length) throw new Error(`the engine record names files outside the mirror (${outside.join(", ")}); it is damaged, so nothing was compared`);
  return lock;
}

/** True when a relative path stays inside the folder. */
function inside(dir, rel) {
  if (path.isAbsolute(rel)) return false;
  const root = path.resolve(dir);
  const full = path.resolve(root, rel);
  return full !== root && full.startsWith(root + path.sep);
}

/** Semver order: the numbers first; a prerelease ("1.6.0-beta.1") comes before its release. */
export function compareVersions(a, b) {
  const [ca, pa] = String(a).split(/-(.*)/s), [cb, pb] = String(b).split(/-(.*)/s);
  const x = ca.split(".").map(Number), y = cb.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  if (!pa && !pb) return 0;
  if (!pa) return 1;
  if (!pb) return -1;
  return pa.localeCompare(pb, undefined, { numeric: true });
}

const DEP_KEYS = ["dependencies", "devDependencies"];
/** package.json scripts that run the engine check; changed or removed, they're reported like an edited engine file. */
export const GUARD_SCRIPTS = ["presync", "engine:check"];
/**
 * The suite's part of package.json merged into the project's: { next, changes, conflicts }; `next` is null when
 * nothing changes. The suite's scripts are set; a project script with a suite script's name and a different
 * command is a conflict unless taken; a dependency the project lacks is added, and no version is changed (each
 * dependency the project pins differently from the suite is listed in `notes`); `engines` is added only when the
 * project has none.
 */
export function mergePackage(projectText, suiteText, taken = () => false) {
  const proj = JSON.parse(projectText), suite = JSON.parse(suiteText);
  const changes = [], conflicts = [], notes = [];
  const next = structuredClone(proj);
  next.scripts ??= {};
  for (const [name, cmd] of Object.entries(suite.scripts ?? {})) {
    const have = proj.scripts?.[name];
    if (have === cmd) continue;
    if (have != null && !taken(`package.json#scripts.${name}`)) {
      conflicts.push({ path: `package.json#scripts.${name}`, why: `the project's script is "${have}"; the suite's is "${cmd}"` });
      continue;
    }
    next.scripts[name] = cmd;
    changes.push(`script ${name} ${have == null ? "added" : "replaced"}`);
  }
  for (const key of DEP_KEYS) for (const [name, ver] of Object.entries(suite[key] ?? {})) {
    const have = DEP_KEYS.map((k) => proj[k]?.[name]).find((v) => v != null);
    if (have != null) {
      if (have !== ver) notes.push(`${name}: the project keeps ${have}; the suite's engine is built against ${ver}${name === "mendix" ? " (follows the project's Studio Pro version)" : ""}`);
      continue;
    }
    (next[key] ??= {})[name] = ver;
    changes.push(`${key === "dependencies" ? "dependency" : "dev dependency"} ${name}@${ver} added`);
  }
  if (suite.engines && proj.engines == null) { next.engines = suite.engines; changes.push("engines added"); }
  return { next: changes.length ? next : null, changes, conflicts, notes };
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
  let scripts = {};
  try { scripts = JSON.parse(fs.readFileSync(path.join(mirror, "package.json"), "utf8")).scripts ?? {}; } catch {}
  for (const [k, cmd] of Object.entries(lock.scripts ?? {})) {
    if (scripts[k] == null) deleted.push(`package.json#scripts.${k}`);
    else if (scripts[k] !== cmd) edited.push(`package.json#scripts.${k}`);
  }
  return { managed: true, version: lock.version, edited, deleted };
}

/**
 * What an upgrade would do. Never writes. `takeSuite` is a Set of paths, or "all".
 * Returns { version, from, add, update, remove, adopt, keep, conflicts: [{ path, why }] }.
 */
export function plan(mirror, { template = TEMPLATE, manifest = readManifest(), version = suiteVersion(), takeSuite = new Set(), allowOlder = false } = {}) {
  const lock = readLock(mirror);
  const locked = lock?.files ?? {};
  const { engine, merged, all } = classify(template, manifest);
  const taken = (p) => takeSuite === "all" || takeSuite.has(p);
  const r = { version, from: lock?.version ?? null, older: false, add: [], update: [], remove: [], untrack: [], adopt: [], keep: [], seed: [], conflicts: [], packages: [], notes: [], superseded: [], deleteSuperseded: [] };
  if (lock?.version && compareVersions(version, lock.version) < 0 && !allowOlder) r.older = true;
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
  for (const p of merged) {
    const suiteText = fs.readFileSync(path.join(template, p), "utf8");
    let here = null;
    try { here = fs.readFileSync(path.join(mirror, p), "utf8"); } catch {}
    if (here == null) { r.add.push(p); (r.mergedAdded ??= []).push(p); continue; }
    let m;
    try { m = mergePackage(here, suiteText, taken); } catch (e) {
      if (taken(p)) { r.update.push(p); (r.mergedAdded ??= []).push(p); } else conflict(p, `can't be merged: ${e.message}`);
      continue;
    }
    r.conflicts.push(...m.conflicts);
    r.notes.push(...m.notes.map((n) => `${p}: ${n}`));
    if (m.next) {
      const indent = (/\n([ \t]+)"/.exec(here) || [, "  "])[1];
      const eol = here.includes("\r\n") ? "\r\n" : "\n";
      r.packages.push({ path: p, next: (JSON.stringify(m.next, null, indent) + "\n").replace(/\n/g, eol), changes: m.changes });
    }
  }
  // Project files the engine needs to exist (an empty starting copy): added when missing, never overwritten, never recorded.
  for (const p of manifest.raw.seedIfMissing ?? []) {
    if (all.includes(p) && fingerprint(path.join(mirror, p)) == null) r.seed.push(p);
  }
  // A project file the suite now ships elsewhere: listed, and deleted only when taken.
  for (const [old, now] of Object.entries(manifest.superseded ?? {})) {
    if (old in locked || fingerprint(path.join(mirror, old)) == null) continue;
    // Only when named: `all` (taken to settle an unrelated conflict) never deletes a project's own test.
    if (takeSuite !== "all" && takeSuite.has(old)) r.deleteSuperseded.push(old); else r.superseded.push({ path: old, now });
  }
  const now = new Set(engine), shipped = new Set(all);
  for (const p of Object.keys(locked)) {
    if (now.has(p)) continue;
    // Still in the template but no longer engine (now the project's, or merged): stop tracking it, never delete it.
    if (shipped.has(p)) { r.untrack.push(p); continue; }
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
  if (p.older) throw new Error(`refused: the mirror's engine is from a newer suite (${p.from})`);
  for (const f of [...p.add, ...p.update, ...(p.seed ?? [])]) {
    const to = path.join(mirror, f);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(template, f), to);
  }
  for (const f of [...p.remove, ...(p.deleteSuperseded ?? [])]) fs.rmSync(path.join(mirror, f), { force: true });
  for (const pkg of p.packages ?? []) fs.writeFileSync(path.join(mirror, pkg.path), pkg.next);
  const files = {};
  const merged = new Set((p.packages ?? []).map((x) => x.path).concat(p.mergedAdded ?? []));
  for (const f of [...p.add, ...p.update, ...p.adopt, ...p.keep].sort()) if (!merged.has(f)) files[f] = fingerprint(path.join(mirror, f));
  // The scripts that make `npm run sync` refuse: package.json is the project's, but these are checked too.
  let guard = {};
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(mirror, "package.json"), "utf8"));
    for (const k of GUARD_SCRIPTS) if (pkg.scripts?.[k] != null) guard[k] = pkg.scripts[k];
  } catch {}
  const lock = {
    $comment: "Written by the mendix-agentic suite (mirror/engine.mjs). The engine files below are the suite's: change them in the suite, not here. `npm run engine:check` (and every `npm run sync`) refuses when one was edited.",
    suite: "mendix-agentic",
    version: p.version,
    installed: new Date().toISOString(),
    files,
    scripts: guard,
  };
  fs.mkdirSync(path.join(mirror, path.dirname(LOCK)), { recursive: true });
  fs.writeFileSync(path.join(mirror, LOCK), JSON.stringify(lock, null, 2) + "\n");
  return lock;
}

export const HOW_TO_FIX =
  "Send the change to the suite (mendix-agentic's mirror/template), where every project gets it, or move it into the " +
  "project's own files (a behaviour override in src/flows/overrides/, a proposed page, DIVERGENCES.md). Then put the " +
  "suite's file back with `engine.mjs upgrade --take-suite <path>`.";

/** `"^11.12.0"` → `"11.12.0"`; null when the spec is not a plain x.y.z version (a range, a tag, a path). */
/** `"11.12.6"` (or `"=11.12.6"`, `"v11.12.6"`) → `"11.12.6"`; null for anything else — a range (`^`, `~`, `>=`), a tag,
 *  a path, a two- or four-part version. The mirror's client must be pinned to exactly the app's version. */
function exactVersion(spec) {
  const m = /^[=v]?\s*(\d+\.\d+\.\d+)$/.exec(String(spec ?? "").trim());
  return m ? m[1] : null;
}

/**
 * The `mendix` package the mirror asks for (package.json's dependencies or devDependencies) and, when
 * node_modules has it, the one installed. Null when package.json names none (or can't be read).
 */
export function mendixPackageOf(mirror) {
  let pkg;
  try { pkg = JSON.parse(fs.readFileSync(path.join(mirror, "package.json"), "utf8")); } catch { return null; }
  const spec = pkg.dependencies?.mendix ?? pkg.devDependencies?.mendix;
  if (spec == null) return null;
  let installed = null;
  try { installed = JSON.parse(fs.readFileSync(path.join(mirror, "node_modules", "mendix", "package.json"), "utf8")).version ?? null; } catch {}
  return { spec: String(spec), version: exactVersion(spec), installed };
}

/**
 * One line when the mirror's `mendix` package is not exactly the project's Studio Pro version (SPB-159), else
 * null. Compares x.y.z exactly: the client's code and chunk names change between patch versions. A range in
 * package.json (`^11.12.6`) is named too: the mirror must pin the client. A studioProVersion that is not an
 * x.y.z version (`11.12`, `11.12.6.12345`) can't be compared, and says so. Null when there is nothing to
 * compare (no studioProVersion, no mirror, no mendix dependency).
 */
export function mendixVersionWarning(mirror, studioProVersion) {
  if (!mirror || studioProVersion == null || studioProVersion === "" || !fs.existsSync(mirror)) return null;
  const p = mendixPackageOf(mirror);
  if (!p) return null;
  const want = /^\d+\.\d+\.\d+$/.test(String(studioProVersion).trim()) ? String(studioProVersion).trim() : null;
  if (!want) {
    return (
      `The mirror's mendix package can't be compared with the project's Studio Pro version: studioProVersion is ${JSON.stringify(studioProVersion)}, ` +
      `not an x.y.z version (e.g. "11.12.6") in .claude/mendix-project.json; the mirror asks for mendix ${p.spec}${p.installed ? ` (node_modules has ${p.installed})` : ""}.`
    );
  }
  const problems = [];
  if (!p.version) problems.push(`package.json asks for mendix ${p.spec}, a range rather than one exact version`);
  else if (p.version !== want) problems.push(`package.json asks for mendix ${p.spec}`);
  if (p.installed && p.installed !== want) problems.push(`node_modules has mendix ${p.installed}`);
  if (!problems.length) return null;
  return (
    `The mirror's mendix package is not the project's Studio Pro version: ${problems.join(" and ")}, but studioProVersion is ${want}, ` +
    `so the mirror's golden tests and typecheck run against another client. Set "mendix": "${want}" in ${path.join(mirror, "package.json")} and run npm install there ` +
    `(an engine upgrade never changes the project's version).`
  );
}

/** One or two lines for the session start; empty when there is nothing to say. */
export function sessionLines(mirror, studioProVersion) {
  if (!mirror || !fs.existsSync(mirror)) return [];
  const lines = [];
  const v = mendixVersionWarning(mirror, studioProVersion);
  let c;
  try { c = check(mirror); } catch (e) { return [`The mirror's engine can't be checked: ${e.message}. The mirror step (Gate 3) won't run until it's fixed.`, ...(v ? [v] : [])]; }
  const bad = c.managed ? [...c.edited, ...c.deleted] : [];
  if (bad.length) {
    lines.push(`The mirror's engine was changed in this project (${bad.join(", ")}), so the mirror step (Gate 3) will refuse to run. ${HOW_TO_FIX}`);
  }
  if (v) lines.push(v);
  return lines;
}

/** An option's value; a missing value, or another option in its place, is an error. */
function opt(argv, name) {
  const i = argv.indexOf(name);
  if (i < 0) return undefined;
  const v = argv[i + 1];
  if (v == null || v.startsWith("--")) throw new Error(`${name} needs a value`);
  return v;
}

async function readSettingsOf(ws) {
  const { readSettings } = await import(pathToFileURL(path.join(SUITE_ROOT, "lib", "settings.mjs")).href);
  return readSettings(ws);
}

async function mirrorFrom(argv) {
  if (opt(argv, "--mirror")) return path.resolve(opt(argv, "--mirror"));
  const ws = path.resolve(opt(argv, "--workspace") ?? process.env.CLAUDE_PROJECT_DIR ?? process.cwd());
  const s = await readSettingsOf(ws);
  if (!s || s.error) throw new Error(`no readable .claude/mendix-project.json in ${ws}; pass --mirror <dir>`);
  if (!s.mirrorDir) throw new Error(`${ws} has no mirror (workflow.mirror is not set and there is no mirror/ folder)`);
  return s.mirrorDir;
}

/** The project's studioProVersion for this mirror: from --workspace / CLAUDE_PROJECT_DIR / the current folder, or
 *  with --mirror from the mirror's parent folder — only when that workspace's mirror IS this one. Null otherwise. */
async function studioProVersionFor(argv, mirror) {
  const candidates = opt(argv, "--mirror")
    ? [path.dirname(mirror)]
    : [path.resolve(opt(argv, "--workspace") ?? process.env.CLAUDE_PROJECT_DIR ?? process.cwd())];
  for (const ws of candidates) {
    try {
      const s = await readSettingsOf(ws);
      if (s && !s.error && s.mirrorDir && path.resolve(s.mirrorDir).toLowerCase() === path.resolve(mirror).toLowerCase()) return s.studioProVersion ?? null;
    } catch {}
  }
  return null;
}

function list(label, items) {
  if (items.length) console.log(`${label} (${items.length}):\n${items.map((x) => `  ${x}`).join("\n")}`);
}

async function main(argv) {
  const cmd = argv[0];
  if (!["status", "check", "upgrade"].includes(cmd)) {
    console.error("usage: node engine.mjs status|check|upgrade [--mirror <dir> | --workspace <dir>] [--dry-run] [--take-suite <path,path|all>] [--allow-older]");
    return 2;
  }
  let mirror;
  try { mirror = await mirrorFrom(argv); } catch (e) { console.log(`CANNOT RUN: ${e.message}`); return 1; }
  if (!fs.existsSync(mirror)) { console.log(`CANNOT RUN: ${mirror} does not exist`); return 1; }
  const versionWarning = mendixVersionWarning(mirror, await studioProVersionFor(argv, mirror));
  if (versionWarning) console.log(`WARN: ${versionWarning}`);

  if (cmd === "check") {
    let c;
    try { c = check(mirror); } catch (e) { console.log(`CANNOT RUN: ${e.message}`); return 1; }
    if (!c.managed) { console.log(`not managed: ${mirror} has no ${LOCK.split(path.sep).join("/")}; the suite has never installed its engine here`); return 0; }
    const bad = [...c.edited.map((p) => `${p} (edited)`), ...c.deleted.map((p) => `${p} (deleted)`)];
    if (!bad.length) { console.log(`engine OK: suite ${c.version}, no engine file changed in ${mirror}`); return 0; }
    console.log(`REFUSED: the mirror's engine was changed in this project:\n${bad.map((x) => `  ${x}`).join("\n")}\n${HOW_TO_FIX}`);
    return 1;
  }

  let p;
  try {
    const v = opt(argv, "--take-suite");
    const ts = v == null ? new Set() : v === "all" ? "all" : new Set(v.split(",").map((s) => s.trim().replace(/\\/g, "/")).filter(Boolean));
    p = plan(mirror, { takeSuite: ts, allowOlder: argv.includes("--allow-older") });
  } catch (e) { console.log(`CANNOT RUN: ${e.message}`); return 1; }
  if (p.older && cmd === "upgrade") { console.log(`CANNOT RUN: this mirror's engine came from suite ${p.from}, newer than the suite running this (${p.version}): an older copy of the suite. Pass --allow-older to go back on purpose.`); return 1; }
  console.log(`mirror: ${mirror}`);
  console.log(`engine: ${p.from ? `suite ${p.from}` : "not managed yet"} -> suite ${p.version}${p.older ? " (OLDER: upgrade will stop unless --allow-older)" : ""}`);
  list("add", p.add); list("update", p.update); list("remove", p.remove);
  list("no longer engine (left in place as the project's)", p.untrack);
  list("add the project's starting file (the project's from now on)", p.seed);
  list("the project's copy, now the suite's: compare it with the suite's, then delete it with --take-suite <path> (by name; `all` never deletes one) and drop it from test/sizes.json", p.superseded.map((x) => `${x.path} -> ${x.now}`));
  list("delete the project's copy, now the suite's", p.deleteSuperseded);
  for (const pkg of p.packages) list(`merge into ${pkg.path}`, pkg.changes);
  list("versions the project keeps (check they still work with this engine)", p.notes);
  console.log(`unchanged: ${p.keep.length + p.adopt.length}${p.adopt.length && !p.from ? ` (${p.adopt.length} already identical to the suite's)` : ""}`);
  if (p.conflicts.length) {
    console.log(`REFUSED: ${p.conflicts.length} change(s) the project made to the suite's engine would be replaced; nothing was written:`);
    for (const c of p.conflicts) console.log(`  ${c.path}: ${c.why}`);
    console.log(HOW_TO_FIX);
    return 1;
  }
  if (cmd === "status" || argv.includes("--dry-run")) { console.log("dry run: nothing written"); return 0; }
  apply(mirror, p);
  const lock = readLock(mirror);
  console.log(`installed: suite ${p.version} engine, ${Object.keys(lock.files).length} files recorded in ${LOCK.split(path.sep).join("/")}`);
  if (p.packages.length || (p.mergedAdded ?? []).length) console.log("package.json changed: run npm install in the mirror");
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.error(e.stack || e.message); process.exit(2); });
}
