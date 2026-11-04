/**
 * The disk model reader's public API (M5 D3 / P3 step 1) — `mprcontents` → `pg_read_page`-shaped
 * JSON, with no running Studio Pro.
 *
 * Everything here is READ-ONLY and Node-only: it reads the checkout's `.mpr` (a SQLite index of
 * the unit tree) and `mprcontents/**\/*.mxunit` (one BSON document each), both as of the model's
 * LAST SAVE — exactly the staleness `fixtures/SOURCE.md` already records for a pull.
 */
import { layoutInfo, lightLayout, lightPage, lightSnippet, pageExtras, type LightPage, type PageExtras } from "./light.ts";
import { readUnitIndex, type Unit, type UnitIndex } from "./units.ts";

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

/**
 * Starter: a document marked *Exclude from project* is not part of the app: Studio Pro does not
 * compile it (seen on 11.15.0: three excluded pages of a Marketplace module had no deployment/web/pages/*.js,
 * 2026-10-22), so `stale` could never check it. The listers below leave such documents out.
 */
function included(index: UnitIndex) {
  return ([, u]: [string, Unit]): boolean => (index.read(u) as { Excluded?: unknown }).Excluded !== true;
}

/** Every page's qualified name, sorted; `module` filters to one module. Excluded pages are left out. */
export function listPages(checkout: string, module?: string): string[] {
  const index = readUnitIndex(checkout);
  return index
    .documentsOfType(PAGE)
    .filter(included(index))
    .map(([q]) => q)
    .filter((q) => module === undefined || q.startsWith(`${module}.`));
}

export function listSnippets(checkout: string, module?: string): string[] {
  const index = readUnitIndex(checkout);
  return index
    .documentsOfType(SNIPPET)
    .filter(included(index))
    .map(([q]) => q)
    .filter((q) => module === undefined || q.startsWith(`${module}.`));
}

export function listLayouts(checkout: string, module?: string): string[] {
  const index = readUnitIndex(checkout);
  return index
    .documentsOfType(LAYOUT)
    .filter(included(index))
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

/**
 * The app's own modules: every `Projects$ModuleImpl` not installed from the Marketplace
 * (`FromAppStore` false), sorted. Added for the starter: which modules the mirror holds when the
 * workspace's `mendix-project.json` names none (`mirror.modules`).
 */
export function listAppModules(checkout: string): string[] {
  const index = readUnitIndex(checkout);
  const out: string[] = [];
  for (const u of index.byId.values()) {
    if (u.type !== "Projects$ModuleImpl") continue;
    const doc = index.read(u);
    if (doc.FromAppStore !== true) out.push(String(doc.Name ?? u.name));
  }
  return out.sort();
}

/** The project's user role names (`Security$ProjectSecurity` → UserRoles), in model order. */
export function listUserRoles(checkout: string): string[] {
  const index = readUnitIndex(checkout);
  for (const u of index.byId.values()) {
    if (u.type !== "Security$ProjectSecurity") continue;
    const roles = index.read(u).UserRoles;
    const out: string[] = [];
    for (const r of Array.isArray(roles) ? roles : []) {
      if (r && typeof r === "object" && !Array.isArray(r) && typeof (r as Record<string, unknown>).Name === "string") out.push((r as Record<string, unknown>).Name as string);
    }
    return out;
  }
  return [];
}

/** Module names on disk, every module (Marketplace ones too) — the app-identity check compares them with `list_modules`. */
export function listAllModules(checkout: string): string[] {
  const index = readUnitIndex(checkout);
  return [...index.byId.values()].filter((u) => u.type === "Projects$ModuleImpl").map((u) => u.name).sort();
}
