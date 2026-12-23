// The parts of marketplace.mjs that decide things, with no Studio Pro, network or clicking in them (SPB-191).
// Reads a checkout's saved model (mprcontents/**/*.mxunit, or an MPR v1 file such as a module package's project.mpr).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fact, listed, versionsWith } from "../../../lib/studio-pro-versions.mjs";
import { decode, clean, guid } from "../../studio-pro-authoring/scripts/lib/bson.mjs";

// ---- versions ------------------------------------------------------------------------------
// "4.10.2" against "4.9": by number, a missing part counts as 0; text after a dash or space ("1.2.0-beta") is ignored
export function compareVersions(a, b) {
  const parts = (v) => String(v ?? "").trim().split(/[-\s+]/)[0].split(".").map((x) => parseInt(x, 10) || 0);
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}
// The update that keeps a project's changes, only on a Studio Pro it was proven on (lib/studio-pro-versions.mjs). 11.12.6
// has no such menu item, and Mendix lists lost stored data for 11.12.3 to 11.12.6; 11.14 and 11.15 have no such update either.
export const UPDATE_ON = listed(versionsWith("moduleUpdate"));
export const canUpdate = (studioPro) => fact(studioPro, "moduleUpdate") === true;

// One module against its Marketplace versions -> { state, installed, newest, target, original }.
//   behind   a newer version that works on this Studio Pro is out (target is that version's entry)
//   current  the newest that works here is installed (newest may still name one that needs a newer Studio Pro)
//   unknown  can't be matched; why says so
// record: the version the suite noted at its last update of this module; see installedVersion.
export function judgeModule(mod, versions, studioPro, record = null) {
  const installed = installedVersion(mod, record);
  const base = { name: mod.name, contentId: mod.contentId, installed, newest: null, target: null, original: null };
  if (!mod.contentId) return { ...base, state: "unknown", why: "it carries no Marketplace id" };
  if (!Array.isArray(versions)) return { ...base, state: "unknown", why: versions?.error || "the Marketplace gave no versions" };
  if (!versions.length) return { ...base, state: "unknown", why: "the Marketplace lists no versions for it" };
  if (!installed) return { ...base, state: "unknown", why: "the model doesn't say which version is installed" };
  const sorted = [...versions].sort((a, b) => compareVersions(b.versionNumber, a.versionNumber));
  const newest = sorted[0].versionNumber;
  const fit = sorted.find((v) => !v.minSupportedMendixVersion || compareVersions(v.minSupportedMendixVersion, studioPro) <= 0) || null;
  const original = sorted.find((v) => v.versionNumber === installed) || null;
  const behind = !!fit && compareVersions(fit.versionNumber, installed) > 0;
  return { ...base, state: behind ? "behind" : "current", newest, target: behind ? fit : null, original };
}
// The version a module is really at. After an update the model shows the label the publisher left in the package
// (Administration 4.5.0 says 2.0.1), so marketplace.mjs notes the real one; the note counts only while the label is
// still the one it saw then, so an update made by hand afterwards isn't misread.
export function installedVersion(mod, record) {
  if (record && record.version && record.label === mod.label) return record.version;
  return mod.label || null;
}

// ---- reading the model ---------------------------------------------------------------------
function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(f); else if (e.name.endsWith(".mxunit")) yield f;
  }
}
// Every unit of a model: { id, container, bytes, doc } with doc decoded, ids kept.
export async function readModel(dir, mprName = null) {
  const mpr = mprName || fs.readdirSync(dir).find((f) => f.toLowerCase().endsWith(".mpr"));
  if (!mpr) throw new Error(`no .mpr in ${dir}`);
  process.removeAllListeners("warning");
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path.join(dir, mpr), { readOnly: true });
  try {
    const id = (b) => (b ? guid(Buffer.from(b)) : null);
    const cols = db.prepare("PRAGMA table_info(Unit)").all().map((c) => c.name);
    const parents = new Map(db.prepare("SELECT UnitID, ContainerID FROM Unit").all().map((r) => [id(r.UnitID), id(r.ContainerID)]));
    const out = [];
    const add = (unitId, bytes) => { if (parents.has(unitId)) out.push({ id: unitId, container: parents.get(unitId), bytes, doc: decode(bytes) }); };
    if (fs.existsSync(path.join(dir, "mprcontents"))) for (const f of files(path.join(dir, "mprcontents"))) add(path.basename(f, ".mxunit"), fs.readFileSync(f));
    else {
      const hasContents = cols.includes("Contents");
      const sql = hasContents ? "SELECT UnitID, Contents FROM Unit" : "SELECT UnitID, Contents FROM UnitContents";
      for (const r of db.prepare(sql).all()) if (r.Contents) add(id(r.UnitID), Buffer.from(r.Contents));
    }
    if (!out.length) throw new Error(`no model units could be read from ${path.join(dir, mpr)}`);
    return out;
  } finally { db.close(); }
}
const isModule = (u) => u.doc.$Type === "Projects$ModuleImpl";
export function marketplaceModules(model) {
  return model.filter((u) => isModule(u) && u.doc.FromAppStore).map((u) => ({
    name: u.doc.Name, label: u.doc.AppStoreVersion || null,
    contentId: String(u.doc.AppStorePackageIdString || u.doc.AppStorePackageId || "").replace(/^0$/, "") || null,
  })).sort((a, b) => a.name.localeCompare(b.name));
}
// A module's own units, with a readable name each: "Page Account_Overview", "Domain model", "Security".
export function moduleUnits(model, name) {
  const mod = model.find((u) => isModule(u) && u.doc.Name === name);
  if (!mod) return null;
  const byId = new Map(model.map((u) => [u.id, u]));
  const inside = (u) => { for (let c = u.container, n = 0; c && n < 50; n++) { if (c === mod.id) return true; c = byId.get(c)?.container; } return false; };
  return model.filter((u) => u !== mod && inside(u)).map((u) => ({ ...u, label: unitLabel(u.doc) }));
}
// as Studio Pro's Changes list names a document: its own name, or these words for the ones that have none
const FIXED = { "DomainModels$DomainModel": "Domain model", "Security$ModuleSecurity": "Security", "Projects$ModuleSettings": "Settings" };
export const unitLabel = (doc) => doc.Name || FIXED[doc.$Type] || doc.$Type;

// ---- what a project changed inside a module --------------------------------------------------
// A document with every id replaced by the order it first appears in: two copies of the same document whose ids were
// made afresh (an import does that) come out the same, and a reference to another element still counts.
const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// known: the widget settings that weren't blank by default in the older version (widgetSettings); a blank in one of those is somebody's choice, in any
// other it is what a widget refresh leaves. Without it, blanks don't count.
export function fingerprint(doc, known = null) {
  const seen = new Map();
  const walk = (v) => {
    if (typeof v === "string") { if (!GUID.test(v)) return v; if (!seen.has(v)) seen.set(v, `#${seen.size}`); return seen.get(v); }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, walk(v[k])]));
    return v;
  };
  return JSON.stringify(walk(plainWidgets(settle(doc), known)));
}
// What Studio Pro itself reorders or fills in, which is nobody's change: a "visible for these values" list gets a
// "no" for each value a newer Studio Pro added to the enumeration, and a module's setup settings change order.
const CONDITIONAL = /^Forms\$Conditional(Visibility|Editability)Settings$/;
const noIds = (v) => JSON.stringify(v, (k, x) => (k === "$ID" ? undefined : x));
const sorted = (v, by) => [...v].sort((a, b) => (by(a) < by(b) ? -1 : by(a) > by(b) ? 1 : 0));
function settle(v, setup = false) {
  if (Array.isArray(v)) { const l = v.map((x) => settle(x, setup)); return setup ? sorted(l, noIds) : l; }
  if (!v || typeof v !== "object") return v;
  const inSetup = setup || v.$Type === "Projects$SetupSettings";
  const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, settle(x, inSetup)]));
  if (CONDITIONAL.test(v.$Type ?? "") && Array.isArray(o.Conditions))
    o.Conditions = sorted(o.Conditions.filter((c) => c?.$Type === "Enumerations$Condition" && c.EditableVisible), (c) => c.AttributeValue);
  return o;
}
// A pluggable widget as its settings by name, without the widget's own definition: "update all widgets" rewrites that
// definition in every page and adds its new settings at their defaults, which is nobody's change. A setting at its
// default is left out on both sides, so only one somebody set still counts.
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x !== "number") : []);
export function widgetSettings(docs) {
  const out = new Set();
  const learn = (id, ot) => { for (const p of list(ot?.PropertyTypes)) { if (p.ValueType?.DefaultValue || texts(p.ValueType?.Translations).some(Boolean)) out.add(`${id}/${p.PropertyKey}`); learn(id, p.ValueType?.ObjectType); } };
  const walk = (v) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    if (v.$Type === "CustomWidgets$CustomWidget" && v.Type) learn(v.Type.WidgetId, v.Type.ObjectType);
    Object.values(v).forEach(walk);
  };
  walk(docs);
  return out;
}
export function plainWidgets(v, known = null) {
  if (Array.isArray(v)) return v.map((x) => plainWidgets(x, known));
  if (!v || typeof v !== "object") return v;
  if (v.$Type === "CustomWidgets$CustomWidget" && v.Type && v.Object) {
    const types = new Map();
    const learn = (ot) => { for (const p of list(ot?.PropertyTypes)) { types.set(p.$ID, p); if (p.ValueType?.ObjectType) learn(p.ValueType.ObjectType); } };
    learn(v.Type.ObjectType);
    const settings = (obj) => {
      const out = {};
      for (const p of list(obj?.Properties)) {
        const type = types.get(p.TypePointer);
        if (type && atDefault(p.Value, type.ValueType, !!known?.has(`${v.Type.WidgetId}/${type.PropertyKey}`))) continue;
        const { TypePointer, $ID, Objects, ...rest } = p.Value || {};
        out[type ? type.PropertyKey : `? ${p.TypePointer}`] = { ...plainWidgets(rest, known), Objects: list(Objects).map(settings) };
      }
      return out;
    };
    const { Type, Object: obj, ...rest } = v;
    return { ...plainWidgets(rest, known), WidgetId: Type.WidgetId, Settings: settings(obj) };
  }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plainWidgets(x, known)]));
}
const texts = (v) => (Array.isArray(v) ? v.flatMap(texts) : v && typeof v === "object" ? (typeof v.Text === "string" ? [v.Text] : Object.values(v).flatMap(texts)) : []);
function atDefault(value, type, strict) {
  if (!value || !type) return !value;
  const own = [type.DefaultValue, type.DefaultType];
  const words = new Set(texts(type.Translations));
  return Object.entries(value).every(([k, x]) => {
    if (k.startsWith("$") || k === "TypePointer" || x == null) return true;
    // an expression's value is in Expression, and refreshing widgets leaves some of those blank whatever the default is
    if (strict && k === "PrimitiveValue" && type.Type !== "Expression") return x === (type.DefaultValue ?? "") || x === own[1];   // blank is a choice too, where the default isn't
    if (x === "" || x === "None") return true;
    if (typeof x === "string") return own.includes(x);
    if (Array.isArray(x)) return !list(x).length;
    if (x.$Type === "Forms$NoAction") return true;
    if (k === "TextTemplate" || k === "TranslatableValue") return !list(x.Parameters).length && texts(x).every((s) => !s || words.has(s)) && (!strict || texts(x).some(Boolean) || ![...words].some(Boolean));
    return false;
  });
}
const isFolder = (u) => u.doc.$Type === "Projects$Folder";
// two versions of a module -> the documents that differ: { label, type, how: changed|added|removed }
export function changedUnits(from, to) {
  const key = (u) => `${u.doc.$Type}\n${u.label}`, known = widgetSettings(from.map((u) => u.doc));
  const map = (units) => {
    const m = new Map();
    for (const u of units.filter((x) => !isFolder(x))) { const k = key(u); m.set(k, [...(m.get(k) || []), fingerprint(u.doc, known)].sort()); }
    return m;
  };
  const a = map(from), b = map(to), out = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const [type, label] = k.split("\n"), x = a.get(k), y = b.get(k);
    if (!x) out.push({ label, type, how: "added" });
    else if (!y) out.push({ label, type, how: "removed" });
    else if (x.join("\n") !== y.join("\n")) out.push({ label, type, how: "changed" });
  }
  return out.sort((p, q) => p.label.localeCompare(q.label));
}
// What to answer when a document conflicts. ours / theirs: the documents the project and the publisher changed.
//   New    the project never touched it
//   Local  only the project changed it, so nothing of the publisher's is lost
//   both   both did: Studio Pro takes one whole document or the other, so a person has to choose (Josh, in the plan)
export function decideConflicts(ours, theirs) {
  const o = new Set(ours.map((x) => x.label)), t = new Set(theirs.map((x) => x.label));
  const local = [...o].filter((l) => !t.has(l)), both = [...o].filter((l) => t.has(l));
  return { local, both };
}

// ---- files a package brings ------------------------------------------------------------------
const sha = (b) => crypto.createHash("sha1").update(b).digest("hex");
const TEXT = /\.(s?css|js|jsx|mjs|ts|tsx|json|java|html?|xml|md|txt|properties|svg)$/i;
// An action's code file: Studio Pro writes the rest of it again on every run, and says in its header that it keeps only
// the imports and what is between the two pairs of marks. So only those can hold somebody's change.
export function ownCode(text) {
  if (!/generated by Mendix/i.test(text.slice(0, 300)) || !text.includes("BEGIN USER CODE")) return text;
  const parts = [...text.matchAll(/\/\/ BEGIN (USER|EXTRA) CODE\n([\s\S]*?)\/\/ END \1 CODE/g)].map((m) => `${m[1]}\n${m[2].trim()}`);
  return [...text.slice(0, text.indexOf("// BEGIN")).split("\n").filter((l) => /^\s*import\b/.test(l)).map((l) => l.trim()).sort(), ...parts].join("\n");
}
export const fileHash = (f) => {
  const b = fs.readFileSync(f);
  if (!TEXT.test(f)) return sha(b);
  const text = b.toString("utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  return sha(/\.(java|js)$/i.test(f) ? ownCode(text) : text);
};
// the package's files as the checkout has them now -> [{ file, how: changed|removed }]
export function changedFiles(packageDir, checkoutDir, list) {
  const out = [];
  for (const f of list) {
    const a = path.join(packageDir, f), b = path.join(checkoutDir, f);
    if (!fs.existsSync(a)) continue;
    if (!fs.existsSync(b)) out.push({ file: f, how: "removed" });
    else if (fileHash(a) !== fileHash(b)) out.push({ file: f, how: "changed" });
  }
  return out;
}
// Files the project has differently from the module's old version, and who wins each. A widget package is a version, not
// an edit (projects update widgets on their own): the newer one wins. -> { keep, take, ask }
export function decideFiles(ourFiles, theirFiles, widgetVersions = () => null) {
  const keep = [], take = [], ask = [];
  for (const { file } of ourFiles) {
    if (!theirFiles.some((t) => t.file === file)) { keep.push(file); continue; }
    const v = /(^|\/)widgets\/[^/]+\.mpk$/i.test(file) ? widgetVersions(file) : null;
    const by = v && v.ours && v.theirs ? compareVersions(v.ours, v.theirs) : 0;
    (by > 0 ? keep : by < 0 ? take : ask).push(file);
  }
  return { keep, take, ask };
}
// files the new version brings that the old one didn't, where the project already has something else at that place
export const ownFiles = (newDir, checkoutDir, added) => changedFiles(newDir, checkoutDir, added).filter((x) => x.how === "changed").map((x) => ({ file: x.file, how: "own" }));
// The documents that must stay as the project has them, by type and name: a module can have a page and a snippet of one name,
// and only the one the project changed is its own. staying: before the update; strayed: those that differ after it.
const isUnit = (u, x) => u.label === x.label && (!x.type || u.doc.$Type === x.type);
export const staying = (units, ours, labels) => ours.filter((x) => x.how !== "removed" && x.label !== "Security" && labels.includes(x.label))
  .flatMap((x) => units.filter((u) => isUnit(u, x)).map((u) => ({ label: x.label, type: x.type, print: fingerprint(u.doc) })));
// an update opened by 2.43.0 noted them by name alone
export const strayed = (units, mine) => (Array.isArray(mine) ? mine : Object.entries(mine || {}).map(([label, print]) => ({ label, print })))
  .filter((x) => !units.some((u) => isUnit(u, x) && fingerprint(u.doc) === x.print));
export const cameBack = (units, s, take) => (s.ourUnits ? s.ourUnits.filter((x) => x.how === "removed") : (s.removedDocs || []).map((label) => ({ label })))
  .filter((x) => !take.includes(x.label) && units.some((u) => isUnit(u, x)));
// the names among `labels` that more than one document of the module has, in any of the versions
export const sharedNames = (versions, labels) => [...new Set(labels)].filter((l) => versions.some((units) => units.filter((u) => u.label === l && u.doc?.$Type !== "Projects$Folder").length > 1));
// the same in both places: alike, or in neither
export function sameFile(newDir, checkoutDir, f) {
  const a = path.join(newDir, f), b = path.join(checkoutDir, f), there = fs.existsSync(a);
  return there === fs.existsSync(b) && (!there || fileHash(a) === fileHash(b));
}
export function packageFiles(xml) {
  return [...String(xml).matchAll(/<file\s+path="([^"]+)"/g)].map((m) => m[1].replaceAll("\\", "/")).filter((f) => !f.split("/").includes("..") && !path.isAbsolute(f));
}

// ---- access and stored data, before and after ------------------------------------------------
// Everything an update can quietly take away without an error: who holds which module role, who may open or run each
// document, and the ids the database's tables and columns are tied to.
export function snapshot(model) {
  const access = {}, userRoles = {}, stored = {}, roles = {}, rules = {};
  const byId = new Map(model.map((u) => [u.id, u]));
  const moduleOf = (u) => { for (let c = u.id, n = 0; c && n < 50; n++) { const x = byId.get(c); if (!x) break; if (isModule(x)) return x.doc.Name; c = x.container; } return ""; };
  for (const u of model) {
    const d = clean(u.doc), mod = moduleOf(u);
    if (d.$Type === "Security$ProjectSecurity") { for (const r of d.UserRoles || []) userRoles[r.Name] = [...(r.ModuleRoles || [])].sort(); continue; }
    if (d.$Type === "Security$ModuleSecurity") { roles[mod] = (d.ModuleRoles || []).map((r) => ({ name: r.Name, doc: r.Description || "" })); continue; }
    if (d.$Type === "DomainModels$DomainModel") {
      // an entity that says it is non-persistable holds nothing in the database; one with a generalization may, so it counts
      const kept = (e) => !(e?.MaybeGeneralization?.$Type === "DomainModels$NoGeneralization" && e.MaybeGeneralization.Persistable === false);
      const ends = new Map(list(u.doc.Entities).map((e) => [e.$ID, e]));   // from the document itself: clean() drops the ids
      for (const e of d.Entities || []) {
        const en = `${mod}.${e.Name}`;
        if (e.GUID && kept(e)) stored[en] = e.GUID;
        for (const a of e.Attributes || []) if (a.GUID && kept(e)) stored[`${en}.${a.Name}`] = a.GUID;
        const held = new Set((e.AccessRules || []).flatMap((r) => r.AllowedModuleRoles || r.ModuleRoles || []));
        access[`entity ${en}`] = [...held].sort();
        // what each role may do there, rule by rule, whatever the order
        for (const role of held) {
          rules[`${en} for ${role}`] = JSON.stringify((e.AccessRules || []).filter((r) => (r.AllowedModuleRoles || r.ModuleRoles || []).includes(role)).map((r) => [
            !!r.AllowCreate, !!r.AllowDelete, r.DefaultMemberAccessRights || "", r.XPathConstraint || "",
            (r.MemberAccesses || []).map((m) => `${m.Attribute || m.Association}=${m.AccessRights}`).sort().join(","),
          ].join("|")).sort());
        }
      }
      for (const a of [...list(u.doc.Associations), ...list(u.doc.CrossAssociations)]) if (a.GUID && [a.ParentPointer, a.ChildPointer].every((x) => !ends.has(x) || kept(ends.get(x)))) stored[`${mod}.${a.Name}`] = a.GUID;
      continue;
    }
    const allowed = d.AllowedModuleRoles || d.AllowedRoles;
    if (Array.isArray(allowed) && d.Name) access[`${d.$Type.split("$").pop()} ${mod}.${d.Name}`] = [...allowed].filter((x) => typeof x === "string").sort();
  }
  return { access, userRoles, stored, roles, rules };
}
// -> { userRoles: [{ role, lost: [...] }], access: [{ what, lost }], stored: [{ what, how }], rules: [changed] }
export function losses(before, after) {
  const gone = (a = [], b = []) => a.filter((x) => !b.includes(x));
  const userRoles = Object.entries(before.userRoles).map(([role, had]) => ({ role, lost: gone(had, after.userRoles[role]) })).filter((x) => x.lost.length);
  const access = Object.entries(before.access).filter(([w]) => after.access[w]).map(([what, had]) => ({ what, lost: gone(had, after.access[what]) })).filter((x) => x.lost.length);
  const ids = new Set(Object.values(after.stored));   // a new name with the same stored id is a rename: the data stays
  const stored = Object.entries(before.stored).filter(([w, id]) => !ids.has(id)).map(([what]) => ({ what, how: after.stored[what] ? "its stored id changed" : "it is gone" }));
  // the rules of a role that still reaches the entity, now different: not a loss for certain, so shown to be looked at
  const rules = Object.keys(before.rules || {}).filter((k) => after.rules?.[k] && after.rules[k] !== before.rules[k]);
  return { userRoles, access, stored, rules };
}
export function doubledRoles(roles) {
  const n = new Map(); for (const r of roles || []) n.set(r.name, (n.get(r.name) || 0) + 1);
  return [...n].filter(([, c]) => c > 1).map(([name]) => name);
}

// ---- errors ----------------------------------------------------------------------------------
// mx check's lines -> the ones that weren't there before (each counted, so a second copy of an old error is new)
export function newErrors(before, after) {
  const left = new Map(); for (const l of before) left.set(l, (left.get(l) || 0) + 1);
  return after.filter((l) => { const n = left.get(l) || 0; if (n) { left.set(l, n - 1); return false; } return true; });
}

// Which token the Marketplace gets: the machine's general one, or the one kept for the Marketplace alone when there is no
// general one, it can't be decrypted, or the Marketplace refuses it (`accepts`, asked only when there are two different ones).
export async function pickToken(general, own, accepts) {
  const get = (f) => { try { return { t: f() }; } catch (e) { return { t: null, e }; } };
  const g = get(general), o = get(own);
  if (g.t && (!o.t || o.t === g.t || await accepts(g.t))) return g.t;
  if (o.t) return o.t;
  if (g.e || o.e) throw g.e ?? o.e;
  return null;
}
