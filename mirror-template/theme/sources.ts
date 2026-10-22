/**
 * The SCSS sources of the web theme: the set the dev server watches and `css:verify` checks for
 * edits made since Studio Pro last compiled.
 *
 *   themesource/**\/*.scss   every module's theme source (design edits happen here, Josh Q4 b)
 *   theme/web/*.scss         the app-level theme folder (custom-variables, main)
 *   deployment/sass/*.scss   the entry Studio Pro regenerates (main.scss, Atlas icon partials)
 *
 * Erasable-only TypeScript, node: builtins only.
 */
import { readdirSync, statSync } from "node:fs";
import { relative, resolve, sep } from "node:path";

/** Watched roots, relative to the checkout (POSIX), and whether they are walked recursively. */
export const SCSS_ROOTS: ReadonlyArray<{ dir: string; recursive: boolean }> = [
  { dir: "themesource", recursive: true },
  { dir: "theme/web", recursive: false },
  { dir: "deployment/sass", recursive: false },
];

/** Checkout-relative, forward-slash form of an absolute path. */
export function toCheckoutRel(checkout: string, abs: string): string {
  return relative(checkout, abs).split(sep).join("/");
}

/** True when `rel` (checkout-relative, either slash) is one of the theme's SCSS sources. */
export function isThemeScss(rel: string): boolean {
  const p = rel.split("\\").join("/");
  if (!p.toLowerCase().endsWith(".scss")) return false;
  for (const root of SCSS_ROOTS) {
    if (!p.startsWith(`${root.dir}/`)) continue;
    const rest = p.slice(root.dir.length + 1);
    if (root.recursive || !rest.includes("/")) return true;
  }
  return false;
}

export interface ScssFile {
  /** Checkout-relative, forward slashes. */
  rel: string;
  abs: string;
  mtimeMs: number;
}

/** Every theme SCSS source in `checkout`, sorted by path. Missing roots are skipped. */
export function listThemeScss(checkout: string): ScssFile[] {
  const out: ScssFile[] = [];
  const walk = (dir: string, recursive: boolean) => {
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
      } else if (e.isFile() && e.name.toLowerCase().endsWith(".scss")) {
        out.push({ rel: toCheckoutRel(checkout, abs), abs, mtimeMs: statSync(abs).mtimeMs });
      }
    }
  };
  for (const root of SCSS_ROOTS) walk(resolve(checkout, root.dir), root.recursive);
  out.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  return out;
}
