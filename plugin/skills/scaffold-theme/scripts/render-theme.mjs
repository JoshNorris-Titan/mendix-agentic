#!/usr/bin/env node
// render-theme.mjs: fill the scaffold-theme templates for one app into a staging
// folder, laid out exactly as the files go into the app. Claude then writes each one
// over the connection (write_file) and never copies the staging folder by hand.
//
// Usage:
//   node render-theme.mjs --checkout <app folder> --module-name <Orion_Theme> --prefix app
//        --app-name "<App>" --lang en --version 11.15.0 --out <staging folder>
//
// The Atlas switch file is generated from the INSTALLED Atlas Core's own list
// (<checkout>/themesource/atlas_core/web/_exclusion-variables-defaults.scss), so it
// matches the Atlas version in this app even if the template is older.
// Writes only under --out. Prints the list of target paths.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
for (const k of ["checkout", "module-name", "out", "version"]) {
  if (!args[k]) {
    console.error(`missing --${k}`);
    process.exit(2);
  }
}
const moduleName = args["module-name"];
const folder = moduleName.toLowerCase();
const vars = {
  PREFIX: args.prefix || "app",
  THEME_MODULE: moduleName,
  THEME_FOLDER: folder,
  APP_NAME: args["app-name"] || moduleName.replace(/_Theme$/, ""),
  LANG: args.lang || "en",
  STUDIO_PRO_VERSION: args.version,
};
const fill = (s) => s.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));

const tpl = join(dirname(fileURLToPath(import.meta.url)), "..", "templates");
const out = args.out;
const written = [];
const put = (target, content) => {
  const p = join(out, target);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content);
  written.push(target.replace(/\\/g, "/"));
};
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));

for (const file of walk(tpl)) {
  const rel = relative(tpl, file).replace(/\\/g, "/");
  let target;
  if (rel.startsWith("theme/")) target = rel;
  else if (rel.startsWith("themesource/")) target = rel.replace(/^themesource\//, `themesource/${folder}/`);
  else if (rel.startsWith("jsactions/")) target = `jsactions/${folder}/actions/${rel.split("/").pop()}`;
  else if (rel === "theme.md") target = "workspace/docs/theme.md";
  else continue;
  put(target, fill(readFileSync(file, "utf8")));
}

// Regenerate the Atlas switch file from the installed Atlas Core.
const defaults = join(args.checkout, "themesource", "atlas_core", "web", "_exclusion-variables-defaults.scss");
if (existsSync(defaults)) {
  const KEEP = {
    bootstrap: "the theme does not compile without it; Bootstrap 3 is the base the theme re-points",
    mxui: "the client base styles; required to compile",
    base: "global base rules, including .sr-only",
  };
  const header = readFileSync(join(out, "theme/web/exclusion-variables.scss"), "utf8").split(/\r?\n\/\/== Core style exclusion/)[0];
  let body = "\n//== Core style exclusion\n";
  for (const line of readFileSync(defaults, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\$exclude-([a-z-]+):/);
    if (m) body += KEEP[m[1]] ? `$exclude-${m[1]}: false; // never flip: ${KEEP[m[1]]}\n` : `$exclude-${m[1]}: true;\n`;
    else if (line.startsWith("//==") && !/Core style exclusion|modern client/i.test(line)) body += `\n${line}\n`;
  }
  put("theme/web/exclusion-variables.scss", header + body);
} else {
  console.log(`note: ${defaults} not found; exclusion-variables.scss is the template's 11.15.0 list`);
}

console.log(`rendered ${new Set(written).size} files into ${out}:`);
for (const w of [...new Set(written)]) console.log("  " + w);
