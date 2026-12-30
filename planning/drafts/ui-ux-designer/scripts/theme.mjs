// Finds the app's compiled theme, for build-page.mjs. Reads the app's folder; writes only to a temporary folder.
//
// Studio Pro saves the compiled theme each time the app is run or built. That copy is used as it is, unless a style file has
// changed since: then the theme is compiled again with the Sass that comes with Studio Pro, in the order
// Studio Pro lists the modules.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const time = (f) => { if (!f) return 0; try { return fs.statSync(f).mtimeMs; } catch { return 0; } };

function newestStyle(dir) {
  let newest = 0;
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules") newest = Math.max(newest, newestStyle(p)); }
    else if (/\.(scss|css)$/i.test(e.name)) newest = Math.max(newest, time(p));
  }
  return newest;
}

/** Returns { css, from, note } or { error }. `force` compiles even when nothing changed (for testing). */
export function findTheme(app, { force = false } = {}) {
  const saved = ["theme-cache/web", "deployment/web"].map((d) => path.join(app, d, "theme.compiled.css"))
    .filter((f) => fs.existsSync(f)).sort((a, b) => time(b) - time(a))[0];
  const changed = saved && Math.max(newestStyle(path.join(app, "theme")), newestStyle(path.join(app, "themesource"))) > time(saved);
  if (saved && !changed && !force) return { css: fs.readFileSync(saved, "utf8"), from: saved };
  const made = compile(app, saved);
  if (made.css) return { css: made.css, from: "compiled now, because the styling changed since the app last ran", note: made.note };
  if (saved) return { css: fs.readFileSync(saved, "utf8"), from: saved,
    note: `the app's styling has changed since it last ran and couldn't be compiled (${made.error}); this page uses the older styling. Tell the person: running the app once fixes it` };
  return { error: `no compiled theme in ${app}: ask the person to run the app once in Studio Pro (${made.error})` };
}

function compile(app, saved) {
  const list = path.join(app, "deployment", "sass", "main.scss");
  if (!fs.existsSync(list)) return { error: "the app has never been run here" };
  let version;
  try { version = JSON.parse(fs.readFileSync(path.join(app, "deployment/model/metadata.json"), "utf8")).RuntimeVersion; } catch { return { error: "its Studio Pro version isn't recorded" }; }
  const sass = path.join(process.env.ProgramFiles || "C:/Program Files", "Mendix", String(version), "modeler/tools/sass/win-x64");
  if (!fs.existsSync(path.join(sass, "dart.exe"))) return { error: `Studio Pro ${version} isn't installed in the usual place` };
  const moduleOf = (p) => (String(p).replace(/\\/g, "/").match(/themesource\/([^/]+)\//i) || [])[1]?.toLowerCase();
  const files = [...fs.readFileSync(list, "utf8").matchAll(/@use\s+"([^"]+)"/g)].map((m) => path.resolve(path.dirname(list), m[1])).filter((p) => fs.existsSync(p));
  // A module added since the last build goes last, before the app's own theme/web.
  const source = path.join(app, "themesource"), have = new Set(files.map(moduleOf));
  const added = (fs.existsSync(source) ? fs.readdirSync(source) : []).filter((m) => !have.has(m.toLowerCase()) && time(path.join(source, m, "web/main.scss")) > time(saved));
  files.splice(Math.max(0, files.length - 1), 0, ...added.map((m) => path.join(source, m, "web/main.scss")));

  const work = fs.mkdtempSync(path.join(os.tmpdir(), "design-theme-"));
  try {
    const entry = path.join(work, "entry.scss"), out = path.join(work, "theme.css");
    fs.writeFileSync(entry, files.map((f, i) => `@use "${pathToFileURL(f).href}" as m${i};`).join("\n") + "\n");
    const r = spawnSync(path.join(sass, "dart.exe"), [path.join(sass, "sass.snapshot"), "--no-source-map", "--quiet", entry, out], { encoding: "utf8" });
    if (r.status !== 0) return { error: `the app's styling has an error: ${(r.stderr || r.stdout || "").trim().split("\n").slice(0, 3).join(" ")}` };
    return { css: fs.readFileSync(out, "utf8"), note: added.length ? `styling added since the last build was put last: ${added.join(", ")}` : undefined };
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}
