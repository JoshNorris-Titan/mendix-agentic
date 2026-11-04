/**
 * The page document — ONE mirrored page, alone, the way the Mendix client shows it:
 *
 *   /?render=<Module.Page>[&role=<Role>]   the page ALONE (what `shot` loads)
 *   /<Module>/<Page>[?role=|?user=|?case=]  the same document, with the mirror's chrome (./routes.ts)
 *
 *   <html data-mirror-document="page" data-mirror-stylesheets="ready" data-mirror-page="ready">
 *     <head> <base href="/"> + the two stylesheets (widgets.css, then the theme) </head>
 *     <body> <div id="root"> <div class="mx-page …">…</div> </div>          ← a content page
 *            <div id="root"></div> <div class="modal-dialog mx-window …"> <div class="mx-underlay">  ← a popup, standalone
 *
 * Nothing else is in this document — no shell, no banner, no switcher — so nothing the mirror adds
 * can reach the page's styling or its screenshot. There is no shell and no iframe: this IS the
 * document, and the mirror's own controls sit in a shadow root beside it (src/app/Chrome.tsx) which
 * `?render=` leaves out entirely. `?role=` is read by <MirrorRuntime> when the page renders; a history
 * change (popstate) re-renders with a new key — the page the URL names now, so a pushState to
 * another page and back navigates in place — and the runtime is rebuilt. In the app that page is
 * the PATH (`/Shop/Order_Overview`); alone it is still `?render=`, which every baseline was taken through.
 *
 * THE DOCUMENT WORLD (M5 P1, src/data/world.ts): at boot the document installs ONE world — the D6
 * session over fixtures/data/sample.json — mirrored to sessionStorage. Every page rendered in this
 * document reads and writes it, so navigating (popstate) keeps both layers, and a reload keeps the
 * committed one. A fresh browser context (every `shot`) has an empty sessionStorage, so its page
 * renders from the seed. After every change the document posts its WorldStatus to the shell (the
 * parent frame, SESSION_MESSAGE); `window.__mirrorWorld` is the world, for the browser tests.
 *
 * Readiness, for `shot` and the tests: `data-mirror-stylesheets` (S1: "loading" | "ready" |
 * "error") and `data-mirror-page` ("loading" | "ready" | "error", with the message in
 * `data-mirror-page-error`). "ready" means: both stylesheets loaded, every declared font face
 * loaded (a face that failed is listed in `data-mirror-font-errors`, which fails a shot), the page
 * rendered, two frames painted (the popup window places itself in an effect), and
 * `document.fonts.ready` resolved again after that.
 *
 * THE DEVICE PROFILE: `profile-<device>` goes on #root before the first render, as the client's
 * setupProfile does (./profile.ts), so the theme's hide-per-device rules apply.
 */
import { createRoot } from "react-dom/client";
import { resetTogglePasswordIds } from "../components/marketplace/ToggleShowPassword.tsx";
import { SAMPLE_DATA } from "../data/dataset.ts";
import { announceNavigation, carryArguments, currentNavigator, installNavigator } from "../data/navigation.ts";
import { createWorld, installDocumentWorld, type MirrorWorld, type WorldStorage } from "../data/world.ts";
import { loadPage, loadedPage } from "../pages/pages.ts";
import { findPage, MIRRORED_PAGES, type MirroredPage } from "../pages/registry.ts";
import { installMirrorStylesheets } from "../../theme/client.ts";
import { showMessageDialog } from "./messageDialog.ts";
import { applyProfile } from "./profile.ts";
import { downloadInBrowser } from "../data/files.ts";
import { PAGE_PARAM, pageFromUrl, RENDER_PARAM, SESSION_MESSAGE, urlForPage } from "./routes.ts";

declare global {
  interface Window {
    /** The page document's world (M5 P1) — for the browser tests. */
    __mirrorWorld?: MirrorWorld;
  }
}

/**
 * The browser tab's title for a page, as the app's start page (`theme/web/index.html`) rewrites it:
 * the page title alone, trimmed, every word capitalized — "Order overview" → "Order
 * Overview", with "VAT" and "0-day" left as they are.
 */
export function tabTitle(pageTitle: string): string {
  return pageTitle.trim().replace(/(^|\s)([a-z])/g, (_, space: string, letter: string) => space + letter.toUpperCase());
}

/** sessionStorage, or none where the browser refuses it (the world then lives for the document only). */
function sessionStore(): WorldStorage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** The document world: installed once, reported to the shell after every change. */
function installWorld(): MirrorWorld {
  const storage = sessionStore();
  const world = createWorld(SAMPLE_DATA, storage ? { storage } : {});
  installDocumentWorld(world);
  window.__mirrorWorld = world;
  const tell = () => {
    if (window.parent !== window) window.parent.postMessage({ type: SESSION_MESSAGE, status: world.status() }, location.origin);
  };
  world.subscribe(tell);
  world.effects.subscribe(tell);
  tell();
  return world;
}

/**
 * A page opened from another page starts with FRESH state holders (2026-10-22, measured on 11.15.0).
 * Tabs, chips and steps often change a page's non-persistent holder in place (a set-state override in
 * src/flows/overrides/), while in the app the action that opens the page creates a new holder each
 * time. The mirror binds the same sample holder every time, so before opening a page every object its
 * dataset entry binds to a parameter the navigation does NOT carry loses its uncommitted changes — a
 * step-by-step page opened for the next record starts at its first step again. Back (popstate) keeps
 * the state, as the browser's Back does in the app. Pure logic, so it is not behind a version switch.
 */
function freshHolders(world: MirrorWorld, page: string, args: Readonly<Record<string, string | null>> | undefined): void {
  const params = SAMPLE_DATA.pages[page]?.parameters ?? {};
  const ids = new Set<string>();
  const walk = (b: unknown): void => {
    if (typeof b === "string") ids.add(b);
    else if (Array.isArray(b)) b.forEach(walk);
    else if (b !== null && typeof b === "object") for (const v of Object.values(b as Record<string, unknown>)) walk(v);
  };
  for (const [name, binding] of Object.entries(params)) if (!args || !(name in args)) walk(binding);
  const uncommitted = new Set(world.objects.changes().uncommitted);
  const drop = [...ids].filter((id) => uncommitted.has(id));
  if (drop.length > 0) world.objects.rollback(drop);
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * Loads every font face the stylesheets declare, so text is measured and painted in its final face.
 * A face that fails to load is not swallowed: it is listed (JSON array) in
 * `<html data-mirror-font-errors>`, logged, and `shot` refuses to capture the page — a missing font
 * file would otherwise show the fallback face and pass. The page still renders, for the shell.
 */
async function loadDeclaredFonts(): Promise<void> {
  const faces: FontFace[] = [];
  document.fonts.forEach((f) => faces.push(f));
  const results = await Promise.allSettled(faces.map((f) => f.load()));
  const failed = results.flatMap((r, i) => {
    if (r.status === "fulfilled") return [];
    const f = faces[i]!;
    return [`${f.family} ${f.weight} ${f.style}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`];
  });
  if (failed.length > 0) {
    document.documentElement.dataset.mirrorFontErrors = JSON.stringify(failed);
    console.error(`[mirror] ${failed.length} font face(s) failed to load:\n  ${failed.join("\n  ")}`);
  }
  await document.fonts.ready;
}

/** How this document was opened — see src/app/routes.ts. */
export interface PageDocumentOptions {
  /**
   * Which query parameter names the page, and so whether the mirror's chrome is there:
   * `page` = the app at `/`, chrome on; `render` = the page alone, chrome off, what `shot` loads.
   */
  param: typeof PAGE_PARAM | typeof RENDER_PARAM;
}

export async function bootPageDocument(host: HTMLElement, name: string, options: PageDocumentOptions = { param: RENDER_PARAM }): Promise<void> {
  const { param } = options;
  const html = document.documentElement;
  html.dataset.mirrorDocument = "page";
  html.dataset.mirrorPage = "loading";
  try {
    const entry = findPage(name);
    if (!entry) {
      throw new Error(`"${name}" is not a mirrored page (${MIRRORED_PAGES.length} mirrored, e.g. ${MIRRORED_PAGES.slice(0, 4).map((p) => p.name).join(", ")})`);
    }
    // The LAZY registry (M5 P3): one page's module is loaded, not all 59.
    const Page = await loadPage(entry.name);
    document.title = tabTitle(entry.title);
    const world = installWorld();
    // Styles and fonts first, as in the real app (the theme is loaded before any page opens): the
    // popup window measures its styled size when it mounts, and places itself from that.
    await installMirrorStylesheets();
    await loadDeclaredFonts();
    // The client's setupProfile: `profile-<device>` on #root, before the first render (./profile.ts).
    applyProfile(host);
    const root = createRoot(host);
    const render = () => {
      // The *Toggle show password* widget numbers the button it injects from a module counter, and
      // this document renders many pages in place. Reset it per render so the id depends on the page
      // being shown and not on how many pages were visited before it — a `shot` of the login page
      // reached through the menu must match one loaded cold.
      resetTogglePasswordIds();
      // The page the URL names NOW — the path for the app, `?render=` for the page alone
      // (./routes.ts); navigation in place. An unknown one keeps the page shown.
      const now: MirroredPage = findPage(pageFromUrl(param, location.pathname, location.search) ?? "") ?? entry;
      // A page navigated to in place renders as soon as its module is there; until then the page
      // on screen stays, which is what the client does while it loads a page's chunk.
      const Now = loadedPage(now.name) ?? Page;
      document.title = tabTitle(now.title);
      // The key is the WHOLE URL, not its query: the app's pages differ by PATH now, and two pages
      // reached with the same `?role=` would otherwise share a key — React would keep the old
      // page's component state (a typed-in value, an open filter) across the navigation.
      root.render(<Now key={`${location.pathname}${location.search}`} />);
    };
    render();

    // NAVIGATION (src/data/navigation.ts). `show` is the whole move: push the page's URL and render
    // it in place, which is what `popstate` below already does for Back — the document, its world
    // and its session all survive, because nothing reloads.
    // How many pages THIS document pushed, STAMPED ON THE HISTORY ENTRY rather than counted in a
    // variable. `closePage` may only go back through those: a page the mirror opened has something
    // to return to, a page opened cold does not. Without the depth, Cancel on a popup rendered
    // standalone (`?render=Shop.Customer_NewEdit`, which is every `shot` and every popup test)
    // walked the document off its only history entry and onto about:blank.
    //
    // It is on the entry because a COUNTER cannot survive Forward: `popstate` fires for Back and
    // Forward alike, so a counter decremented there reads one too low after Back-then-Forward and
    // `closePage` then does nothing on a page the mirror really did open. The entry knows its own
    // depth whichever way it was reached. The document's first entry has no state, hence `?? 0`.
    const depth = (): number => (history.state as { mirrorDepth?: number } | null)?.mirrorDepth ?? 0;
    const show = (name: string, mode: "push" | "replace" = "push"): void => {
      const target = findPage(name);
      if (!target) {
        // Loud, never silent: a menu item or a button pointed at a page the mirror does not have
        // (say an `Admin.Account_Overview` that is in the menu and is not mirrored). The click must not
        // look like it worked.
        const message = `"${name}" is not a mirrored page — nothing to navigate to`;
        html.dataset.mirrorNavigationError = message;
        console.error(`[mirror] ${message}`);
        return;
      }
      delete html.dataset.mirrorNavigationError;
      // `?case=` picked which opener's arguments the page we are LEAVING was shown with
      // (src/data/cases.ts). It says nothing about the page we are going to.
      const q = new URLSearchParams(location.search);
      q.delete("case");
      const url = urlForPage(target.name, param, q.toString());
      // `replace` is the close-then-show case below: the page that was closed gives up its entry to
      // the page that replaced it, so the depth does not grow and Back still leaves by the door it
      // came in through.
      if (mode === "replace") history.replaceState({ mirrorDepth: depth() }, "", url);
      else history.pushState({ mirrorDepth: depth() + 1 }, "", url);
      if (loadedPage(target.name)) render();
      else void loadPage(target.name).then(render, () => render());
      announceNavigation();
    };
    installNavigator({
      showPage(page, args, mode) {
        // Opened from ANOTHER page: its state holders start fresh (see freshHolders).
        if (page !== pageFromUrl(param, location.pathname, location.search)) freshHolders(world, page, args);
        // The arguments first: <MirrorRuntime> reads them as it renders the page they were sent to.
        carryArguments(page, args);
        show(page, mode);
      },
      closePage() {
        // Nothing this document opened is still open: the effect stays recorded and the page stays
        // put, which is what a popup opened cold does — the client closes the WINDOW, and there is
        // no window here (DIVERGENCES C2). Closing a popup properly belongs with popup behaviour.
        if (depth() === 0) return;
        history.back();
      },
    });

    // The flows' own `showPage` / `closePage` (src/flows/effects.ts) drive it, so a menu item that
    // runs `Shop.NAV_OrderDashboard` lands on the page THAT FLOW opened, with the helper it created —
    // no second list of what each menu item leads to. Effects stay recorded; this only reads them.
    let seen = world.effects.entries().length;
    // The log notifies once PER EFFECT, while the flow is still running, so without this every
    // batch below would be one effect long and a close followed by a show would race as described.
    // A flow runs synchronously: one microtask later its whole batch is in the log (2026-10-26).
    let scheduled = false;
    world.effects.subscribe(() => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        applyFresh();
      });
    });
    const applyFresh = (): void => {
      const all = world.effects.entries();
      if (all.length < seen) seen = 0; // the log was cleared (a session reset)
      const fresh = all.slice(seen);
      seen = all.length;
      // A *Download file* saves whatever a flow wrote for that FileDocument (src/data/files.ts).
      for (const e of fresh) if (e.kind === "downloadFile") downloadInBrowser(e.object);
      const nav = currentNavigator();
      if (!nav) return;
      // THE BATCH IS APPLIED AS ITS NET MOVE, not one effect at a time. `history.back()` is
      // ASYNCHRONOUS (popstate arrives on a later task) while `pushState` is synchronous, so a flow
      // that closes a page and then shows one — a Back button's flow
      // typically does exactly that — would push the target and then let the queued traversal walk straight off it.
      // The user would land on the page they had just left, with the carried arguments dropped, and
      // the behaviour banner would show the flow as having run correctly.
      //
      // So: a show that follows a close REPLACES the closed page's entry (one move, no traversal),
      // and closes with no show after them go back once. Several closes before a show are still one
      // replace — the mirror has no popup WINDOWS to unstack (DIVERGENCES C2), so there is nothing
      // truthful to do with the extras. Two shows in one batch collapse to the last: the first was
      // never on screen for a frame, and the net move is the same page either way.
      let closes = 0;
      let target: { page: string; args: Parameters<typeof nav.showPage>[1] } | undefined;
      // A *Show message* is drawn whether or not anything navigates (./messageDialog.ts).
      for (const e of fresh) if (e.kind === "showMessage") showMessageDialog(e.type, e.text);
      for (const e of fresh) {
        if (e.kind === "showPage") target = { page: e.page, args: e.args };
        else if (e.kind === "closePage") {
          if (target) {
            // A show already happened in this batch; closing after it is a close of THAT page.
            nav.showPage(target.page, target.args, closes > 0 ? "replace" : "push");
            target = undefined;
            closes = 0;
          }
          closes++;
        }
      }
      if (target) nav.showPage(target.page, target.args, closes > 0 ? "replace" : "push");
      // One Back for any number of trailing closes, for the same reason: there are no popup windows
      // to unstack, so going back once per recorded close would walk the document off pages the user
      // never opened.
      else if (closes > 0) nav.closePage();
    };

    window.addEventListener("popstate", () => {
      // Nothing to count: the entry we landed on carries its own depth (see `depth` above).
      const now = findPage(pageFromUrl(param, location.pathname, location.search) ?? "");
      if (now && !loadedPage(now.name)) void loadPage(now.name).then(render, () => render());
      else render();
      announceNavigation();
    });
    await nextFrame();
    await nextFrame();
    await document.fonts.ready;
    await nextFrame();
    html.dataset.mirrorPage = "ready";
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    html.dataset.mirrorPage = "error";
    html.dataset.mirrorPageError = message;
    console.error(`[mirror] the page document failed: ${message}`);
    host.textContent = `mirror: ${message}`;
  }
}
