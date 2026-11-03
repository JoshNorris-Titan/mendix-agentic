/**
 * Model-JSON trees for S7: JSON pointers, a by-name index of every widget on a page, and the
 * widget-level comparison `patch` turns into ops and `reconcile` classifies.
 *
 * Erasable-only TypeScript with explicit `.ts` imports and no `.tsx` in its import graph: `stale`
 * (and through it the dev-server plugin and the banner's provenance) imports this with plain Node.
 *
 * THE COMPARISON (`compareModels(a, b)`) works per WIDGET, identified by name (names are unique per
 * page, and every op carries one):
 *   - widgets only in `a` / only in `b`         → removed / added (the top-most of a subtree only);
 *   - a widget in another widget list, or in another order among the widgets both sides share
 *                                               → moved (pg_patch_page has no move);
 *   - a widget on both sides                    → its PROPERTY differences, at the narrowest path:
 *     objects and same-length arrays are descended into, so a class change is `/appearance/class`,
 *     never the widget. Three things stop the descent: a widget list (handled structurally, above),
 *     a key-set change (the object is the difference), and `designProperties`, which is compared
 *     as one value — pg_patch_page reads and writes it as a map (docs/handoffs/atlas-layout-to-css.md
 *     §4.6, §4.22), and its key order is data (it drives the compiled class order).
 * The page object itself is the pseudo-widget "$page".
 */
import { deepEqual, isPlainObject, type JsonValue } from "../ir.ts";
import { isWidget } from "../specs.ts";

// ------------------------------------------------------------------------------ JSON pointers

export function escapeToken(k: string): string {
  return k.replace(/~/g, "~0").replace(/\//g, "~1");
}

export function unescapeToken(t: string): string {
  return t.replace(/~1/g, "/").replace(/~0/g, "~");
}

export function joinPointer(ptr: string, key: string | number): string {
  return `${ptr}/${escapeToken(String(key))}`;
}

export function splitPointer(ptr: string): string[] {
  if (ptr === "") return [];
  if (!ptr.startsWith("/")) throw new Error(`not a JSON pointer: ${JSON.stringify(ptr)}`);
  return ptr.slice(1).split("/").map(unescapeToken);
}

/** The value at `ptr`, or undefined when the path does not exist. */
export function getAt(root: JsonValue, ptr: string): JsonValue | undefined {
  let v: JsonValue | undefined = root;
  for (const k of splitPointer(ptr)) {
    if (Array.isArray(v)) {
      if (!/^(0|[1-9]\d*)$/.test(k)) return undefined;
      v = v[Number(k)];
    } else if (isPlainObject(v)) {
      v = Object.prototype.hasOwnProperty.call(v, k) ? (v as Record<string, JsonValue>)[k] : undefined;
    } else return undefined;
    if (v === undefined) return undefined;
  }
  return v;
}

/** `ptr` relative to `base` (which must be a prefix of it). */
export function relativePointer(base: string, ptr: string): string {
  if (ptr !== base && !ptr.startsWith(`${base}/`)) throw new Error(`${ptr} is not inside ${base}`);
  return ptr.slice(base.length);
}

// ------------------------------------------------------------------------------ widget index

export const PAGE = "$page";

export interface WidgetInfo {
  name: string;
  $Type: string;
  widgetId?: string;
  /** Absolute pointer of the widget. */
  pointer: string;
  /** The nearest enclosing widget ("$page" at the top). */
  owner: string;
  /** Absolute pointer of the list (array) that holds the widget. */
  arrayPointer: string;
  /** `owner` + the list's pointer relative to the owner, e.g. "cntCards/widgets" — the list's identity across two versions of a page. */
  list: string;
  index: number;
  json: Record<string, JsonValue>;
  /** The nearest pluggable widget whose `object` holds this widget (a custom-widget slot), if any. */
  customSlot?: string;
  /** Enclosing widget names, outermost first. */
  ancestors: string[];
}

export function isCustomWidget(v: unknown): v is Record<string, JsonValue> {
  return isPlainObject(v) && v.$Type === "CustomWidgets$CustomWidget";
}

/** Every widget of a page (or of any model JSON), by name. Throws on a duplicate name. */
export function indexWidgets(root: JsonValue): Map<string, WidgetInfo> {
  const out = new Map<string, WidgetInfo>();
  interface Ctx {
    owner: string;
    ownerPointer: string;
    customSlot: string | undefined;
    ancestors: string[];
  }
  const visit = (v: JsonValue, ptr: string, ctx: Ctx, arrayPointer: string | undefined, index: number): void => {
    if (Array.isArray(v)) {
      v.forEach((x, i) => visit(x, joinPointer(ptr, i), ctx, ptr, i));
      return;
    }
    if (!isPlainObject(v)) return;
    let inner = ctx;
    if (ptr !== "" && isWidget(v)) {
      const name = v.name as string;
      if (out.has(name)) throw new Error(`two widgets are named "${name}" (${out.get(name)!.pointer} and ${ptr})`);
      const listPointer = arrayPointer ?? ptr.slice(0, ptr.lastIndexOf("/"));
      out.set(name, {
        name,
        $Type: String(v.$Type),
        ...(typeof v.widgetId === "string" ? { widgetId: v.widgetId } : {}),
        pointer: ptr,
        owner: ctx.owner,
        arrayPointer: listPointer,
        list: `${ctx.owner}${relativePointer(ctx.ownerPointer, listPointer)}`,
        index,
        json: v as Record<string, JsonValue>,
        ...(ctx.customSlot ? { customSlot: ctx.customSlot } : {}),
        ancestors: ctx.ancestors,
      });
      inner = { owner: name, ownerPointer: ptr, customSlot: ctx.customSlot, ancestors: [...ctx.ancestors, name] };
    }
    for (const [k, x] of Object.entries(v)) {
      const childCtx = isCustomWidget(v) && k === "object" && ptr !== "" ? { ...inner, customSlot: v.name as string } : inner;
      visit(x as JsonValue, joinPointer(ptr, k), childCtx, undefined, -1);
    }
  };
  visit(root, "", { owner: PAGE, ownerPointer: "", customSlot: undefined, ancestors: [] }, undefined, -1);
  return out;
}

export interface WidgetReference {
  /** Where the reference is (an absolute pointer). */
  pointer: string;
  /** `variable`: a Pages$PageVariable's `widget`; `listen`: a listen-to data source's `listenTarget`; `expression`: `$name` in a string. */
  kind: "variable" | "listen" | "expression";
}

/**
 * Every place in a page that names widget `name`: a page variable (`"widget": "<name>"` — a
 * parameter mapping, a caption parameter's `sourceVariable`), a listen-to data source
 * (`"listenTarget": "<name>"`), and `$<name>` in any string (an expression, an XPath). Renaming or
 * removing the widget leaves these dangling — pg_patch_page does not update them.
 */
export function widgetReferences(root: JsonValue, name: string): WidgetReference[] {
  const out: WidgetReference[] = [];
  const escaped = name.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
  const expr = new RegExp("\\$" + escaped + "(?![A-Za-z0-9_])");
  const visit = (v: JsonValue, ptr: string, key: string | undefined): void => {
    if (Array.isArray(v)) return v.forEach((x, i) => visit(x, joinPointer(ptr, i), undefined));
    if (isPlainObject(v)) {
      for (const [k, x] of Object.entries(v)) visit(x as JsonValue, joinPointer(ptr, k), k);
      return;
    }
    if (typeof v !== "string") return;
    if (key === "widget" && v === name) out.push({ pointer: ptr, kind: "variable" });
    else if (key === "listenTarget" && v === name) out.push({ pointer: ptr, kind: "listen" });
    else if (expr.test(v)) out.push({ pointer: ptr, kind: "expression" });
  };
  visit(root, "", undefined);
  return out;
}

/** True when an array holds widgets (on either side of a comparison, pass both). */
export function isWidgetList(...vs: Array<JsonValue | undefined>): boolean {
  return vs.some((v) => Array.isArray(v) && v.some((x) => isWidget(x)));
}

/** True when a value is, or contains, a widget. */
export function containsWidget(v: unknown): boolean {
  if (isWidget(v)) return true;
  if (Array.isArray(v)) return v.some(containsWidget);
  if (isPlainObject(v)) return Object.values(v).some(containsWidget);
  return false;
}

// ------------------------------------------------------------------------------ comparison

export interface PropDiff {
  /** Widget name, or "$page". */
  widget: string;
  /** The widget's pointer in `a` ("" for the page). */
  widgetPointer: string;
  /** The widget's pointer in `b`. */
  bWidgetPointer: string;
  /** Path inside the widget, e.g. "/appearance/class" ("" = the widget object itself). */
  path: string;
  /**
   * value   a value differs
   * keyset  an object's keys differ (or only their order): the object is the difference
   * type    the widget's $Type / widgetId differs
   */
  kind: "value" | "keyset" | "type";
  a: JsonValue | undefined;
  b: JsonValue | undefined;
}

export interface Moved {
  name: string;
  a: WidgetInfo;
  b: WidgetInfo;
  why: string;
}

export interface ModelDiff {
  props: PropDiff[];
  /** Widgets only in `a`, top-most of each removed subtree, in `a`'s document order. */
  removed: WidgetInfo[];
  /** Widgets only in `b`, top-most of each added subtree, in `b`'s document order. */
  added: WidgetInfo[];
  moved: Moved[];
  aIndex: Map<string, WidgetInfo>;
  bIndex: Map<string, WidgetInfo>;
}

/** The narrowest differences between two values (see the header). `path` is relative to the widget. */
export function compareValues(a: JsonValue | undefined, b: JsonValue | undefined, path: string, emit: (d: { path: string; kind: "value" | "keyset"; a: JsonValue | undefined; b: JsonValue | undefined }) => void): void {
  if (deepEqual(a, b)) return;
  if (isWidgetList(a, b)) return; // structural: handled by name
  if (path !== "" && isWidget(a) && isWidget(b)) return; // a nested widget object: handled by name
  if (path.endsWith("/designProperties")) {
    emit({ path, kind: "value", a, b });
    return;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    a.forEach((x, i) => compareValues(x, b[i], joinPointer(path, i), emit));
    return;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length === kb.length && ka.every((k, i) => kb[i] === k)) {
      for (const k of ka) compareValues((a as Record<string, JsonValue>)[k], (b as Record<string, JsonValue>)[k], joinPointer(path, k), emit);
      return;
    }
    emit({ path, kind: "keyset", a, b });
    return;
  }
  emit({ path, kind: "value", a, b });
}

/** Longest common subsequence of two name lists (the names that kept their relative order). */
function lcs(a: readonly string[], b: readonly string[]): Set<string> {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const keep = new Set<string>();
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      keep.add(a[i]!);
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) i++;
    else j++;
  }
  return keep;
}

/** Compares two versions of a page (see the header). */
export function compareModels(a: JsonValue, b: JsonValue): ModelDiff {
  const aIndex = indexWidgets(a);
  const bIndex = indexWidgets(b);
  const onlyA = [...aIndex.values()].filter((w) => !bIndex.has(w.name));
  const onlyB = [...bIndex.values()].filter((w) => !aIndex.has(w.name));
  const removedSet = new Set(onlyA.map((w) => w.name));
  const addedSet = new Set(onlyB.map((w) => w.name));
  const removed = onlyA.filter((w) => !w.ancestors.some((x) => removedSet.has(x)));
  const added = onlyB.filter((w) => !w.ancestors.some((x) => addedSet.has(x)));

  // Moves: another list, or another order among the widgets both lists share.
  const moved: Moved[] = [];
  const movedNames = new Set<string>();
  const lists = (index: Map<string, WidgetInfo>) => {
    const m = new Map<string, string[]>();
    for (const w of index.values()) (m.get(w.list) ?? m.set(w.list, []).get(w.list)!).push(w.name);
    for (const names of m.values()) names.sort((x, y) => index.get(x)!.index - index.get(y)!.index);
    return m;
  };
  for (const w of aIndex.values()) {
    const bw = bIndex.get(w.name);
    if (bw && bw.list !== w.list) {
      moved.push({ name: w.name, a: w, b: bw, why: `from ${w.list} to ${bw.list}` });
      movedNames.add(w.name);
    }
  }
  const aLists = lists(aIndex);
  const bLists = lists(bIndex);
  for (const [list, aNames] of aLists) {
    const bNames = bLists.get(list);
    if (!bNames) continue;
    const common = new Set(aNames.filter((n) => bNames.includes(n) && !movedNames.has(n)));
    const ao = aNames.filter((n) => common.has(n));
    const bo = bNames.filter((n) => common.has(n));
    if (ao.join("|") === bo.join("|")) continue;
    const keep = lcs(ao, bo);
    for (const n of ao) {
      if (keep.has(n)) continue;
      moved.push({ name: n, a: aIndex.get(n)!, b: bIndex.get(n)!, why: `reordered within ${list} (${ao.join(", ")} → ${bo.join(", ")})` });
      movedNames.add(n);
    }
  }

  // Property differences: the page object, then every widget on both sides (moved ones included —
  // reconcile classifies them; patch refuses moves before it looks at their properties).
  const props: PropDiff[] = [];
  const own = (widget: string, aw: JsonValue, bw: JsonValue, aPtr: string, bPtr: string) => {
    compareValues(aw, bw, "", (d) => props.push({ widget, widgetPointer: aPtr, bWidgetPointer: bPtr, ...d }));
  };
  own(PAGE, a, b, "", "");
  for (const w of aIndex.values()) {
    const bw = bIndex.get(w.name);
    if (!bw) continue;
    if (w.$Type !== bw.$Type || w.widgetId !== bw.widgetId) {
      props.push({ widget: w.name, widgetPointer: w.pointer, bWidgetPointer: bw.pointer, path: "", kind: "type", a: w.widgetId ?? w.$Type, b: bw.widgetId ?? bw.$Type });
      continue;
    }
    own(w.name, w.json, bw.json, w.pointer, bw.pointer);
  }
  return { props, removed, added, moved, aIndex, bIndex };
}

/** Document order of two pointers: -1 / 0 / 1 (array indices compared as numbers). */
export function comparePointers(p: string, q: string): number {
  const a = splitPointer(p);
  const b = splitPointer(q);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] === b[i]) continue;
    const na = /^\d+$/.test(a[i]!) ? Number(a[i]) : NaN;
    const nb = /^\d+$/.test(b[i]!) ? Number(b[i]) : NaN;
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na < nb ? -1 : 1;
    return a[i]! < b[i]! ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}
