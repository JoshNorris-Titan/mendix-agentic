// @vitest-environment node
/**
 * P2 step 2 — the pre-flight, each refusal SHOWN FIRING on a constructed case and passing on a
 * clean page (the plan's acceptance for P2). Nothing here calls the model.
 *
 * The four the acceptance names — a duplicate name (W4), a dangling reference (W5), an unknown
 * design option (W5), and a non-default pluggable `type` (W3) — plus check (a),
 * the `emit(seed(fresh)) === fresh` gate D2 rests on.
 *
 * Every page is one of this app's mirrored pages, picked by what it holds (helpers.ts); a case this
 * app has nothing for is NOT RUN.
 */
import { describe, expect, it } from "vitest";
import type { JsonValue } from "../../../translator/index.ts";
import { getAt, joinPointer } from "../../../translator/patch/tree.ts";
import { designKeysSorted, designSites, duplicateWidgetNames, namedReferences, pluggableTypeFindings, preflight, sortDesignProperties, walkWidgets } from "../../../translator/port/preflight.ts";
import { notHere } from "../support/not-here.ts";
import { BADGE, copy, defs, fixture, PAGES, pointerOf, portablePages, PROGRESS, repointed, setAt, sortedPage, widgetDefs } from "./helpers.ts";

const run = (page: string, fresh = fixture(page), request = fresh, sortedRequired = true) => preflight({ page, fresh, request, designDefinitions: defs, widgetDefinitions: widgetDefs, sortedRequired });

const problemsOf = (page: string, fresh: JsonValue, request: JsonValue) => run(page, fresh, request).problems;
const opByOp = (page: string, fresh: JsonValue, request: JsonValue) => run(page, fresh, request, false).problems;

const NO_PAGES = "this app has no mirrored page with a fixture in fixtures/model/";
const FIRST = portablePages()[0];

/**
 * Reverses the first `designProperties` map with two or more keys that `pick` accepts, in place, unless it is
 * already out of order — the page is then one Studio Pro would re-sort on write (W2). Returns its pointer.
 */
function unsortOne(root: JsonValue, pick: (s: ReturnType<typeof designSites>[number]) => boolean = () => true): string | undefined {
  const s = designSites(root).find((x) => Object.keys(x.values).length >= 2 && pick(x));
  if (!s) return undefined;
  if (designKeysSorted(s.values)) setAt(root, s.pointer, Object.fromEntries(Object.entries(s.values).reverse()) as JsonValue);
  return s.pointer;
}

describe("the pre-flight passes on a clean page", () => {
  if (PAGES.length === 0) it("every mirrored page", (ctx) => notHere(ctx, NO_PAGES));
  for (const page of PAGES) {
    it(`${page}: the structural checks PASS on the committed fixture; designProperties pass exactly when every map is sorted (W2)`, () => {
      const fresh = fixture(page);
      const sorted = sortedPage(fresh);
      const typeClean = pluggableTypeFindings(fresh, widgetDefs).length === 0;
      const r = run(page);
      expect(r.checks.map((c) => [c.check, c.ok])).toEqual([
        ["roundtrip", true],
        ["duplicate-names", true],
        ["widget-references", true],
        ["design-properties", sorted],
        ["pluggable-type", typeClean],
      ]);
      expect(r.ok).toBe(sorted && typeClean);
      if (sorted && typeClean) expect(r.problems).toEqual([]);
      else if (typeClean) expect(r.problems.every((p) => p.check === "design-properties" && p.detail.includes("not sorted"))).toBe(true);
      // Op-by-op does not demand a sorted page, so the same fixture is clean there unless a `type` refuses it.
      expect(run(page, fixture(page), fixture(page), false).ok).toBe(typeClean);
    });
  }
});

describe("(a) emit(seed(fresh)) === fresh — D2's gate", () => {
  it("refuses when emit cannot reproduce the page that was just read", (ctx) => {
    if (!FIRST) return notHere(ctx, NO_PAGES);
    const page = FIRST;
    const fresh = fixture(page);
    const w = walkWidgets(fresh).find((x) => x.json.$Type !== "CustomWidgets$CustomWidget");
    if (!w) return notHere(ctx, `${page} has no widget to rename`);
    setAt(fresh, joinPointer(w.pointer, "name"), "$weird");
    const r = run(page, fresh, fresh);
    const a = r.checks.find((c) => c.check === "roundtrip")!;
    expect(a.ok).toBe(false);
    expect(a.problems[0]!.detail).toContain("does not reproduce the page that was just read");
    expect(a.problems[0]!.detail).toContain("emit threw");
    expect(r.ok).toBe(false);
  });

  it("refuses — rather than crashing — when the read is not page-shaped at all", (ctx) => {
    if (!FIRST) return notHere(ctx, NO_PAGES);
    const page = FIRST;
    const fresh = fixture(page);
    (fresh as Record<string, unknown>).widgets = { $Type: "Pages$DivContainer", name: "notAList" };
    const r = run(page, fresh, fresh);
    const a = r.checks.find((c) => c.check === "roundtrip")!;
    expect(a.ok).toBe(false);
    expect(a.problems[0]!.detail).toContain("seed threw on the page that was just read");
    expect(r.ok).toBe(false);
  });
});

/** A plain (non-pluggable) widget with no widgets inside it, held in a widget list, on a sorted portable page. */
function aLeafInAList(): { page: string; fresh: JsonValue; list: string; name: string; index: number } | undefined {
  for (const page of portablePages()) {
    const fresh = fixture(page);
    if (!sortedPage(fresh)) continue;
    for (const w of walkWidgets(fresh)) {
      const parent = w.pointer.slice(0, w.pointer.lastIndexOf("/"));
      if (w.json.$Type === "CustomWidgets$CustomWidget" || walkWidgets(w.json as JsonValue).length > 0 || !Array.isArray(getAt(fresh, parent))) continue;
      if (!/\/\d+$/.test(w.pointer)) continue;
      return { page, fresh, list: parent, name: w.name, index: Number(w.pointer.slice(w.pointer.lastIndexOf("/") + 1)) };
    }
  }
  return undefined;
}

describe("(b) duplicate widget names — W4", () => {
  it("fires when a widget is cloned without renaming it", (ctx) => {
    const leaf = aLeafInAList();
    if (!leaf) return notHere(ctx, "no portable mirrored page holds a plain widget in a widget list");
    const { page, fresh, list: at, name, index } = leaf;
    const request = copy(fresh);
    // Clone a widget into its own list without renaming it — W4's cloned-column shape.
    const list = getAt(request, at) as JsonValue[];
    list.push(copy(list[index]!));

    expect(duplicateWidgetNames(request).map((d) => d.name)).toEqual([name]);
    const problems = problemsOf(page, fresh, request);
    expect(problems.map((p) => p.check)).toEqual(["duplicate-names"]);
    expect(problems[0]!.widget).toBe(name);
    expect(problems[0]!.detail).toContain("silently renames the ORIGINAL");
  });

  it("does not fire on any committed fixture", (ctx) => {
    if (PAGES.length === 0) return notHere(ctx, NO_PAGES);
    for (const page of PAGES) expect(duplicateWidgetNames(fixture(page)), page).toEqual([]);
  });
});

/** The widget most often named by a PageVariable / listenTarget on a portable sorted page, with its references. */
function aReferencedWidget(): { page: string; fresh: JsonValue; name: string; count: number } | undefined {
  let best: { page: string; fresh: JsonValue; name: string; count: number } | undefined;
  for (const page of portablePages()) {
    const fresh = fixture(page);
    if (!sortedPage(fresh)) continue;
    const counts = new Map<string, number>();
    for (const r of namedReferences(fresh)) counts.set(r.name, (counts.get(r.name) ?? 0) + 1);
    for (const [name, count] of counts) if (!best || count > best.count) best = { page, fresh, name, count };
    if (best) return best;
  }
  return best;
}

describe("(c) a dangling PageVariable.widget / listenTarget — U3, W5", () => {
  it("fires when a rename does not carry its references", (ctx) => {
    const target = aReferencedWidget();
    if (!target) return notHere(ctx, "no portable mirrored page has a widget another widget refers to by name");
    const { page, fresh, name, count } = target;
    const request = copy(fresh);
    // Rename the widget only: the U3 half that W5 caught, pg_patch_page writes it and reports success.
    setAt(request, joinPointer(pointerOf(request, name), "name"), `${name}Renamed`);
    const refs = namedReferences(request).filter((r) => r.name === name);
    expect(refs.length).toBe(count);
    const problems = problemsOf(page, fresh, request);
    expect(new Set(problems.map((p) => p.check))).toEqual(new Set(["widget-references"]));
    expect(problems.length).toBe(count);
    expect(problems[0]!.detail).toContain("which is not on the page");
  });

  it("passes when the rename carries every reference (U3's proven shape)", (ctx) => {
    const target = aReferencedWidget();
    if (!target) return notHere(ctx, "no portable mirrored page has a widget another widget refers to by name");
    const { page, fresh, name } = target;
    const request = JSON.parse(JSON.stringify(fresh).split(JSON.stringify(name)).join(JSON.stringify(`${name}Renamed`))) as JsonValue;
    expect(namedReferences(request).filter((r) => r.name === name)).toEqual([]);
    expect(problemsOf(page, fresh, request)).toEqual([]);
  });

  it("a listenTarget that names nothing fires too", (ctx) => {
    let at: { page: string; fresh: JsonValue; pointer: string } | undefined;
    for (const page of portablePages()) {
      const fresh = fixture(page);
      const dv = sortedPage(fresh) ? walkWidgets(fresh).find((w) => w.json.$Type === "Pages$DataView") : undefined;
      if (dv) {
        at = { page, fresh, pointer: dv.pointer };
        break;
      }
    }
    if (!at) return notHere(ctx, "no portable mirrored page holds a data view");
    const request = copy(at.fresh);
    setAt(request, joinPointer(at.pointer, "listenTarget"), "noSuchWidget");
    const problems = problemsOf(at.page, at.fresh, request);
    expect(problems.map((p) => [p.check, p.widget])).toEqual([["widget-references", "noSuchWidget"]]);
    expect(problems[0]!.detail).toContain("listen-to data source");
  });
});

describe("(d) an unknown design property or option — W5, and W2's sort", () => {
  // The constructed cases run op-by-op, where an unsorted map elsewhere on the page is a note.
  const withOption = (() => {
    for (const page of portablePages()) {
      const fresh = fixture(page);
      const s = designSites(fresh).find((x) => Object.keys(x.values).some((k) => k.startsWith("option:")));
      if (s) return { page, name: s.widget, pointer: s.pointer, keys: Object.keys(s.values) };
    }
    return undefined;
  })();
  const NO_OPTION = "no portable mirrored page holds a design property with an `option:` key";

  it("fires on an unknown OPTION", (ctx) => {
    if (!withOption) return notHere(ctx, NO_OPTION);
    const { page, name, pointer, keys } = withOption;
    const fresh = fixture(page);
    const request = copy(fresh);
    const key = keys.find((k) => k.startsWith("option:"))!;
    setAt(request, joinPointer(pointer, key), "Nonsense");
    const problems = opByOp(page, fresh, request);
    expect(problems.map((p) => [p.check, p.widget])).toEqual([["design-properties", name]]);
    expect(problems[0]!.detail).toMatch(/has no option "Nonsense"/);
    expect(problems[0]!.detail).toContain("Unknown option");
  });

  it("fires on an unknown PROPERTY", (ctx) => {
    if (!withOption) return notHere(ctx, NO_OPTION);
    const { page, name, pointer } = withOption;
    const fresh = fixture(page);
    const request = copy(fresh);
    setAt(request, joinPointer(pointer, "option:Nonsense Property"), "Whatever");
    const problems = opByOp(page, fresh, request);
    expect(problems.map((p) => [p.check, p.widget])).toEqual([["design-properties", name]]);
    expect(problems[0]!.detail).toContain("is not defined in any design-properties.json");
  });

  /**
   * A page with unsorted design-property maps: this app's own when it has one (the disk reader returns
   * some unsorted), else a portable page with one map reversed — the shape Studio Pro re-sorts on write.
   */
  const unsortedPage = (() => {
    const natural = PAGES.find((p) => !sortedPage(fixture(p)));
    if (natural) return { page: natural, json: fixture(natural) };
    for (const page of portablePages()) {
      const json = fixture(page);
      if (unsortOne(json)) return { page, json };
    }
    return undefined;
  })();
  const NO_MAP = "no mirrored page holds a design-property map with two or more keys";

  it("W2 — an UNSORTED map is refused for a root replace, and the port's sort fixes it", (ctx) => {
    if (!unsortedPage) return notHere(ctx, NO_MAP);
    const { page: name, json: page } = unsortedPage;
    const unsorted = designSites(page).filter((s) => !designKeysSorted(s.values));
    expect(unsorted.length).toBeGreaterThan(0);

    const r = preflight({ page: name, fresh: page, request: page, designDefinitions: defs, widgetDefinitions: widgetDefs, sortedRequired: true });
    const dp = r.checks.find((c) => c.check === "design-properties")!;
    expect(dp.problems.filter((p) => p.detail.includes("not sorted")).length).toBe(unsorted.length);

    const { page: sorted, sorted: moved } = sortDesignProperties(page);
    expect(moved.map((m) => m.pointer).sort()).toEqual(unsorted.map((s) => s.pointer).sort());
    for (const m of moved) expect([...m.before].sort()).toEqual(m.after);
    const after = preflight({ page: name, fresh: page, request: sorted, designDefinitions: defs, widgetDefinitions: widgetDefs, sortedRequired: true });
    expect(after.checks.find((c) => c.check === "design-properties")!.problems.filter((p) => p.detail.includes("not sorted"))).toEqual([]);
    // Sorting changes nothing but key order.
    expect(JSON.parse(JSON.stringify(sorted))).toEqual(JSON.parse(JSON.stringify(page)));
  });

  it("W2 — a map on a layout-grid ROW or COLUMN, which is not a widget, is checked and sorted too", (ctx) => {
    let found: { page: string; json: JsonValue; pointer: string } | undefined;
    for (const page of PAGES) {
      const json = fixture(page);
      const pointer = unsortOne(json, (s) => s.$Type.startsWith("Pages$LayoutGrid"));
      if (pointer) {
        found = { page, json, pointer };
        break;
      }
    }
    if (!found) return notHere(ctx, "no mirrored page holds a design-property map with two or more keys on a layout-grid row or column");
    const r = preflight({ page: found.page, fresh: found.json, request: found.json, designDefinitions: defs, widgetDefinitions: widgetDefs, sortedRequired: true });
    const dp = r.checks.find((c) => c.check === "design-properties")!;
    expect(dp.problems.some((p) => p.detail.includes("not sorted") && p.pointer === found.pointer)).toBe(true);
    expect(sortDesignProperties(found.json).sorted.map((m) => m.pointer)).toContain(found.pointer);
  });

  it("op-by-op does not demand the WHOLE page be sorted: it is a note, not a refusal", (ctx) => {
    if (!unsortedPage) return notHere(ctx, NO_MAP);
    const { page: name, json: page } = unsortedPage;
    const r = preflight({ page: name, fresh: page, request: page, designDefinitions: defs, widgetDefinitions: widgetDefs, sortedRequired: false });
    const dp = r.checks.find((c) => c.check === "design-properties")!;
    expect(dp.problems.filter((p) => p.detail.includes("not sorted"))).toEqual([]);
    expect(dp.notes.some((n) => n.includes("not sorted"))).toBe(true);
  });

  it("sorting a page whose maps are all in order changes nothing", (ctx) => {
    const page = PAGES.find((p) => sortedPage(fixture(p)));
    if (!page) return notHere(ctx, "no mirrored page has its design-property maps in sorted order");
    const fresh = fixture(page);
    const { page: out, sorted } = sortDesignProperties(fresh);
    expect(sorted).toEqual([]);
    expect(JSON.stringify(out)).toBe(JSON.stringify(fresh));
  });
});

describe("(e) a non-default pluggable `type` — W3", () => {
  // Constructed: the first pluggable widget of a portable page is re-pointed at a marketplace widget
  // with a `type` property (Badge, ProgressBar) whose `.mpk` is in the checkout's widgets/.
  const missing = (id: string) => (widgetDefs[id] ? undefined : `${id} has no .mpk in this checkout's widgets/`);
  const NO_WIDGET = "no portable mirrored page holds a pluggable widget to re-point";

  it("refuses a ProgressBar whose type is `expression`, and says what that drops", (ctx) => {
    const why = missing(PROGRESS);
    if (why) return notHere(ctx, why);
    const c = repointed(PROGRESS, "expression");
    if (!c) return notHere(ctx, NO_WIDGET);
    const r = run(c.page, c.fresh, c.request);
    const e = r.checks.find((x) => x.check === "pluggable-type")!;
    expect(e.ok).toBe(false);
    expect(e.problems.map((p) => p.widget)).toEqual([c.widget]);
    expect(e.problems[0]!.detail).toContain('type = "expression", not the widget\'s default "static"');
    expect(e.problems[0]!.detail).toContain("DROPS the properties it hid");
    expect(e.problems[0]!.fix).toContain("by hand in Studio Pro");
  });

  it("refuses the page as READ even when the edit would not touch the widget (every MCP write)", (ctx) => {
    const why = missing(PROGRESS);
    if (why) return notHere(ctx, why);
    const c = repointed(PROGRESS, "expression");
    if (!c) return notHere(ctx, NO_WIDGET);
    // The page as READ holds the non-default type; the edit changes it back to the default.
    const asRead = c.request;
    const request = copy(asRead);
    setAt(request, joinPointer(joinPointer(pointerOf(request, c.widget), "object"), "type"), "static");
    const r = run(c.page, asRead, request);
    expect(r.checks.find((x) => x.check === "pluggable-type")!.problems.map((p) => p.detail.includes("as read"))).toEqual([true]);
  });

  it("fires on a Badge whose type was set away from its default", (ctx) => {
    const why = missing(BADGE);
    if (why) return notHere(ctx, why);
    const c = repointed(BADGE, "label");
    if (!c) return notHere(ctx, NO_WIDGET);
    const problems = problemsOf(c.page, c.fresh, c.request).filter((p) => p.check === "pluggable-type");
    expect(problems.map((p) => [p.check, p.widget])).toEqual([["pluggable-type", c.widget]]);
    expect(problems[0]!.detail).toContain('not the widget\'s default "badge"');
  });

  it("an unknown widgetId is refused too (its default cannot be known)", (ctx) => {
    const c = repointed(BADGE, "badge");
    if (!c) return notHere(ctx, NO_WIDGET);
    setAt(c.request, joinPointer(pointerOf(c.request, c.widget), "widgetId"), "com.example.NotInstalled");
    const problems = problemsOf(c.page, c.fresh, c.request).filter((p) => p.check === "pluggable-type");
    expect(problems.length).toBe(1);
    expect(problems[0]!.detail).toContain("no .mpk in the checkout's widgets/ gives a definition");
  });
});
