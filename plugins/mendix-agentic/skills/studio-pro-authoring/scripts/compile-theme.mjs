#!/usr/bin/env node
// compile-theme.mjs: compile the app's theme with the Sass that ships with Studio Pro,
// without touching the checkout, so an SCSS error shows before Josh runs the app.
//
// Usage:
//   node compile-theme.mjs --checkout <Mendix app folder> --module <theme folder> --version 11.15.0 [--out <file.css>]
//
// How: Studio Pro writes deployment/sass/main.scss at a build (not every run on 11.15),
// one @use per module, then theme/web/main.scss. This script copies that list into
// a temporary entry file with absolute paths, makes sure the theme module is last
// before theme/web/main.scss (it is missing when the module is newer than the last
// build), and runs <Studio Pro>/modeler/tools/sass on it. Output goes to a temp
// file (or --out), never into the checkout.
//
// Theme module order: deployment/sass/main.scss is NOT a reliable record of the order.
// On 11.15 Studio Pro does not rewrite it on every run (seen on Ameristar Orion X: dated
// hours before the build that was served, with the theme module ahead of Main and Core).
// So the order is read from the last build's own output instead: the source map Studio
// Pro writes next to theme.compiled.css (theme-cache/web/ or deployment/web/). The module
// whose first rule comes last in the compiled CSS is last in the order. Only modules that
// emit rules count; comments and hoisted @import/@charset lines are ignored, and the
// app-level theme/web files and generated icon fonts (deployment/sass) are left out.
// It prints one of:
//   PASS    order: <module> is last ...
//   WARN    order: <module> is not last; after it: ...      (set it last in App Settings)
//   UNKNOWN order: <why>                                    (no build, no source map, ...)
// UNKNOWN is not a warning: the order simply could not be read (run the app once).
// The order line never changes the exit code.
// Exit 0 = compiled, 1 = Sass error (printed), 2 = could not run.

import { readFileSync, writeFileSync, existsSync, mkdtempSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
if (!args.checkout || !args.module || !args.version) {
  console.error("usage: node compile-theme.mjs --checkout <app folder> --module <theme folder> --version <Studio Pro version> [--out file.css]");
  process.exit(2);
}
const root = resolve(args.checkout);
const sassDir = join("C:\\Program Files\\Mendix", args.version, "modeler", "tools", "sass", "win-x64");
const dart = join(sassDir, "dart.exe");
const snapshot = join(sassDir, "sass.snapshot");
if (!existsSync(dart) || !existsSync(snapshot)) {
  console.error(`NOT RUN: Studio Pro ${args.version}'s Sass not found at ${sassDir}`);
  process.exit(2);
}
const generated = join(root, "deployment", "sass", "main.scss");
if (!existsSync(generated)) {
  console.error("NOT RUN: deployment/sass/main.scss not found; Studio Pro writes it when the app is first run or built");
  process.exit(2);
}

const genDir = dirname(generated);
const uses = [...readFileSync(generated, "utf8").matchAll(/@use\s+"([^"]+)"/g)].map((m) => resolve(genDir, m[1]));
const themeMain = join(root, "themesource", args.module, "web", "main.scss");
const webMain = join(root, "theme", "web", "main.scss");
const notes = [];
let list = uses.filter((p) => p !== themeMain && p !== webMain);
if (!uses.includes(themeMain)) notes.push("theme module not in deployment/sass/main.scss yet (added here; Studio Pro adds it at the next run)");
list = [...list, themeMain, webMain].filter((p) => existsSync(p));

const work = mkdtempSync(join(tmpdir(), "theme-compile-"));
const entry = join(work, "entry.scss");
writeFileSync(entry, list.map((p, i) => `@use "${pathToFileURL(p).href}" as m${i};`).join("\n") + "\n");
const out = args.out ? resolve(args.out) : join(work, "theme.compiled.css");

const r = spawnSync(dart, [snapshot, "--no-source-map", "--quiet", entry, out], { encoding: "utf8" });
for (const n of notes) console.log(n);
if (r.status !== 0) {
  console.log("FAIL    compile: Sass error");
  console.log((r.stderr || r.stdout || "").trim());
  process.exit(1);
}
const size = statSync(out).size;
console.log(`PASS    compile: ${list.length} modules compiled with Studio Pro ${args.version}'s Sass, ${Math.round(size / 1024)} KB -> ${out}`);
const order = themeOrder(root, args.module);
console.log(`${order.status.padEnd(7)} order: ${order.message}`);

// Theme module order from the last build's compiled CSS and its source map (see the header).
function themeOrder(appRoot, module) {
  const want = module.toLowerCase();
  const candidates = ["theme-cache/web", "deployment/web"].map((d) => join(appRoot, d, "theme.compiled.css"));
  const css = candidates.find((c) => existsSync(c) && existsSync(c + ".map"));
  if (!css) {
    const any = candidates.find((c) => existsSync(c));
    return { status: "UNKNOWN", message: any ? `no source map beside ${any}; cannot tell which module wrote which rule` : "no theme.compiled.css yet; run the app once, then re-run this check" };
  }
  let map;
  try { map = JSON.parse(readFileSync(css + ".map", "utf8")); } catch (e) {
    return { status: "UNKNOWN", message: `could not read ${css}.map (${e.message})` };
  }
  const lines = readFileSync(css, "utf8").split("\n");
  const moduleOf = (src) => {
    const s = String(src).replace(/\\/g, "/");
    const m = s.match(/themesource\/([^/]+)\//i);
    return m ? m[1].toLowerCase() : null; // theme/web and deployment/sass (icon fonts) are not modules in the order
  };
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const vlq = (seg) => {
    const out = []; let v = 0, shift = 0;
    for (const ch of seg) {
      let d = B64.indexOf(ch); const more = d & 32; d &= 31; v += d << shift;
      if (more) shift += 5; else { out.push(v & 1 ? -(v >> 1) : v >> 1); v = 0; shift = 0; }
    }
    return out;
  };
  const first = new Map(); // module -> first generated line holding one of its rules
  let src = 0, inComment = false;
  map.mappings.split(";").forEach((ln, i) => {
    const text = (lines[i] || "").trim();
    const wasInComment = inComment;
    if (!wasInComment && text.startsWith("/*")) inComment = !text.includes("*/");
    else if (wasInComment && text.includes("*/")) inComment = false;
    const skip = wasInComment || text.startsWith("/*") || text === "" || /^@(charset|import)\s/.test(text);
    if (!ln) return;
    let mod = null;
    for (const seg of ln.split(",")) {
      const v = vlq(seg);
      if (v.length >= 4) { src += v[1]; if (mod === null) mod = moduleOf(map.sources[src]); }
    }
    if (!skip && mod && !first.has(mod)) first.set(mod, i);
  });
  const d = statSync(css).mtime, pad = (n) => String(n).padStart(2, "0");
  const built = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const where = `${css.slice(appRoot.length + 1).replace(/\\/g, "/")}, built ${built}`;
  if (!first.has(want)) return { status: "UNKNOWN", message: `${module} wrote no rules in the last build (${where}); run the app once it is a UI resources module` };
  const t = first.get(want);
  const after = [...first].filter(([m, l]) => m !== want && l > t).sort((a, b) => a[1] - b[1]).map(([m]) => m);
  const order = [...first].sort((a, b) => a[1] - b[1]).map(([m]) => m).join(" < ");
  return after.length
    ? { status: "WARN", message: `${module} is not last; after it: ${after.join(", ")}. Set it last in App Settings > Theme module order (${where}; order: ${order})` }
    : { status: "PASS", message: `${module} is last of the modules that write CSS (${where}; order: ${order})` };
}
