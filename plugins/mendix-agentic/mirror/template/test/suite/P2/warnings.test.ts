// @vitest-environment node
/**
 * P2 — what the plan WARNS about, and for which mode.
 *
 * Two things a plan got wrong, both of them about the gap between the page the port *built* and the
 * page it would actually *send*:
 *
 *   D2  the op-by-op patch computes real danger signals — an unproven `remove`, a write inside a
 *       Gallery / ListView / Data Grid 2 item template, a page that holds custom widgets — and they
 *       were computed and then dropped. The plan's own `why` sells op-by-op as the default BECAUSE
 *       "its per-op warnings and ledger granularity are real information", so the operator was
 *       being sold information that never reached them.
 *   D3  the W2 sort warnings were pushed before the mode was chosen. Op-by-op throws the sorted
 *       page away and sends ops against the read, so on an op-by-op plan every one of them was
 *       false — 78 of them on one real page.
 *
 * The pages are this app's (helpers.ts). D3's unsorted page is constructed: one design-property map
 * of the edited page is reversed, which is the shape the disk reader returns and Studio Pro re-sorts.
 *
 * Nothing here calls the model.
 */
import { describe, expect, it } from "vitest";
import type { JsonValue } from "../../../translator/index.ts";
import { getAt } from "../../../translator/patch/tree.ts";
import { planPort } from "../../../translator/port/port.ts";
import { designKeysSorted, designSites, preflight, sortDesignProperties } from "../../../translator/port/preflight.ts";
import { notHere } from "../support/not-here.ts";
import { cfg, copy, defs, fixture, mirroredClassWrite, portablePages, PROBE, setAt, siblingReorder, tsxOf, widgetDefs, widgetTemplateClass } from "./helpers.ts";

const base = { designDefinitions: defs, widgetDefinitions: widgetDefs, checkout: cfg.checkout, instance: cfg.instance, uiRoot: cfg.uiRoot, runId: "test", now: new Date("2026-09-15T00:00:00.000Z") } as const;

const isW2 = (w: string): boolean => w.startsWith("W2 —");

/**
 * Reverses the first `designProperties` map that has two or more keys, in place, unless it is already
 * out of order — the page is then one Studio Pro would re-sort on write, which is exactly what W2 is
 * about. Returns its pointer, or undefined when the page has no such map.
 */
function unsortOneDesignMap(root: JsonValue): string | undefined {
  const s = designSites(root).find((x) => Object.keys(x.values).length >= 2);
  if (!s) return undefined;
  if (designKeysSorted(s.values)) setAt(root, s.pointer, Object.fromEntries(Object.entries(s.values).reverse()) as JsonValue);
  return s.pointer;
}

/**
 * An op-by-op class write (inside an item template when this app has one) on a page whose
 * designProperties are NOT in sorted order — an op-by-op edit and a whole-page sort in the same plan,
 * which is the shape D3 is about. The class edit does not touch the unsorted map.
 */
function unsortedClassWrite(): { page: string; fresh: JsonValue; tsx: string; designPointer: string } | undefined {
  const hasMap = (json: JsonValue) => designSites(json).some((x) => Object.keys(x.values).length >= 2);
  const t = widgetTemplateClass(hasMap) ?? mirroredClassWrite(hasMap);
  if (!t) return undefined;
  const fresh = copy(t.fresh);
  const designPointer = unsortOneDesignMap(fresh);
  if (!designPointer) return undefined;
  const edited = copy(fresh);
  setAt(edited, t.pointer, `${t.before} ${PROBE}`);
  return { page: t.page, fresh, tsx: tsxOf(t.page, edited), designPointer };
}
const NO_UNSORTED = "no portable mirrored page with a classed widget to edit also has a design-property map with two or more keys";

describe("D2 — the op-by-op patch's warnings reach the plan", () => {
  const edit = widgetTemplateClass();
  const plan = edit && planPort({ ...base, page: edit.page, fresh: edit.fresh, tsx: edit.tsx });
  const NO_TEMPLATE = "no portable mirrored page has a classed widget inside a Gallery item or a Data Grid 2 column's content";

  it("the mode really is op-by-op, with per-op warnings to carry", (ctx) => {
    if (!plan) return notHere(ctx, NO_TEMPLATE);
    expect(plan.mode).toBe("op-by-op");
    expect(plan.why).toContain("its per-op warnings and ledger granularity are real information");
    expect(plan.patch!.ops.flatMap((o) => o.warnings ?? []).length).toBeGreaterThan(0);
  });

  it("EVERY per-op warning is in plan.warnings, attributed to its op path", (ctx) => {
    if (!plan) return notHere(ctx, NO_TEMPLATE);
    for (const op of plan.patch!.ops) {
      for (const w of op.warnings ?? []) {
        const line = plan.warnings.find((p) => p.includes(w));
        expect(line, `no plan warning carries: ${w}`).toBeDefined();
        expect(line).toContain(`op ${op.n} (${op.op} ${op.path})`);
      }
    }
  });

  it("the patch-level warnings are there too — the custom-widget reset, and the item template", (ctx) => {
    if (!plan) return notHere(ctx, NO_TEMPLATE);
    const said = plan.warnings.join("\n");
    expect(said).toContain("A patch has reset a custom widget's mode-specific settings ANYWHERE on its page");
    expect(said).toContain("writing inside a Gallery / ListView item template is UNPROVEN");
    // Nothing from `patch.warnings` is lost: each is present verbatim or re-attributed by path.
    for (const w of plan.patch!.warnings) {
      const core = /^op \d+ \([^)]*\): ([\s\S]+)$/.exec(w);
      expect(plan.warnings.some((p) => p.includes(core ? core[1]! : w))).toBe(true);
    }
  });

  it("nothing is said twice", (ctx) => {
    if (!plan) return notHere(ctx, NO_TEMPLATE);
    expect(new Set(plan.warnings).size).toBe(plan.warnings.length);
  });

  it("a plan that falls back to root replace does not carry the refused patch's warnings", (ctx) => {
    const s = siblingReorder();
    if (!s) return notHere(ctx, "no portable mirrored page has two named sibling widgets to reorder");
    const fallback = planPort({ ...base, page: s.page, fresh: s.fresh, tsx: s.tsx });
    expect(fallback.mode).toBe("root-replace");
    expect(fallback.warnings.filter((w) => w.startsWith("op "))).toEqual([]);
  });
});

describe("D3 — the W2 sort warnings belong to root replace only", () => {
  it("op-by-op: the page IS re-sortable, and not one W2 warning is emitted", (ctx) => {
    const u = unsortedClassWrite();
    if (!u) return notHere(ctx, NO_UNSORTED);
    const { page, fresh, tsx, designPointer } = u;
    const plan = planPort({ ...base, page, fresh, tsx });

    expect(plan.mode).toBe("op-by-op");
    expect(plan.sorted.length).toBeGreaterThan(0); // the sort found something out of order …
    expect(plan.warnings.filter(isW2)).toEqual([]); // … and said nothing about it, because …

    // … the sorted page is DISCARDED: what would be sent still holds the unsorted key order.
    const keys = (v: JsonValue) => Object.keys(v as Record<string, JsonValue>);
    expect(keys(getAt(plan.sent, designPointer)!)).toEqual(keys(getAt(fresh, designPointer)!));
    expect(keys(getAt(plan.sent, designPointer)!)).not.toEqual([...keys(getAt(fresh, designPointer)!)].sort());
  });

  it("root replace WITHOUT --allow-normalize is refused, naming the widgets and the flag; nothing is sent", (ctx) => {
    const u = unsortedClassWrite();
    if (!u) return notHere(ctx, NO_UNSORTED);
    const { page, fresh, tsx } = u;
    const plan = planPort({ ...base, page, fresh, tsx, mode: "root-replace" });
    expect([plan.status, plan.mode, plan.request]).toEqual(["refused", "root-replace", null]);
    expect(plan.warnings.filter(isW2)).toEqual([]); // no warn-and-continue: it is a refusal
    const said = plan.summary.join(String.fromCharCode(10));
    expect(said).toContain("would reorder the design properties of");
    expect(said).toContain("--allow-normalize");
    for (const s of plan.sorted) expect(said).toContain(s.widget);
    // what the refusal inspected is the page as the model has it, unsorted: nothing was sorted behind its back
    expect(JSON.stringify(plan.sent)).not.toBe(JSON.stringify(sortDesignProperties(plan.sent).page));
    expect(plan.preflight.problems.map((p) => p.check)).toContain("design-properties");
  });

  it("root replace with --allow-normalize: one W2 warning per re-sorted map, with the text unchanged", (ctx) => {
    const u = unsortedClassWrite();
    if (!u) return notHere(ctx, NO_UNSORTED);
    const { page, fresh, tsx, designPointer } = u;
    const plan = planPort({ ...base, page, fresh, tsx, mode: "root-replace", allowNormalize: true });

    expect(plan.mode).toBe("root-replace");
    const w2 = plan.warnings.filter(isW2);
    expect(w2).toHaveLength(plan.sorted.length);
    expect(w2.length).toBeGreaterThan(0);
    for (const w of w2) {
      expect(w).toContain("designProperties keys were re-sorted before sending");
      expect(w).toContain("Studio Pro sorts them on write anyway; sending them sorted makes the write its own fixed point.");
      expect(w).toContain("re-pull the fixture and re-seed the page afterwards.");
    }
    // Here the sort really is on the wire.
    const keys = (v: JsonValue) => Object.keys(v as Record<string, JsonValue>);
    expect(keys(getAt(plan.sent, designPointer)!)).toEqual([...keys(getAt(fresh, designPointer)!)].sort());
  });

  it("an identity port is a no-op: no W2, nothing sent (the detection still sees the unsorted maps)", (ctx) => {
    let found: { page: string; fresh: JsonValue; pointer: string } | undefined;
    for (const page of portablePages()) {
      const fresh = fixture(page);
      const pointer = unsortOneDesignMap(fresh);
      if (pointer) {
        found = { page, fresh, pointer };
        break;
      }
    }
    if (!found) return notHere(ctx, "no portable mirrored page has a design-property map with two or more keys");
    const plan = planPort({ ...base, page: found.page, fresh: found.fresh });
    expect([plan.mode, plan.status, plan.request]).toEqual(["no-op", "no-change", null]);
    expect(plan.warnings.filter(isW2)).toEqual([]);
    expect(plan.sorted.some((s) => s.pointer === found.pointer)).toBe(true);
  });

  it("the pre-flight is untouched: a note for op-by-op, a REFUSAL for an unsorted root replace", (ctx) => {
    const u = unsortedClassWrite();
    if (!u) return notHere(ctx, NO_UNSORTED);
    const { page, fresh, tsx } = u;

    // op-by-op sends parts of a page, so an unsorted map elsewhere is a note, never a refusal.
    const plan = planPort({ ...base, page, fresh, tsx });
    expect(plan.preflight.ok).toBe(true);
    expect(plan.preflight.notes.join("\n")).toContain("designProperties keys are not sorted");

    // A caller handing an UNSORTED page straight to a root replace is still refused — the port
    // only avoids that by sorting first (which is what the W2 warnings report).
    const unsorted = preflight({ page, fresh, request: fresh, designDefinitions: defs, widgetDefinitions: widgetDefs, sortedRequired: true });
    expect(unsorted.ok).toBe(false);
    expect(unsorted.problems.map((p) => p.check)).toContain("design-properties");
    expect(unsorted.problems.some((p) => p.detail.includes("designProperties keys are not sorted"))).toBe(true);

    // And sorting it first is enough to make the same check pass.
    const sorted = preflight({ page, fresh, request: sortDesignProperties(fresh).page, designDefinitions: defs, widgetDefinitions: widgetDefs, sortedRequired: true });
    expect(sorted.ok).toBe(true);
  });
});
