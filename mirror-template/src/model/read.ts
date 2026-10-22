/**
 * The disk model reader's public API (M5 D3 / P3 step 1) — `mprcontents` → `pg_read_page`-shaped
 * JSON, with no running Studio Pro.
 *
 * Everything here is READ-ONLY and Node-only: it reads the checkout's `.mpr` (a SQLite index of
 * the unit tree) and `mprcontents/**\/*.mxunit` (one BSON document each), both as of the model's
 * LAST SAVE — exactly the staleness `fixtures/SOURCE.md` already records for a pull.
 */
import { layoutInfo, lightLayout, lightPage, lightSnippet, pageExtras, type LightPage, type PageExtras } from "./light.ts";
import { readUnitIndex, type UnitIndex } from "./units.ts";

export type { LightPage, PageExtras } from "./light.ts";
export { readUnitIndex } from "./units.ts";

export const PAGE = "Forms$Page";
export const SNIPPET = "Forms$Snippet";
export const LAYOUT = "Forms$Layout";

function unit(index: UnitIndex, qualifiedName: string, type: string) {
  const u = index.find(qualifiedName, type);
  if (!u) throw new Error(`${index.checkout}: no ${type} named ${qualifiedName} in mprcontents (last save)`);
  return u;
}

/** Every page's qualified name, sorted; `module` filters to one module. */
export function listPages(checkout: string, module?: string): string[] {
  return readUnitIndex(checkout)
    .documentsOfType(PAGE)
    .map(([q]) => q)
    .filter((q) => module === undefined || q.startsWith(`${module}.`));
}

export function listSnippets(checkout: string, module?: string): string[] {
  return readUnitIndex(checkout)
    .documentsOfType(SNIPPET)
    .map(([q]) => q)
    .filter((q) => module === undefined || q.startsWith(`${module}.`));
}

export function listLayouts(checkout: string, module?: string): string[] {
  return readUnitIndex(checkout)
    .documentsOfType(LAYOUT)
    .map(([q]) => q)
    .filter((q) => module === undefined || q.startsWith(`${module}.`));
}

/** A page in the shape `pg_read_page` returns. */
export function readPage(checkout: string, qualifiedName: string): LightPage {
  const index = readUnitIndex(checkout);
  return lightPage(index.read(unit(index, qualifiedName, PAGE)));
}

/** What the page document carries and `pg_read_page` does not (pop-up settings, allowed roles…). */
export function readPageExtras(checkout: string, qualifiedName: string): PageExtras {
  const index = readUnitIndex(checkout);
  return pageExtras(index.read(unit(index, qualifiedName, PAGE)));
}

/** A snippet, in the page shape (P3 step 4). No MCP equivalent exists. */
export function readSnippet(checkout: string, qualifiedName: string): LightPage {
  const index = readUnitIndex(checkout);
  return lightSnippet(index.read(unit(index, qualifiedName, SNIPPET)));
}

/** A layout, in the page shape (P3 step 4). No MCP equivalent exists. */
export function readLayout(checkout: string, qualifiedName: string): LightPage {
  const index = readUnitIndex(checkout);
  return lightLayout(index.read(unit(index, qualifiedName, LAYOUT)));
}

/** A layout's kind and placeholder names — what a page's `Pages$Content` slots refer to. */
export function readLayoutInfo(checkout: string, qualifiedName: string): { layoutType: string; placeholders: string[] } {
  const index = readUnitIndex(checkout);
  return layoutInfo(index.read(unit(index, qualifiedName, LAYOUT)));
}
