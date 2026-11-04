/**
 * Inter, served from the local `@fontsource/inter` package instead of Google Fonts, so the
 * mirror's screenshots never depend on the network.
 *
 * A theme can pull Inter with a plain CSS import on the first line of its
 * `themesource/<theme>/web/main.scss` (seen on 11.12.2), which Sass emits verbatim as the compiled sheet's
 * second line (after `@charset`):
 *
 *     @import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap");
 *
 * The compiled output keeps that line (css:verify compares the compiled bytes). Only the SERVED
 * copy is rewritten, at serve time, to
 *
 *     @import url("./inter/inter.css?wght=400,500,600,700");
 *
 * which resolves next to the theme (`/@mirror/inter/inter.css`) and returns fontsource's
 * @font-face rules for exactly those weights (normal style, `font-display: swap`, the same
 * unicode-range subsets Google serves), their files at `/@mirror/inter/files/*`.
 *
 * Erasable-only TypeScript, node: builtins only.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** A Google Fonts css2 import of Inter, with its optional `wght@a;b;c` axis list. */
const GOOGLE_INTER_IMPORT = /@import\s+url\(\s*(["']?)https:\/\/fonts\.googleapis\.com\/css2\?family=Inter(?::wght@([0-9;.]+))?[^"')]*\1\s*\)\s*;/g;

/** Any remote URL left in a stylesheet (after the rewrite): these would hit the network. */
const REMOTE_URL = /url\(\s*(["']?)(https?:)?\/\/[^"')]+\1\s*\)/g;

export const INTER_WEIGHTS = ["100", "200", "300", "400", "500", "600", "700", "800", "900"] as const;

/** Rewrites the Google Inter import(s) to the local face sheet. Returns the new CSS and how many were rewritten. */
export function rewriteInterImport(css: string): { css: string; rewritten: number } {
  let rewritten = 0;
  const out = css.replace(GOOGLE_INTER_IMPORT, (_m, _q, axis: string | undefined) => {
    rewritten++;
    const weights = (axis ?? "400")
      .split(";")
      .map((w) => w.trim())
      .filter(Boolean);
    return `@import url("./inter/inter.css?wght=${weights.join(",")}");`;
  });
  return { css: out, rewritten };
}

/** Remote `url(…)` references still present in `css` (e.g. another Google family). */
export function remoteUrls(css: string): string[] {
  return [...css.matchAll(REMOTE_URL)].map((m) => m[0]);
}

/** `<ui>/node_modules/@fontsource/inter`. */
export function fontsourceInterDir(uiRoot: string): string {
  return resolve(uiRoot, "node_modules", "@fontsource", "inter");
}

/**
 * @font-face CSS for the requested weights (normal style), from fontsource's per-weight sheets.
 * Their `url(./files/…)` stay relative, so the files resolve beside this sheet.
 */
export function interFaceCss(uiRoot: string, weights: readonly string[]): string {
  const dir = fontsourceInterDir(uiRoot);
  const chunks: string[] = [`/* Inter from @fontsource/inter (local; replaces fonts.googleapis.com). Weights: ${weights.join(", ")} */`];
  for (const w of weights) {
    if (!(INTER_WEIGHTS as readonly string[]).includes(w)) {
      throw new Error(`Inter weight ${w} is not one fontsource ships (${INTER_WEIGHTS.join(", ")})`);
    }
    const file = resolve(dir, `${w}.css`);
    if (!existsSync(file)) throw new Error(`@fontsource/inter is missing ${file}`);
    chunks.push(readFileSync(file, "utf8"));
  }
  return chunks.join("\n");
}

/** Absolute path of a fontsource Inter file, or null for anything that is not a plain file name in `files/`. */
export function interFile(uiRoot: string, name: string): string | null {
  if (!/^[a-z0-9-]+\.(woff2?|ttf)$/i.test(name)) return null;
  const abs = resolve(fontsourceInterDir(uiRoot), "files", name);
  return existsSync(abs) ? abs : null;
}
