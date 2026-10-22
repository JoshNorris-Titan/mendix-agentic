#!/usr/bin/env node
// Read a model document straight from the checkout on disk (mprcontents/**/*.mxunit, BSON).
// Read-only. Use it for what the connection cannot read on 11.15: layouts, nanoflows, Java and
// JavaScript actions, scheduled events. On 11.15 disk matches the model after every write; on
// older versions disk shows the last save.
//
//   node read-unit.mjs <Module.Name> [--type <$Type>] [--ids]   the unit as JSON
//   node read-unit.mjs --summary <Module.Name>                  a short summary for its type
//   node read-unit.mjs --layout <Module.Layout_X> [--expect <spec.json>]
//   node read-unit.mjs --nanoflow <Module.NACT_X>
//   node read-unit.mjs --list <Module> [--type <$Type>]         every document in a module
//   common: [--checkout <dir>]  (default: the workspace's checkout from .claude/mendix-project.json)
//
// --summary knows layouts (widget tree), microflows and nanoflows (allowed roles, entity access,
// call targets), Java and JavaScript actions (parameters, return type, whether the user code is
// still the generated stub), and scheduled events (microflow, enabled, interval, start time).
// --layout prints the widget tree: type, name, class, render mode, caption, action, and
// placeholders. With --expect it compares the tree with a spec (see
// skills/scaffold-theme/reference/layout-specs/) and lists every difference at once.
// Folders and modules come from App.mpr's Unit table (read with node:sqlite, read-only).
//
// Exit codes: 0 found (and matches the spec); 1 differs from the spec; 2 not found or bad usage.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { findWorkspace, readProject, parseArgs } from "../../scaffold-verification/scripts/lib/workspace.mjs";

const { opts, rest } = parseArgs(process.argv.slice(2), ["ids", "summary"]);
function stop(code, msg) { console.log(msg); process.exit(code); }

// ---- BSON ---------------------------------------------------------------------------------
// Mendix stores a 16-byte binary as a .NET Guid: the first three groups are little-endian.
function guid(b) {
  const h = [...b].map((x) => x.toString(16).padStart(2, "0"));
  const le = (a) => a.slice().reverse().join("");
  return [le(h.slice(0, 4)), le(h.slice(4, 6)), le(h.slice(6, 8)), h.slice(8, 10).join(""), h.slice(10).join("")].join("-");
}

export function decode(buf, i = 0, isArray = false) {
  const end = i + buf.readInt32LE(i);
  i += 4;
  const out = isArray ? [] : {};
  while (i < end - 1) {
    const t = buf[i++];
    const j = buf.indexOf(0, i);
    const key = buf.toString("utf8", i, j);
    i = j + 1;
    let v;
    switch (t) {
      case 1: v = buf.readDoubleLE(i); i += 8; break;
      case 2: { const l = buf.readInt32LE(i); v = buf.toString("utf8", i + 4, i + 4 + l - 1); i += 4 + l; break; }
      case 3: case 4: { const l = buf.readInt32LE(i); v = decode(buf, i, t === 4); i += l; break; }
      case 5: { const l = buf.readInt32LE(i); const b = buf.subarray(i + 5, i + 5 + l); v = l === 16 ? guid(b) : `<binary ${l} bytes>`; i += 5 + l; break; }
      case 8: v = buf[i] === 1; i += 1; break;
      case 9: v = new Date(Number(buf.readBigInt64LE(i))).toISOString(); i += 8; break;
      case 10: v = null; break;
      case 16: v = buf.readInt32LE(i); i += 4; break;
      case 18: v = Number(buf.readBigInt64LE(i)); i += 8; break;
      default: throw new Error(`unsupported BSON type ${t} at byte ${i}`);
    }
    if (isArray) out.push(v); else out[key] = v;
  }
  return out;
}

// Mendix lists start with a storage marker (1, 2 or 3); drop it. Drop $ID unless asked.
function clean(v, keepIds) {
  if (Array.isArray(v)) {
    const items = typeof v[0] === "number" ? v.slice(1) : v;
    return items.map((x) => clean(x, keepIds));
  }
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (keepIds || k !== "$ID") o[k] = clean(x, keepIds);
    return o;
  }
  return v;
}

// ---- The checkout and its index -----------------------------------------------------------
function checkoutDir() {
  if (opts.checkout) return resolve(String(opts.checkout));
  const ws = findWorkspace();
  const p = readProject(ws);
  if (ws && p.checkout) return resolve(ws, p.checkout);
  if (existsSync(join(process.cwd(), "mprcontents"))) return process.cwd();
  return null;
}

async function containers(dir) {
  const mpr = readdirSync(dir).find((f) => f.toLowerCase().endsWith(".mpr"));
  if (!mpr) return null;
  process.removeAllListeners("warning"); // node:sqlite prints an experimental warning on Node 22
  try {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(dir, mpr), { readOnly: true });
    const map = new Map();
    for (const r of db.prepare("SELECT UnitID, ContainerID FROM Unit").all()) {
      map.set(guid(Buffer.from(r.UnitID)), r.ContainerID ? guid(Buffer.from(r.ContainerID)) : null);
    }
    db.close();
    return map;
  } catch (e) {
    console.error(`WARNING   could not read ${mpr} (${e.message}); module and folder names are unknown.`);
    return null;
  }
}

async function loadIndex(dir) {
  const root = join(dir, "mprcontents");
  if (!existsSync(root)) stop(2, `NO MPRCONTENTS: ${root} not found. Pass --checkout <dir> (an MPR v2 checkout).`);
  const units = new Map();
  (function walk(d) {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".mxunit")) {
        const u = decode(readFileSync(p));
        units.set(u.$ID, { id: u.$ID, type: u.$Type, name: u.Name ?? "", file: p, unit: u });
      }
    }
  })(root);
  const parent = await containers(dir);
  for (const x of units.values()) {
    x.module = null; x.folder = [];
    if (!parent) continue;
    let c = parent.get(x.id);
    const seen = new Set([x.id]); // the project unit is its own container
    while (c && units.has(c) && !seen.has(c)) {
      seen.add(c);
      const up = units.get(c);
      if (up.type === "Projects$ModuleImpl") { x.module = up.name; break; }
      if (up.type === "Projects$Folder") x.folder.unshift(up.name);
      c = parent.get(c);
    }
  }
  return units;
}

function find(units, qname, type) {
  const dot = qname.indexOf(".");
  const mod = dot > 0 ? qname.slice(0, dot) : null;
  const name = dot > 0 ? qname.slice(dot + 1) : qname;
  let hits = [...units.values()].filter((u) => u.name === name && u.type !== "Projects$Folder" && u.type !== "Projects$ModuleImpl");
  if (type) hits = hits.filter((u) => u.type === type);
  const inModule = hits.filter((u) => u.module === mod);
  if (inModule.length) hits = inModule;
  else if (mod && hits.some((u) => u.module)) hits = [];
  if (!hits.length) stop(2, `NOT FOUND ${qname}${type ? ` (${type})` : ""} in ${units.size} units on disk. A document only reaches disk once Studio Pro has written it.`);
  if (hits.length > 1) {
    console.log(`AMBIGUOUS ${qname}: ${hits.map((h) => `${h.type} in ${h.module ?? "?"}/${h.folder.join("/")}`).join("; ")}. Pass --type.`);
    process.exit(2);
  }
  return hits[0];
}

// ---- Summaries ----------------------------------------------------------------------------
const short = (t) => String(t || "").split("$").pop();
const textOf = (t) => (t && Array.isArray(t.Items) ? t.Items.map((x) => x.Text).filter(Boolean).join(" | ") : "");

function widgetInfo(o) {
  const app = o.Appearance || {};
  const cap = o.CaptionTemplate || o.Content || o.Caption;
  const caption = cap ? textOf(cap.Template || cap) : "";
  const a = o.Action || o.OnClickAction;
  const info = {
    type: short(o.$Type),
    name: o.Name,
    class: app.Class ?? "",
    style: app.Style ?? "",
    designProperties: Array.isArray(app.DesignProperties) ? app.DesignProperties.length : 0,
  };
  const render = o.RenderMode ?? o.RenderType;
  if (render !== undefined) info.renderMode = render;
  if (caption) info.caption = caption;
  if (a && a.$Type && a.$Type !== "Forms$NoAction") {
    info.action = short(a.$Type);
    const target = a.Nanoflow || a.Microflow || (a.MicroflowSettings && a.MicroflowSettings.Microflow) || (a.FormSettings && a.FormSettings.Form) || a.Page;
    if (target) info.target = target;
  }
  if (o.MenuSource) info.menuSource = o.MenuSource.NavigationProfile || o.MenuSource.Menu || short(o.MenuSource.$Type);
  return info;
}

// Widgets are objects with a Forms$/Pages$ type and a Name; their children are the widgets
// found anywhere below them (Widgets, Children, rows, columns ...).
function widgetTree(node) {
  const out = [];
  (function walk(v, into) {
    if (Array.isArray(v)) { for (const x of v) walk(x, into); return; }
    if (!v || typeof v !== "object") return;
    const isWidget = typeof v.$Type === "string" && /^(Forms|Pages)\$/.test(v.$Type) && typeof v.Name === "string" && v.$Type !== "Forms$Layout";
    if (isWidget) {
      const w = { ...widgetInfo(v), children: [] };
      into.push(w);
      for (const [k, x] of Object.entries(v)) if (k !== "Appearance") walk(x, w.children);
    } else {
      for (const [k, x] of Object.entries(v)) if (k !== "Appearance") walk(x, into);
    }
  })(node, out);
  return out;
}

function printTree(ws, depth = 0) {
  for (const w of ws) {
    const bits = [`${w.type} ${w.name}`];
    if (w.renderMode !== undefined) bits.push(`render=${w.renderMode}`);
    bits.push(`class=${JSON.stringify(w.class)}`);
    if (w.style) bits.push(`style=${JSON.stringify(w.style)}`);
    if (w.designProperties) bits.push(`designProperties=${w.designProperties}`);
    if (w.caption) bits.push(`caption=${JSON.stringify(w.caption)}`);
    if (w.action) bits.push(`action=${w.action}${w.target ? ` ${w.target}` : ""}`);
    if (w.menuSource) bits.push(`menu=${w.menuSource}`);
    console.log(`${"  ".repeat(depth)}${bits.join("  ")}`);
    printTree(w.children, depth + 1);
  }
}

// Compare a widget tree with a spec. Spec nodes: { name, type?, renderMode?, class?, caption?,
// action?, target?, menuSource?, children? }. A key left out is not checked; "*" means any
// non-empty value. Every difference is collected; nothing stops at the first.
function diffTree(spec, actual) {
  const diffs = [];
  const where = new Map();
  (function index(ws, path) { for (const w of ws) { where.set(w.name, path); index(w.children, `${path}/${w.name}`); } })(actual, "");
  const rules = spec.rules || {};
  (function cmp(exp, act, path) {
    const actByName = new Map(act.map((w) => [w.name, w]));
    const expNames = new Set(exp.map((e) => e.name));
    for (const e of exp) {
      const a = actByName.get(e.name);
      const at = `${path}/${e.name}`;
      if (!a) {
        diffs.push(where.has(e.name) ? `MOVED     ${at}: found under ${where.get(e.name) || "/"} instead` : `MISSING   ${at} (${e.type || "widget"})`);
        if (!where.has(e.name)) cmp(e.children || [], [], at); // report what is missing below it too
        continue;
      }
      for (const key of ["type", "renderMode", "class", "caption", "action", "target", "menuSource"]) {
        if (!(key in e)) continue;
        const want = e[key]; const got = a[key] ?? "";
        const ok = want === "*" ? got !== "" : String(got) === String(want);
        if (!ok) diffs.push(`DIFFERENT ${at}: ${key} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
      }
      if (rules.styleEmpty && a.style) diffs.push(`DIFFERENT ${at}: style is ${JSON.stringify(a.style)}, expected empty`);
      if (rules.noDesignProperties && a.designProperties) diffs.push(`DIFFERENT ${at}: ${a.designProperties} design properties set, expected none`);
      cmp(e.children || [], a.children, at);
    }
    for (const a of act) {
      if (!expNames.has(a.name)) diffs.push(`EXTRA     ${path}/${a.name} (${a.type})`);
    }
    const order = act.map((w) => w.name).filter((n) => expNames.has(n));
    const want = exp.map((e) => e.name).filter((n) => order.includes(n));
    if (order.join() !== want.join()) diffs.push(`ORDER     ${path || "/"}: ${order.join(", ")}; expected ${want.join(", ")}`);
  })(spec.widgets || [], actual, "");
  return diffs;
}

function actionTarget(a) {
  if (!a) return null;
  return a.JavaScriptAction || a.JavaAction || (a.MicroflowCall && a.MicroflowCall.Microflow) ||
    (a.NanoflowCall && a.NanoflowCall.Nanoflow) || a.Microflow || a.Nanoflow || null;
}

function flowSummary(x, u) {
  console.log(`${short(x.type)} ${x.module}.${x.name}  (folder ${x.folder.join("/") || "(module root)"})`);
  console.log(`roles     ${(u.AllowedModuleRoles || []).join(", ") || "(none)"}`);
  if ("ApplyEntityAccess" in u) console.log(`entity access ${u.ApplyEntityAccess ? "applied" : "off"}`);
  console.log(`returns   ${short(u.MicroflowReturnType && u.MicroflowReturnType.$Type)}${u.MicroflowReturnType && u.MicroflowReturnType.Entity ? ` ${u.MicroflowReturnType.Entity}` : ""}`);
  const objs = (u.ObjectCollection && u.ObjectCollection.Objects) || [];
  for (const o of objs) {
    if (o.$Type === "Microflows$MicroflowParameterObject" || o.$Type === "Microflows$NanoflowParameterObject") {
      console.log(`param     ${o.Name}`);
    }
    if (!o.Action) continue;
    const t = actionTarget(o.Action);
    console.log(`action    ${short(o.Action.$Type)}${t ? ` -> ${t}` : ""}${/Custom|Continue/.test(o.Action.ErrorHandlingType || "") ? `  (errors: ${o.Action.ErrorHandlingType})` : ""}`);
  }
}

function typeName(t) {
  if (!t) return "?";
  if (t.Type) return typeName(t.Type);
  if (t.Entity) return `${short(t.$Type)} ${t.Entity}`;
  if (t.TypeParameterPointer || t.TypeParameter) return `${short(t.$Type)} (type parameter)`;
  return short(t.$Type);
}

function userCode(file, stubPattern) {
  if (!existsSync(file)) return "file not on disk yet";
  const src = readFileSync(file, "utf8");
  // The marker lines themselves, not the header comment that mentions them.
  const m = src.match(/^[ \t]*\/\/ BEGIN USER CODE[ \t]*\r?$([\s\S]*?)^[ \t]*\/\/ END USER CODE/m);
  if (!m) return "no USER CODE block";
  const body = m[1].split(/\r?\n/).map((l) => l.replace(/\/\/.*$/, "").trim()).filter(Boolean).join("\n");
  if (!body || stubPattern.test(body)) return "STUB (generated placeholder, not implemented)";
  return `implemented (${body.split("\n").length} lines)`;
}

function codeActionSummary(x, u, dir) {
  const isJava = x.type === "JavaActions$JavaAction";
  console.log(`${short(x.type)} ${x.module}.${x.name}`);
  for (const p of u.Parameters || []) console.log(`param     ${p.Name}: ${typeName(p.ParameterType)}${p.IsRequired === false ? " (optional)" : ""}`);
  if ((u.TypeParameters || []).length) console.log(`type params ${(u.TypeParameters || []).map((t) => t.Name).join(", ")}`);
  console.log(`returns   ${typeName(u.JavaReturnType)}`);
  if (!isJava && u.Platform) console.log(`platform  ${u.Platform}`);
  const mod = String(x.module || "").toLowerCase();
  const file = isJava ? join(dir, "javasource", mod, "actions", `${x.name}.java`) : join(dir, "javascriptsource", mod, "actions", `${x.name}.js`);
  const stub = isJava ? /Java action was not implemented/ : /JavaScript action was not implemented/;
  console.log(`user code ${userCode(file, stub)}  (${file})`);
}

function scheduleSummary(x, u) {
  console.log(`ScheduledEvent ${x.module}.${x.name}`);
  console.log(`microflow ${u.Microflow || "(none)"}`);
  console.log(`enabled   ${u.Enabled}`);
  const s = u.Schedule;
  if (s) {
    const parts = Object.entries(s).filter(([k]) => !k.startsWith("$")).map(([k, v]) => `${k}=${JSON.stringify(v)}`);
    console.log(`schedule  ${short(s.$Type)} ${parts.join(" ")}`);
  }
  if (u.Interval !== undefined) console.log(`interval  ${u.Interval} ${u.IntervalType} (legacy fields; the schedule above wins when present)`);
  console.log(`start     ${u.StartDateTime}  time zone ${u.TimeZone}`);
  if (u.OnOverlap) console.log(`overlap   ${u.OnOverlap}`);
}

// ---- Main ---------------------------------------------------------------------------------
const dir = checkoutDir();
if (!dir) stop(2, "NO CHECKOUT: run inside a mendix-starter workspace or pass --checkout <dir>.");
const units = await loadIndex(dir);

if (opts.list) {
  const mod = String(opts.list);
  const rows = [...units.values()].filter((u) => u.module === mod && u.type !== "Projects$Folder" && (!opts.type || u.type === opts.type));
  rows.sort((a, b) => `${a.folder.join("/")}/${a.name}`.localeCompare(`${b.folder.join("/")}/${b.name}`));
  for (const r of rows) console.log(`${r.type.padEnd(40)} ${mod}.${r.name || "(unnamed)"}  [${r.folder.join("/") || "root"}]`);
  console.log(`${rows.length} document(s) in ${mod}`);
  process.exit(rows.length ? 0 : 2);
}

const qname = opts.layout || opts.nanoflow || (typeof opts.summary === "string" ? opts.summary : null) || rest[0];
if (!qname || qname === true) stop(2, "usage: node read-unit.mjs <Module.Name> | --summary <Module.Name> | --layout <Module.Layout> [--expect spec.json] | --nanoflow <Module.Name> | --list <Module>");
const type = opts.layout ? "Forms$Layout" : opts.nanoflow ? "Microflows$Nanoflow" : opts.type;
const x = find(units, String(qname), type);
const u = clean(x.unit, !!opts.ids);

if (opts.layout) {
  const content = u.Content || {};
  const tree = widgetTree(content.Widgets || []);
  console.log(`Layout ${x.module}.${x.name}  type ${content.LayoutType}  (folder ${x.folder.join("/") || "(module root)"}, ${x.file})`);
  printTree(tree, 1);
  if (opts.expect) {
    const spec = JSON.parse(readFileSync(String(opts.expect), "utf8"));
    const diffs = diffTree(spec, tree);
    if (spec.layoutType && spec.layoutType !== content.LayoutType) diffs.unshift(`DIFFERENT layout type is ${content.LayoutType}, expected ${spec.layoutType}`);
    for (const d of diffs) console.log(d);
    console.log(diffs.length ? `RESULT    ${diffs.length} difference(s) from ${opts.expect}` : `RESULT    matches ${opts.expect}`);
    process.exit(diffs.length ? 1 : 0);
  }
  process.exit(0);
}

if (opts.nanoflow || opts.summary) {
  if (x.type === "Forms$Layout") { console.log(`Layout ${x.module}.${x.name}  type ${(u.Content || {}).LayoutType}`); printTree(widgetTree((u.Content || {}).Widgets || []), 1); }
  else if (x.type === "Microflows$Nanoflow" || x.type === "Microflows$Microflow") flowSummary(x, u);
  else if (x.type === "JavaActions$JavaAction" || x.type === "JavaScriptActions$JavaScriptAction") codeActionSummary(x, u, dir);
  else if (x.type === "ScheduledEvents$ScheduledEvent") scheduleSummary(x, u);
  else {
    console.log(`${x.type} ${x.module}.${x.name}`);
    for (const [k, v] of Object.entries(u)) if (v === null || typeof v !== "object") console.log(`${k.padEnd(10)} ${JSON.stringify(v)}`);
  }
  process.exit(0);
}

console.log(JSON.stringify({ qualifiedName: `${x.module}.${x.name}`, folder: x.folder.join("/"), file: x.file, unit: u }, null, 2));
