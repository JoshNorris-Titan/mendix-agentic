/**
 * THE MATERIALIZED PAGES — the pages the mirror still keeps a `.tsx` for, and why each one.
 *
 * Every other mirrored page is INTERPRETED: `src/pages/render.tsx` builds it from
 * `fixtures/model/<Page>.json` at render time, through the same `translator/specs.ts` walk the
 * generator used to print a file from. There is nothing to keep in sync, so there is nothing to
 * check — which is the point of the change (2026-09-19).
 *
 * An entry says ONE thing, and a human writes it: `why` this page has a file at all — a hand-built
 * page, an S9 pilot whose tests read the file itself, a mirror-only prop, a pending Gate 2 edit, a
 * stub page whose widgets the model does not have yet.
 *
 * IT USED TO SAY A SECOND THING, AND THAT FIELD IS GONE (2026-09-19). `interpreterMatches` was a
 * hand-maintained boolean — does rendering the MODEL give the same DOM as rendering this FILE —
 * that `npm run materialize` hard-coded to `true` in every entry it wrote. That is correct the
 * moment the file is written, because the file is `seed`'s own output, and WRONG the moment you
 * edit it, which is the entire reason for materializing a page. So the FIRST Lane A edit turned
 * `npm run check` red with "the interpreted page differs from the module" — a message that reads
 * as an interpreter bug, never named the flag, and the flag appeared in no documentation.
 *
 * `test/P7/interpreter.test.tsx` now DERIVES the expectation instead, from `seedCheckClass` — the
 * same classification `npm run seed:check`, `seed:all`'s clobber guard and `npm run sync` share.
 * A file that is still VERBATIM `seed(its own fixture)` must render exactly what the interpreter
 * renders; a file that is anything else (EDITED, VERBATIM+PROP) is a file that deliberately says
 * something the model does not, and the two are not required to agree. Nothing is left to flip by
 * hand, and an edit in flight can no longer turn the gate red.
 *
 * Plain data, no imports: the browser reads it (P7, the page document) and so does Node
 * (`translator/patch/pages.ts`, `scripts/seed-all.mjs`, `npm run sync`).
 *
 * IT IS CHECKED, NOT TRUSTED. `test/P7/materialized.test.ts` holds this list to three facts on
 * disk: the `.tsx` files that exist in `src/pages/`, `seedCheckPage`'s own verbatim / edited
 * classification of each, and `reconcile`'s `ahead` and stub-shape pages. Add a page here only
 * through `npm run materialize`, which writes the file; remove one only through
 * `npm run dematerialize`, which refuses while the file still carries an edit.
 */

export interface MaterializedPage {
  /** Qualified page name. */
  name: string;
  /** Why this page has a file, in one sentence. */
  why: string;
}

export const MATERIALIZED_PAGES: readonly MaterializedPage[] = [];


/** Page name → its entry, or undefined when the page is interpreted. */
export function materializedPage(name: string): MaterializedPage | undefined {
  return MATERIALIZED_PAGES.find((p) => p.name === name);
}

/** Is this page kept as a `src/pages/*.tsx` file? */
export function isMaterialized(name: string): boolean {
  return materializedPage(name) !== undefined;
}
