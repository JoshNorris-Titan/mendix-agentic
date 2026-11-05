// @vitest-environment node
/**
 * P7 — `src/pages/materialized.ts` is CHECKED against disk, not trusted.
 *
 * The keep-set is the one thing in this change that could rot quietly: a page could be left with a
 * file nobody needs, or — much worse — a page carrying a real edit could be dematerialized and its
 * edit silently replaced by the model. So the list is never the authority. Three facts on disk
 * are, and this file requires the list to agree with all three:
 *
 *   1. WHICH FILES EXIST. `src/pages/` holds a `.tsx` for exactly the listed pages, and for no
 *      other page. (`render.tsx` is the interpreter, not a page — it renders no `MirrorRuntime`,
 *      so the index does not claim it.)
 *   2. WHICH PAGES ARE EDITED. Every page whose file is not `seed(its own fixture)` — the
 *      classification `npm run seed:check`, `seed:all`'s clobber guard and `npm run sync` all
 *      share — MUST be materialized. Deleting such a file deletes the edit.
 *   3. WHICH PAGES RECONCILE DOES NOT CALL IN-SYNC. Every `ahead` page and every stub-shape page
 *      MUST be materialized, for the same reason.
 *
 * The other direction — a listed page that turned out to need nothing — is deliberately NOT a
 * failure: the S9 pilots are verbatim seed output and are kept because the pilot tests and the
 * ESLint page rules read them as files. `why` is where that is written down, and it is required
 * to be non-empty.
 *
 * Suite test (SPB-164): it runs in every app's mirror. An app with no materialized page has nothing to classify,
 * so the classifier's guard is "it saw every file that exists"; an app that mirrors no page yet has nothing to
 * reconcile: NOT RUN.
 */
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { notHere } from "../support/not-here.ts";
import { loadConfig } from "../../../src/config.ts";
import { MATERIALIZED_PAGES } from "../../../src/pages/materialized.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { seedCheckClass, seedCheckPage } from "../../../translator/cli.ts";
import { loadDesignDefinitions } from "../../../translator/design-defs.ts";
import { HAND_BUILT_PAGES, interpretedPageFile, pageTsxSource, readPageTsxIndex } from "../../../translator/patch/pages.ts";
import { reconcilePage } from "../../../translator/patch/reconcile.ts";
import type { JsonValue } from "../../../translator/ir.ts";
import { readJson } from "../../../translator/patch/pages.ts";

const cfg = loadConfig();
const defs = loadDesignDefinitions(cfg.checkout);
const index = readPageTsxIndex(cfg.uiRoot);
const listed = MATERIALIZED_PAGES.map((p) => p.name).sort();

describe("the materialized list is the files on disk", () => {
  it("every listed page is a mirrored page, with a reason", () => {
    const names = new Set(MIRRORED_PAGES.map((p) => p.name));
    for (const p of MATERIALIZED_PAGES) {
      expect(names.has(p.name), `${p.name} is not in src/pages/registry.ts`).toBe(true);
      expect(p.why.length, `${p.name} has no reason`).toBeGreaterThan(10);
    }
    expect(new Set(listed).size, "a page is listed twice").toBe(listed.length);
  });

  it("src/pages/ holds a page module for exactly the listed pages", () => {
    expect([...index.files.keys()].sort()).toEqual(listed);
    expect([...index.duplicates.keys()], "two files claim the same page").toEqual([]);
  });

  it("every listed page's file is where `npm run materialize` would put it, and no other page has one", () => {
    for (const p of MATERIALIZED_PAGES) expect(index.files.get(p.name)).toBe(interpretedPageFile(cfg.uiRoot, p.name));
    for (const p of MIRRORED_PAGES) {
      if (listed.includes(p.name)) continue;
      expect(existsSync(interpretedPageFile(cfg.uiRoot, p.name)), `${p.name} is interpreted but still has a file`).toBe(false);
    }
  });

  it("the only other .tsx in src/pages/ is the interpreter", () => {
    const tsx = readdirSync(resolve(cfg.uiRoot, "src", "pages")).filter((f) => f.endsWith(".tsx"));
    const pages = MATERIALIZED_PAGES.map((p) => interpretedPageFile(cfg.uiRoot, p.name).split(/[\\/]/).pop()!);
    expect(tsx.filter((f) => !pages.includes(f)).sort()).toEqual(["render.tsx"]);
  });
});

describe("nothing that carries an edit is interpreted", () => {
  it("every page whose file is not seed(its fixture) is materialized", () => {
    const edited: string[] = [];
    let classified = 0;
    for (const page of index.files.keys()) {
      classified++;
      const cls = seedCheckClass(seedCheckPage(cfg.uiRoot, page, defs, index));
      if (cls !== "verbatim") edited.push(`${page} (${cls})`);
    }
    // Every one of them is, trivially, since only materialized pages have a file at all. What this
    // asserts is the thing that would break if the two ever came apart: the classifier still runs
    // on every file that exists, and none of them is unreadable.
    for (const e of edited) expect(listed, e).toContain(e.slice(0, e.indexOf(" ")));
    // An app with no materialized page (nothing carries an edit) has nothing to classify, and the loop above is
    // empty by construction. The non-vacuity guard is therefore "the classifier saw every file that exists".
    expect(classified, "the classifier skipped a file that exists").toBe(index.files.size);
  });

  it("HAND_BUILT_PAGES — the pages seed:all must never write — are all materialized", () => {
    expect(Object.keys(HAND_BUILT_PAGES).sort().every((p) => listed.includes(p))).toBe(true);
  });

  it("every page reconcile does not call in-sync is materialized", (ctx) => {
    if (MIRRORED_PAGES.length === 0) return notHere(ctx, "the app mirrors no page yet (src/pages/registry.ts is empty): nothing to reconcile");
    const outstanding: string[] = [];
    let reconciled = 0;
    for (const p of MIRRORED_PAGES) {
      const json = readJson(resolve(cfg.uiRoot, "fixtures", "model", `${p.name}.json`)) as JsonValue;
      const src = pageTsxSource(cfg.uiRoot, p.name, { index, designDefinitions: defs });
      const r = reconcilePage({ page: p.name, ancestor: json, fresh: json, tsx: src.text, tsxFile: src.file, designDefinitions: defs });
      reconciled++;
      if (r.status !== "in-sync") outstanding.push(`${p.name}: ${r.status}${r.errorKind ? ` (${r.errorKind})` : ""}`);
    }
    for (const o of outstanding) expect(listed, o).toContain(o.slice(0, o.indexOf(":")));
    // An interpreted page's TSX is seeded from its own fixture, so it can only be in-sync: this is
    // the assertion that the OUTSTANDING ones are exactly the files that are being kept.
    // Nothing outstanding is a legitimate state — every Gate 2 edit ported — so non-vacuity is proven by reconcile having run on every mirrored page, not by
    // it finding something.
    expect(reconciled, "reconcile ran on no page — the check would be vacuous").toBe(MIRRORED_PAGES.length);
    expect(reconciled).toBeGreaterThan(0);
  }, 120_000);
});
