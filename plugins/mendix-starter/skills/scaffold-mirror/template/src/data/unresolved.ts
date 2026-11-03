/**
 * The `⚠ unresolved` marker: how the mirror shows — to a person AND to a machine — that it could not
 * work something out (an unknown function, variable or token, a path the domain model does not have,
 * a data source with no sample binding, an expression the client itself would fail on).
 *
 * Every such event is RECORDED in an `UnresolvedRegistry` (one per <MirrorRuntime>), and shown in
 * two ways:
 *
 * 1. In place, where the widget allows it —
 *      caption / text parameter → the text `⚠ unresolved` in the caption;
 *      input value              → `⚠ unresolved` as the displayed value;
 *      dynamic class            → the class `mirror-unresolved` added to the widget's class list;
 *      visibility / editability → nothing in place: the widget renders (visible / editable), so the
 *                                 thing that could not be decided is not hidden away.
 *      action (M5 P1)           → nothing in place: a click that ran a stub flow, failed, or asked for
 *                                 something the mirror does not do (open a page) is listed in the banner.
 * 2. In the banner <MirrorRuntime> renders while the registry is non-empty: a fixed box listing every
 *    entry, `[data-mirror-unresolved="<count>"]`, one `[data-mirror-unresolved-entry]` per entry.
 *    While it is shown it also outlines every `.mirror-unresolved` element. It is mirror chrome, not
 *    app styling, and exists only on a page that is already failing.
 *
 * Machine detection: `findUnresolved(document)` (jsdom or a page context) returns every marker —
 * banner entries, marker classes, marker text and input values. From Playwright, the banner alone is
 * enough (`page.locator(UNRESOLVED_SELECTOR)`), because every in-place marker is also recorded.
 */

/** The in-place text marker. */
export const UNRESOLVED_TEXT = "⚠ unresolved";
/** The marker class a dynamic class becomes. */
export const UNRESOLVED_CLASS = "mirror-unresolved";
/** Attribute on the banner (value: the entry count). */
export const UNRESOLVED_ATTR = "data-mirror-unresolved";
/** Attribute on each banner entry (value: the widget id). */
export const UNRESOLVED_ENTRY_ATTR = "data-mirror-unresolved-entry";
/** Everything a selector can find: the banner and the marker classes. */
export const UNRESOLVED_SELECTOR = `[${UNRESOLVED_ATTR}], .${UNRESOLVED_CLASS}`;

export type UnresolvedKind = "dynamicClass" | "visible" | "editable" | "caption" | "attribute" | "dataSource" | "role" | "action";

export interface UnresolvedEntry {
  /** Compiled widget id, `p.{Page}.{name}` (or a description for page-level entries). */
  widgetId: string;
  widget: string;
  kind: UnresolvedKind;
  /** The expression source / attribute / data source, when there is one. */
  source?: string;
  /** Why. */
  reason: string;
  /** "unresolved": the mirror cannot know; "error": the client would fail too. */
  status: "unresolved" | "error";
}

export class UnresolvedRegistry {
  private readonly map = new Map<string, UnresolvedEntry>();
  private readonly listeners = new Set<() => void>();
  private snapshot: readonly UnresolvedEntry[] = [];
  private scheduled = false;

  /** Records one entry (deduplicated). Safe to call during render: listeners are told asynchronously. */
  record(entry: UnresolvedEntry): void {
    const key = `${entry.widgetId}|${entry.kind}|${entry.source ?? ""}|${entry.reason}`;
    if (this.map.has(key)) return;
    this.map.set(key, entry);
    this.snapshot = [...this.map.values()];
    if (!this.scheduled) {
      this.scheduled = true;
      queueMicrotask(() => {
        this.scheduled = false;
        for (const l of this.listeners) l();
      });
    }
  }

  /** Every entry so far (a stable array between changes). */
  entries = (): readonly UnresolvedEntry[] => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get size(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
    this.snapshot = [];
    for (const l of this.listeners) l();
  }
}

export interface UnresolvedFinding {
  /** How it was found. */
  how: "banner-entry" | "class" | "text" | "value";
  element: Element;
  /** The entry's description (banner) or the element's text. */
  text: string;
}

/** Every unresolved marker under `root` (see the header). */
export function findUnresolved(root: ParentNode): UnresolvedFinding[] {
  const out: UnresolvedFinding[] = [];
  const banners = Array.from(root.querySelectorAll(`[${UNRESOLVED_ATTR}]`));
  for (const b of banners) {
    const entries = Array.from(b.querySelectorAll(`[${UNRESOLVED_ENTRY_ATTR}]`));
    for (const e of entries) out.push({ how: "banner-entry", element: e, text: e.textContent ?? "" });
  }
  const inBanner = (n: Node) => banners.some((b) => b.contains(n));
  for (const el of Array.from(root.querySelectorAll(`.${UNRESOLVED_CLASS}`))) {
    if (!inBanner(el)) out.push({ how: "class", element: el, text: el.textContent ?? "" });
  }
  const doc = (root as Node).ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root as Node, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeValue?.includes(UNRESOLVED_TEXT) && n.parentElement && !inBanner(n)) {
      out.push({ how: "text", element: n.parentElement, text: n.nodeValue });
    }
  }
  for (const el of Array.from(root.querySelectorAll("input, textarea"))) {
    const v = (el as HTMLInputElement).value ?? el.getAttribute("value") ?? "";
    if (v.includes(UNRESOLVED_TEXT)) out.push({ how: "value", element: el, text: v });
  }
  return out;
}
