/**
 * The mirror's URLs — browser- and Node-safe (the dev-server plugin, the chrome, `shot` and the
 * tests all read them from here). No imports: this file is loaded by the browser, by Vitest and by
 * plain Node.
 *
 *   /<Module>/<Page>                   THE APP: the page document, plus the mirror's own chrome
 *     ?role=<Role>                     the role it is viewed as (default: the page's default role)
 *     ?user=<username>                 SIGNED IN as that account — role and $currentUser both
 *     &case=<Case>                     which opener's arguments the page is shown with
 *   /                                  the app, on the page it would open on (src/app/landing.ts)
 *   /?page=<Module.Page>               the OLD app URL. Still honoured, and redirected in place to
 *                                      the path above, so a bookmark or a link written before
 *                                      2026-09-18 lands where it always did.
 *   /?render=<Module.Page>&role=<Role> THE PAGE ALONE — no chrome, nothing of the mirror in the
 *                                      document. What `shot` and `diff` capture, and what every
 *                                      baseline in baselines/ is of. UNCHANGED, deliberately: every
 *                                      baseline was taken through it, and a path form would be a
 *                                      second way to load the thing a screenshot must be of.
 *
 *   /img/<path>                        the checkout's deployment/web/img (src/app/vite-plugin.ts)
 *   /@mirror-app/provenance.json       the chrome's provenance data (src/app/provenance.ts)
 *   /@mirror/*, /resources/*           S1's stylesheet routes (theme/vite-plugin.ts)
 *
 * WHY A PATH FOR THE APP AND A QUERY FOR THE PAGE ALONE (Josh, 2026-09-18: "can we have the pages
 * located at url addresses"). `/Shop/Order_Overview` is what the app's own URLs look like, it is
 * bookmarkable and typeable, and it leaves the query string for the things that are genuinely
 * *about* a viewing rather than about which page it is — the role, the account, the case. The page
 * alone keeps its query because it is not a place you browse to: it is what `shot` loads, and
 * baselines/ is 200-odd PNGs of exactly that URL.
 *
 * ONE DOCUMENT, TWO DRESSES. There is no shell and no iframe (2026-09-17): `/Shop/Order_Overview` renders
 * the same page document that `?render=` does and hangs the mirror's controls beside it, in a
 * shadow root so neither can style the other. Which form named the page is therefore also the
 * signal for whether the chrome is there — a path (or `?page=`) with, `?render=` without.
 *
 * THE DEV SERVER MUST FALL BACK TO index.html for a page path, and Vite's SPA history fallback
 * does: `/Shop/Order_Overview` has no extension and accepts HTML. Every mirror route above is either
 * prefixed (`/@…`, `/img/`, `/resources/`) or a file, so no page path can collide with one —
 * a page path is always exactly two segments, both Mendix identifiers.
 */

/** Query parameter that names the page AND asks for the page ALONE — no mirror chrome. */
export const RENDER_PARAM = "render";

/**
 * The OLD query parameter that named the page in the app. Kept as an alias only: boot redirects it
 * to the path form in place (`history.replaceState`), and nothing writes it any more.
 */
export const PAGE_PARAM = "page";

/** Query parameter that names the account to be signed in as — see src/data/signin.ts. */
export const USER_PARAM = "user";

export const PROVENANCE_URL = "/@mirror-app/provenance.json";

/**
 * The sessionStorage key of the page document's committed layer (src/data/world.ts, M5 P1). The
 * chrome's reset control removes it, and the sign-in beside it (src/data/signin.ts), then reloads.
 */
export const SESSION_STORAGE_KEY = "mirror:session";

/**
 * The `type` of the message the page document posts after every change to its session (a
 * WorldStatus). It was how the iframe told the shell; with one document the chrome subscribes to
 * the world directly, and this is kept only for a page document embedded by something else.
 */
export const SESSION_MESSAGE = "mirror-session";

/** A Mendix identifier — what a module and a document name may be, and so what a path segment is. */
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * The app path for a qualified page name: "Shop.Order_Overview" → "/Shop/Order_Overview". A name with no module
 * gets one segment; nothing else about it is guessed at.
 */
export function pathForPage(name: string): string {
  const dot = name.indexOf(".");
  if (dot < 0) return `/${encodeURIComponent(name)}`;
  return `/${encodeURIComponent(name.slice(0, dot))}/${encodeURIComponent(name.slice(dot + 1))}`;
}

/**
 * The qualified page name a path names, or undefined when the path is not a page path. It says
 * nothing about whether that page is MIRRORED — `findPage` (src/pages/registry.ts) answers that,
 * and the caller reports the difference between "not a page URL" and "not a page we have".
 */
export function pageFromPath(pathname: string): string | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  const parts = decoded.split("/").filter((p) => p !== "");
  if (parts.length !== 2) return undefined;
  const [module, page] = parts as [string, string];
  if (!IDENTIFIER.test(module) || !IDENTIFIER.test(page)) return undefined;
  return `${module}.${page}`;
}

/** Which form of URL a document was opened with — and so whether the mirror's chrome is there. */
export type PageParam = typeof PAGE_PARAM | typeof RENDER_PARAM;

/**
 * The page the current URL names, in the dress this document is wearing: the path for the app, the
 * `?render=` parameter for the page alone. Undefined when it names none.
 */
export function pageFromUrl(param: PageParam, pathname: string, search: string): string | undefined {
  if (param === RENDER_PARAM) {
    const v = new URLSearchParams(search).get(RENDER_PARAM);
    return v === null || v === "" ? undefined : v;
  }
  return pageFromPath(pathname);
}

/**
 * The URL for a page in this document's dress, carrying `search`'s parameters (`role`, `user`,
 * `case`, …) unchanged. The old `?page=` is the one thing dropped — nothing writes it any more, and
 * carrying it would leave two answers in one URL.
 *
 * A NAVIGATION drops `?case=` as well, and does it itself (src/app/PageDocument.tsx, Chrome.tsx):
 * the case picked which opener's arguments the page being LEFT was shown with (src/data/cases.ts)
 * and says nothing about the page being gone to. Boot does not, because it is not navigating — it
 * is normalising the URL that was typed.
 */
export function urlForPage(name: string, param: PageParam, search: string): string {
  const q = new URLSearchParams(search);
  q.delete(PAGE_PARAM);
  if (param === RENDER_PARAM) {
    q.set(RENDER_PARAM, name);
    return `/?${q.toString()}`;
  }
  const rest = q.toString();
  return `${pathForPage(name)}${rest ? `?${rest}` : ""}`;
}
