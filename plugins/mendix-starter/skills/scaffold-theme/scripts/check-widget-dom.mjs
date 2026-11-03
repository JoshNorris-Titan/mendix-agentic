#!/usr/bin/env node
// check-widget-dom.mjs: has the Mendix client's widget code changed since
// reference/widget-dom.md was read?
//
// Usage:
//   node check-widget-dom.mjs <Studio Pro version>            compare with the snapshot
//   node check-widget-dom.mjs <Studio Pro version> --write    replace the snapshot (only
//                                                            after re-reading the changed widgets
//                                                            and updating widget-dom.md)
//
// Reads C:\Program Files\Mendix\<version>\modeler\tools\node\node_modules\mendix\widgets\web\*.js,
// the core widgets' own React code. For each file it keeps the element tags it renders
// (jsx("div", …)) and the short string literals in it (class names, roles, aria names),
// leaving out import paths, whose hashed chunk names change on every release. A widget
// whose set changed is one to re-read before trusting the reference.
// Exit 0 = same as the snapshot, 1 = something changed, 2 = could not run.

import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const version = process.argv[2];
const write = process.argv.includes("--write");
if (!version) {
  console.error("usage: node check-widget-dom.mjs <Studio Pro version> [--write]");
  process.exit(2);
}
const dir = join("C:\\Program Files\\Mendix", version, "modeler", "tools", "node", "node_modules", "mendix", "widgets", "web");
const snapPath = join(dirname(fileURLToPath(import.meta.url)), "..", "reference", "widget-dom-snapshot.json");
if (!existsSync(dir)) {
  console.error(`NOT RUN: ${dir} not found (is Studio Pro ${version} installed?)`);
  process.exit(2);
}

function shape(src) {
  const code = src.replace(/(import|export)[^;]*?from\s*"[^"]*"\s*;?/g, "").replace(/import\s*"[^"]*"\s*;?/g, "");
  const tags = [...code.matchAll(/jsxs?\(\s*"([a-z0-9]+)"/g)].map((m) => `<${m[1]}>`);
  const literals = [...code.matchAll(/"([A-Za-z][\w -]{0,59})"/g)].map((m) => m[1]).filter((s) => !/^(use strict)$/.test(s));
  return [...new Set([...tags, ...literals])].sort();
}

const current = {};
for (const f of readdirSync(dir).filter((f) => f.endsWith(".js")).sort()) current[f.replace(/\.js$/, "")] = shape(readFileSync(join(dir, f), "utf8"));

if (write) {
  writeFileSync(snapPath, JSON.stringify({ version, source: dir, widgets: current }, null, 1) + "\n");
  console.log(`wrote snapshot for ${version}: ${Object.keys(current).length} widgets`);
  process.exit(0);
}
if (!existsSync(snapPath)) {
  console.error("NOT RUN: no snapshot; run with --write after reading the widgets");
  process.exit(2);
}
const snap = JSON.parse(readFileSync(snapPath, "utf8"));
const changes = [];
for (const w of new Set([...Object.keys(snap.widgets), ...Object.keys(current)])) {
  const a = new Set(snap.widgets[w] || []), b = new Set(current[w] || []);
  if (!snap.widgets[w]) { changes.push(`${w}: new widget file`); continue; }
  if (!current[w]) { changes.push(`${w}: removed`); continue; }
  const added = [...b].filter((x) => !a.has(x)), gone = [...a].filter((x) => !b.has(x));
  if (added.length || gone.length) changes.push(`${w}: ${added.length ? "+" + added.join(", +") : ""}${added.length && gone.length ? "; " : ""}${gone.length ? "-" + gone.join(", -") : ""}`);
}
if (!changes.length) {
  console.log(`PASS    widget-dom: ${Object.keys(current).length} core widgets in ${version} match the snapshot taken on ${snap.version}`);
  process.exit(0);
}
console.log(`WARN    widget-dom: ${changes.length} widget(s) differ from the ${snap.version} snapshot; re-read them and update reference/widget-dom.md:`);
for (const c of changes) console.log("  " + c);
process.exit(1);
