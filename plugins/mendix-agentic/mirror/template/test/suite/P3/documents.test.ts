// @vitest-environment node
/**
 * P3 — the disk model reader (src/model/read.ts, src/model/units.ts) over this app's WHOLE checkout,
 * through the translator's round trip:
 *
 * 1. the unit index: a unit id is the .NET Guid blob byte-swapped; every page the reader lists is a
 *    page in the index (not a snippet), every mirrored page is one of them; a missing document is named;
 * 2. every page of the checkout reads from disk and round-trips (`emit(seed(json))` deep-equals `json`),
 *    and every mirrored page's layout is one the mirror renders;
 * 3. **snippets and layouts**, which `pg_read_page` cannot read at all (it takes a page name): every one
 *    reads and round-trips, a layout says what kind it is and which placeholders it has, and a snippet
 *    has no title and no layout.
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/P3/documents.test.ts. The counts,
 * the named pages, layouts and snippets, and the translator's pinned coverage stay in each app's own
 * file. What it picks from the app: its mirrored pages (src/pages/registry.ts), the first snippet with
 * widgets, and every page / snippet / layout the checkout holds. An app with no `.mpr` checkout is NOT RUN.
 */
import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { layoutInfo, lightSnippet } from "../../../src/model/light.ts";
import { listLayouts, listPages, listSnippets, readLayout, readPage, readSnippet, readUnitIndex, LAYOUT, PAGE, SNIPPET } from "../../../src/model/read.ts";
import { unitIdFromBlob } from "../../../src/model/units.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { loadDesignDefinitions, roundtrip } from "../../../translator/index.ts";
import { LAYOUTS } from "../../../translator/specs.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();
/** Why this app's checkout cannot be read from disk, or undefined when it can. */
const NO_CHECKOUT = !existsSync(cfg.checkout) || !readdirSync(cfg.checkout).some((f) => f.endsWith(".mpr"))
  ? `the configured checkout (${cfg.checkout}) has no .mpr to read`
  : undefined;
const index = NO_CHECKOUT ? undefined : readUnitIndex(cfg.checkout);
const defs = NO_CHECKOUT ? undefined : loadDesignDefinitions(cfg.checkout);

const failures = (outcomes: Array<{ name: string; outcome: ReturnType<typeof roundtrip> }>) =>
  outcomes.filter((r) => !r.outcome.ok).map((r) => `${r.name}: ${r.outcome.error ?? JSON.stringify(r.outcome.difference)}`);

describe("the unit index", () => {
  it("a unit id is the .NET Guid blob with its first three groups byte-swapped", () => {
    // 000f6613-39b1-460c-… is stored as 13 66 0f 00 | b1 39 | 0c 46 | ….
    expect(unitIdFromBlob("13660f00b1390c46bbd1c1a47067112a")).toBe("000f661339b1460cbbd1c1a47067112a");
    expect(() => unitIdFromBlob("0011")).toThrow(/expected 16/);
  });

  it("every page the reader lists is a page in the index, not a snippet, and every mirrored page is one of them", (ctx) => {
    if (NO_CHECKOUT) return notHere(ctx, NO_CHECKOUT);
    const pages = listPages(cfg.checkout);
    expect(pages.length).toBeGreaterThan(0);
    for (const p of pages) {
      expect(index!.find(p, PAGE), p).toBeDefined();
      expect(index!.find(p, SNIPPET), p).toBeUndefined();
    }
    const listed = new Set(pages);
    expect(MIRRORED_PAGES.map((p) => p.name).filter((n) => !listed.has(n)), "mirrored pages the checkout does not hold").toEqual([]);
  });

  it("names a document it does not have, instead of returning nothing", (ctx) => {
    if (NO_CHECKOUT) return notHere(ctx, NO_CHECKOUT);
    expect(() => readPage(cfg.checkout, "NoSuchModule.NoSuchPage")).toThrow(/no Forms\$Page named NoSuchModule\.NoSuchPage/);
  });
});

describe("every page, read from disk", () => {
  it("every page of the checkout round-trips: emit(seed(json)) deep-equals json, key order included", (ctx) => {
    if (NO_CHECKOUT) return notHere(ctx, NO_CHECKOUT);
    const pages = listPages(cfg.checkout);
    if (pages.length === 0) return notHere(ctx, "the checkout holds no page");
    const outcomes = pages.map((name) => ({ name, outcome: roundtrip(readPage(cfg.checkout, name), { page: name, designDefinitions: defs! }) }));
    expect(failures(outcomes)).toEqual([]);
  }, 120_000);

  it("every one's layout is one the mirror renders (translator/specs.ts → LAYOUTS)", (ctx) => {
    if (NO_CHECKOUT) return notHere(ctx, NO_CHECKOUT);
    if (MIRRORED_PAGES.length === 0) return notHere(ctx, "the app mirrors no page");
    const missing = MIRRORED_PAGES.map(({ name }) => ({ name, layout: readPage(cfg.checkout, name).layout }))
      .filter((p) => p.layout !== "" && LAYOUTS[p.layout] === undefined)
      .map((p) => `${p.name}: ${p.layout}`);
    expect(missing).toEqual([]);
  });
});

describe("snippets and layouts — documents pg_read_page cannot read at all", () => {
  it("every snippet reads and round-trips", (ctx) => {
    if (NO_CHECKOUT) return notHere(ctx, NO_CHECKOUT);
    const snippets = listSnippets(cfg.checkout);
    if (snippets.length === 0) return notHere(ctx, "the checkout holds no snippet");
    expect(failures(snippets.map((name) => ({ name, outcome: roundtrip(readSnippet(cfg.checkout, name), { page: name, designDefinitions: defs! }) })))).toEqual([]);
  });

  it("every layout reads and round-trips, and says what kind it is and which placeholders it has", (ctx) => {
    if (NO_CHECKOUT) return notHere(ctx, NO_CHECKOUT);
    const layouts = listLayouts(cfg.checkout);
    if (layouts.length === 0) return notHere(ctx, "the checkout holds no layout");
    expect(failures(layouts.map((name) => ({ name, outcome: roundtrip(readLayout(cfg.checkout, name), { page: name, designDefinitions: defs! }) })))).toEqual([]);
    for (const name of layouts) {
      const info = layoutInfo(index!.read(index!.find(name, LAYOUT)!));
      expect(info.layoutType, name).toMatch(/^[A-Za-z]+$/);
      expect(Array.isArray(info.placeholders), name).toBe(true);
    }
    // The layouts the mirror itself renders as pop-ups are modal pop-ups with one Main placeholder.
    for (const name of ["Atlas_Core.PopupLayout", "Atlas_Core.PopupLayout_noheader"].filter((n) => layouts.includes(n))) {
      expect(layoutInfo(index!.read(index!.find(name, LAYOUT)!)), name).toEqual({ layoutType: "ModalPopup", placeholders: ["Main"] });
    }
  });

  it("a snippet has no title and no layout: its widgets are one slotless Pages$Content", (ctx) => {
    if (NO_CHECKOUT) return notHere(ctx, NO_CHECKOUT);
    const name = listSnippets(cfg.checkout).find((n) => readSnippet(cfg.checkout, n).widgets.length > 0);
    if (!name) return notHere(ctx, "the checkout holds no snippet with widgets");
    const s = readSnippet(cfg.checkout, name);
    expect(s.title).toBe("");
    expect(s.layout).toBe("");
    expect(s.widgets).toHaveLength(1);
    expect(s.widgets[0]).toMatchObject({ $Type: "Pages$Content", slot: "" });
    // The reader's own shape, not pg_read_page's: it takes a page name, so there is no oracle.
    expect(lightSnippet(index!.read(index!.find(name, SNIPPET)!))).toEqual(s);
  });
});
