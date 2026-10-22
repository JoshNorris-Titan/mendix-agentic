/**
 * Page-side stylesheet API (S1). The one way a mirror page gets Titan Time's CSS; S3's layouts and
 * S5's app shell call it. Browser-only module; runs under `vite dev` (theme/vite-plugin.ts).
 *
 *     import { installMirrorStylesheets } from "../../theme/client.ts";
 *     await installMirrorStylesheets();          // before the first screenshot / measurement
 *
 * What it does:
 *   1. Adds two `<link rel="stylesheet">` to `<head>`, in the Mendix client's order —
 *        /@mirror/dist/widgets.css   (pluggable widgets' CSS; the client inserts it first)
 *        /@mirror/theme.css          (the compiled theme)
 *      — placed before the first other `.css` link, exactly as `includePluggableWidgetsCSS` does.
 *      Links already in the HTML with those hrefs are adopted instead of duplicated, so a static
 *      page may also just write the two tags itself (same order).
 *   2. Resolves once both have loaded (rejects if either fails), and sets
 *      `<html data-mirror-stylesheets="ready">`. A hot swap that replaces a sheet while it is
 *      still loading counts as that sheet loading (the swap's new link has loaded by then).
 *   3. Hot-swaps them when the SCSS changes: the dev server recompiles and sends
 *      `mirror:stylesheet`; the new sheet is loaded beside the old one and the old one removed
 *      once it has loaded — no page reload, no flash of unstyled content. After each swap,
 *      `<html data-mirror-theme-version="N">` / `data-mirror-widgets-version` are updated and a
 *      `mirror:stylesheet-swapped` DOM event (detail: MirrorStylesheetEvent) fires on `document`.
 *   4. Sets `<html data-mirror-hmr="connected">` when the dev server has acknowledged this page
 *      (an edit made after that is guaranteed to reach it).
 *
 * A Sass error does not keep the old sheet: like Studio Pro (`--error-css`), the served sheet
 * becomes Sass's error stylesheet, and the error is logged to the console. The server's view is
 * at /@mirror/status.json.
 *
 * Fonts: Inter comes from a local copy (never fonts.googleapis.com); faces load lazily, so await
 * `document.fonts.ready` before a screenshot.
 */
import type { MirrorStylesheetEvent } from "./vite-plugin.ts";

export type { MirrorStylesheetEvent, MirrorThemeStatus } from "./vite-plugin.ts";

export type MirrorSheet = "widgets" | "theme";

/** The two sheets, in the order the Mendix client loads them. */
export const MIRROR_STYLESHEETS: ReadonlyArray<{ sheet: MirrorSheet; href: string }> = [
  { sheet: "widgets", href: "/@mirror/dist/widgets.css" },
  { sheet: "theme", href: "/@mirror/theme.css" },
];

export const MIRROR_STATUS_URL = "/@mirror/status.json";
/** Must equal the constants in theme/vite-plugin.ts (not imported: that module is Node-only). */
const STYLESHEET_EVENT = "mirror:stylesheet";
const HELLO_EVENT = "mirror:hello";
const HELLO_ACK_EVENT = "mirror:hello-ack";
export const SWAPPED_DOM_EVENT = "mirror:stylesheet-swapped";

const ATTR = "data-mirror-sheet";
const hrefOf = (sheet: MirrorSheet) => MIRROR_STYLESHEETS.find((s) => s.sheet === sheet)!.href;
const datasetKey = (sheet: MirrorSheet) => (sheet === "theme" ? "mirrorThemeVersion" : "mirrorWidgetsVersion");

/** Per document: the newest version requested per sheet, so a slow older swap never wins. */
const docs = new Map<Document, Record<MirrorSheet, number>>();

function waitForLoad(link: HTMLLinkElement): Promise<void> {
  if (link.sheet) return Promise.resolve();
  return new Promise((ok, fail) => {
    link.addEventListener("load", () => ok(), { once: true });
    link.addEventListener("error", () => fail(new Error(`stylesheet failed to load: ${link.href}`)), { once: true });
  });
}

/**
 * Resolves once `sheet` is loaded in `doc`: when `link` loads, or — if an HMR swap replaces `link`
 * while it is still loading (a recompile during the page's first load) — when that swap's new link
 * has loaded (the swap removes the old link only then, and fires SWAPPED_DOM_EVENT). A removed link
 * never fires `load`, so waiting on `link` alone would hang the initial load forever.
 */
function sheetLoaded(doc: Document, sheet: MirrorSheet, link: HTMLLinkElement): Promise<void> {
  return new Promise((ok, fail) => {
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      doc.removeEventListener(SWAPPED_DOM_EVENT, onSwap);
      if (err) fail(err);
      else ok();
    };
    const onSwap = (e: Event) => {
      if ((e as CustomEvent<MirrorStylesheetEvent>).detail.sheet === sheet) finish();
    };
    doc.addEventListener(SWAPPED_DOM_EVENT, onSwap);
    waitForLoad(link).then(
      () => finish(),
      (err: Error) => {
        // a link a swap has already replaced may error as it is dropped; the swap's event decides
        if (link.isConnected) finish(err);
      },
    );
  });
}

function findLink(doc: Document, sheet: MirrorSheet): HTMLLinkElement | null {
  const tagged = doc.head.querySelectorAll<HTMLLinkElement>(`link[${ATTR}="${sheet}"]`);
  if (tagged.length > 0) return tagged[tagged.length - 1] ?? null;
  for (const link of doc.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')) {
    if (new URL(link.href, doc.baseURI).pathname === hrefOf(sheet)) {
      link.setAttribute(ATTR, sheet);
      return link;
    }
  }
  return null;
}

async function readVersions(): Promise<Record<MirrorSheet, number>> {
  try {
    const res = await fetch(MIRROR_STATUS_URL, { cache: "no-store" });
    const s = (await res.json()) as { theme: { version: number }; widgets: { version: number } };
    return { theme: s.theme.version, widgets: s.widgets.version };
  } catch {
    return { theme: 0, widgets: 0 };
  }
}

/** Adds (or adopts) both stylesheets in order; resolves when both have loaded. */
export async function installMirrorStylesheets(doc: Document = document): Promise<void> {
  const root = doc.documentElement;
  root.dataset.mirrorStylesheets = "loading";
  const versions = await readVersions();
  const known: Record<MirrorSheet, number> = { theme: versions.theme, widgets: versions.widgets };
  docs.set(doc, known);

  const firstOtherCss = [...doc.head.querySelectorAll<HTMLLinkElement>("link[href*='.css']")].find(
    (l) => !MIRROR_STYLESHEETS.some((s) => new URL(l.href, doc.baseURI).pathname === s.href),
  );
  const loads: Promise<void>[] = [];
  let previous: HTMLLinkElement | null = null;
  for (const { sheet, href } of MIRROR_STYLESHEETS) {
    let link = findLink(doc, sheet);
    if (!link) {
      link = doc.createElement("link");
      link.rel = "stylesheet";
      link.setAttribute(ATTR, sheet);
      link.href = `${href}?v=${known[sheet]}`;
      if (previous) previous.after(link);
      else if (firstOtherCss) doc.head.insertBefore(link, firstOtherCss);
      else doc.head.appendChild(link);
    }
    root.dataset[datasetKey(sheet)] = String(known[sheet]);
    loads.push(sheetLoaded(doc, sheet, link));
    previous = link;
  }
  try {
    await Promise.all(loads);
  } catch (err) {
    root.dataset.mirrorStylesheets = "error";
    throw err;
  }
  root.dataset.mirrorStylesheets = "ready";
  import.meta.hot?.send(HELLO_EVENT, {});
}

/** Loads `version` of `sheet` beside the current link, then removes the old one(s). */
async function swap(doc: Document, event: MirrorStylesheetEvent): Promise<void> {
  const known = docs.get(doc);
  if (!known || event.version <= known[event.sheet]) return;
  known[event.sheet] = event.version;
  const current = findLink(doc, event.sheet);
  if (!current) return;
  const next = current.cloneNode() as HTMLLinkElement;
  next.href = `${hrefOf(event.sheet)}?v=${event.version}`;
  current.after(next);
  try {
    await waitForLoad(next);
  } catch (err) {
    next.remove();
    console.error(`[mirror] ${(err as Error).message}`);
    return;
  }
  if (known[event.sheet] !== event.version) {
    next.remove(); // a newer version arrived while this one loaded
    return;
  }
  for (const old of doc.head.querySelectorAll<HTMLLinkElement>(`link[${ATTR}="${event.sheet}"]`)) {
    if (old !== next) old.remove();
  }
  doc.documentElement.dataset[datasetKey(event.sheet)] = String(event.version);
  doc.dispatchEvent(new CustomEvent(SWAPPED_DOM_EVENT, { detail: event }));
}

/**
 * What the page does with a `mirror:stylesheet` event from the dev server: swap the sheet in every
 * document that installed the stylesheets. Resolves when every swap has finished. Exported for the
 * tests (theme HMR under jsdom has no socket); the HMR listener below is its only other caller.
 */
export async function applyStylesheetEvent(event: MirrorStylesheetEvent): Promise<void> {
  if (!event.ok) console.error(`[mirror] Sass error — the page shows Sass's error sheet, as Studio Pro does:\n${event.error ?? ""}`);
  await Promise.all([...docs.keys()].map((doc) => swap(doc, event)));
}

if (import.meta.hot) {
  import.meta.hot.on(STYLESHEET_EVENT, (event: MirrorStylesheetEvent) => {
    void applyStylesheetEvent(event);
  });
  import.meta.hot.on(HELLO_ACK_EVENT, (current: Record<MirrorSheet, number>) => {
    for (const doc of docs.keys()) {
      doc.documentElement.dataset.mirrorHmr = "connected";
      // Catch up on anything compiled between this page's first load and the handshake.
      for (const sheet of ["widgets", "theme"] as const) {
        if (current[sheet] > (docs.get(doc)?.[sheet] ?? 0)) {
          void swap(doc, { sheet, version: current[sheet], ok: true, error: null, durationMs: null, trigger: [] });
        }
      }
    }
  });
}
