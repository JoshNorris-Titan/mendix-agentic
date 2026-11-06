#!/usr/bin/env node
// Step 6 of scaffold-mirror: gives the mirror its components for the starter's four layouts.
// Checks each compiled layout in <checkout>/deployment/web/layouts/ against the tree the
// components reproduce, then copies ../layout-templates/*.tsx into <ws>/mirror/src/layouts/app/
// (theme module name and app title filled in) and registers them in index.ts and layouts.ts.
// Writes only inside <ws>/mirror/; never touches git, npm, the checkout or Studio Pro.
//
//   node add-layouts.mjs --workspace <path> [--theme <Theme>] [--check-only] [--force]
//
// --theme: default, the one non-Atlas module with a compiled Layout_Main.
// --check-only: compare the compiled layouts and stop.
// --force: overwrite component files that already exist.
// Prints one line per check, PASSED / FAILED / NOT RUN; exit 1 when any check failed.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readProjectSettings } from "../../../scripts/project-settings.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATES = resolve(HERE, "..", "layout-templates");

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const checkOnly = argv.includes("--check-only");
const force = argv.includes("--force");
if (!opt("--workspace")) {
  console.error("usage: node add-layouts.mjs --workspace <path> [--theme <Theme>] [--check-only] [--force]");
  process.exit(2);
}
const workspace = resolve(opt("--workspace"));
const results = [];
const report = (status, what, detail = "") => {
  results.push(status);
  console.log(`${status.padEnd(8)} ${what}${detail ? ` - ${detail}` : ""}`);
};
const finish = () => {
  const failed = results.filter((r) => r === "FAILED").length;
  console.log(`add-layouts: ${results.filter((r) => r === "PASSED").length} passed, ${failed} failed, ${results.filter((r) => r === "NOT RUN").length} not run`);
  process.exit(failed ? 1 : 0);
};

// What each component reproduces: widget name → its compiled class string and render mode, in
// tree order. Mirrors scaffold-theme/reference/layouts-and-pages.md.
const LAYOUTS = {
  Layout_Main: {
    component: "AppMainLayout",
    file: "AppMainLayout.tsx",
    title: false,
    menu: true,
    widgets: [
      ["cntShell", "app-shell", "div"],
      ["btnSkipToMain", "app-skip-link"],
      ["cntHeader", "app-header", "header"],
      ["txtAppTitle", "app-app-title"],
      ["cntNav", "app-nav", "nav"],
      ["navMenu", ""],
      ["btnSignOut", "app-end"],
      ["cntMain", "app-main", "main"],
    ],
  },
  Layout_Plain: {
    component: "AppPlainLayout",
    file: "AppPlainLayout.tsx",
    title: false,
    widgets: [
      ["cntPlain", "app-plain", "div"],
      ["cntPlainMain", "", "main"],
    ],
  },
  Layout_Popup: {
    component: "AppPopupLayout",
    file: "AppPopupLayouts.tsx",
    title: true,
    widgets: [["cntPopup", "app-popup", "div"]],
  },
  Layout_ModalPopup: {
    component: "AppModalPopupLayout",
    file: "AppPopupLayouts.tsx",
    title: true,
    widgets: [["cntPopup", "app-popup", "div"]],
  },
};

// 1. Project file and checkout.
// Read through the suite's settings reader (scripts/project-settings.mjs): the checkout defaults to "main".
let project;
{
  const r = readProjectSettings(workspace);
  if (r.error) {
    report("FAILED", "project file", r.error);
    finish();
  }
  project = r.settings;
  if (project.problems.length) {
    report("FAILED", "project file", project.problems.join("; "));
    finish();
  }
  report("PASSED", "project file", `${project.name ?? "(no name)"}, checkout ${project.checkout}`);
}
const compiledDir = join(project.checkoutDir, "deployment", "web", "layouts");
if (!existsSync(compiledDir)) {
  report("FAILED", "compiled layouts", `${compiledDir} is missing: run the app once (app-run.mjs)`);
  finish();
}

// 2. Theme module.
let theme = opt("--theme");
if (!theme) {
  const found = readdirSync(compiledDir)
    .map((f) => /^(.+)\.Layout_Main\.js$/.exec(f)?.[1])
    .filter((m) => m && !m.startsWith("Atlas_"));
  if (found.length === 1) theme = found[0];
  else {
    report("FAILED", "theme module", found.length ? `several modules have a Layout_Main (${found.join(", ")}): pass --theme` : "no compiled <Theme>.Layout_Main.js: Sitting A9 not done, or no app run since");
    finish();
  }
}
report("PASSED", "theme module", theme);

// 3. Each compiled layout against the tree the component reproduces.
const sources = {};
for (const [layout, spec] of Object.entries(LAYOUTS)) {
  const file = join(compiledDir, `${theme}.${layout}.js`);
  if (!existsSync(file)) {
    report("FAILED", `${theme}.${layout}`, "not compiled: Sitting A9 not done, or no app run since");
    continue;
  }
  const src = (sources[layout] = readFileSync(file, "utf8"));
  const diffs = [];
  let at = 0;
  for (const [name, cls, renderMode] of spec.widgets) {
    const want = `class={"mx-name-${name}${cls ? ` ${cls}` : ""}"}`;
    const i = src.indexOf(want);
    if (i < 0) {
      const any = new RegExp(`class=\\{"mx-name-${name}(?: [^"]*)?"\\}`).exec(src);
      diffs.push(any ? `${name}: class is ${any[0].slice(7, -1)}, expected ${want.slice(7, -1)}` : `${name}: missing`);
      continue;
    }
    if (i < at) diffs.push(`${name}: out of order`);
    at = i;
    if (renderMode) {
      const rm = /renderMode=\{"([a-z]+)"\}/.exec(src.slice(i, i + 200));
      if (!rm || rm[1] !== renderMode) diffs.push(`${name}: render mode ${rm ? rm[1] : "none"}, expected ${renderMode}`);
    }
  }
  if (!src.includes(`"id": "${theme}.${layout}.Main"`)) diffs.push(`placeholder "Main": missing`);
  report(diffs.length ? "FAILED" : "PASSED", `${theme}.${layout}`, diffs.join("; "));
}
if (results.includes("FAILED")) {
  report("NOT RUN", "write components", "a compiled layout differs from the spec: fix the layout in Studio Pro (or the component by hand) first");
  finish();
}

// The app title the compiled Layout_Main shows (txtAppTitle's caption), else the project name.
const titleMatch = /mx-name-txtAppTitle[\s\S]{0,400}?"value": ("(?:[^"\\]|\\.)*")/.exec(sources.Layout_Main ?? "");
const appTitle = titleMatch ? JSON.parse(titleMatch[1]) : project.name;

// 4. Write the components and register them.
const appDir = join(workspace, "mirror", "src", "layouts", "app");
if (checkOnly) {
  report("NOT RUN", "write components", "--check-only");
  finish();
}
if (!existsSync(appDir)) {
  report("FAILED", "write components", `${appDir} is missing: run create-mirror.mjs first`);
  finish();
}
const fill = (text) => text.replaceAll("__THEME__", theme).replaceAll("__APP_TITLE__", JSON.stringify(appTitle));
const files = [...new Set(Object.values(LAYOUTS).map((s) => s.file))];
for (const f of files) {
  const target = join(appDir, f);
  if (existsSync(target) && !force) {
    report("NOT RUN", f, "exists; kept (--force overwrites)");
    continue;
  }
  writeFileSync(target, fill(readFileSync(join(TEMPLATES, f), "utf8")));
  report("PASSED", f, `written (title ${JSON.stringify(appTitle)})`);
}

// index.ts: one export line per file.
{
  const file = join(appDir, "index.ts");
  let text = readFileSync(file, "utf8");
  const lines = [
    `export { AppMainLayout } from "./AppMainLayout.tsx";`,
    `export { AppPlainLayout } from "./AppPlainLayout.tsx";`,
    `export { AppPopupLayout, AppModalPopupLayout } from "./AppPopupLayouts.tsx";`,
  ].filter((l) => !text.includes(l));
  if (lines.length === 0) report("PASSED", "index.ts", "already registered");
  else {
    text = /^export \{\};\r?\n?/m.test(text) ? text.replace(/^export \{\};\r?\n?/m, `${lines.join("\n")}\n`) : `${text.trimEnd()}\n${lines.join("\n")}\n`;
    writeFileSync(file, text);
    report("PASSED", "index.ts", `${lines.length} export(s) added`);
  }
}

// layouts.ts: one APP_LAYOUTS entry per layout.
{
  const file = join(appDir, "layouts.ts");
  const text = readFileSync(file, "utf8");
  const entries = Object.entries(LAYOUTS)
    .filter(([layout]) => !text.includes(`"${theme}.${layout}"`))
    .map(([layout, s]) => `  "${theme}.${layout}": { component: "${s.component}", slots: ["Main"], title: ${s.title}${s.menu ? ", menu: true" : ""} },`);
  if (entries.length === 0) report("PASSED", "layouts.ts", "already registered");
  else {
    const empty = /(export const APP_LAYOUTS: Readonly<Record<string, AppLayout>> = )\{\};/;
    const open = /(export const APP_LAYOUTS: Readonly<Record<string, AppLayout>> = \{\r?\n)/;
    if (empty.test(text)) writeFileSync(file, text.replace(empty, `$1{\n${entries.join("\n")}\n};`));
    else if (open.test(text)) writeFileSync(file, text.replace(open, `$1${entries.join("\n")}\n`));
    else {
      report("FAILED", "layouts.ts", "APP_LAYOUTS not found in its starting shape; add the entries by hand (reference/layouts.md)");
      finish();
    }
    report("PASSED", "layouts.ts", `${entries.length} entr${entries.length === 1 ? "y" : "ies"} added`);
  }
}

// The menu stays hand-transcribed: say so if it is still empty.
{
  const nav = join(workspace, "mirror", "src", "layouts", "navigation.ts");
  const empty = existsSync(nav) && /RESPONSIVE_MENU: readonly MenuItem\[\] = \[\];/.test(readFileSync(nav, "utf8"));
  if (empty) report("NOT RUN", "navigation.ts", "RESPONSIVE_MENU is empty: transcribe it from the compiled Layout_Main (reference/layouts.md)");
  else report("PASSED", "navigation.ts", "RESPONSIVE_MENU has items");
}
finish();
