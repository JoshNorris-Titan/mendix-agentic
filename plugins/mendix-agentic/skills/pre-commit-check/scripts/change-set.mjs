#!/usr/bin/env node
// The change set read from the checkout on disk: every model document changed since a commit, by
// name, with its module, folder, kind and whether it was added, modified or deleted, plus the other files.
// Read-only. It is the change list on a Studio Pro older than 11.15, where /version-control/changes.json
// doesn't exist, and a cross-check on 11.15. It reads the LAST SAVE: where writes don't save themselves
// (11.12.2; unknown on a version not in lib/studio-pro-versions.mjs) a change made over the connection reaches disk only when Studio Pro saves (the suite saves it: autonomous/scripts/save-app.ps1).
//
//   node change-set.mjs [--checkout <dir>] [--base <commit>] [--json]
//
// --checkout  default: the workspace's checkout (.claude/mendix-project.json)
// --base      what to compare with (default HEAD: everything not yet committed). A ticket's branch can pass
//             the commit it started from to see the whole ticket.
// --json      the result as JSON (what project-checks.mjs reads).
//
// Prints:
//   SAVED     when the model on disk was last written (Studio Pro's save)
//   BASE      the commit compared with
//   ADDED / MODIFIED / DELETED  <kind>  <Module> / <folder> / <name>   one line per model document; a domain
//             model also lists the entities and associations added, changed or removed in it. A document whose own
//             file didn't change, but whose place in the .mpr did (moved to another folder or module), is there too
//   MPR       the .mpr itself changed, and what in it did, where that isn't a document's (the Studio Pro version that
//             saved it), or that nothing in it did (Studio Pro's own transaction number)
//   FILE      each changed file outside the model (Java, JavaScript, theme, widgets ...)
//   TOUCHED   the qualified names this change touched (Module.Name, Module.Entity), for matching findings
//   RESULT    a count
// Exit codes: 0 read (with or without changes); 2 not an MPR v2 git checkout, or bad usage.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decode, containers, guid } from "../../studio-pro-authoring/scripts/lib/bson.mjs";
import { findWorkspace, projectSettings } from "../../../lib/settings.mjs";

const KINDS = {
  "Microflows$Microflow": "Microflow", "Microflows$Nanoflow": "Nanoflow", "Microflows$Rule": "Rule",
  "Forms$Page": "Page", "Pages$Page": "Page", "Forms$Snippet": "Snippet", "Pages$Snippet": "Snippet",
  "Forms$Layout": "Layout", "Pages$Layout": "Layout", "Forms$BuildingBlock": "Building block",
  "DomainModels$DomainModel": "Domain model", "Enumerations$Enumeration": "Enumeration",
  "Constants$Constant": "Constant", "JavaActions$JavaAction": "Java action",
  "JavaScriptActions$JavaScriptAction": "JavaScript action", "ScheduledEvents$ScheduledEvent": "Scheduled event",
  "Security$ProjectSecurity": "App security", "Security$ModuleSecurity": "Module security",
  "Navigation$NavigationDocument": "Navigation", "Settings$ProjectSettings": "App settings",
  "Projects$Folder": "Folder", "Projects$ModuleImpl": "Module", "Projects$Module": "Module",
  "Workflows$Workflow": "Workflow", "Texts$SystemTextCollection": "System texts",
  "Images$ImageCollection": "Image collection", "RegularExpressions$RegularExpression": "Regular expression",
  "ImportMappings$ImportMapping": "Import mapping", "ExportMappings$ExportMapping": "Export mapping",
  "JsonStructures$JsonStructure": "JSON structure", "XmlSchemas$XmlSchema": "XML schema",
  "Rest$PublishedRestService": "Published REST service", "Rest$ConsumedRestService": "Consumed REST service",
};
const kindOf = (t) => KINDS[t] || String(t || "unknown").split("$").pop();
// The unit file for an id: mprcontents/<first 2>/<next 2>/<id>.mxunit
const unitPath = (id) => `mprcontents/${id.slice(0, 2)}/${id.slice(2, 4)}/${id}.mxunit`;
const items = (v) => (Array.isArray(v) ? (typeof v[0] === "number" ? v.slice(1) : v) : []);

function git(dir, args, opts = {}) {
  return execFileSync("git", ["-C", dir, ...args], { maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"], ...opts });
}

// What an .mpr of an app stored as many files says, beside those files: every unit's row (its container, the name it has
// there, its content's hash, conflict marks) and which Studio Pro saved it. null when it can't be read.
async function mprRows(file) {
  process.removeAllListeners("warning"); // node:sqlite's experimental warning (Node 22)
  try {
    const { DatabaseSync } = await import("node:sqlite"), db = new DatabaseSync(file, { readOnly: true });
    try {
      const rows = new Map();
      for (const { UnitID, ContainerID, ContainmentName, ContentsHash, ...rest } of db.prepare("SELECT * FROM Unit").all()) {
        rows.set(guid(Buffer.from(UnitID)), { container: ContainerID ? guid(Buffer.from(ContainerID)) : null, as: ContainmentName ?? "", hash: ContentsHash ?? "", rest: JSON.stringify(rest) });
      }
      let saved = ""; try { saved = String(db.prepare("SELECT _ProductVersion AS v FROM _MetaData").get()?.v ?? ""); } catch {}
      return { rows, saved };
    } finally { db.close(); }
  } catch { return null; }
}
// What differs between two .mpr files: { units: [{ id, what: "added" | "removed" | "moved" | "contents" | "marks", from }],
// saved: [before, after] or null }; null when either can't be read. Not the transaction number, which every save changes.
export async function mprChanges(before, after) {
  const a = await mprRows(before), b = await mprRows(after);
  if (!a || !b) return null;
  const units = [];
  for (const [id, r] of b.rows) {
    const was = a.rows.get(id);
    if (!was) units.push({ id, what: "added" });
    else if (was.container !== r.container || was.as !== r.as) units.push({ id, what: "moved", from: was.container });
    else if (was.hash !== r.hash) units.push({ id, what: "contents" });
    else if (was.rest !== r.rest) units.push({ id, what: "marks" });
  }
  for (const id of a.rows.keys()) if (!b.rows.has(id)) units.push({ id, what: "removed" });
  return { units, saved: a.saved !== b.saved ? [a.saved || "?", b.saved || "?"] : null };
}

export async function changeSet({ checkoutDir, base = "HEAD" }) {
  const dir = resolve(checkoutDir);
  if (!existsSync(join(dir, "mprcontents"))) throw new Error(`${dir} has no mprcontents folder: not an MPR v2 checkout`);
  let sha;
  try { sha = git(dir, ["rev-parse", "--verify", `${base}^{commit}`], { encoding: "utf8" }).trim(); }
  catch { throw new Error(`${base} is not a commit in ${dir}`); }

  // every changed path, working tree against the base, plus untracked files, all relative to the checkout (which
  // may sit in a subfolder of its repo: --relative limits the diff to it and drops the prefix)
  const entries = [];
  const diff = git(dir, ["-c", "core.quotepath=off", "diff", "--relative", "--no-renames", "--name-status", "-z", sha], { encoding: "utf8" }).split("\0").filter(Boolean);
  for (let i = 0; i + 1 < diff.length; i += 2) entries.push({ status: diff[i][0], path: diff[i + 1] });
  for (const p of git(dir, ["-c", "core.quotepath=off", "ls-files", "--others", "--exclude-standard", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean)) entries.push({ status: "A", path: p });

  const mprName = readdirSync(dir).find((f) => f.toLowerCase().endsWith(".mpr"));
  const unitEntries = entries.filter((e) => /^mprcontents\/.+\.mxunit$/i.test(e.path));
  const files = entries.filter((e) => !/^mprcontents\//i.test(e.path) && !(mprName && e.path === mprName));

  // read a unit now (working tree) or at the base
  const nowCache = new Map(), baseCache = new Map();
  const readNow = (id) => {
    if (!nowCache.has(id)) { const p = join(dir, unitPath(id)); nowCache.set(id, existsSync(p) ? decode(readFileSync(p)) : null); }
    return nowCache.get(id);
  };
  const readBase = (id) => {
    if (!baseCache.has(id)) { let u = null; try { u = decode(git(dir, ["show", `${sha}:./${unitPath(id)}`])); } catch {} baseCache.set(id, u); }
    return baseCache.get(id);
  };

  // containers now, and at the base (for documents and folders that are gone), and what the .mpr itself says otherwise
  const nowParents = await containers(dir), mprChanged = !!mprName && entries.some((e) => e.path === mprName && e.status !== "A");
  let baseParents = null, inMpr = null;
  if (mprName && (mprChanged || unitEntries.some((e) => e.status === "D"))) {
    const tmp = mkdtempSync(join(tmpdir(), "change-set-"));
    try {
      writeFileSync(join(tmp, mprName), git(dir, ["show", `${sha}:./${mprName}`]));
      baseParents = await containers(tmp);
      if (mprChanged) inMpr = await mprChanges(join(tmp, mprName), join(dir, mprName));
    } catch {} finally { rmSync(tmp, { recursive: true, force: true }); }
  }
  function place(id, atBase) {
    const parents = atBase ? baseParents || nowParents : nowParents || baseParents;
    const read = atBase ? (x) => readBase(x) || readNow(x) : (x) => readNow(x) || readBase(x);
    const folder = []; let module = null;
    const seen = new Set([id]);
    let c = parents && parents.get(id);
    while (c && !seen.has(c)) {
      seen.add(c);
      const u = read(c);
      if (!u) break;
      if (u.$Type === "Projects$ModuleImpl" || u.$Type === "Projects$Module") { module = u.Name; break; }
      if (u.$Type === "Projects$Folder") folder.unshift(u.Name);
      c = parents.get(c);
    }
    return { module, folder: folder.join("/") };
  }

  const units = [];
  const touched = new Set();
  // a unit the .mpr has otherwise than at the base while its own file is as it was: a document moved, above all
  const own = new Set(unitEntries.map((e) => e.path.split("/").pop().replace(/\.mxunit$/i, "").toLowerCase()));
  const only = (inMpr?.units ?? []).filter((u) => !own.has(u.id.toLowerCase()));
  const movedFrom = new Map((inMpr?.units ?? []).filter((u) => u.what === "moved").map((u) => [u.id.toLowerCase(), u.from]));
  const IN_MPR = { contents: "its contents are recorded otherwise in the .mpr, while its own file didn't change", marks: "its conflict marks in the .mpr changed", added: "in the .mpr now, while its own file didn't change", removed: "no longer in the .mpr, while its own file is still there" };
  for (const e of [...unitEntries, ...only.map((u) => ({ status: u.what === "removed" ? "D" : "M", path: unitPath(u.id), only: IN_MPR[u.what] }))]) {
    const id = e.path.split("/").pop().replace(/\.mxunit$/i, "");
    const status = e.status === "A" ? "ADDED" : e.status === "D" ? "DELETED" : "MODIFIED";
    const now = status === "DELETED" ? null : readNow(id);
    const was = status === "ADDED" ? null : readBase(id);
    const u = now || was;
    if (!u) { units.push({ id, status, kind: "unreadable", type: null, module: null, folder: "", name: "", qname: null, details: [`could not read ${e.path}`] }); continue; }
    const { module, folder } = place(id, status === "DELETED");
    const name = u.Name || "";
    const qname = module && name ? `${module}.${name}` : null;
    const details = [];
    if (now && was && was.Name && now.Name && was.Name !== now.Name) details.push(`renamed from ${was.Name}`);
    if (movedFrom.has(id.toLowerCase())) { const p = place(id, true); details.push(`moved from ${[p.module || "?", p.folder].filter(Boolean).join(" / ")}`); if (p.module && name) touched.add(`${p.module}.${name}`); }
    if (e.only) details.push(e.only);
    if (qname && u.$Type !== "Projects$Folder") touched.add(qname);
    if (u.$Type === "Security$ProjectSecurity") touched.add("ProjectSecurity");
    if (u.$Type === "DomainModels$DomainModel" && module) {
      for (const [label, key] of [["entity", "Entities"], ["association", "Associations"], ["association", "CrossAssociations"]]) {
        const before = new Map(items(was && was[key]).map((x) => [x.Name, JSON.stringify(x)]));
        const after = new Map(items(now && now[key]).map((x) => [x.Name, JSON.stringify(x)]));
        for (const [n, j] of after) {
          if (!before.has(n)) details.push(`${label} added ${module}.${n}`);
          else if (before.get(n) !== j) details.push(`${label} changed ${module}.${n}`);
          else continue;
          touched.add(`${module}.${n}`);
        }
        for (const n of before.keys()) if (!after.has(n)) { details.push(`${label} removed ${module}.${n}`); touched.add(`${module}.${n}`); }
      }
      if (module) touched.add(`${module}.DomainModel`);
    }
    if (u.$Type === "Security$ModuleSecurity" && module) touched.add(`${module}.ModuleSecurity`);
    units.push({ id, status, type: u.$Type, kind: kindOf(u.$Type), module, folder, name, qname, details });
  }
  const order = { ADDED: 0, MODIFIED: 1, DELETED: 2 };
  units.sort((a, b) => (order[a.status] - order[b.status]) || String(a.module).localeCompare(String(b.module)) || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));

  // when the model on disk was last written: the newest of the .mpr and the changed unit files (saving an edit to an
  // existing document rewrites only its unit file, not the .mpr)
  let saved = null;
  for (const p of [mprName, ...unitEntries.filter((e) => e.status !== "D").map((e) => e.path)].filter(Boolean)) {
    try { const ms = statSync(join(dir, p)).mtimeMs; if (saved === null || ms > saved) saved = ms; } catch {}
  }
  return {
    checkout: dir, base, sha, saved: saved ? new Date(saved).toISOString() : null,
    units, mpr: !mprChanged ? null : { name: mprName, saved: inMpr?.saved ?? null, unread: !inMpr, only: only.length }, files: files.map((f) => ({ status: f.status === "A" ? "ADDED" : f.status === "D" ? "DELETED" : "MODIFIED", path: f.path })),
    touched: [...touched].sort(),
  };
}

// What two git trees of a checkout (gate-result.mjs's fingerprints) have otherwise in the .mpr alone, in words: a document
// moved, say. `changed`: the files that differ between them, whose units are named by those. [] when only the transaction
// number did; an .mpr that can't be read is one line saying so.
export async function mprOnlyChanges({ checkoutDir, mpr, before, after, changed = [] }) {
  const tmp = mkdtempSync(join(tmpdir(), "mpr-only-"));
  try {
    for (const [n, tree] of [["before.mpr", before], ["after.mpr", after]]) writeFileSync(join(tmp, n), git(checkoutDir, ["show", `${tree}:./${mpr}`]));
    const d = await mprChanges(join(tmp, "before.mpr"), join(tmp, "after.mpr"));
    if (!d) return [`${mpr} (what changed in it couldn't be read)`];
    const own = new Set(changed.map((f) => f.split("/").pop().replace(/\.mxunit$/i, "").toLowerCase()));
    const name = (id) => { try { const u = decode(readFileSync(join(checkoutDir, unitPath(id)))); return `${kindOf(u.$Type)} ${u.Name || "(no name)"}`; } catch { return `a document (${id})`; } };
    const SAID = { moved: "moved to another folder or module", contents: "recorded otherwise in the .mpr", marks: "its conflict marks changed", added: "added to the .mpr", removed: "gone from the .mpr" };
    return [...d.units.filter((u) => !own.has(u.id.toLowerCase())).map((u) => `${name(u.id)} (${SAID[u.what]})`), ...(d.saved ? [`${mpr} (saved by Studio Pro ${d.saved[1]}, before by ${d.saved[0]})`] : [])];
  } catch (e) { return [`${mpr} (what changed in it couldn't be read: ${String(e.message || e).split("\n")[0]})`]; }
  finally { rmSync(tmp, { recursive: true, force: true }); }
}

// Does a lint finding's element ("Main.SUB_X", "Core.Core.Account", "Main.Order.Status", "ProjectSecurity")
// belong to something this change touched?
// mxcli writes some elements as Module.Module.Name; the name (or entity) is the part after the module, and an
// attribute or association follows it (Main.Order.Status belongs to Main.Order). A finding with no element at all
// can't be placed: callers treat it as on the change.
export function touches(touched, element) {
  if (!element) return false;
  let parts = element.split(".");
  if (parts.length > 2 && parts[1] === parts[0]) parts = [parts[0], ...parts.slice(2)];
  for (const t of touched) {
    if (t === element) return true;
    const [mod, ...rest] = t.split(".");
    const name = rest.join(".");
    if (!name) continue;
    if (parts[0] === mod && parts[1] === name) return true;
  }
  return false;
}

export function report(cs) {
  const out = [];
  const line = (tag, msg) => out.push(`${(tag + " ").padEnd(10)}${msg}`);
  line("SAVED", cs.saved ? `${cs.saved} (the model on disk; a change Studio Pro has not saved is not in it)` : "unknown");
  line("BASE", `${cs.base} (${cs.sha.slice(0, 8)})`);
  for (const u of cs.units) {
    const where = [u.module || "?", u.folder, u.name || "(no name)"].filter(Boolean).join(" / ");
    line(u.status, `${u.kind.padEnd(16)} ${where}`);
    for (const d of u.details) line("", `  ${d}`);
  }
  if (cs.mpr?.unread) line("MPR", `${cs.mpr.name} changed, and what in it changed couldn't be read: a document moved to another folder wouldn't be listed here`);
  if (cs.mpr?.saved) line("MPR", `${cs.mpr.name} was last saved by Studio Pro ${cs.mpr.saved[1]}, before by ${cs.mpr.saved[0]}`);
  if (cs.mpr && !cs.mpr.unread && !cs.mpr.saved && !cs.units.length) line("MPR", `${cs.mpr.name} changed, but no document, folder or version in it did (Studio Pro's own transaction number)`);
  for (const f of cs.files) line("FILE", `${f.status.toLowerCase().padEnd(9)}${f.path}`);
  if (cs.touched.length) line("TOUCHED", cs.touched.join(", "));
  line("RESULT", `${cs.units.length} model document(s) and ${cs.files.length} other file(s) changed since ${cs.base}`);
  return out.join("\n");
}

const cli = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (cli) {
  const argv = process.argv.slice(2);
  const opts = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith("--")) opts[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  let checkoutDir = typeof opts.checkout === "string" ? opts.checkout : null;
  if (!checkoutDir) {
    const ws = findWorkspace();
    checkoutDir = ws ? projectSettings(ws).checkoutDir : null;
  }
  if (!checkoutDir) { console.log("usage: change-set.mjs --checkout <dir> [--base <commit>] [--json]   (no workspace found)"); process.exit(2); }
  try {
    const cs = await changeSet({ checkoutDir, base: typeof opts.base === "string" ? opts.base : "HEAD" });
    console.log(opts.json ? JSON.stringify(cs, null, 2) : report(cs));
  } catch (e) {
    console.log(`CANNOT READ ${e.message}`);
    process.exit(2);
  }
}
