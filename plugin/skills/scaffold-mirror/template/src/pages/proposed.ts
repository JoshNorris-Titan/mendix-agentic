/**
 * PROPOSED pages — a Gate 3 page the model does not have yet.
 *
 * Plain data, like ./registry.ts, and deliberately NOT part of `MIRRORED_PAGES`: everything that
 * walks the model's pages (fixtures, seed, reconcile, stale, shot --all, the tests) assumes each one
 * has a fixture, and a proposed page has none. Only `findPage` and `loadPage` — how the app and a URL
 * open a page — also look here, so a flow's *Show page* and `/<Module>/<Page>` both reach it.
 *
 * A proposed page is hand-written TSX in ./proposed/, in the same library components as a seeded one.
 * `npm run port` does not apply: the page does not exist to patch. Gate 4 CREATES it over the Studio Pro
 * connection (studio-pro-authoring → pages chapter), in the folder named below.
 * Once a pull contains it, delete its entry here and in ./proposed/index.ts; it is then an ordinary
 * mirrored page and `npm run materialize` gives it a TSX again if it needs one.
 */
import type { MirroredPage } from "./registry.ts";

export interface ProposedPage extends MirroredPage {
  /** Why it exists, and the model folder Gate 3 creates it in. */
  why: string;
}

/**
 * Example entry (a Gate 3 popup the model does not have yet):
 *   { name: "Main.Thing_NewEdit", title: "Thing", layout: "Atlas_Core.PopupLayout", kind: "popup",
 *     documents: ["Atlas_Core.PopupLayout"], menu: false, why: "TICKET-1: … Gate 4 creates it in Main → Things." },
 */
export const PROPOSED_PAGES: readonly ProposedPage[] = [];
