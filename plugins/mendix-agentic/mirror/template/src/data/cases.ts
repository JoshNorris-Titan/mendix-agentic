/**
 * Page CASES — the ways one page is opened that change what it shows (S9). An edit page such as
 * `Shop.Order_NewEdit` is often opened two ways: an open-page action passes an EXISTING order (the
 * edit button on `Shop.Order_Overview`, a row click on `Shop.Customer_Detail`), and a create-object
 * action passes a NEW, empty one (a "New order" button) — deployment/web/pages/*.js, their
 * `openPage` / `createObject` configs. The page is the same; its page parameter is not.
 *
 * The sample dataset expresses a case as a binding choice, `byCase` (src/data/dataset.ts):
 *
 *   "parameters": { "Order": { "byCase": { "new": "order-draft" }, "default": "order-1001" } }
 *
 * and `?case=new` in the URL picks it (the page document, the shell, `shot --case`). No `?case=` is
 * the default case. A page's cases are the `byCase` keys in its `pages` entry; an unknown `?case=`
 * falls back to the default case and shows an unresolved marker.
 *
 * Browser- and Node-safe, no JSON imports: src/app/matrix.ts reads it too.
 */

/** The URL query parameter that selects a case. */
export const CASE_PARAM = "case";

/** The `case` query parameter's value, or undefined. Pass a search string ("?case=new") or omit for the current location. */
export function caseParam(search: string | undefined = globalThis.location?.search): string | undefined {
  if (!search) return undefined;
  const v = new URLSearchParams(search).get(CASE_PARAM);
  return v === null || v === "" ? undefined : v;
}

/** The part of a dataset `pages` entry that can hold cases. */
export interface CaseCarrier {
  readonly parameters?: Readonly<Record<string, unknown>>;
  readonly dataSources?: Readonly<Record<string, unknown>>;
}

/** Every case a page declares: the `byCase` keys anywhere in its parameter and data-source bindings, sorted. */
export function pageCases(page: CaseCarrier | undefined): string[] {
  const out = new Set<string>();
  const walk = (b: unknown): void => {
    if (b === null || typeof b !== "object" || Array.isArray(b)) return;
    const o = b as { byCase?: Record<string, unknown>; byRole?: Record<string, unknown>; byScope?: Record<string, unknown>; default?: unknown };
    if (o.byCase) for (const [k, v] of Object.entries(o.byCase)) {
      out.add(k);
      walk(v);
    }
    for (const v of Object.values(o.byRole ?? {})) walk(v);
    for (const v of Object.values(o.byScope ?? {})) walk(v);
    walk(o.default);
  };
  for (const b of Object.values(page?.parameters ?? {})) walk(b);
  for (const b of Object.values(page?.dataSources ?? {})) walk(b);
  return [...out].sort();
}
