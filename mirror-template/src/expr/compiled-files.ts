/**
 * The build's compiled pages and layouts on disk, behind the W10 guard. NODE ONLY. Every reader of
 * `deployment/web/pages/` or `deployment/web/layouts/` — the S4 oracle, S6's design-property
 * goldens, blast's reach, the gate table, `stale` — goes through here; ./compiled.ts parses the text.
 *
 * W10 (M5 plan §3j): Studio Pro's *App → Deploy for Eclipse* compiles each page into
 * `deployment/web/pages/`, bundles it into `dist/pages/`, then DELETES the pre-bundle output — on
 * `main2` it took `pages/`, `layouts/`, `widgets/` and `nanoflows/`. Everything the mirror reads
 * about the compiled pages is in the pre-bundle form (`dist/` imports hashed chunks instead). A
 * normal build (F5) kept all of it on `main` — probably; unconfirmed until someone runs F5 on an
 * ephemeral checkout and counts (R-W10).
 *
 * THE RULE — what `checkCompiledOutput` calls a W10 checkout. Fail when:
 *   1. `pages/` is missing or holds no `*.js`;
 *   2. `dist/pages/` holds a page that `pages/` lacks — the bundle is newer than the pre-bundle
 *      output, so reading `pages/` would read an older build (or none) of those pages;
 *   3. `layouts/` or `widgets/` is missing or empty (W10 takes them with `pages/`).
 * NOT a rule: "`pages/` is older than `dist/pages/`". On every healthy build it is — Studio Pro
 * rewrites only the changed pages in `pages/`, then re-bundles all of `dist/pages/` a couple of
 * minutes later (main, 2026-09-11: newest `pages/` file 21:01:36, all of `dist/pages/`
 * 21:03:21–21:03:24; some `pages/` files date from July). An mtime rule would fire on every
 * checkout, so it would be ignored — the opposite of a guard. The set comparison is what
 * distinguishes "the pre-bundle output is gone or partial" from "unchanged since an older build".
 * A copy of the checkout (src/app/checkout-copy.ts) carries no `dist/pages/`; rule 2 then has
 * nothing to compare and only rules 1 and 3 apply.
 *
 * A guarded reader throws `CompiledOutputMissing` (its message names W10 and says what to do); it
 * never skips, and never answers from whatever is left.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { readCompiledPage, type CompiledPage } from "./compiled.ts";

/** What to do about it — part of every W10 message. */
export const W10_ADVICE =
  "W10: Studio Pro's App → Deploy for Eclipse deletes deployment/web/pages/ (and layouts/, widgets/) after bundling them into dist/. " +
  "Rebuild the checkout with F5 (Run locally), not Deploy for Eclipse — F5 is believed to keep them (unconfirmed, R-W10).";

export class CompiledOutputMissing extends Error {
  readonly problems: readonly string[];
  constructor(web: string, problems: readonly string[]) {
    super(`the build's compiled pages are missing or partial in ${web}:\n  ${problems.join("\n  ")}\n${W10_ADVICE}`);
    this.name = "CompiledOutputMissing";
    this.problems = problems;
  }
}

const jsFiles = (dir: string): string[] => (existsSync(dir) && statSync(dir).isDirectory() ? readdirSync(dir).filter((f) => f.endsWith(".js")) : []);
const entries = (dir: string): string[] => (existsSync(dir) && statSync(dir).isDirectory() ? readdirSync(dir).filter((f) => f !== ".keep") : []);

/** The W10 rule (header) for `web` (a checkout's `deployment/web`): the problems, none when sound. */
export function checkCompiledOutput(web: string): string[] {
  const problems: string[] = [];
  const pagesDir = resolve(web, "pages");
  const pages = jsFiles(pagesDir);
  if (!existsSync(pagesDir)) problems.push(`no deployment/web/pages/ folder`);
  else if (pages.length === 0) problems.push(`deployment/web/pages/ holds no compiled page (*.js)`);
  const bundled = jsFiles(resolve(web, "dist", "pages"));
  const have = new Set(pages);
  const lacking = bundled.filter((f) => !have.has(f));
  if (pages.length > 0 && lacking.length > 0) {
    problems.push(`deployment/web/dist/pages/ holds ${lacking.length} page(s) that pages/ lacks: ${lacking.slice(0, 5).join(", ")}${lacking.length > 5 ? ", …" : ""}`);
  } else if (pages.length === 0 && bundled.length > 0) {
    problems.push(`deployment/web/dist/pages/ holds ${bundled.length} bundled page(s) — the build ran, and its pre-bundle output was removed`);
  }
  for (const d of ["layouts", "widgets"]) if (entries(resolve(web, d)).length === 0) problems.push(`deployment/web/${d}/ is missing or empty`);
  return problems;
}

/** Throws CompiledOutputMissing (naming W10) unless `web` passes the rule. */
export function assertCompiledOutput(web: string): void {
  const problems = checkCompiledOutput(web);
  if (problems.length > 0) throw new CompiledOutputMissing(web, problems);
}

/** `web/<dir>` (pages or layouts), after the guard. */
export function compiledDir(web: string, dir: "pages" | "layouts"): string {
  assertCompiledOutput(web);
  return resolve(web, dir);
}

/** The compiled files of `web/<dir>`, sorted, after the guard. */
export function compiledFileNames(web: string, dir: "pages" | "layouts"): string[] {
  return jsFiles(compiledDir(web, dir)).sort();
}

/**
 * The source text of `web/<rel>` (`pages/Main.Reports.js`, `layouts/…`), after the guard. With the
 * guard passed, a missing file is that document's own absence (not in the build), and throws.
 */
export function compiledSource(web: string, rel: string): string {
  assertCompiledOutput(web);
  const file = resolve(web, rel);
  if (!existsSync(file)) throw new Error(`the build has no ${rel} (${file}) — is the document in the model, and has the checkout been built since?`);
  return readFileSync(file, "utf8");
}

/** `web/<rel>` read and parsed (./compiled.ts), after the guard. */
export function readCompiledFile(web: string, rel: string): CompiledPage {
  return readCompiledPage(compiledSource(web, rel));
}

/** Like readCompiledFile, but undefined — not an error — when the build has no such document (it passed the guard). */
export function readCompiledFileIfAny(web: string, rel: string): CompiledPage | undefined {
  assertCompiledOutput(web);
  return existsSync(resolve(web, rel)) ? readCompiledFile(web, rel) : undefined;
}
