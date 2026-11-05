// @vitest-environment node
/**
 * P2 - a port never reorders, rewrites or re-sorts what it was not asked to change.
 *
 * The model keeps some design-property keys in an order that is not sorted. The compiled classes of a
 * widget follow that order, and Studio Pro re-sorts a map's keys on a whole-page write, so a port
 * that sent the whole page would reorder the classes of widgets nobody touched. These tests pin,
 * against one of this app's pages that holds such a map (its own, or one map reversed when it has
 * none — the shape the disk reader returns):
 *
 *   - an unchanged page is a NO-OP (no request, zero ops, no W2);
 *   - one class change is ONE op-by-op replace, no W2, and every design-property map on the page
 *     (touched widget or not) keeps its key order;
 *   - a structural add is op-by-op too, and does not reorder an untouched design-property map;
 *   - a design property added on a touched widget lands LAST: the existing keys keep their order;
 *   - a TSX that deliberately reorders ONE widget's design-property keys reorders that widget only;
 *   - a root replace that WOULD re-sort is refused by default (naming widgets and the flag);
 *   - the W2 detection is still there.
 *
 * Every edit is made on the page's model JSON and seeded to TSX, which is what a designer's TSX edit
 * amounts to. Nothing here calls the model: what is proven is the PLAN, not Studio Pro's behaviour.
 */
import { describe, expect, it } from "vitest";
import type { JsonValue } from "../../../translator/index.ts";
import { isPlainObject } from "../../../translator/ir.ts";
import { applyOps } from "../../../translator/patch/ops.ts";
import { getAt, joinPointer } from "../../../translator/patch/tree.ts";
import { planPort } from "../../../translator/port/port.ts";
import { designKeysSorted, designSites, walkWidgets } from "../../../translator/port/preflight.ts";
import { notHere } from "../support/not-here.ts";
import { cfg, copy, defs, fixture, portablePages, PROBE, setAt, tsxOf, widgetDefs } from "./helpers.ts";

const base = { designDefinitions: defs, widgetDefinitions: widgetDefs, checkout: cfg.checkout, instance: cfg.instance, uiRoot: cfg.uiRoot, runId: "test", now: new Date("2026-10-11T00:00:00.000Z") } as const;
const NL = String.fromCharCode(10);
const isW2 = (w: string): boolean => w.startsWith("W2 —");

/** A classed widget outside any pluggable widget, and a design map with two or more keys on such a widget. */
function partsOf(json: JsonValue) {
  const widgets = walkWidgets(json);
  const inCustom = (ptr: string) => widgets.some((w) => w.json.$Type === "CustomWidgets$CustomWidget" && ptr.startsWith(`${w.pointer}/`));
  const classed = widgets.find((w) => {
    const cls = isPlainObject(w.json.appearance) ? (w.json.appearance as Record<string, JsonValue>).class : undefined;
    return typeof cls === "string" && cls !== "" && w.json.$Type !== "CustomWidgets$CustomWidget" && !inCustom(w.pointer);
  });
  // (not inside a pluggable widget's slot: pg_patch_page drops designProperties there, so op-by-op refuses it)
  const map = designSites(json).find((s) => Object.keys(s.values).length >= 2 && !inCustom(s.pointer) && widgets.some((w) => w.name === s.widget && `${w.pointer}/appearance/designProperties` === s.pointer));
  return { classed, map };
}

/** The page: this app's own unsorted page when it has one, else a portable page with one map reversed. */
const PICK = (() => {
  const candidates = portablePages();
  for (const natural of [true, false]) {
    for (const page of candidates) {
      const json = fixture(page);
      const { classed, map } = partsOf(json);
      if (!classed || !map) continue;
      const unsorted = designSites(json).some((s) => !designKeysSorted(s.values));
      if (natural && !unsorted) continue;
      if (!natural && designKeysSorted(map.values)) setAt(json, map.pointer, Object.fromEntries(Object.entries(map.values).reverse()) as JsonValue);
      return { page, fresh: json };
    }
  }
  return undefined;
})();
const NO_PAGE = "no portable mirrored page has both a classed widget and a design-property map with two or more keys";

/** Every design-property map of a page, as `pointer -> key order` (compound values included). */
function orders(root: JsonValue): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of designSites(root)) {
    const walk = (v: Record<string, JsonValue>, p: string): void => {
      out[p] = Object.keys(v).join("|");
      for (const [k, x] of Object.entries(v)) if (typeof x === "object" && x !== null && !Array.isArray(x)) walk(x as Record<string, JsonValue>, `${p}/${k}`);
    };
    walk(s.values, s.pointer);
  }
  return out;
}

const sentPage = (fresh: JsonValue, plan: ReturnType<typeof planPort>): JsonValue => applyOps(fresh, plan.request!.patches, { allowRoot: true });

/** The page with a class appended to its classed widget (an edit that touches no design property). */
function classEdited(fresh: JsonValue): JsonValue {
  const edited = copy(fresh);
  const { classed } = partsOf(edited);
  const at = joinPointer(joinPointer(classed!.pointer, "appearance"), "class");
  setAt(edited, at, `${getAt(edited, at) as string} ${PROBE}`);
  return edited;
}

describe("the page really holds model-ordered (unsorted) design properties", () => {
  it("at least one map is out of sorted order", (ctx) => {
    if (!PICK) return notHere(ctx, NO_PAGE);
    expect(designSites(PICK.fresh).filter((s) => !designKeysSorted(s.values)).length).toBeGreaterThan(0);
  });
});

describe("(a) an identity port is a true no-op", () => {
  for (const label of ["emitted TSX", "no TSX"] as const) {
    it(`${label}: no request, zero ops, nothing sent`, (ctx) => {
      if (!PICK) return notHere(ctx, NO_PAGE);
      const { page, fresh } = PICK;
      const plan = planPort({ ...base, page, fresh, ...(label === "emitted TSX" ? { tsx: tsxOf(page, fresh) } : {}) });
      expect([plan.status, plan.mode, plan.identity, plan.request]).toEqual(["no-change", "no-op", true, null]);
      expect(plan.warnings.filter(isW2)).toEqual([]);
      expect(plan.ledger.changes).toEqual([]);
      expect(JSON.stringify(plan.sent)).toBe(JSON.stringify(fresh));
      expect(plan.why).toContain("zero ops");
    });
  }
});

describe("(b) a real edit keeps the model's design-property order", () => {
  it("one class change: a single replace op, no W2, no map reordered", (ctx) => {
    if (!PICK) return notHere(ctx, NO_PAGE);
    const { page, fresh } = PICK;
    const plan = planPort({ ...base, page, fresh, tsx: tsxOf(page, classEdited(fresh)) });
    expect([plan.status, plan.mode]).toEqual(["ready", "op-by-op"]);
    expect(plan.request!.patches).toHaveLength(1);
    expect(plan.request!.patches[0]!.op).toBe("replace");
    expect(plan.request!.patches[0]!.path).not.toBe("");
    expect(plan.request!.patches[0]!.path).not.toContain("designProperties");
    expect(plan.warnings.filter(isW2)).toEqual([]);
    expect(orders(sentPage(fresh, plan))).toEqual(orders(fresh));
    expect(JSON.stringify(sentPage(fresh, plan))).not.toBe(JSON.stringify(fresh)); // it did change the class
  });

  it("a structural add (a new sibling widget): op-by-op, no root replace, no map reordered", (ctx) => {
    if (!PICK) return notHere(ctx, NO_PAGE);
    const { page, fresh } = PICK;
    // A copy of a plain leaf widget, renamed, added next to it in its own list.
    const leaf = walkWidgets(fresh).find((w) => w.json.$Type !== "CustomWidgets$CustomWidget" && walkWidgets(w.json as JsonValue).length === 0 && /\/\d+$/.test(w.pointer) && Array.isArray(getAt(fresh, w.pointer.slice(0, w.pointer.lastIndexOf("/")))));
    if (!leaf) return notHere(ctx, `${page} has no plain widget in a widget list to add a sibling to`);
    const edited = copy(fresh);
    const list = getAt(edited, leaf.pointer.slice(0, leaf.pointer.lastIndexOf("/"))) as JsonValue[];
    // At the END of the list, so no existing widget's pointer moves.
    list.push({ ...(copy(leaf.json) as Record<string, JsonValue>), name: `${leaf.name}SuiteAdded` });
    const plan = planPort({ ...base, page, fresh, tsx: tsxOf(page, edited) });
    expect(plan.status, plan.summary.join(NL)).toBe("ready");
    expect(plan.mode).toBe("op-by-op");
    expect(plan.request!.patches.some((p) => p.op === "add")).toBe(true);
    expect(plan.request!.patches.every((p) => p.path !== "")).toBe(true);
    expect(plan.warnings.filter(isW2)).toEqual([]);
    const now = orders(sentPage(fresh, plan));
    for (const [pointer, order] of Object.entries(orders(fresh))) expect(now[pointer], pointer).toBe(order);
  });

  it("a design property ADDED on a touched widget lands last; the existing keys keep their order", (ctx) => {
    if (!PICK) return notHere(ctx, NO_PAGE);
    const { page, fresh } = PICK;
    const { map } = partsOf(fresh);
    const edited = copy(fresh);
    setAt(edited, map!.pointer, { ...map!.values, "option:Alignment": "Center" } as JsonValue);
    const plan = planPort({ ...base, page, fresh, tsx: tsxOf(page, edited) });
    // The theme may not define the key: then the port REFUSES (W5) for that reason only, and there is no order to
    // check in this app: NOT RUN, never a pass.
    if (plan.status === "refused") {
      expect(plan.preflight.problems.length).toBeGreaterThan(0);
      expect(plan.preflight.problems.every((p) => p.check === "design-properties")).toBe(true);
      return notHere(ctx, "this app's theme defines no Alignment design property, so an added key can't be ported");
    }
    const now = orders(sentPage(fresh, plan));
    for (const [pointer, order] of Object.entries(orders(fresh))) expect(now[pointer]!.startsWith(order), `${pointer}: ${order} vs ${now[pointer]}`).toBe(true);
  });

  it("a TSX that deliberately RE-ORDERS one widget's design-property keys reorders that widget only", (ctx) => {
    if (!PICK) return notHere(ctx, NO_PAGE);
    const { page, fresh } = PICK;
    const { map } = partsOf(fresh);
    const edited = copy(fresh);
    setAt(edited, map!.pointer, Object.fromEntries(Object.entries(map!.values).reverse()) as JsonValue);
    const plan = planPort({ ...base, page, fresh, tsx: tsxOf(page, edited) });
    expect([plan.status, plan.mode], [...plan.summary, ...plan.opByOpRefusals.map((r) => r.reason)].join(NL)).toEqual(["ready", "op-by-op"]);
    expect(plan.warnings.filter(isW2)).toEqual([]);
    const now = orders(sentPage(fresh, plan));
    const was = orders(fresh);
    const moved = Object.keys(was).filter((p) => now[p] !== was[p]);
    expect(moved.length).toBeGreaterThan(0);
    // every map that moved belongs to the widget the TSX edited
    const editedWidgets = moved.map((p) => designSites(sentPage(fresh, plan)).find((x) => p.startsWith(x.pointer))?.widget);
    expect([...new Set(editedWidgets)]).toEqual([map!.widget]);
  });
});

describe("(c) an unavoidable normalization is refused by default", () => {
  it("a root replace of the page: refused, naming the widgets and the flag, nothing sent", (ctx) => {
    if (!PICK) return notHere(ctx, NO_PAGE);
    const { page, fresh } = PICK;
    const plan = planPort({ ...base, page, fresh, tsx: tsxOf(page, classEdited(fresh)), mode: "root-replace" });
    expect([plan.status, plan.mode, plan.request]).toEqual(["refused", "root-replace", null]);
    const said = plan.summary.join(NL);
    expect(said).toContain("--allow-normalize");
    expect(plan.sorted.length).toBeGreaterThan(0); // the detection (the guard) is intact
    for (const s of plan.sorted) expect(said).toContain(s.widget);
    expect(plan.warnings.filter(isW2)).toEqual([]);
  });

  it("--allow-normalize proceeds, sends the maps sorted and reports one W2 per map", (ctx) => {
    if (!PICK) return notHere(ctx, NO_PAGE);
    const { page, fresh } = PICK;
    const plan = planPort({ ...base, page, fresh, tsx: tsxOf(page, classEdited(fresh)), mode: "root-replace", allowNormalize: true });
    expect([plan.status, plan.mode]).toEqual(["ready", "root-replace"]);
    expect(plan.warnings.filter(isW2)).toHaveLength(plan.sorted.length);
    for (const s of designSites(plan.sent)) expect(designKeysSorted(s.values)).toBe(true);
  });
});
