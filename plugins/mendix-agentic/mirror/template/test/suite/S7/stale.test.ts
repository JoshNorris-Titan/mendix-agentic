// @vitest-environment node
/**
 * S7 acceptance 4 — `stale`: compiled pages vs fixtures, per widget, and which side is older.
 *
 *   the real checkout            one result per mirrored page, and `npm run stale` says what checkStale
 *                                says (whether this app's build is in sync today is its own fact: its tests);
 *   a temp copy of the checkout  (src/app/checkout-copy.ts, MIRROR_CHECKOUT) with ONE class added in a
 *                                compiled page → exactly that widget, the fixtures named the older side
 *                                (the copy's page was just written);
 *   the exemptions are exact     a design-property class or a data view's form class the fixture does
 *                                NOT explain, and a renamed compiled widget, are all reported;
 *   dev start                    translator/patch/vite-plugin.ts logs the same result.
 * The banner is proven in Chromium by ./stale-banner.browser.test.ts.
 *
 * THE WIDGETS are this app's, picked by what they are from the mirrored pages that are in sync today:
 * a text or container without design properties whose compiled class is exactly its fixture's (the
 * class edits), one with no class at all (the design-property class and the rename), a data view
 * compiled with `form-horizontal` / `form-vertical`, and a widget with an option design property whose
 * definition has another option with another class (finding 4). An app with no build, or none of them,
 * is NOT RUN.
 */
import { existsSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Logger, ViteDevServer } from "vite";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { copyCheckout, readInCopy, removeCopy, writeInCopy } from "../../../src/app/checkout-copy.ts";
import { definitionsFor } from "../../../src/components/designProperties.ts";
import { loadConfig, type MirrorConfig } from "../../../src/config.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { clone, isPlainObject, type JsonValue } from "../../../translator/ir.ts";
import { runStale } from "../../../translator/patch/cli.ts";
import { localTime, readFixtureProvenance, type FixtureProvenance } from "../../../translator/patch/provenance.ts";
import { checkoutDesignDefinitions, checkStale, DESIGN_TYPE, formatStale, olderSide, staleExit, staleSummary } from "../../../translator/patch/stale.ts";
import { getAt, indexWidgets } from "../../../translator/patch/tree.ts";
import staleOnStart from "../../../translator/patch/vite-plugin.ts";
import { notHere } from "../support/not-here.ts";
import { cfg, json, NO_MIRRORED_PAGE, tempDir } from "./helpers.ts";

const PAGES_DIR = resolve(cfg.deploymentWeb, "pages");
const BUILT = existsSync(PAGES_DIR);
const NOT_BUILT = "the checkout has no compiled pages (deployment/web/pages): it has not been built";
const EXTRA = "mirror-test-extra";

const tokens = (s: unknown) => (typeof s === "string" ? s : "").split(/\s+/).filter(Boolean);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const compiledRel = (page: string) => `deployment/web/pages/${page}.js`;
/** The compiled class literals of a widget: `"mx-name-<w>…"`. */
const literals = (source: string, w: string) => source.match(new RegExp(`"mx-name-${escapeRe(w)}(?: [^"]*)?"`, "g")) ?? [];

interface Picks {
  /** The real checkout's report, before anything is edited. */
  base: ReturnType<typeof checkStale>;
  /** A widget whose compiled class is exactly its fixture's, non-empty when one exists. */
  classed?: { page: string; widget: string; fixtureClass: string; literal: string };
  /** A widget with no class, compiled with none. */
  bare?: { page: string; widget: string; literal: string };
  /** A data view compiled with a form class. */
  form?: { page: string; widget: string; literal: string; formClass: string; labelWidth: number };
  /** A widget with an option design property, and another option of it with another class. */
  design?: { page: string; widget: string; asBuilt: Record<string, JsonValue>; key: string; other: string };
}

function pick(): Picks | undefined {
  if (!BUILT || MIRRORED_PAGES.length === 0) return undefined;
  const base = checkStale(cfg);
  const defs = checkoutDesignDefinitions(cfg.checkout);
  const out: Picks = { base };
  for (const p of base.pages.filter((x) => x.status === "in-sync")) {
    const fixtureFile = resolve(cfg.uiRoot, "fixtures", "model", `${p.page}.json`);
    const compiledFile = resolve(PAGES_DIR, `${p.page}.js`);
    if (!existsSync(fixtureFile) || !existsSync(compiledFile)) continue;
    const source = readFileSync(compiledFile, "utf8");
    for (const w of indexWidgets(json(`fixtures/model/${p.page}.json`)).values()) {
      const appearance = isPlainObject(w.json.appearance) ? (w.json.appearance as Record<string, JsonValue>) : {};
      const dp = isPlainObject(appearance.designProperties) ? (appearance.designProperties as Record<string, JsonValue>) : {};
      const lits = literals(source, w.name);
      if (lits.length !== 1 || source.split(`p.${p.page}.${w.name}`).length < 2) continue;
      const lit = lits[0]!;
      const compiled = tokens(lit.slice(1, -1)).filter((t) => !t.startsWith("mx-name-"));
      const plain = (w.$Type === "Pages$DynamicText" || w.$Type === "Pages$DivContainer") && Object.keys(dp).length === 0 && !w.customSlot;
      if (plain && compiled.join(" ") === tokens(appearance.class).join(" ")) {
        if (compiled.length > 0 && !out.classed?.fixtureClass) out.classed = { page: p.page, widget: w.name, fixtureClass: compiled.join(" "), literal: lit };
        else if (compiled.length === 0) {
          out.classed ??= { page: p.page, widget: w.name, fixtureClass: "", literal: lit };
          out.bare ??= { page: p.page, widget: w.name, literal: lit };
        }
      }
      if (!out.form && w.$Type === "Pages$DataView") {
        const formClass = compiled.find((t) => t === "form-horizontal" || t === "form-vertical");
        if (formClass && !tokens(appearance.class).includes(formClass)) out.form = { page: p.page, widget: w.name, literal: lit, formClass, labelWidth: typeof w.json.labelWidth === "number" ? w.json.labelWidth : 0 };
      }
      const type = w.$Type === "CustomWidgets$CustomWidget" ? String(w.widgetId) : DESIGN_TYPE[w.$Type];
      if (!out.design && type && !w.customSlot) {
        for (const [key, value] of Object.entries(dp)) {
          if (!key.startsWith("option:") || typeof value !== "string") continue;
          const def = definitionsFor(defs, type).find((d) => d.name === key.slice("option:".length));
          const current = def?.options?.find((o) => o.name === value);
          const other = def?.options?.find((o) => o.name !== value && o.class && current?.class && o.class !== current.class);
          if (current?.class && other) {
            out.design = { page: p.page, widget: w.name, asBuilt: dp, key, other: other.name };
            break;
          }
        }
      }
    }
  }
  return out;
}

const picks = pick();
const reason = (what: string) => (!BUILT ? NOT_BUILT : MIRRORED_PAGES.length === 0 ? NO_MIRRORED_PAGE : `no mirrored page in sync today has ${what}`);

describe("the real checkout", () => {
  it("one result per mirrored page, and `npm run stale` says what checkStale says", async (ctx) => {
    if (MIRRORED_PAGES.length === 0) return notHere(ctx, NO_MIRRORED_PAGE);
    expect(cfg.checkoutOverridden, "run without MIRROR_CHECKOUT").toBe(false);
    const r = checkStale(cfg);
    expect(r.pages.map((p) => p.page)).toEqual(MIRRORED_PAGES.map((p) => p.name));
    const log: string[] = [];
    const code = await runStale([], (s) => log.push(s));
    expect(code).toBe(staleExit(r));
    expect(log.at(-1)).toBe(`stale: ${code === 0 ? "IN SYNC" : code === 1 ? "DIFFERS" : "CANNOT CHECK"} (${MIRRORED_PAGES.length} page(s))`);
    // every page that differs names its widgets; every page that cannot be checked says why
    for (const p of r.pages) {
      if (p.status === "differs") expect(p.widgets.length, p.page).toBeGreaterThan(0);
      if (p.status === "cannot-check") expect(p.problems.length, p.page).toBeGreaterThan(0);
    }
  });
});

describe("a temporary copy of the checkout with one compiled class changed", () => {
  let copy: string | undefined;
  let copyCfg: MirrorConfig;
  const original: Record<string, string> = {};
  const saved = process.env.MIRROR_CHECKOUT;
  const edited = new Set([picks?.classed?.page, picks?.bare?.page, picks?.form?.page].filter((x): x is string => !!x));

  beforeAll(() => {
    if (!picks?.classed) return;
    copy = copyCheckout("s7-stale");
    copyCfg = loadConfig({ env: { MIRROR_CHECKOUT: copy } });
    for (const page of edited) original[compiledRel(page)] = readInCopy(copy, compiledRel(page));
  }, 120_000);
  afterEach(() => {
    if (copy) for (const [rel, text] of Object.entries(original)) writeInCopy(copy, rel, text);
    if (saved === undefined) delete process.env.MIRROR_CHECKOUT;
    else process.env.MIRROR_CHECKOUT = saved;
  });
  afterAll(() => removeCopy(copy));

  const edit = (page: string, from: string, to: string) => {
    const rel = compiledRel(page);
    const text = original[rel]!;
    expect(text.split(from)).toHaveLength(2); // exactly one occurrence
    writeInCopy(copy!, rel, text.replace(from, to));
  };
  const addExtra = (c: NonNullable<Picks["classed"]>) => edit(c.page, c.literal, `${c.literal.slice(0, -1)} ${EXTRA}"`);
  const classedChange = (c: NonNullable<Picks["classed"]>) => ({ widget: c.widget, kind: "class", fixture: c.fixtureClass, compiled: [...tokens(c.fixtureClass), EXTRA].join(" "), added: [EXTRA], removed: [] });

  it("the unedited copy reports what the real checkout does, every page the same build once stamped inside the pull's build window", (ctx) => {
    if (!picks?.classed) return notHere(ctx, reason("a widget without design properties whose compiled class is its fixture's"));
    const window = readFixtureProvenance(cfg.uiRoot).compiledPages;
    if (!window) return notHere(ctx, "fixtures/SOURCE.md records no build window for the compiled pages");
    // The age verdict compares each compiled page's mtime with the build recorded in SOURCE.md. The
    // copy keeps the real checkout's mtimes, so it is "same build" only while the checkout has not
    // been rebuilt since the pull. Stamp the copy's pages into the recorded window so this test states
    // its premise instead of depending on when the app was last built.
    const stamp = localTime(window.from);
    const dir = resolve(copy!, "deployment/web/pages");
    for (const f of readdirSync(dir)) utimesSync(resolve(dir, f), stamp, stamp);
    const r = checkStale(copyCfg);
    expect(r.pages.map((p) => [p.page, p.status, p.widgets])).toEqual(picks.base.pages.map((p) => [p.page, p.status, p.widgets]));
    expect(r.pages.filter((p) => p.status !== "cannot-check").map((p) => p.older)).toEqual(r.pages.filter((p) => p.status !== "cannot-check").map(() => "same-build"));
  });

  it("reports exactly that widget, and the fixtures as the older side", (ctx) => {
    const c = picks?.classed;
    if (!c) return notHere(ctx, reason("a widget without design properties whose compiled class is its fixture's"));
    addExtra(c);
    const r = checkStale(copyCfg);
    const page = r.pages.find((p) => p.page === c.page)!;
    expect(page.status).toBe("differs");
    expect(page.widgets).toEqual([classedChange(c)]);
    expect(page.older).toBe("fixtures");
    expect(page.why).toMatch(/was built AFTER the pull's build .* The FIXTURES are the older side/);
    expect(r.inSync).toBe(false);
    // every other page exactly as on the real checkout
    const others = (x: typeof r) => x.pages.filter((p) => p.page !== c.page).map((p) => [p.page, p.status, p.widgets]);
    expect(others(r)).toEqual(others(picks!.base));
  });

  it("through `npm run stale` (MIRROR_CHECKOUT): exit 1 or worse, the widget named with its class change", async (ctx) => {
    const c = picks?.classed;
    if (!c) return notHere(ctx, reason("a widget without design properties whose compiled class is its fixture's"));
    addExtra(c);
    process.env.MIRROR_CHECKOUT = copy;
    const log: string[] = [];
    const code = await runStale([], (s) => log.push(s));
    expect(code).toBe(staleExit(checkStale(copyCfg)));
    expect(code).toBeGreaterThanOrEqual(1);
    expect(log.join("\n")).toContain(`${c.widget}: class — fixture "${c.fixtureClass}", compiled "${[...tokens(c.fixtureClass), EXTRA].join(" ")}"  (+${EXTRA})`);
    expect(log.at(-1)).toBe(`stale: ${code === 1 ? "DIFFERS" : "CANNOT CHECK"} (${MIRRORED_PAGES.length} page(s))`);
  });

  it("the exemptions are exact: a design-property class the fixture does not explain is reported", (ctx) => {
    const b = picks?.bare;
    if (!b || !picks?.classed) return notHere(ctx, reason("a widget with no class compiled with none"));
    edit(b.page, b.literal, `"mx-name-${b.widget} spacing-outer-left"`);
    const r = checkStale(copyCfg, { pages: [b.page] });
    expect(r.pages[0]!.widgets).toEqual([{ widget: b.widget, kind: "class", fixture: "", compiled: "spacing-outer-left", added: ["spacing-outer-left"], removed: [] }]);
  });

  it("the exemptions are exact: a data view's missing form class is reported", (ctx) => {
    const f = picks?.form;
    if (!f || !picks?.classed) return notHere(ctx, reason("a data view compiled with form-horizontal or form-vertical"));
    edit(f.page, f.literal, f.literal.replace(` ${f.formClass}`, ""));
    const r = checkStale(copyCfg, { pages: [f.page] });
    // Label width > 0 is form-horizontal; label width 0 is either, depending on nesting (src/components/DataView.tsx).
    const missing = f.labelWidth > 0 ? "form-horizontal" : "form-horizontal|form-vertical";
    expect(r.pages[0]!.widgets).toEqual([expect.objectContaining({ widget: f.widget, kind: "class", added: [], removed: [missing] })]);
  });

  it("the exemptions are exact: a renamed compiled widget is reported on both sides", (ctx) => {
    const b = picks?.bare;
    if (!b || !picks?.classed) return notHere(ctx, reason("a widget with no class compiled with none"));
    const rel = compiledRel(b.page);
    const renamed = original[rel]!.replace(new RegExp(`p\\.${escapeRe(b.page)}\\.${escapeRe(b.widget)}\\b`, "g"), `p.${b.page}.${b.widget}x`).replace(new RegExp(`mx-name-${escapeRe(b.widget)}\\b`, "g"), `mx-name-${b.widget}x`);
    expect(renamed).not.toBe(original[rel]);
    writeInCopy(copy!, rel, renamed);
    const r = checkStale(copyCfg, { pages: [b.page] });
    expect(r.pages[0]!.widgets.map((w) => [w.widget, w.kind])).toEqual([
      [b.widget, "missing-from-compiled"],
      [`${b.widget}x`, "only-in-compiled"],
    ]);
  });

  it("dev start (translator/patch/vite-plugin.ts) warns with the same per-widget lines", (ctx) => {
    const c = picks?.classed;
    if (!c) return notHere(ctx, reason("a widget without design properties whose compiled class is its fixture's"));
    addExtra(c);
    const seen: Array<[string, string]> = [];
    const logger = { info: (m: string) => seen.push(["info", m]), warn: (m: string) => seen.push(["warn", m]) } as unknown as Logger;
    const server = { config: { logger } } as unknown as ViteDevServer;
    const hook = staleOnStart.configureServer as (s: ViteDevServer) => void;
    process.env.MIRROR_CHECKOUT = copy;
    hook(server);
    expect(seen).toHaveLength(1);
    expect(seen[0]![0]).toBe("warn");
    expect(seen[0]![1]).toContain(`[mirror:stale] fixtures vs compiled pages: `);
    expect(seen[0]![1]).toContain(`${c.page} DIFFERS`);
    expect(seen[0]![1]).toContain("— the banner shows it too");
    expect(seen[0]![1]).toContain(`${c.widget}: class`);
    delete process.env.MIRROR_CHECKOUT;
    seen.length = 0;
    hook(server);
    // Gate 3 finding 4: the dev-start line says exactly what was compared — names and classes — as the CLI does
    if (picks!.base.inSync) {
      expect(seen).toEqual([["info", `[mirror:stale] widget names and classes identical in the fixtures and the compiled pages (${MIRRORED_PAGES.map((p) => p.name).join(", ")}) — only names and classes are compared`]]);
      expect(seen[0]![1]).not.toMatch(/\bin sync\b/);
    } else {
      // the real build differs from the fixtures today (this app's state): the line says so, by page
      expect(seen).toHaveLength(1);
      expect(seen[0]![0]).toBe("warn");
      expect(seen[0]![1]).toContain(`[mirror:stale] ${staleSummary(picks!.base)}`);
    }
  });
});

describe("Gate 3 finding 4: a widget whose design properties do not resolve never reads as in sync", () => {
  const d = picks?.design;
  const withDesign = (dp: Record<string, JsonValue>) => {
    const f = clone(json(`fixtures/model/${d!.page}.json`));
    const w = indexWidgets(f).get(d!.widget)!;
    ((getAt(f, w.pointer) as Record<string, JsonValue>).appearance as Record<string, JsonValue>).designProperties = dp;
    const dir = tempDir("stale-dp");
    writeFileSync(resolve(dir, `${d!.page}.json`), JSON.stringify(f));
    return checkStale(cfg, { pages: [d!.page], fixturesDir: dir });
  };
  const NONE = reason("a widget with an option design property that has another option with another class");

  it("CONTROL: the unedited fixture copy is in sync, exit 0", (ctx) => {
    if (!d) return notHere(ctx, NONE);
    const r = withDesign(d.asBuilt);
    expect([r.pages[0]!.status, r.pages[0]!.problems, staleExit(r)]).toEqual(["in-sync", [], 0]);
  });

  it("the fixture says another option plus an option that no longer resolves, the build still the old one → DIFFERS (was: in sync), exit 1", (ctx) => {
    if (!d) return notHere(ctx, NONE);
    const r = withDesign({ ...d.asBuilt, [d.key]: d.other, "option:Retired option": "X" });
    const p = r.pages[0]!;
    expect(p.status).toBe("differs");
    expect(staleExit(r)).toBe(1);
    const w = p.widgets.find((x) => x.widget === d.widget)!;
    expect(w).toMatchObject({ kind: "class" });
    expect(w.added!.length).toBeGreaterThan(0); // the compiled class of the old option is reported, not suppressed
    expect(w.removed!.length).toBeGreaterThan(0); // the resolvable new option's class is expected
    expect(p.problems.join("\n")).toMatch(new RegExp(`${escapeRe(d.widget)}: design properties do not resolve .*Retired option`));
    expect(formatStale(r).join("\n")).toMatch(new RegExp(`note: ${escapeRe(d.widget)}: design properties do not resolve`));
  });

  it("an unresolvable option with no visible class difference → CANNOT CHECK, exit 2 (never in sync)", (ctx) => {
    if (!d) return notHere(ctx, NONE);
    const r = withDesign({ ...d.asBuilt, "option:Retired option": "X" });
    expect([r.pages[0]!.status, r.inSync, staleExit(r)]).toEqual(["cannot-check", false, 2]);
    expect(formatStale(r)[0]).toMatch(new RegExp(`${escapeRe(d.page)}\\s+CANNOT CHECK\\s+${escapeRe(d.widget)}: design properties do not resolve`));
    expect(staleSummary(r)).toBe(`fixtures vs compiled pages: ${d.page} CANNOT CHECK`);
  });
});

describe("which side is older (fixtures/SOURCE.md's build vs the compiled page's mtime)", () => {
  const prov: FixtureProvenance = { source: "fixtures/SOURCE.md", mprMtime: "2026-09-11 20:56:36", compiledPages: { count: 190, from: "2026-09-11 21:01:28", to: "2026-09-11 21:01:36" }, problems: [] };
  it("after the pull's build → the fixtures; before it → the compiled page; within it → the same build", () => {
    expect(olderSide(localTime("2026-09-12 09:00:00"), prov).older).toBe("fixtures");
    expect(olderSide(localTime("2026-09-10 10:41:00"), prov).older).toBe("compiled");
    expect(olderSide(localTime("2026-09-11 21:01:30"), prov).older).toBe("same-build");
    expect(olderSide(localTime("2026-09-11 21:01:30"), { source: "fixtures/SOURCE.md", problems: ["no compiled-pages row"] }).older).toBe("unknown");
  });
});
