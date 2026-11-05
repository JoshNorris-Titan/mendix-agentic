// @vitest-environment node
/**
 * P2 steps 1 and 7 — the request the port would send. Nothing here calls the model.
 *
 * The plan's acceptance for this half:
 *   - **an unedited page is a no-op** — nothing is sent, on every mirrored page;
 *   - **a correct whole-page request for each of the three edits `npm run patch` refuses today**
 *     (§3a's table): a sibling reorder, a class write inside a pluggable widget's item template (a
 *     Gallery item or a Data Grid 2 column's content), and a Data Grid 2 column reorder. For each:
 *     op-by-op is asked FIRST (D2 keeps it the default) and its refusal is shown, then the root
 *     replace is checked to produce exactly the edited page.
 *
 * Each edit is built on one of this app's pages that holds what it needs (helpers.ts); an app with no
 * such page reports the case NOT RUN.
 */
import { describe, expect, it } from "vitest";
import type { JsonValue } from "../../../translator/index.ts";
import { applyOps, OpError, ROOT_REFUSAL } from "../../../translator/patch/ops.ts";
import { reconcilePage } from "../../../translator/patch/reconcile.ts";
import { getAt } from "../../../translator/patch/tree.ts";
import { planPort } from "../../../translator/port/port.ts";
import { pluggableTypeFindings, sortDesignProperties } from "../../../translator/port/preflight.ts";
import { notHere } from "../support/not-here.ts";
import { BADGE, cfg, defs, dg2ColumnReorder, fixture, PAGES, PROBE, repointed, siblingReorder, sortedPage, tsxOf, widgetDefs, widgetTemplateClass } from "./helpers.ts";

const sortedCopy = (v: JsonValue): JsonValue => sortDesignProperties(v).page;

const base = { designDefinitions: defs, widgetDefinitions: widgetDefs, checkout: cfg.checkout, instance: cfg.instance, uiRoot: cfg.uiRoot, runId: "test", now: new Date("2026-09-15T00:00:00.000Z") } as const;

/** What a root replace produces, simulated with the port-mode escape hatch lifted (step 1). */
const applyRoot = (fresh: JsonValue, patches: readonly Parameters<typeof applyOps>[1][number][]) => applyOps(fresh, patches, { allowRoot: true });

const NO_SIBLINGS = "no portable mirrored page with sorted design properties has a data view footer or a container with two named widgets";
const NO_TEMPLATE = "no portable mirrored page has a classed widget inside a Gallery item or a Data Grid 2 column's content";
const NO_DG2 = "no portable mirrored page has a Data Grid 2 with two different columns";

describe("step 1 — the root-replace refusal, lifted only in port mode", () => {
  const op = { op: "replace" as const, path: "", value: { hello: "world" } };

  it("is refused by default, with the reason", () => {
    expect(() => applyOps({ a: 1 }, [op])).toThrow(OpError);
    expect(() => applyOps({ a: 1 }, [op])).toThrow(/root operation/);
    expect(ROOT_REFUSAL).toContain("PAGE-EDIT-SAFETY.md §1");
  });

  it("is allowed with { allowRoot: true }, and replaces the whole document", () => {
    expect(applyRoot({ a: 1 }, [op])).toEqual({ hello: "world" });
  });

  it("refuses a root op that is not a replace", () => {
    expect(() => applyOps({ a: 1 }, [{ op: "remove", path: "" }], { allowRoot: true })).toThrow(/must be a replace/);
  });

  it("`patch` still never emits one", (ctx) => {
    const edit = widgetTemplateClass();
    if (!edit) return notHere(ctx, NO_TEMPLATE);
    const { page, fresh, tsx } = edit;
    const plan = planPort({ ...base, page, fresh, tsx, mode: "op-by-op" });
    expect(plan.request).not.toBeNull();
    for (const p of plan.request?.patches ?? []) expect(p.path).not.toBe("");
  });
});

describe("an unedited page is a NO-OP — zero ops, nothing sent, no re-sort", () => {
  if (PAGES.length === 0) it("every mirrored page", (ctx) => notHere(ctx, "this app has no mirrored page with a fixture in fixtures/model/"));
  for (const page of PAGES) {
    it(page + ": no request at all (a port never rewrites what it was not asked to change)", () => {
      const fresh = fixture(page);
      const plan = planPort({ ...base, page, fresh, tsx: tsxOf(page, fresh) });
      // The pre-flight passes unless the page holds a non-default pluggable `type` (W3), which refuses every write.
      expect(plan.preflight.ok).toBe(pluggableTypeFindings(fresh, widgetDefs).length === 0);
      expect([plan.status, plan.mode, plan.identity]).toEqual(["no-change", "no-op", true]);
      expect(plan.request).toBeNull();
      expect(JSON.stringify(plan.sent)).toBe(JSON.stringify(fresh));
      expect(plan.ledger.changes).toEqual([]);
      expect(plan.warnings.filter((w) => w.startsWith("W2 —"))).toEqual([]);
      expect(plan.why).toContain("nothing is sent (zero ops)");
      // an identity port (no TSX at all) is the same
      const none = planPort({ ...base, page, fresh });
      expect([none.status, none.mode, none.request]).toEqual(["no-change", "no-op", null]);
      // …even when root replace is demanded: there is nothing to replace
      const forced = planPort({ ...base, page, fresh, tsx: tsxOf(page, fresh), mode: "root-replace" });
      expect([forced.status, forced.mode, forced.request]).toEqual(["no-change", "no-op", null]);
      // the W2 detection still sees unsorted maps, but nothing will touch them
      if (!sortedPage(fresh)) {
        expect(plan.sorted.length).toBeGreaterThan(0);
        expect(plan.preflight.notes.join("\n")).not.toContain("not sorted");
      }
    });
  }
});

describe("§3a's three edits — the ones `npm run patch` refuses today", () => {
  it("1. a SIBLING REORDER (a data view's footer buttons, or a container's children)", (ctx) => {
    const edit = siblingReorder();
    if (!edit) return notHere(ctx, NO_SIBLINGS);
    const { page, fresh, tsx, expect: wanted, parent, list, names } = edit;

    // op-by-op refuses it: pg_patch_page has no move.
    const opOnly = planPort({ ...base, page, fresh, tsx, mode: "op-by-op" });
    expect(opOnly.status).toBe("refused");
    expect(opOnly.request).toBeNull();
    expect(opOnly.opByOpRefusals.map((r) => r.widget)).toEqual([names[0]]);
    expect(opOnly.opByOpRefusals[0]!.reason).toContain("pg_patch_page has no move");

    // The port falls back to a whole-page root replace and reproduces the edit exactly.
    const plan = planPort({ ...base, page, fresh, tsx });
    expect([plan.status, plan.mode, plan.identity]).toEqual(["ready", "root-replace", false]);
    expect(plan.preflight.ok).toBe(true);
    expect(plan.why).toContain("op-by-op refuses this edit");
    expect(plan.request!.patches).toHaveLength(1);
    expect(plan.request!.patches[0]!.path).toBe("");
    expect(JSON.stringify(applyRoot(fresh, plan.request!.patches))).toBe(JSON.stringify(wanted));
    const after = [names[1]!, names[0]!, ...names.slice(2)];
    expect(plan.ledger.changes.map((c) => `${c.widget}: ${c.what}`)).toEqual([`${names[0]}: moved reordered within ${parent}/${list} (${names.join(", ")} → ${after.join(", ")})`]);
  });

  it("2. a CLASS WRITE INSIDE A PLUGGABLE WIDGET'S ITEM TEMPLATE", (ctx) => {
    const edit = widgetTemplateClass();
    if (!edit) return notHere(ctx, NO_TEMPLATE);
    const { page, fresh, tsx, expect: wanted, pointer, widget, where } = edit;

    // op-by-op CAN express it, and D2 keeps it the default — but it warns that the write may
    // silently do nothing (§4.13), which is the whole reason P2 verifies after writing.
    const plan = planPort({ ...base, page, fresh, tsx });
    expect([plan.status, plan.mode]).toEqual(["ready", "op-by-op"]);
    expect(plan.patch!.ops.map((o) => [o.op, o.widget, o.property])).toEqual([["replace", widget, "/appearance/class"]]);
    expect(plan.patch!.ops[0]!.warnings!.join(" ")).toContain(where);
    expect(JSON.stringify(applyOps(fresh, plan.request!.patches))).toBe(JSON.stringify(wanted));

    // Forced onto the escape hatch it is one root replace that produces the same page — with any
    // unsorted designProperties (W2) sent sorted, and nothing else different.
    const root = planPort({ ...base, page, fresh, tsx, mode: "root-replace", allowNormalize: true });
    expect([root.status, root.mode]).toEqual(["ready", "root-replace"]);
    expect(root.preflight.ok).toBe(true);
    expect(JSON.stringify(applyRoot(fresh, root.request!.patches))).toBe(JSON.stringify(sortedCopy(wanted)));
    expect(getAt((root.request!.patches[0]! as { value: JsonValue }).value, pointer)).toContain(PROBE);
    if (sortedPage(fresh)) {
      // A sorted page needs no --allow-normalize: the root replace is ready as it is.
      const plain = planPort({ ...base, page, fresh, tsx, mode: "root-replace" });
      expect([plain.status, plain.mode]).toEqual(["ready", "root-replace"]);
      expect(JSON.stringify(applyRoot(fresh, plain.request!.patches))).toBe(JSON.stringify(wanted));
    }
  });

  it("3. a DATA GRID 2 COLUMN REORDER", (ctx) => {
    const edit = dg2ColumnReorder();
    if (!edit) return notHere(ctx, NO_DG2);
    const { page, fresh, tsx, expect: wanted, columns } = edit;

    // op-by-op refuses it in `emit` itself: an `objects` item is matched to its template by
    // POSITION, and pg_patch_page has no op shape for such an item at all.
    const opOnly = planPort({ ...base, page, fresh, tsx, mode: "op-by-op" });
    expect(opOnly.status).toBe("refused");
    expect(opOnly.opByOpRefusals[0]!.reason).toContain("emit refused the TSX");
    expect(opOnly.opByOpRefusals[0]!.reason).toContain("columns.0 now matches the seed-time columns.1");
    expect(opOnly.opByOpRefusals[0]!.reason).toContain("reordering the items of a pluggable widget's list property");

    const plain = planPort({ ...base, page, fresh, tsx });
    if (sortedPage(fresh)) {
      expect([plain.status, plain.mode]).toEqual(["ready", "root-replace"]);
      expect(JSON.stringify(applyRoot(fresh, plain.request!.patches))).toBe(JSON.stringify(wanted));
    } else {
      // Unsorted designProperties (W2): without --allow-normalize the root replace is REFUSED.
      expect([plain.status, plain.mode, plain.request]).toEqual(["refused", "root-replace", null]);
    }
    const plan = planPort({ ...base, page, fresh, tsx, allowNormalize: true });
    expect([plan.status, plan.mode]).toEqual(["ready", "root-replace"]);
    expect(plan.preflight.ok).toBe(true);
    const sent = applyRoot(fresh, plan.request!.patches);
    expect(JSON.stringify(sent)).toBe(JSON.stringify(sortedCopy(wanted)));
    // The columns really did swap, and nothing else moved.
    const before = getAt(sortedCopy(fresh), columns) as JsonValue[];
    const after = getAt(sent, columns) as JsonValue[];
    expect(after.length).toBe(before.length);
    expect(JSON.stringify(after[0])).toBe(JSON.stringify(before[1]));
    expect(JSON.stringify(after[1])).toBe(JSON.stringify(before[0]));
    expect(JSON.stringify(after.slice(2))).toBe(JSON.stringify(before.slice(2)));
  });
});

/**
 * P2 step 9's acceptance criterion, simulated offline: "confirmed by a fresh pull + `reconcile`
 * reporting in-sync". `reconcile` compares the TSX with a fresh read, using the committed fixture as
 * the common ancestor — so BEFORE the port the edit is `ahead`, and AFTER it both sides have moved
 * the same way and the page is in sync. Checking it here is what caught `reconcile` exiting 2 on the
 * Data Grid 2 reorder: it emitted without the port's `allowListReorder` and could not read the page.
 */
describe("after the port, a fresh pull + reconcile reports in-sync (step 9's acceptance, offline)", () => {
  for (const [label, make, none] of [
    ["a sibling reorder", siblingReorder, NO_SIBLINGS],
    ["a class write in a pluggable widget's item template", widgetTemplateClass, NO_TEMPLATE],
    ["a Data Grid 2 column reorder", dg2ColumnReorder, NO_DG2],
  ] as const) {
    it(`${label}: ahead before the port, in-sync after it`, (ctx) => {
      const edit = make();
      if (!edit) return notHere(ctx, none);
      const { page, fresh, tsx, expect: afterThePort } = edit;
      const common = { page, ancestor: fresh, tsx, tsxFile: "(edited)", designDefinitions: defs };

      const before = reconcilePage({ ...common, fresh });
      expect([before.status, before.error]).toEqual(["ahead", undefined]);
      expect(before.counts.stale + before.counts.unexplained).toBe(0);
      expect(before.counts.ahead).toBeGreaterThan(0);

      const after = reconcilePage({ ...common, fresh: afterThePort });
      expect([after.status, after.counts, after.error]).toEqual(["in-sync", { stale: 0, ahead: 0, unexplained: 0 }, undefined]);
    });
  }
});

describe("a page the pre-flight refuses produces no request at all", () => {
  it("never falls back silently", (ctx) => {
    if (!widgetDefs[BADGE]) return notHere(ctx, `${BADGE} has no .mpk in this checkout's widgets/`);
    // A pluggable widget whose type is moved off its default (W3): the whole page is refused.
    const c = repointed(BADGE, "label");
    if (!c) return notHere(ctx, "no portable mirrored page holds a pluggable widget to re-point");
    const plan = planPort({ ...base, page: c.page, fresh: c.request, tsx: tsxOf(c.page, c.request) });
    expect(plan.status).toBe("refused");
    expect(plan.request).toBeNull();
    expect(plan.preflight.problems.map((p) => p.check)).toContain("pluggable-type");
  });
});
