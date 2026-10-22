#!/usr/bin/env node
// compile-theme.mjs: compile the app's theme with the Sass that ships with Studio Pro,
// without touching the checkout, so an SCSS error shows before Josh runs the app.
//
// Usage:
//   node compile-theme.mjs --checkout <Mendix app folder> --module <theme folder> --version 11.15.0 [--out <file.css>]
//
// How: Studio Pro writes deployment/sass/main.scss at each build, one @use per module
// in theme module order, then theme/web/main.scss. This script copies that list into
// a temporary entry file with absolute paths, makes sure the theme module is last
// before theme/web/main.scss (it is missing when the module is newer than the last
// build), and runs <Studio Pro>/modeler/tools/sass on it. Output goes to a temp
// file (or --out), never into the checkout.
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
if (!uses.includes(themeMain)) notes.push("theme module not in the last build's list yet (added here; Studio Pro adds it at the next run)");
else if (uses.indexOf(themeMain) !== uses.length - 2 && uses.indexOf(themeMain) !== uses.length - 1)
  notes.push("WARNING: the theme module is not last in the last build's order; set it last in App Settings > Theme module order");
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
