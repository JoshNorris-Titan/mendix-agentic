// @vitest-environment node
/**
 * P2's shared scaffolding for the suite's port tests: the checkout's definitions, this app's
 * committed page fixtures, and the three design edits §3a measured — each built by editing a page's
 * MODEL JSON and seeding TSX from it, which is what a designer's TSX edit amounts to.
 *
 * Nothing here names an app's page. Every page a test uses is picked from this app's mirrored pages
 * (src/pages/registry.ts with a fixture in fixtures/model/) BY PROPERTY — a data view with two
 * footer buttons, a widget inside a Gallery item or a Data Grid 2 column, a Data Grid 2 with two
 * columns — and every finder answers `undefined` when the app has none, so the test can say NOT RUN
 * (test/suite/support/not-here.ts) instead of passing.
 *
 * "Portable" below means the pre-flight passes on the page as read for an op-by-op write: the round
 * trip reproduces it, no duplicate names, no dangling references, no unknown design option and no
 * non-default pluggable `type`. Edits are only ever constructed on such pages, because an edit on a
 * page the pre-flight refuses anyway would test the refusal, not the edit.
 *
 * Nothing here calls the model or writes anywhere.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "../../../src/config.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { isPlainObject } from "../../../translator/ir.ts";
import { loadDesignDefinitions, seed, type JsonValue } from "../../../translator/index.ts";
import { loadWidgetDefinitions } from "../../../translator/port/mpk.ts";
import { designKeysSorted, designSites, preflight, walkWidgets } from "../../../translator/port/preflight.ts";
import { getAt, joinPointer, splitPointer } from "../../../translator/patch/tree.ts";

export const cfg = loadConfig();
export const defs = loadDesignDefinitions(cfg.checkout);
export const widgetDefs = loadWidgetDefinitions(cfg.checkout);

export const DATAGRID = "com.mendix.widget.web.datagrid.Datagrid";
export const GALLERY = "com.mendix.widget.web.gallery.Gallery";
export const BADGE = "com.mendix.widget.custom.badge.Badge";
export const PROGRESS = "com.mendix.widget.custom.progressbar.ProgressBar";

/** The class every constructed class write appends. */
export const PROBE = "suite-p2-probe";

const fixtureFile = (page: string): string => resolve(cfg.uiRoot, "fixtures", "model", `${page}.json`);
const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8")) as JsonValue;

/** This app's mirrored pages that have a committed fixture, sorted. Empty for an app with none. */
export const PAGES: readonly string[] = MIRRORED_PAGES.map((p) => p.name)
  .filter((n) => existsSync(fixtureFile(n)))
  .sort();

/** A committed fixture (a fresh copy every call, so a test may edit it). */
export const fixture = (page: string): JsonValue => readJson(fixtureFile(page));

/** The TSX a page's model JSON seeds to, with `src/pages/`'s import base — a designer's starting point. */
export function tsxOf(page: string, json: JsonValue): string {
  return seed(json, { page, importBase: "..", source: `fixtures/model/${page}.json`, designDefinitions: defs }).tsx;
}

/** A deep copy. */
export const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The value at a pointer's parent, as a mutable record or array. */
function parentAt(root: JsonValue, pointer: string): { parent: Record<string, JsonValue> | JsonValue[]; key: string } {
  const parts = splitPointer(pointer);
  const key = parts.pop()!;
  const parent = getAt(root, parts.reduce((p, k) => joinPointer(p, k), "")) as Record<string, JsonValue> | JsonValue[];
  return { parent, key };
}

/** Sets a value at a JSON pointer, in place. */
export function setAt(root: JsonValue, pointer: string, value: JsonValue): void {
  const { parent, key } = parentAt(root, pointer);
  if (Array.isArray(parent)) parent[Number(key)] = value;
  else parent[key] = value;
}

/** Swaps two items of the array at `pointer`, in place. */
export function swap(root: JsonValue, pointer: string, i: number, j: number): void {
  const list = getAt(root, pointer) as JsonValue[];
  [list[i], list[j]] = [list[j]!, list[i]!];
}

/** A widget of a page, by name → its pointer. */
export function pointerOf(root: JsonValue, name: string): string {
  let found: string | undefined;
  const visit = (v: JsonValue, ptr: string): void => {
    if (Array.isArray(v)) return v.forEach((x, i) => visit(x, joinPointer(ptr, i)));
    if (typeof v !== "object" || v === null) return;
    const o = v as Record<string, JsonValue>;
    if (o.name === name && typeof o.$Type === "string") found ??= ptr;
    for (const [k, x] of Object.entries(o)) visit(x, joinPointer(ptr, k));
  };
  visit(root, "");
  if (found === undefined) throw new Error(`no widget "${name}" on the page`);
  return found;
}

// ------------------------------------------------------------------------- page properties

const portableCache = new Map<string, boolean>();

/** The pre-flight passes on the page as read, for an op-by-op write (see the header). */
export function portable(page: string): boolean {
  let hit = portableCache.get(page);
  if (hit === undefined) {
    const fresh = fixture(page);
    hit = preflight({ page, fresh, request: fresh, designDefinitions: defs, widgetDefinitions: widgetDefs, sortedRequired: false }).ok;
    portableCache.set(page, hit);
  }
  return hit;
}

/** Every design-property map on the page is in sorted key order (no W2 normalization pending). */
export function sortedPage(json: JsonValue): boolean {
  return designSites(json).every((s) => designKeysSorted(s.values));
}

/** The portable pages, sorted pages first (a scenario on one of them needs no `--allow-normalize`). */
export function portablePages(): string[] {
  const ok = PAGES.filter(portable);
  return [...ok.filter((p) => sortedPage(fixture(p))), ...ok.filter((p) => !sortedPage(fixture(p)))];
}

/** Every widget of a page with its pointer, in document order. */
export const widgetsOf = (json: JsonValue) => walkWidgets(json);

/** The nearest pluggable widget a pointer sits in, with the pointer relative to it. */
function customAncestor(json: JsonValue, pointer: string): { name: string; widgetId: string; rel: string } | undefined {
  let best: { name: string; widgetId: string; rel: string } | undefined;
  for (const w of walkWidgets(json)) {
    if (w.json.$Type !== "CustomWidgets$CustomWidget" || !pointer.startsWith(`${w.pointer}/`)) continue;
    if (!best || w.pointer.length > pointer.length - best.rel.length) best = { name: w.name, widgetId: String(w.json.widgetId), rel: pointer.slice(w.pointer.length) };
  }
  return best;
}

// --------------------------------------------------------------------- §3a's three edits

export interface Edit {
  page: string;
  fresh: JsonValue;
  tsx: string;
  expect: JsonValue;
}

/**
 * §3a edit 1 — a SIBLING REORDER: a data view's two first footer buttons swapped. `npm run patch`
 * refuses this (pg_patch_page has no move). `parent`/`list` name where they sit; `names` is the
 * footer's order before the swap.
 */
export function siblingReorder(): (Edit & { parent: string; list: string; names: string[] }) | undefined {
  // A data view's footer buttons first (§3a's own case), else the children of a container.
  for (const [$Type, list] of [
    ["Pages$DataView", "footerWidgets"],
    ["Pages$DivContainer", "widgets"],
  ] as const) {
    for (const page of portablePages()) {
      const fresh = fixture(page);
      if (!sortedPage(fresh)) continue; // the reorder falls back to a root replace: keep it free of W2
      for (const w of walkWidgets(fresh)) {
        const items = w.json[list];
        if (w.json.$Type !== $Type || !Array.isArray(items) || items.length < 2) continue;
        const names = items.map((x) => (isPlainObject(x) && typeof (x as Record<string, JsonValue>).$Type === "string" ? String((x as Record<string, JsonValue>).name ?? "") : ""));
        if (names.some((n) => n === "") || names[0] === names[1]) continue;
        const edited = copy(fresh);
        swap(edited, joinPointer(w.pointer, list), 0, 1);
        return { page, fresh, tsx: tsxOf(page, edited), expect: edited, parent: w.name, list, names };
      }
    }
  }
  return undefined;
}

/**
 * §3a edit 2 — A CLASS WRITE INSIDE A PLUGGABLE WIDGET'S ITEM TEMPLATE: a widget in a Gallery item
 * or a Data Grid 2 column's content gets one more class. `npm run patch` emits the op but warns it
 * "may silently do nothing" (atlas-layout-to-css.md §4.13). `where` is the warning's own wording.
 * `accept` narrows the pages it may use (here and in `mirroredClassWrite`).
 */
export function widgetTemplateClass(accept: (fresh: JsonValue) => boolean = () => true): (Edit & { pointer: string; widget: string; before: string; where: string }) | undefined {
  for (const page of portablePages()) {
    const fresh = fixture(page);
    if (!accept(fresh)) continue;
    for (const w of walkWidgets(fresh)) {
      const cls = isPlainObject(w.json.appearance) ? (w.json.appearance as Record<string, JsonValue>).class : undefined;
      if (typeof cls !== "string" || cls === "") continue;
      const a = customAncestor(fresh, w.pointer);
      if (!a) continue;
      const where =
        a.widgetId === GALLERY && a.rel.startsWith("/object/content/")
          ? `Gallery ${a.name}'s item template`
          : a.widgetId === DATAGRID && /^\/object\/columns\/\d+\/content\//.test(a.rel)
            ? `Data Grid 2 ${a.name}'s column content`
            : undefined;
      if (!where) continue;
      const edited = copy(fresh);
      const pointer = joinPointer(joinPointer(w.pointer, "appearance"), "class");
      setAt(edited, pointer, `${cls} ${PROBE}`);
      return { page, fresh, tsx: tsxOf(page, edited), expect: edited, pointer, widget: w.name, before: cls, where };
    }
  }
  return undefined;
}

/**
 * §3a edit 3 — a DATA GRID 2 COLUMN REORDER: the first two columns swapped. `npm run patch` refuses
 * it at translator/emit.ts (an `objects` list's items are matched to their template by POSITION).
 */
export function dg2ColumnReorder(): (Edit & { columns: string }) | undefined {
  for (const page of portablePages()) {
    const fresh = fixture(page);
    for (const w of walkWidgets(fresh)) {
      if (w.json.$Type !== "CustomWidgets$CustomWidget" || w.json.widgetId !== DATAGRID) continue;
      const columns = joinPointer(joinPointer(w.pointer, "object"), "columns");
      const list = getAt(fresh, columns);
      if (!Array.isArray(list) || list.length < 2 || JSON.stringify(list[0]) === JSON.stringify(list[1])) continue;
      const edited = copy(fresh);
      swap(edited, columns, 0, 1);
      return { page, fresh, tsx: tsxOf(page, edited), expect: edited, columns };
    }
  }
  return undefined;
}

/**
 * A plain class write on a mirrored page: a widget that is not inside any pluggable widget gets one
 * more class. `npm run port` only accepts registry pages, which every page here is.
 */
export function mirroredClassWrite(accept: (fresh: JsonValue) => boolean = () => true): (Edit & { pointer: string; widget: string; before: string }) | undefined {
  for (const page of portablePages()) {
    const fresh = fixture(page);
    if (!sortedPage(fresh) || !accept(fresh)) continue;
    const edit = classWriteOn(page);
    if (edit) return edit;
  }
  return undefined;
}

/** The same class write on one given page, or undefined when it has no classed widget outside a pluggable widget. */
export function classWriteOn(page: string): (Edit & { pointer: string; widget: string; before: string }) | undefined {
  const fresh = fixture(page);
  for (const w of walkWidgets(fresh)) {
    const cls = isPlainObject(w.json.appearance) ? (w.json.appearance as Record<string, JsonValue>).class : undefined;
    if (typeof cls !== "string" || cls === "" || w.json.$Type === "CustomWidgets$CustomWidget" || customAncestor(fresh, w.pointer)) continue;
    const edited = copy(fresh);
    const pointer = joinPointer(joinPointer(w.pointer, "appearance"), "class");
    setAt(edited, pointer, `${cls} ${PROBE}`);
    return { page, fresh, tsx: tsxOf(page, edited), expect: edited, pointer, widget: w.name, before: cls };
  }
  return undefined;
}

/**
 * W3's constructed case: the first pluggable widget of a portable page, re-pointed at `widgetId`
 * with its `type` set. Returns the page as read (`fresh`) and the re-pointed copy.
 */
export function repointed(widgetId: string, type: string): { page: string; widget: string; fresh: JsonValue; request: JsonValue } | undefined {
  for (const page of portablePages()) {
    const fresh = fixture(page);
    const w = walkWidgets(fresh).find((x) => x.json.$Type === "CustomWidgets$CustomWidget" && isPlainObject(x.json.object));
    if (!w) continue;
    const request = copy(fresh);
    setAt(request, joinPointer(w.pointer, "widgetId"), widgetId);
    setAt(request, joinPointer(joinPointer(w.pointer, "object"), "type"), type);
    return { page, widget: w.name, fresh, request };
  }
  return undefined;
}
