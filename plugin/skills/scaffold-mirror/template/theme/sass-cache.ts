/**
 * A content-addressed cache in front of `compileTheme` (./sass.ts).
 *
 * Every path through the mirror compiles the whole Atlas theme — ~1.7 s — and they compile the SAME
 * BYTES over and over: the dev server at startup, `css:verify` (as a command, inside `sync`, and on
 * the banner's first poll), `blast`'s "current" side, and the dev server each browser test file
 * starts. `cacheDirFor` deliberately hands every call a folder of its own, so nothing was ever
 * reused. This keeps that private-folder contract exactly as it was — the caller still owns, and
 * may still delete, its own `outDir` — and only skips the `dart.exe` run when the same inputs have
 * already been compiled.
 *
 * THE KEY is sha1 over
 *   - every `.scss` / `.sass` / `.css` file under the theme's SCSS roots (./sources.ts → SCSS_ROOTS),
 *     by checkout-relative path and content. Those three extensions are the only ones Dart Sass can
 *     resolve a module to, and Studio Pro passes NO load paths, so nothing outside the roots is
 *     reachable from the entry. `blast` already stands on that same fact — `copyThemeTree` copies
 *     only those roots and compiles the result — so an import that escaped them would break `blast`
 *     loudly before it could quietly poison this;
 *   - the compile flags, the output style, and Mendix's Sass (`dart.exe` and the snapshot's path,
 *     size and mtime — an upgraded Sass must not serve the old bytes);
 *   - the CHECKOUT the inputs came from. Content alone would be enough for the CSS (the compiled
 *     bytes carry no absolute path — that is what `css:verify` proves byte for byte against Studio
 *     Pro's own compile, made from another folder), but `blast` compiles a TEMPORARY COPY of the
 *     theme in the same process as the real checkout, and a cache that could not tell them apart is
 *     exactly the failure this file must not have. Belt and braces: a compile whose `checkout` is
 *     not the configured one is not cached at all (see `cacheable`).
 *
 * WHAT IS NOT CACHED, on purpose:
 *   - a FAILED compile. `--error-css` writes a stylesheet naming the file and line of the error, so
 *     its output is path-dependent — and a transient failure must never be served twice;
 *   - the `.map`. It is written beside the CSS by Sass and its `sources` are relative to the folder
 *     that compile wrote to, so it cannot be moved. Nothing in the mirror reads it (the dev server
 *     serves only the CSS; `css:verify` compares only the CSS), and on a cache hit `CompileResult`
 *     says `fromCache: true` and `mapFile` names a file that is NOT there.
 *
 * The safety net is `css:verify` itself: it compares the compile — cache hit included — with Studio
 * Pro's own `theme-cache/web/theme.compiled.css` byte for byte, so a stale entry is a FAIL, not a
 * wrong screenshot. MIRROR_SASS_CACHE=0 turns the cache off for a run.
 *
 * Erasable-only TypeScript, node: builtins only (plus src/config.ts, as ./sass.ts).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertNotRealCheckout, canonicalPath, isInside, type MirrorConfig } from "../src/config.ts";
import { COMPILED_CSS_NAME, compileTheme, sassArgs, STUDIO_PRO_SASS_FLAGS, type CompileResult, type SassPaths, type SassStyle } from "./sass.ts";
import { SCSS_ROOTS, toCheckoutRel } from "./sources.ts";

/** Set to "0" to compile every time (a run that must not trust the cache). */
export const SASS_CACHE_ENV = "MIRROR_SASS_CACHE";

/** Bump when anything about what is stored changes; old entries then cannot be read as new ones. */
const CACHE_VERSION = "1";

/** How many compiled stylesheets are kept (~1.1 MB each), newest used first. */
export const CACHE_KEEP = 12;

/** How long a `.tmp-…` folder of a crashed process is left alone before it is swept. */
const TMP_MAX_AGE_MS = 60 * 60 * 1000;

/** The extensions Dart Sass resolves a module to — see the header. */
const SASS_EXTENSIONS: readonly string[] = [".scss", ".sass", ".css"];

/** `ui/.cache/theme/sass` — shared between processes, unlike `cacheDirFor`'s per-call folders. */
export function cacheRoot(uiRoot: string): string {
  return resolve(uiRoot, ".cache", "theme", "sass");
}

/**
 * Every file under the theme's SCSS roots that Sass could resolve a module to, checkout-relative
 * and sorted. A superset of the compile's real inputs (theme/graph.ts), which is the safe
 * direction: an extra file only costs a cache miss, a missing one would serve stale CSS. Deliberately
 * NOT theme/graph.ts — that parses every input and Studio Pro's 1.4 MB source map, and measured 650 ms
 * on this host, which is a third of the compile it is meant to save.
 */
export function sassInputCandidates(checkout: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, recursive: boolean): void => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const abs = resolve(dir, e.name);
      if (e.isDirectory()) {
        if (recursive) walk(abs, true);
      } else if (e.isFile() && SASS_EXTENSIONS.some((x) => e.name.toLowerCase().endsWith(x))) {
        out.push(toCheckoutRel(checkout, abs));
      }
    }
  };
  for (const root of SCSS_ROOTS) walk(resolve(checkout, root.dir), root.recursive);
  return out.sort();
}

/**
 * The cache key for this compile, or null when it must not be cached: the switch is off, there is
 * no config to compare against, or the inputs are not the configured checkout's (`blast`'s
 * temporary copy of the theme — see the header).
 */
export function sassCacheKey(paths: SassPaths, style: SassStyle, config?: MirrorConfig): string | null {
  if (process.env[SASS_CACHE_ENV] === "0") return null;
  if (!config) return null;
  // Same folder, compared as src/config.ts compares paths (canonical, case-insensitive on Windows).
  if (!isInside(paths.checkout, config.checkout) || !isInside(config.checkout, paths.checkout)) return null;
  const h = createHash("sha1");
  h.update(`v${CACHE_VERSION}\n`);
  h.update(`${canonicalPath(paths.checkout).toLowerCase()}\n`);
  h.update(`${style}\n${STUDIO_PRO_SASS_FLAGS.join(" ")}\n`);
  h.update(`${paths.sassExe}\n${paths.sassSnapshot}\n`);
  try {
    const st = statSync(paths.sassSnapshot);
    h.update(`${st.size}:${st.mtimeMs}\n`);
  } catch {
    return null; // no Sass to compile with; let compileTheme report it
  }
  for (const rel of sassInputCandidates(paths.checkout)) {
    h.update(`${rel}\n`);
    try {
      h.update(readFileSync(resolve(paths.checkout, rel)));
    } catch {
      return null; // a file vanished between the listing and the read: do not key on a guess
    }
    h.update("\n");
  }
  return h.digest("hex");
}

/** The cached stylesheet for `key`, or null. Touches the entry so pruning keeps what is in use. */
export function readCachedCss(uiRoot: string, key: string): Buffer | null {
  const file = resolve(cacheRoot(uiRoot), key, COMPILED_CSS_NAME);
  let css: Buffer;
  try {
    css = readFileSync(file);
  } catch {
    return null;
  }
  try {
    const now = new Date();
    utimesSync(resolve(cacheRoot(uiRoot), key), now, now);
  } catch {
    // best effort: the entry is simply older in the prune order
  }
  return css;
}

let tmpSeq = 0;

/** Publishes `css` under `key`, atomically (compile into a private folder, then rename it in). */
export function writeCachedCss(uiRoot: string, key: string, css: Buffer): void {
  const root = cacheRoot(uiRoot);
  const final = resolve(root, key);
  if (existsSync(final)) return;
  const tmp = resolve(root, `.tmp-${process.pid}-${tmpSeq++}`);
  try {
    mkdirSync(tmp, { recursive: true });
    writeFileSync(resolve(tmp, COMPILED_CSS_NAME), css);
    // A directory rename is atomic on the same volume, so a reader never sees a half-written entry.
    // Losing the race to another process is not an error: its entry holds the same bytes.
    renameSync(tmp, final);
  } catch {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
  pruneCache(uiRoot);
}

/** Keeps the CACHE_KEEP most recently used entries, and sweeps abandoned `.tmp-…` folders. */
export function pruneCache(uiRoot: string): void {
  const root = cacheRoot(uiRoot);
  let names: string[];
  try {
    names = readdirSync(root);
  } catch {
    return;
  }
  const entries: Array<{ name: string; mtimeMs: number }> = [];
  for (const name of names) {
    let mtimeMs: number;
    try {
      mtimeMs = statSync(resolve(root, name)).mtimeMs;
    } catch {
      continue;
    }
    if (name.startsWith(".tmp-")) {
      if (Date.now() - mtimeMs > TMP_MAX_AGE_MS) rmSync(resolve(root, name), { recursive: true, force: true, maxRetries: 2 });
      continue;
    }
    entries.push({ name, mtimeMs });
  }
  entries.sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const e of entries.slice(CACHE_KEEP)) {
    // A concurrent reader of this entry sees its read fail and simply compiles: never a wrong answer.
    rmSync(resolve(root, e.name), { recursive: true, force: true, maxRetries: 2 });
  }
}

/**
 * `compileTheme`, served from the cache when these exact inputs have been compiled before. The
 * caller's `outDir` is written exactly as an uncached compile would leave it (minus the `.map` —
 * see the header), so nothing downstream has to know which happened.
 */
export async function compileThemeCached(
  paths: SassPaths,
  outDir: string,
  options: { style?: SassStyle; config?: MirrorConfig; priority?: number } = {},
): Promise<CompileResult> {
  const started = performance.now();
  const style = options.style ?? "expanded";
  const key = sassCacheKey(paths, style, options.config);
  const uiRoot = options.config?.uiRoot;
  if (key !== null && uiRoot !== undefined) {
    const css = readCachedCss(uiRoot, key);
    if (css) {
      // The same two guards an uncached compile runs before it writes anything.
      assertNotRealCheckout(outDir, options.config!);
      if (isInside(paths.checkout, outDir)) throw new Error(`compile output must not be inside the checkout: ${outDir}`);
      mkdirSync(outDir, { recursive: true });
      const outFile = resolve(outDir, COMPILED_CSS_NAME);
      const mapFile = `${outFile}.map`;
      rmSync(mapFile, { force: true });
      writeFileSync(outFile, css);
      return {
        ok: true,
        css,
        outFile,
        mapFile,
        durationMs: Math.round(performance.now() - started),
        exitCode: 0,
        stderr: "",
        args: sassArgs(paths, outFile, style),
        fromCache: true,
      };
    }
  }
  const result = await compileTheme(paths, outDir, options);
  if (key !== null && uiRoot !== undefined && result.ok && result.css) writeCachedCss(uiRoot, key, result.css);
  return result;
}
