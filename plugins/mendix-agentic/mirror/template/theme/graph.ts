/**
 * The web theme's real input graph: every file the compile of `deployment/sass/main.scss` reads.
 * `css:verify` counts an SCSS file as "edited since Studio Pro compiled" only if it is in here, so
 * an inert file that nothing imports (e.g. an orphan partial `theme/web/_unused.scss`, or a
 * marker file a script rewrites in every checkout) can never make it CHANGED.
 *
 * Two sources, unioned:
 *   1. parsed  — walk `@use` / `@forward` / `@import` / `meta.load-css()` from the entry, resolving
 *      each URL the way Dart Sass does (relative to the importing file; `.scss`/`.sass`/`.css`;
 *      partials `_x`; `index` files; `.import.*` files for `@import`). No load paths: Studio Pro
 *      passes none. Comments are stripped first (a theme's main.scss can hold a commented-out
 *      `//@import`, seen on 11.12.2), without touching strings or `url(…)`.
 *   2. mapped  — the `sources` of Studio Pro's own `theme-cache/web/theme.compiled.css.map`: every
 *      file that contributed output to the stylesheet Studio Pro compiled. It is NOT complete on
 *      its own — a file that emits no CSS itself (the entry `deployment/sass/main.scss`,
 *      `custom-icons.scss`, `theme/web/main.scss`) has no mapping — which is why (1) is primary.
 *      It is the safety net for an import (1) cannot follow, and it tells us which inputs of that
 *      compile have since been DELETED.
 *
 * Built from the files' CURRENT content: an input edited to import a new file is itself newer,
 * and the new file is in the graph too. Erasable-only TypeScript, node: builtins only.
 */
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SASS_ENTRY, STUDIO_PRO_COMPILED_CSS } from "./sass.ts";
import { toCheckoutRel } from "./sources.ts";

export interface InputGraph {
  /** Checkout-relative, forward slashes, sorted. Parsed ∪ mapped, existing files only. */
  files: string[];
  /** Found by walking the imports. */
  parsed: string[];
  /** Named in Studio Pro's source map (existing files only). */
  mapped: string[];
  /** In Studio Pro's source map but gone from disk: inputs of that compile that were deleted. */
  deleted: string[];
  /** Imports the walk could not resolve (interpolated URLs, missing files). */
  unresolved: Array<{ from: string; url: string }>;
  /** False when Studio Pro's map was missing or unreadable (the graph is then parse-only). */
  mapRead: boolean;
}

/** Removes `/* … *\/` and `// …` comments, leaving strings and `url(…)` intact. */
export function stripScssComments(src: string): string {
  let out = "";
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i]!;
    const next = src[i + 1];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c) {
        if (src[j] === "\\") j++;
        else if (src[j] === "\n") break;
        j++;
      }
      out += src.slice(i, j + 1);
      i = j + 1;
    } else if (c === "/" && next === "*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end < 0 ? n : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, " "); // keep line numbers
      i = stop;
    } else if (c === "/" && next === "/") {
      while (i < n && src[i] !== "\n") i++;
    } else if ((c === "u" || c === "U") && /^url\(/i.test(src.slice(i, i + 4)) && !/[\w-]/.test(src[i - 1] ?? "")) {
      // an unquoted url(…) may contain `//`; copy it whole
      const end = src.indexOf(")", i);
      const stop = end < 0 ? n : end + 1;
      out += src.slice(i, stop);
      i = stop;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

export interface ImportRef {
  url: string;
  /** `import` resolves `.import.*` files and treats `.css` / remote / `url()` as plain CSS. */
  kind: "use" | "forward" | "import" | "load-css";
}

/** The stylesheet URLs a file loads (built-in `sass:` modules and plain-CSS imports excluded). */
export function scssImports(source: string): ImportRef[] {
  const src = stripScssComments(source);
  const refs: ImportRef[] = [];
  const quoted = /(["'])((?:\\.|(?!\1).)*)\1/g;
  for (const m of src.matchAll(/@(use|forward|import)\b([^;{}]*)/g)) {
    const kind = m[1] as "use" | "forward" | "import";
    const args = m[2] ?? "";
    if (kind === "import") {
      // comma-separated; each item is a quoted URL (Sass) or url(…)/remote/.css/media (plain CSS)
      for (const item of splitTopLevel(args)) {
        const q = /^\s*(["'])((?:\\.|(?!\1).)*)\1\s*$/.exec(item);
        if (!q) continue; // url(…), or a quoted URL followed by a media query: plain CSS
        const url = q[2]!;
        if (/^(https?:)?\/\//i.test(url) || /\.css$/i.test(url)) continue;
        refs.push({ url, kind });
      }
    } else {
      const q = quoted.exec(args);
      quoted.lastIndex = 0;
      if (q && !q[2]!.startsWith("sass:")) refs.push({ url: q[2]!, kind });
    }
  }
  for (const m of src.matchAll(/\bload-css\(\s*(["'])((?:\\.|(?!\1).)*)\1/g)) {
    if (!m[2]!.startsWith("sass:")) refs.push({ url: m[2]!, kind: "load-css" });
  }
  return refs;
}

function splitTopLevel(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0) {
      parts.push(s.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(s.slice(start));
  return parts;
}

const isFile = (p: string) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};

/** Dart Sass's resolution of `url` from a file in `dir` (no load paths). Null when nothing matches. */
export function resolveScssUrl(dir: string, url: string, kind: ImportRef["kind"]): string | null {
  if (url.includes("#{")) return null; // interpolation: not statically resolvable
  const base = resolve(dir, url);
  const partial = (p: string) => resolve(dirname(p), `_${p.slice(dirname(p).length + 1)}`);
  const withExt = (stem: string, exts: readonly string[]) => {
    const found: string[] = [];
    for (const ext of exts) {
      if (kind === "import" && ext !== ".css") found.push(`${stem}.import${ext}`, partial(`${stem}.import${ext}`));
      found.push(`${stem}${ext}`, partial(`${stem}${ext}`));
    }
    return found;
  };
  const m = /\.(scss|sass|css)$/i.exec(url);
  const candidates = m
    ? [base, partial(base)]
    : [...withExt(base, [".scss", ".sass", ".css"]), ...withExt(resolve(base, "index"), [".scss", ".sass", ".css"])];
  for (const c of candidates) if (isFile(c)) return c;
  return null;
}

/** Real on-disk casing (Windows resolves imports case-insensitively). */
function canonical(abs: string): string {
  try {
    return realpathSync.native(abs);
  } catch {
    return abs;
  }
}

/** Studio Pro's source-map `sources`, as absolute paths (existing or not). Null when unreadable. */
export function studioProMapSources(checkout: string): string[] | null {
  const css = resolve(checkout, ...STUDIO_PRO_COMPILED_CSS);
  try {
    const map = JSON.parse(readFileSync(`${css}.map`, "utf8")) as { sources?: unknown; sourceRoot?: unknown };
    if (!Array.isArray(map.sources)) return null;
    const root = resolve(dirname(css), typeof map.sourceRoot === "string" ? map.sourceRoot : "");
    const out: string[] = [];
    for (const s of map.sources) {
      if (typeof s !== "string" || s.startsWith("data:")) continue;
      if (s.startsWith("file:")) out.push(fileURLToPath(s));
      else {
        const p = decodeURIComponent(s); // Sass writes relative URLs: `My%20App`, forward slashes
        out.push(isAbsolute(p) ? resolve(p) : resolve(root, p));
      }
    }
    return out;
  } catch {
    return null;
  }
}

export function themeInputGraph(checkout: string): InputGraph {
  const entry = resolve(checkout, ...SASS_ENTRY);
  const seen = new Map<string, string>(); // lower-cased path → on-disk spelling
  const unresolved: InputGraph["unresolved"] = [];
  const queue = existsSync(entry) ? [canonical(entry)] : [];
  while (queue.length > 0) {
    const file = queue.shift()!;
    const key = file.toLowerCase();
    if (seen.has(key)) continue;
    seen.set(key, file);
    if (/\.css$/i.test(file)) continue; // a loaded .css module has no imports Sass follows
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const ref of scssImports(text)) {
      const target = resolveScssUrl(dirname(file), ref.url, ref.kind);
      if (target) queue.push(canonical(target));
      else unresolved.push({ from: toCheckoutRel(checkout, file), url: ref.url });
    }
  }
  const parsed = [...seen.values()].map((abs) => toCheckoutRel(checkout, abs));

  const fromMap = studioProMapSources(checkout);
  const mapped: string[] = [];
  const deleted: string[] = [];
  for (const abs of fromMap ?? []) {
    if (isFile(abs)) mapped.push(toCheckoutRel(checkout, canonical(abs)));
    else deleted.push(toCheckoutRel(checkout, abs));
  }
  const files = [...new Set([...parsed, ...mapped])].sort();
  return {
    files,
    parsed: [...new Set(parsed)].sort(),
    mapped: [...new Set(mapped)].sort(),
    deleted: [...new Set(deleted)].sort(),
    unresolved,
    mapRead: fromMap !== null,
  };
}
