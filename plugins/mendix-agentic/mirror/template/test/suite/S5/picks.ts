/**
 * What the S5 tests shoot and edit, picked from THIS app by property, never by name (SPB-164): a page
 * that renders standalone with its sample data, the classes compiled pages carry, an image a page
 * loads, a font face the theme declares. Reads only; writes nothing. A pick that finds nothing
 * returns undefined, and the test that needed it is NOT RUN (test/suite/support/not-here.ts).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runtimeComponentsFor, type SourceIndex } from "../../../src/app/blast.ts";
import { hasSampleData } from "../../../src/app/shot-core.ts";
import { readBuildInstallVersion, type MirrorConfig } from "../../../src/config.ts";
import { MIRRORED_PAGES, type MirroredPage } from "../../../src/pages/registry.ts";

/**
 * A page `shot` can take on its own: a mirrored content page (not a popup) whose sample-data entry
 * passes it no parameter, so it renders from the sample data alone — and, having sample data, an
 * unresolved marker on it is a refusal, not a count. First in the registry's order.
 */
export function shootablePage(cfg: MirrorConfig): MirroredPage | undefined {
  const sample = JSON.parse(readFileSync(resolve(cfg.uiRoot, "fixtures", "data", "sample.json"), "utf8")) as {
    pages?: Record<string, { parameters?: Record<string, unknown> }>;
  };
  return MIRRORED_PAGES.find((p) => {
    if (p.kind !== "content" || !hasSampleData(p.name, cfg)) return false;
    const params = sample.pages?.[p.name]?.parameters;
    return !params || Object.keys(params).length === 0;
  });
}

/** Does `page` carry `cls` — in its own compiled source or its layout's (what blast's reach counts)? */
export function carries(index: SourceIndex, page: string, cls: string): boolean {
  return index.pages.get(page)?.has(cls) === true || index.layouts.get(index.layoutOf.get(page) ?? "")?.has(cls) === true;
}

/** The compiled pages that carry `cls`, sorted. */
export function carriers(index: SourceIndex, cls: string): string[] {
  return [...index.pages.keys()].filter((p) => carries(index, p, cls)).sort();
}

/**
 * Page-level classes (in a compiled page's or layout's source; not a widget's runtime class, not an
 * `mx-name-*`), most-carried first, then by name.
 */
export function pageLevelClasses(index: SourceIndex): string[] {
  const counts = new Map<string, number>();
  for (const cls of index.all) {
    if (cls.startsWith("mx-name-") || runtimeComponentsFor(cls) !== undefined || !/^[a-zA-Z_-][\w-]*$/.test(cls)) continue;
    counts.set(cls, carriers(index, cls).length);
  }
  return [...counts]
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([c]) => c);
}

/**
 * The widgets a compiled page or layout source names together with `cls` in one static class list
 * (`class={"mx-name-W … cls …"}`): the elements a rule on `.cls` styles, by widget name.
 */
export function widgetsWithClass(source: string, cls: string): string[] {
  const out = new Set<string>();
  for (const m of source.matchAll(/class=\{"((?:[^"\\]|\\.)*)"\}/g)) {
    const tokens = m[1]!.split(/\s+/);
    if (!tokens.includes(cls)) continue;
    for (const t of tokens) if (t.startsWith("mx-name-")) out.add(t.slice("mx-name-".length));
  }
  return [...out];
}

/** A compiled page's source (deployment/web/pages/<page>.js), and its layout's when it has one. */
export function compiledSources(checkout: string, page: string): { page: string; layout: string } {
  const read = (rel: string) => (existsSync(resolve(checkout, rel)) ? readFileSync(resolve(checkout, rel), "utf8") : "");
  const src = read(`deployment/web/pages/${page}.js`);
  const layout = /from\s+"\.\.\/layouts\/([^"]+)\.js"/.exec(src)?.[1];
  return { page: src, layout: layout ? read(`deployment/web/layouts/${layout}.js`) : "" };
}

/**
 * An image the page shows from `img/`: the first one its layout names (the top bar's logo, on most
 * layouts), else the first its own source names — and that the build has. Checkout-relative.
 */
export function pageImage(checkout: string, page: string): string | undefined {
  const { page: src, layout } = compiledSources(checkout, page);
  for (const text of [layout, src]) {
    for (const m of text.matchAll(/["'(]((?:\.\.\/)*img\/[^"')?#]+)/g)) {
      const rel = `deployment/web/img/${m[1]!.replace(/^(\.\.\/)*img\//, "")}`;
      if (existsSync(resolve(checkout, rel))) return rel;
    }
  }
  return undefined;
}

/** `s` with every regular-expression character escaped. */
export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Throws when this temporary copy cannot name its build's Mendix version although the real checkout
 * can: an engine bug in src/app/checkout-copy.ts → MIRROR_COPY_PATHS, which must carry every version
 * source (rollup.config.mjs; 11.15's dist/chunks names; 11.12's variables.gradle — fixed in SPB-174,
 * where it had been NOT RUN on Ameristar). Undefined otherwise; callers keep `if (gap)` for a reason
 * a later case may give.
 */
export function copyBuildGap(copy: string, realCheckout: string): string | undefined {
  try {
    readBuildInstallVersion(copy);
    return undefined;
  } catch (copyErr) {
    try {
      const real = readBuildInstallVersion(realCheckout);
      throw new Error(
        `a temporary copy of this checkout cannot name its build's Mendix version (the real checkout reads it from ${real.source}, ` +
        `which the copy does not carry — a bug in src/app/checkout-copy.ts): ${(copyErr as Error).message}`,
      );
    } catch (e) {
      if (e instanceof Error && e.message.includes("src/app/checkout-copy.ts")) throw e;
      return undefined; // the real checkout cannot either: not a copy problem, so let the shot say so
    }
  }
}
