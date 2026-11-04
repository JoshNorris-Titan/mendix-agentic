/**
 * NAVIGATION — what the mirror does with a `showPage` / `closePage` client effect.
 *
 * Until now it did nothing with them. `src/flows/effects.ts` RECORDED both ("the mirror does not
 * navigate (yet)") and the page stayed where it was, so the app's own menu, and every button whose
 * action opens a page, were dead. They are recorded still — the behaviour banner's counts, the
 * effect log and every test that reads it are unchanged — and navigating is now an ADDITIONAL
 * consequence, driven from the same log by whoever installs a navigator.
 *
 * TWO PIECES, because they have different lifetimes:
 *
 *   the NAVIGATOR   how this document moves between pages. The page document installs one
 *                   (src/app/PageDocument.tsx); a test or a bare render installs none, and then a
 *                   `showPage` is recorded and nothing moves, exactly as before.
 *
 *   the ARGUMENTS   the objects the navigation carried. A `Shop.NAV_Orders` that creates an
 *                   `Shop.OrderSearch` helper shows `Shop.Order_Overview` WITH it; the target page's
 *                   parameter must be that object, not the one `fixtures/data/sample.json` binds
 *                   for a page opened cold. They are held here, for the one page they were sent
 *                   to, and <MirrorRuntime> reads them (its `parameters` prop still wins).
 *
 * The arguments are deliberately NOT in the URL. They are `$id`s in the document's world, and a
 * reload drops every uncommitted object — so a URL carrying them would resolve to nothing half the
 * time. A reloaded page falls back to its dataset binding, which is what a page opened cold shows.
 */
import type { Binding } from "./dataset.ts";

/** How a document moves between pages. */
export interface Navigator {
  /**
   * Show a mirrored page — `Show page` in a flow, a menu item, a button whose action opens one.
   *
   * `mode` is how the page takes its place in history: "push" (the default) adds an entry,
   * "replace" takes over the current one — what a `Close page` immediately followed by a
   * `Show page` does, so the closed page hands its entry to the page that replaced it
   * (src/app/PageDocument.tsx).
   */
  showPage(page: string, args?: Readonly<Record<string, string | null>>, mode?: "push" | "replace"): void;
  /** Go back — `Close page`. */
  closePage(): void;
}

let installed: Navigator | undefined;

/** Installs the navigator for this document. Returns the uninstall, for a test's teardown. */
export function installNavigator(nav: Navigator): () => void {
  installed = nav;
  return () => {
    if (installed === nav) installed = undefined;
  };
}

/** The navigator, or undefined where nothing navigates (a test, a bare render, `seed`). */
export function currentNavigator(): Navigator | undefined {
  return installed;
}

/**
 * The arguments each page was last opened with, BY PAGE (2026-09-28). It used to be one slot — "one
 * navigation's worth, never more" — so closing a popup went Back to a page whose arguments had been
 * overwritten by the popup's: an `Admin.Account_New` came back without the helper object it was opened
 * with, and a "+" popup's pick (a new customer created from `Shop.Order_NewEdit`) could never show on the form it
 * returned to. A page opened again with no arguments drops its entry, so a menu visit never
 * inherits an old popup's objects.
 */
const carried = new Map<string, Readonly<Record<string, Binding>>>();

/**
 * Records the arguments a navigation to `page` carried. `null` is kept — it is a real mapping (the
 * client passes an empty parameter) and must not read as "no argument given".
 */
export function carryArguments(page: string, args: Readonly<Record<string, string | null>> | undefined): void {
  if (args && Object.keys(args).length > 0) carried.set(page, args);
  else carried.delete(page);
}

/** The arguments `page` was last opened with, if the navigation that opened it carried any. */
export function carriedArguments(page: string): Readonly<Record<string, Binding>> | undefined {
  return carried.get(page);
}

/** Drops the carried arguments (a reset, a test's teardown). */
export function clearCarriedArguments(): void {
  carried.clear();
}

// ------------------------------------------------------------------------------ the signal
//
// Navigating is a `pushState`, and `pushState` fires no event — so anything outside the page that
// shows which page this is (the chrome's picker, its "open the page alone" link) would sit on the
// page the document booted with for ever. The navigator announces instead.

const watchers = new Set<() => void>();

/** Called by the navigator after the page on screen has changed. */
export function announceNavigation(): void {
  for (const w of [...watchers]) w();
}

/** For `useSyncExternalStore`. */
export function subscribeNavigation(listener: () => void): () => void {
  watchers.add(listener);
  return () => watchers.delete(listener);
}
