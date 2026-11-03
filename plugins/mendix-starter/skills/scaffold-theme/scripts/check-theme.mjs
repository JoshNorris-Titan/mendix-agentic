#!/usr/bin/env node
// check-theme.mjs: the scaffold-theme checks that can run from disk.
//
// Usage:
//   node check-theme.mjs --checkout <Mendix app folder> --module <theme folder, lowercase> [--prefix app]
//
// Reads only. On Studio Pro 11.15 every connection write is on disk at once, so
// the files under <checkout>/theme and <checkout>/themesource are the live state.
// Prints one line per check: PASS / FAIL / WARN / NOT RUN, then exits 1 if any FAIL.

import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
if (!args.checkout || !args.module) {
  console.error("usage: node check-theme.mjs --checkout <app folder> --module <theme folder> [--prefix app]");
  process.exit(2);
}
const P = args.prefix || "app";
const root = args.checkout;
const web = join(root, "theme", "web");
const atlas = join(root, "themesource", "atlas_core", "web");
const mod = join(root, "themesource", args.module);
const modWeb = join(mod, "web");

const results = [];
const report = (status, name, detail) => results.push({ status, name, detail });
const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : null);
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// Switches that must stay false: the theme does not compile without bootstrap and
// mxui; base carries global rules such as .sr-only.
const KEEP_FALSE = new Set(["bootstrap", "mxui", "base"]);

// 1. Atlas exclusion switches -------------------------------------------------
{
  const defaults = read(join(atlas, "_exclusion-variables-defaults.scss"));
  const project = read(join(web, "exclusion-variables.scss"));
  if (!defaults || !project) {
    report("NOT RUN", "atlas-switches", `missing ${!defaults ? "Atlas defaults file" : "theme/web/exclusion-variables.scss"}`);
  } else {
    const names = (s) => new Map([...stripComments(s).matchAll(/^\$exclude-([a-z-]+):\s*(true|false)/gm)].map((m) => [m[1], m[2]]));
    const atlasNames = names(defaults);
    const ours = names(project);
    const problems = [];
    for (const n of atlasNames.keys()) {
      if (!ours.has(n)) problems.push(`missing $exclude-${n} (Atlas reads it; add it as ${KEEP_FALSE.has(n) ? "false" : "true"})`);
      else if (KEEP_FALSE.has(n) && ours.get(n) !== "false") problems.push(`$exclude-${n} must stay false`);
      else if (!KEEP_FALSE.has(n) && ours.get(n) !== "true") problems.push(`$exclude-${n} is false; every optional switch is true`);
    }
    const extra = [...ours.keys()].filter((n) => !atlasNames.has(n));
    if (problems.length) report("FAIL", "atlas-switches", problems.join("; "));
    else report("PASS", "atlas-switches", `${atlasNames.size} switches match Atlas's list; ${[...KEEP_FALSE].join(", ")} false, the rest true`);
    if (extra.length) report("WARN", "atlas-switches-unread", `Atlas no longer reads: ${extra.map((n) => "$exclude-" + n).join(", ")} (remove them)`);
  }
}

// 2. Modern client -------------------------------------------------------------
{
  const gen = read(join(atlas, "_generated-exclusion-variables.scss"));
  if (gen === null) report("NOT RUN", "modern-client", "atlas_core/web/_generated-exclusion-variables.scss not found");
  else if (/\$use-modern-client:\s*true/.test(gen)) report("PASS", "modern-client", "Studio Pro generated $use-modern-client: true");
  else report("FAIL", "modern-client", "generated file does not set $use-modern-client: true; check App Settings > Runtime > React client is Yes");
}

// 3. theme/web/main.scss and custom-variables.scss -------------------------------
{
  const main = read(join(web, "main.scss"));
  if (main === null) report("FAIL", "theme-web-main", "theme/web/main.scss missing");
  else {
    const imports = [...stripComments(main).matchAll(/@import\s+["']([^"']+)["']/g)].map((m) => m[1]);
    if (imports.length === 1 && /custom-variables/.test(imports[0])) report("PASS", "theme-web-main", "imports custom-variables only (light only)");
    else report("FAIL", "theme-web-main", `imports ${imports.join(", ") || "nothing"}; expected custom-variables only`);
  }
  const cv = read(join(web, "custom-variables.scss"));
  if (cv === null) report("FAIL", "custom-variables", "theme/web/custom-variables.scss missing");
  else {
    const c = stripComments(cv);
    const imports = [...c.matchAll(/@import\s+["']([^"']+)["']/g)].map((m) => m[1]);
    const problems = [];
    if (!/\$use-css-variables:\s*true/.test(c)) problems.push("$use-css-variables: true missing");
    if (!imports.some((i) => i.includes(`themesource/${args.module}/web/palette`))) problems.push("does not import the theme module's palette");
    if (!imports.length || !/atlas_core\/web\/_?variables$/.test(imports[imports.length - 1])) problems.push("last import is not atlas_core/web/variables");
    if (/:root|[.#][a-z][\w-]*\s*\{/i.test(c)) problems.push("holds rules or a :root block (it is imported by every module)");
    if (problems.length) report("FAIL", "custom-variables", problems.join("; "));
    else report("PASS", "custom-variables", "Sass names from the palette, Atlas variables imported last, no rules");
  }
}

// 4. Theme module files ------------------------------------------------------------
const PARTIALS = ["palette", "tokens", "atlas-bridge", "base", "layout", "controls", "states", "tables", "screens"];
{
  const main = read(join(modWeb, "main.scss"));
  if (main === null) report("FAIL", "theme-module", `themesource/${args.module}/web/main.scss missing`);
  else {
    const missing = PARTIALS.filter((p) => !existsSync(join(modWeb, `_${p}.scss`)));
    const imports = [...stripComments(main).matchAll(/@import\s+["']([^"']+)["']/g)].map((m) => m[1]);
    const notImported = PARTIALS.filter((p) => p !== "palette" && !imports.includes(p));
    if (missing.length || notImported.length)
      report("FAIL", "theme-module", [missing.length && `missing _${missing.join(".scss, _")}.scss`, notImported.length && `main.scss does not import ${notImported.join(", ")}`].filter(Boolean).join("; "));
    else report("PASS", "theme-module", `${PARTIALS.length} partials present and imported`);
  }
  const settings = read(join(mod, "settings.json"));
  try {
    const ex = settings && JSON.parse(settings).excludes;
    const a = ex?.Atlas_Core || {};
    if (a.layouts && a.pageTemplates && a.buildingBlocks && a.designProperties) report("PASS", "editor-excludes", "Atlas Core layouts, templates, building blocks and design properties excluded");
    else report("FAIL", "editor-excludes", "settings.json does not exclude Atlas Core layouts, page templates, building blocks and design properties");
  } catch (e) {
    report("FAIL", "editor-excludes", `settings.json unreadable: ${e.message}`);
  }
}

// 5. No literal colours outside the palette and tokens -------------------------------
{
  if (!existsSync(modWeb)) report("NOT RUN", "no-raw-colours", "theme module web folder missing");
  else {
    const hits = [];
    for (const f of readdirSync(modWeb).filter((f) => f.endsWith(".scss") && !["_palette.scss", "_tokens.scss"].includes(f))) {
      stripComments(readFileSync(join(modWeb, f), "utf8")).split(/\r?\n/).forEach((line, i) => {
        if (/#[0-9a-f]{3,8}\b(?![\w-])|\b(rgba?|hsla?)\(/i.test(line) && !/^\s*@/.test(line)) hits.push(`${f}:${i + 1}`);
      });
    }
    if (hits.length) report("FAIL", "no-raw-colours", `literal colours in ${hits.slice(0, 10).join(", ")}${hits.length > 10 ? " …" : ""}; use a purpose token`);
    else report("PASS", "no-raw-colours", "every colour goes through a token");
  }
}

// 6. Contrast ---------------------------------------------------------------------------
{
  const palette = read(join(modWeb, "_palette.scss"));
  const tokens = read(join(modWeb, "_tokens.scss"));
  if (!palette || !tokens) report("NOT RUN", "contrast", "_palette.scss or _tokens.scss missing");
  else {
    const sass = new Map([...stripComments(palette).matchAll(/^\s*\$([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/gm)].map((m) => [m[1], m[2]]));
    const custom = new Map();
    for (const m of stripComments(tokens).matchAll(/--([\w-]+):\s*([^;]+);/g)) custom.set(m[1], m[2].trim());
    const resolve = (name, depth = 0) => {
      const v = custom.get(name);
      if (!v || depth > 8) return null;
      let m;
      if ((m = v.match(/^#[0-9a-fA-F]{6}$/))) return v;
      if ((m = v.match(/^#\{\$([\w-]+)\}$/))) return sass.get(m[1]) || null;
      if ((m = v.match(/^var\(--([\w-]+)\)$/))) return resolve(m[1], depth + 1);
      return null;
    };
    const lum = (hex) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a, b) => {
      const [x, y] = [lum(a), lum(b)];
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    const pairs = [...tokens.matchAll(/@contrast\s+([\w-]+)\s+([\w-]+)\s+([\d.]+)(?:\s+([\d.]+))?/g)];
    const fails = [], stale = [], rows = [];
    for (const [, fg, bg, min, recorded] of pairs) {
      const a = resolve(`${P}-${fg}`), b = resolve(`${P}-${bg}`);
      if (!a || !b) { fails.push(`${fg} on ${bg}: cannot resolve to a colour`); continue; }
      const r = ratio(a, b);
      rows.push(`${fg} on ${bg} ${r.toFixed(2)}`);
      if (r + 1e-9 < Number(min)) fails.push(`${fg} on ${bg} is ${r.toFixed(2)}, needs ${min}`);
      if (!recorded || Math.abs(Number(recorded) - Number(r.toFixed(2))) > 0.01) stale.push(`${fg} ${bg} ${min} ${r.toFixed(2)}`);
    }
    if (!pairs.length) report("FAIL", "contrast", "no @contrast pairs listed in _tokens.scss");
    else if (fails.length) report("FAIL", "contrast", fails.join("; "));
    else report("PASS", "contrast", `${pairs.length} pairs meet their minimum`);
    if (stale.length) report("WARN", "contrast-recorded", `update these @contrast lines to: ${stale.join(" | ")}`);
  }
}

// 7. Atlas names that installed Marketplace modules read ------------------------------------
{
  const themeDefault = read(join(atlas, "themes", "_theme-default.scss"));
  const bridge = read(join(modWeb, "_atlas-bridge.scss"));
  const ts = join(root, "themesource");
  if (!themeDefault || !bridge || !existsSync(ts)) report("NOT RUN", "atlas-names", "Atlas theme-default, the bridge or themesource missing");
  else {
    // Atlas names whose default is a literal (not derived from another custom property).
    const atlasLiteral = new Map();
    for (const m of stripComments(themeDefault).matchAll(/--([\w-]+):\s*([^;]+);/g))
      if (!/var\(--/.test(m[2])) atlasLiteral.set(m[1], m[2].trim());
    const bridged = new Set([...stripComments(bridge).matchAll(/--([\w-]+):/g)].map((m) => m[1]));
    const skip = new Set(["atlas_core", "atlas_web_content", args.module]);
    const used = new Map(); // name -> modules
    const walk = (dir, modName) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p, modName);
        else if (f.endsWith(".scss")) {
          const text = stripComments(readFileSync(p, "utf8"));
          const own = new Set([...text.matchAll(/--([\w-]+)\s*:/g)].map((m) => m[1]));
          for (const m of text.matchAll(/var\(--([\w-]+)/g))
            if (!own.has(m[1]) && atlasLiteral.has(m[1])) used.set(m[1], new Set([...(used.get(m[1]) || []), modName]));
        }
      }
    };
    for (const m of readdirSync(ts)) if (!skip.has(m) && existsSync(join(ts, m, "web"))) walk(join(ts, m, "web"), m);
    const unset = [...used.keys()].filter((n) => !bridged.has(n)).sort();
    const detail = unset.map((n) => `--${n} (${[...used.get(n)].join(", ")}; Atlas default ${atlasLiteral.get(n)})`);
    if (unset.length) report("WARN", "atlas-names", `Atlas literal shows through for: ${detail.join("; ")}. Add to _atlas-bridge.scss if it is a colour, size or font.`);
    else report("PASS", "atlas-names", `${used.size} Atlas names read by installed modules; all set from tokens`);
  }
}

// ---- Output ------------------------------------------------------------------------------------
for (const r of results) console.log(`${r.status.padEnd(7)} ${r.name}: ${r.detail}`);
process.exit(results.some((r) => r.status === "FAIL") ? 1 : 0);
