/**
 * `reconcile` — FRESH model JSON vs the TSX, with the FIXTURE as the common ancestor. Node only.
 *
 *   ancestor (A)  fixtures/model/<Page>.json — what the TSX was seeded from
 *   fresh (F)     a newer pg_read_page pull the orchestrator provides as files (--fresh);
 *                 defaults to fixtures/model/, i.e. F = A
 *   TSX (E)       src/pages/… emitted against A's sidecar (./edit.ts), as `patch` does
 *
 * Every difference between E and F — a property at its narrowest path, a widget on one side only,
 * a moved widget (./tree.ts) — is classified with A:
 *
 *   stale        the model changed after the fixture and the TSX still follows the fixture (A = E ≠ F)
 *   ahead        the TSX has an edit the model does not have yet — a pending patch (A = F ≠ E)
 *   unexplained  anything else: both sides changed it differently (A ≠ E, A ≠ F), one side removed a
 *                widget the other side changed (its subtree differs from the fixture's), or there is no
 *                ancestor to decide with (a widget neither the fixture nor the other side has)
 *
 * A place where E = F has no difference, whatever A says (a patch that has landed but whose fixture
 * was not re-pulled is in sync).
 *
 * EXIT: 0 when every page is in sync (PASS) — or, with --allow-ahead, when the only outstanding
 * things are "ahead" differences and stub-shape pages (PENDING: pending patches are expected while
 * designing); 1 when a page is stale or unexplained; 2 when a page cannot be reconciled at all (a
 * missing file, a TSX that does not emit against its fixture for any reason but the stub shape).
 * With no arguments every page in src/pages/registry.ts is reconciled against fixtures/model/ —
 * the gate's step, which must pass or pend on the committed tree.
 */
import { deepEqual, firstDifference, type JsonValue } from "../ir.ts";
import type { DesignDefinitions } from "../../src/components/designProperties.ts";
import { NO_PROVEN_SHAPE, prepareEdit } from "./edit.ts";
import { compareModels, getAt, indexWidgets, PAGE, type WidgetInfo } from "./tree.ts";

export type Classification = "stale" | "ahead" | "unexplained";

export interface Difference {
  class: Classification;
  widget: string;
  /** What differs, in words. */
  what: string;
  /** Path inside the widget for a property difference. */
  path?: string;
  ancestor?: JsonValue;
  model?: JsonValue;
  tsx?: JsonValue;
}

export interface PageReconcile {
  page: string;
  status: "in-sync" | Classification | "error";
  differences: Difference[];
  counts: Record<Classification, number>;
  error?: string;
  /**
   * For `status: "error"` only. "stub-shape" is the one refusal that is EXPECTED work in flight:
   * every widget the TSX adds is the first of its type on the page, so there is no proven shape to
   * emit it from (./edit.ts → NO_PROVEN_SHAPE; DIVERGENCES H1). "other" is a real fault.
   */
  errorKind?: "stub-shape" | "other";
}

export interface ReconcileInput {
  page: string;
  ancestor: JsonValue;
  fresh: JsonValue;
  tsx: string;
  tsxFile: string;
  designDefinitions?: DesignDefinitions;
}

function classify(a: JsonValue | undefined, hasAncestor: boolean, e: JsonValue | undefined, f: JsonValue | undefined): Classification {
  if (!hasAncestor) return "unexplained";
  if (deepEqual(a, e)) return "stale";
  if (deepEqual(a, f)) return "ahead";
  return "unexplained";
}

function short(v: unknown, max = 90): string {
  const s = JSON.stringify(v);
  return s === undefined ? "(absent)" : s.length > max ? `${s.slice(0, max)}…` : s;
}

function commonOrder(list: string, index: Map<string, WidgetInfo>, names: ReadonlySet<string>): string[] {
  return [...index.values()].filter((w) => w.list === list && names.has(w.name)).sort((x, y) => x.index - y.index).map((w) => w.name);
}

export function reconcilePage(o: ReconcileInput): PageReconcile {
  const counts: Record<Classification, number> = { stale: 0, ahead: 0, unexplained: 0 };
  const base = { page: o.page, differences: [] as Difference[], counts };
  // `allowListReorder`: reconcile CLASSIFIES differences, it never emits ops, so `emit`'s refusal of
  // a reordered pluggable-widget list (a Data Grid 2 column) does not belong here — it is `patch`'s
  // guard, and pg_patch_page's limitation is `patch`'s problem. Since M5 P2 the port carries such a
  // reorder as a whole-page root replace, so a TSX that holds one is a legitimate pending edit and
  // a legitimate landed one; without this, reconcile exits 2 on it and says nothing about the page
  // (found while checking P2 step 9's own acceptance offline — on a page like Shop.Order_Overview).
  const edit = prepareEdit({ page: o.page, baseline: o.ancestor, tsx: o.tsx, tsxFile: o.tsxFile, allowListReorder: true, ...(o.designDefinitions ? { designDefinitions: o.designDefinitions } : {}) });
  if (edit.refusals.length || edit.edited === undefined) {
    // EVERY refusal must be the stub-shape one. One unrelated refusal in the list makes the whole
    // page an error again — a page is not excused because most of what is wrong with it is expected.
    const stubShape = edit.refusals.length > 0 && edit.refusals.every((r) => r.reason.includes(NO_PROVEN_SHAPE));
    return { ...base, status: "error", errorKind: stubShape ? "stub-shape" : "other", error: `the TSX does not emit against the fixture: ${edit.refusals.map((r) => `${r.widget}: ${r.reason}`).join("; ")}` };
  }
  const E = edit.edited;
  const F = o.fresh;
  const A = o.ancestor;
  let d: ReturnType<typeof compareModels>;
  let aIdx: Map<string, WidgetInfo>;
  try {
    d = compareModels(E, F);
    aIdx = indexWidgets(A);
  } catch (e) {
    return { ...base, status: "error", errorKind: "other", error: (e as Error).message };
  }
  const eIdx = d.aIndex;
  const fIdx = d.bIndex;
  const out = base.differences;
  const push = (x: Difference) => {
    out.push(x);
    counts[x.class]++;
  };

  for (const p of d.props) {
    if (p.kind === "type") {
      const anc = aIdx.get(p.widget);
      const a = anc ? anc.widgetId ?? anc.$Type : undefined;
      push({ class: classify(a, anc !== undefined, p.a, p.b), widget: p.widget, what: `widget type: TSX ${String(p.a)}, model ${String(p.b)}`, ...(a ? { ancestor: a } : {}), tsx: p.a ?? null, model: p.b ?? null });
      continue;
    }
    const anc = p.widget === PAGE ? { json: A } : aIdx.get(p.widget);
    const a = anc ? getAt(anc.json as JsonValue, p.path) : undefined;
    const cls = classify(a, anc !== undefined, p.a, p.b);
    push({ class: cls, widget: p.widget, path: p.path || "/", what: `${p.path || "(the widget)"}: TSX ${short(p.a)}, model ${short(p.b)}${anc ? `, fixture ${short(a)}` : ", not in the fixture"}`, ...(a !== undefined ? { ancestor: a } : {}), tsx: p.a ?? null, model: p.b ?? null });
  }
  // A widget on one side only: the ancestor says which side removed it (or added it) — but only if
  // the side that still has it left it as the ancestor had it. If that side CHANGED it, one side
  // removed what the other edited: that is a conflict, not a pending patch nor a stale fixture.
  const changedSince = (name: string, side: JsonValue): string | undefined => {
    const anc = aIdx.get(name);
    if (!anc) return undefined;
    const diff = firstDifference(side, anc.json);
    return diff ? `${diff.path || "(the widget)"}: ${short(diff.a)} vs the fixture's ${short(diff.b)}` : undefined;
  };
  for (const w of d.removed) {
    // in the TSX, not in the fresh model
    const inA = aIdx.has(w.name);
    const edited = inA ? changedSince(w.name, w.json) : undefined;
    if (!inA) push({ class: "ahead", widget: w.name, what: `added in the TSX (in ${w.list}); the model does not have it yet` });
    else if (edited) push({ class: "unexplained", widget: w.name, what: `removed from the model since the fixture, but the TSX changed it (${edited}) — in ${w.list}` });
    else push({ class: "stale", widget: w.name, what: `removed from the model since the fixture; the TSX still has it (in ${w.list})` });
  }
  for (const w of d.added) {
    // in the fresh model, not in the TSX
    const inA = aIdx.has(w.name);
    const edited = inA ? changedSince(w.name, w.json) : undefined;
    if (!inA) push({ class: "stale", widget: w.name, what: `added to the model since the fixture (in ${w.list}); the TSX does not have it` });
    else if (edited) push({ class: "unexplained", widget: w.name, what: `removed in the TSX, but the model changed it since the fixture (${edited}) — in ${w.list}` });
    else push({ class: "ahead", widget: w.name, what: `removed in the TSX; the model still has it (in ${w.list})` });
  }
  for (const m of d.moved) {
    const anc = aIdx.get(m.name);
    let cls: Classification = "unexplained";
    if (anc && m.a.list !== m.b.list) cls = anc.list === m.a.list ? "stale" : anc.list === m.b.list ? "ahead" : "unexplained";
    else if (anc) {
      const names = new Set([...eIdx.values()].filter((w) => w.list === m.a.list && fIdx.get(w.name)?.list === m.a.list && aIdx.get(w.name)?.list === m.a.list).map((w) => w.name));
      const [e, f, a] = [commonOrder(m.a.list, eIdx, names), commonOrder(m.a.list, fIdx, names), commonOrder(m.a.list, aIdx, names)];
      cls = a.join("|") === e.join("|") ? "stale" : a.join("|") === f.join("|") ? "ahead" : "unexplained";
    }
    push({ class: cls, widget: m.name, what: `position: TSX ${m.a.list}#${m.a.index}, model ${m.b.list}#${m.b.index}${anc ? `, fixture ${anc.list}#${anc.index}` : ""} (${m.why})` });
  }
  const status: PageReconcile["status"] = counts.unexplained ? "unexplained" : counts.stale ? "stale" : counts.ahead ? "ahead" : "in-sync";
  return { ...base, status };
}

/**
 * PASS / PENDING / FAIL for a set of page results, and the exit code that goes with it.
 *
 * PENDING exits 0 (2026-09-18, docs/mirror-simplification.md Tier 2). `ahead` is a TSX edit the
 * model does not have yet and `stub-shape` is a page whose new widgets are the first of their type
 * — both are what a Gate 2 change looks like from the inside, and a gate that is red for the whole
 * duration of the work it guards is a gate nobody reads. They pend only with `allowAhead`; `stale`,
 * `unexplained` and every other error are FAIL whatever the flag says, and `npm run port`'s
 * pre-flight refuses a stub page at use time, which is where that guard belongs.
 */
export interface ReconcileVerdict {
  verdict: "PASS" | "PENDING" | "FAIL";
  code: 0 | 1 | 2;
  counts: { "in-sync": number; ahead: number; stale: number; unexplained: number; stub: number; error: number };
}

export function reconcileVerdict(results: readonly PageReconcile[], allowAhead: boolean): ReconcileVerdict {
  const counts = {
    "in-sync": results.filter((r) => r.status === "in-sync").length,
    ahead: results.filter((r) => r.status === "ahead").length,
    stale: results.filter((r) => r.status === "stale").length,
    unexplained: results.filter((r) => r.status === "unexplained").length,
    stub: results.filter((r) => r.status === "error" && r.errorKind === "stub-shape").length,
    error: results.filter((r) => r.status === "error" && r.errorKind !== "stub-shape").length,
  };
  const pendingStub = allowAhead ? counts.stub : 0;
  const pendingAhead = allowAhead ? counts.ahead : 0;
  if (counts.error > 0 || counts.stub > pendingStub) return { verdict: "FAIL", code: 2, counts };
  if (counts.stale > 0 || counts.unexplained > 0 || counts.ahead > pendingAhead) return { verdict: "FAIL", code: 1, counts };
  return { verdict: pendingAhead + pendingStub > 0 ? "PENDING" : "PASS", code: 0, counts };
}

/** The exit code for a set of page results (see the header). */
export function reconcileExit(results: readonly PageReconcile[], allowAhead: boolean): 0 | 1 | 2 {
  return reconcileVerdict(results, allowAhead).code;
}
