/**
 * Temporary copies of the checkout, for everything that edits SCSS or compiled files (the M1 exit
 * test, S1's css:verify and hot-swap tests, S7's staleness tests, a trial edit by hand). The ONE
 * helper for it — test/S1/checkout-copy.ts only re-exports it. The copy lives in the OS temp folder
 * (`<tmpdir>/mirror-<label>-XXXXXX`), carries only what the mirror reads, and keeps every file's
 * mtime (css:verify's PASS / CHANGED verdict and the gate table's staleness are comparisons of
 * mtimes). Point MIRROR_CHECKOUT at it. NODE ONLY.
 *
 *   node --import tsx -e "import('./src/app/checkout-copy.ts').then(m => console.log(m.copyCheckout('trial')))"
 *
 * Guards (src/config.ts; every path compared canonically, so an 8.3 short name or a wrongly-cased
 * path is the same path):
 *   - `writeInCopy` / `deleteInCopy` refuse the real checkout, any Mendix checkout (a folder with a
 *     `*.mpr` in it or in an ancestor: main2, main3, …) and anything outside the copy;
 *   - `removeCopy` deletes only a folder directly under the OS temp folder whose name starts with
 *     `mirror-`, and never one inside a Mendix checkout.
 *
 * A copy is not a git work tree: `blast` then takes its baseline from the configured checkout's
 * HEAD (src/app/blast.ts), and the banner shows no HEAD.
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";
import { assertNotRealCheckout, canonicalPath, isInside, loadConfig, mendixCheckoutOf, type MirrorConfig } from "../config.ts";

/** What the stylesheet pipeline reads (S1: css:verify, the compile), relative to the checkout. */
export const THEME_COPY_PATHS: readonly string[] = [
  "deployment/sass",
  "themesource",
  "theme",
  "theme-cache/web/theme.compiled.css",
  "theme-cache/web/theme.compiled.css.map",
  "deployment/web/dist/widgets.css",
  "deployment/web/dist/com",
  "deployment/web/fonts",
  "deployment/web/resources",
  "deployment/model/metadata.json",
];

/** What the dev server, the pages, `shot`, `blast` and css:verify read, relative to the checkout. */
export const MIRROR_COPY_PATHS: readonly string[] = [
  ...THEME_COPY_PATHS,
  // the runtime and the pages: system texts, the build's install version, widgets, images
  "deployment/web/index.js",
  "deployment/web/rollup.config.mjs",
  // where a build without rollup.config.mjs names its install (src/config.ts → readBuildInstallVersion,
  // SPB-174): 11.15 in its chunks' file names (3.4 MB on Ameristar), 11.12 in variables.gradle, read
  // only beside built chunks
  "deployment/web/dist/chunks",
  "deployment/variables.gradle",
  "deployment/web/widgets",
  "deployment/web/img",
  // the compiled pages and layouts (blast, the gate table's staleness)
  "deployment/web/pages",
  "deployment/web/layouts",
];

/** Prefix of every temporary copy's folder name; `removeCopy` deletes nothing else. */
export const COPY_PREFIX = "mirror-";

/** The configured checkout, ignoring any MIRROR_CHECKOUT already set in this process. */
export function realConfig(): MirrorConfig {
  return loadConfig({ env: {} });
}

/** Config for a copy, as the dev server and css:verify load it with MIRROR_CHECKOUT set. */
export function configFor(copy: string): MirrorConfig {
  return loadConfig({ env: { MIRROR_CHECKOUT: copy } });
}

export interface CopyOptions {
  /** What to copy (checkout-relative). Default: everything the mirror reads (MIRROR_COPY_PATHS). */
  paths?: readonly string[];
}

/** Copies the real checkout's mirror inputs into a fresh `<tmpdir>/mirror-<label>-XXXXXX`; returns its path. */
export function copyCheckout(label: string, options: CopyOptions = {}): string {
  const real = realConfig();
  const dir = mkdtempSync(resolve(tmpdir(), `${COPY_PREFIX}${label}-`));
  if (isInside(real.realCheckout, dir) || isInside(real.uiRoot, dir) || mendixCheckoutOf(dir) !== null) {
    rmSync(dir, { recursive: true, force: true });
    throw new Error(`temp copy must be outside the checkout, ui/ and any Mendix checkout: ${dir}`);
  }
  for (const rel of options.paths ?? MIRROR_COPY_PATHS) {
    const src = resolve(real.realCheckout, rel);
    if (!existsSync(src)) continue;
    cpSync(src, resolve(dir, rel), { recursive: true, preserveTimestamps: true });
  }
  return dir;
}

/** `rel` resolved inside the copy, after every guard: not a checkout, and really inside the copy. */
function targetInCopy(copy: string, rel: string): string {
  const target = resolve(copy, rel);
  assertNotRealCheckout(target, configFor(copy));
  if (!isInside(copy, target) || canonicalPath(target) === canonicalPath(copy)) throw new Error(`${target} is not inside the copy ${copy}`);
  return target;
}

/** Writes `content` to `rel` inside the copy — refused in any checkout and outside the copy. */
export function writeInCopy(copy: string, rel: string, content: string | Buffer): string {
  const target = targetInCopy(copy, rel);
  writeFileSync(target, content);
  return target;
}

/** Deletes the file `rel` inside the copy — refused in any checkout and outside the copy. */
export function deleteInCopy(copy: string, rel: string): void {
  rmSync(targetInCopy(copy, rel));
}

export function readInCopy(copy: string, rel: string): string {
  return readFileSync(resolve(copy, rel), "utf8");
}

/**
 * Throws unless `dir` may be deleted as a temporary folder of the mirror's: directly under the OS
 * temp folder, named `mirror-…`, and not inside any Mendix checkout. Canonical paths throughout.
 */
export function assertRemovableTemp(dir: string): void {
  const abs = canonicalPath(dir);
  const temp = canonicalPath(tmpdir());
  const name = basename(abs);
  const parentIsTemp = process.platform === "win32" ? dirname(abs).toLowerCase() === temp.toLowerCase() : dirname(abs) === temp;
  if (!parentIsTemp || !name.startsWith(COPY_PREFIX)) {
    throw new Error(`refusing to delete ${dir}: only a "${COPY_PREFIX}…" folder directly under the OS temp folder (${temp}) is a mirror temp folder`);
  }
  const checkout = mendixCheckoutOf(abs);
  if (checkout !== null) throw new Error(`refusing to delete ${dir}: it lies inside a Mendix checkout (${checkout} holds a .mpr)`);
  assertNotRealCheckout(abs, realConfig());
}

/** Deletes a temporary copy (see `assertRemovableTemp` for what counts as one). No-op for undefined. */
export function removeCopy(copy: string | undefined): void {
  if (!copy) return;
  assertRemovableTemp(copy);
  rmSync(copy, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

export function mtimeMs(path: string): number {
  return statSync(path).mtimeMs;
}
