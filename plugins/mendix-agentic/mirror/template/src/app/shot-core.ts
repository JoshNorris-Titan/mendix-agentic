/**
 * `shot` — screenshots and computed-style dumps of mirrored pages, taken on the mirror's OWN dev
 * server (Vite `createServer`, 127.0.0.1, a random port) with Chromium (Playwright). Never the
 * Mendix F5 app, never a deployed environment. NODE ONLY (run under `node --import tsx`).
 *
 * Before the session starts: the Mendix version check (src/config.ts → checkMendixVersions) — the
 * project, the install and the build must all be the pinned version, or nothing is shot — and the
 * W10 guard (src/expr/compiled-files.ts): a build whose pre-bundle output is gone fails as "build".
 *
 * One shot = one page × one role × one width (× one case, for a page opened more than one way — S9,
 * src/data/cases.ts):
 *   0. read the dev server's /@mirror/status.json and wait until the theme is SETTLED (nothing
 *      compiling or queued) — FAIL when it does not settle, or when the theme did not compile (Sass);
 *   1. load the page document `/?render=<page>&role=<role>[&case=<case>]` (src/app/PageDocument.tsx) in a fresh
 *      browser context with a viewport of width × height (src/app/matrix.ts → WIDTHS). Every request
 *      off 127.0.0.1 is BLOCKED (context.route), not only reported;
 *   2. wait for `data-mirror-stylesheets="ready"` and `data-mirror-page="ready"` — FAIL when the
 *      stylesheets end in "error" or never get there, or when the page reports an error;
 *   3. `document.fonts.ready`, finish every finite CSS animation / transition, two frames;
 *   4. FAIL when the page shows an unresolved marker (src/data/unresolved.ts: the banner, the
 *      marker class, the marker text or an input value) — UNLESS the page has no sample data
 *      (`hasSampleData`, which re-reads fixtures/data/sample.json PER SHOT, so a long-lived
 *      `shot --serve` cannot gate on a dataset that was replaced hours ago): since M5 P3 the
 *      mirror holds every page of the page modules, and a page the dataset does not name shows a marker for
 *      every microflow / nanoflow data source. That is loud and allowed until the page enters
 *      Gate 3 and gets sample data; the markers are COUNTED into the shot (`unresolved`) and
 *      written into the reference manifest, so a page cannot quietly gain new ones. Also FAIL when
 *      the page threw an uncaught error, tried to fetch anything off 127.0.0.1, got a response
 *      with status ≥ 400 or a failed request (a missing
 *      image, font or sheet), a declared font face failed to load, or the theme it shows is not the
 *      one status.json named (it recompiled during the shot);
 *   5. screenshot the page document — which IS the page area: it holds nothing but the page
 *      (full page, CSS pixels, animations finished or cancelled; no editable element focused) — the
 *      page's SETTLED composite at any renderer speed: the viewport in a plain copy, the rows below
 *      it in an enlarged copy with the page's main thread held (captureSettled; Chromium's one-shot
 *      full-page capture races the renderer — M5 P1);
 *   6. dump computed styles keyed by widget name (./collect-styles.browser.js, STYLE_PROPERTIES).
 * Each shot records the theme state it was taken with; the manifest carries it.
 *
 * Output: out/shots/<Module.Page>/<set>/ with `<Module.Page>@<width>@<role>[@<case>].png`, the matching
 * `.styles.json` and one `manifest.json` per set. `set` is "current" (default) or "baseline". A set
 * is replaced as a whole, so a stale file can never be compared. MIRROR_SHOTS_DIR moves out/shots.
 *
 * The dev server honours MIRROR_CHECKOUT, like everything else (src/config.ts).
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { PNG } from "pngjs";
import { createServer, type ViteDevServer } from "vite";
import { assertNotRealCheckout, checkMendixVersions, loadConfig, type MendixVersionCheck, type MirrorConfig } from "../config.ts";
import { USER_ROLES, type UserRole } from "../context.ts";
import type { GateTable } from "../data/gates.ts";
import { checkCompiledOutput, CompiledOutputMissing } from "../expr/compiled-files.ts";
import { UNRESOLVED_ATTR, UNRESOLVED_ENTRY_ATTR, UNRESOLVED_SELECTOR, UNRESOLVED_TEXT } from "../data/unresolved.ts";
import { MIRRORED_PAGES, pageDocumentPath, type MirroredPage } from "../pages/registry.ts";
import { casesFor, DEFAULT_WIDTH, defaultRoleFor, heightFor, roleGroups, WIDTHS, type RoleDefaults } from "./matrix.ts";
import { readGateTable, readHead, type GitHead } from "./provenance.ts";

/**
 * The computed properties recorded for every element: box model, position, typography, colour,
 * decoration, flex / grid placement, overflow, visibility, transform. Longhands only (a shorthand's
 * computed value is derived from them). Plus the element's box and, for a widget, "@class".
 */
export const STYLE_PROPERTIES: readonly string[] = [
  "display", "position", "top", "right", "bottom", "left", "z-index", "float", "clear", "box-sizing",
  "width", "height", "min-width", "min-height", "max-width", "max-height",
  "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
  "border-top-style", "border-right-style", "border-bottom-style", "border-left-style",
  "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
  "border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius",
  "outline-style", "outline-width", "outline-color", "outline-offset",
  "color", "background-color", "background-image", "background-position", "background-size", "background-repeat",
  "opacity", "visibility", "box-shadow", "filter", "transform",
  "font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing", "word-spacing",
  "text-align", "text-decoration-line", "text-decoration-color", "text-transform", "text-overflow", "text-indent",
  "white-space", "word-break", "overflow-wrap", "vertical-align", "list-style-type",
  "overflow-x", "overflow-y", "cursor", "pointer-events",
  "flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis", "order",
  "justify-content", "align-items", "align-self", "align-content", "row-gap", "column-gap",
  "grid-template-columns", "grid-template-rows", "grid-column-start", "grid-column-end", "grid-row-start", "grid-row-end",
];

/** Recorded for ::before / ::after with content (besides `content`). */
export const PSEUDO_PROPERTIES: readonly string[] = [
  "display", "position", "top", "right", "bottom", "left", "width", "height",
  "margin-top", "margin-right", "margin-bottom", "margin-left", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "color", "background-color", "background-image", "border-top-width", "border-top-style", "border-top-color",
  "font-family", "font-size", "font-weight", "line-height", "opacity", "transform",
];

export interface ElementStyle {
  tag: string;
  /** [x, y, width, height] in document CSS pixels; null for a pseudo-element. */
  box: [number, number, number, number] | null;
  style: Record<string, string>;
}

export interface StyleDump {
  schema: 1;
  page: string;
  role: string;
  /** The page case, when not the default one (S9). */
  case?: string;
  width: number;
  height: number;
  url: string;
  viewport: [number, number];
  document: [number, number];
  count: number;
  properties: readonly string[];
  elements: Record<string, ElementStyle>;
}

export type ShotFailureKind = "stylesheets" | "page" | "unresolved" | "page-error" | "off-host" | "asset" | "theme" | "version" | "build" | "usage";

/** The dev server's theme state (/@mirror/status.json → theme), as a shot saw it. */
export interface ThemeState {
  version: number;
  ok: boolean;
  compiledAt: string | null;
  error: string | null;
  /** Nothing compiling, debouncing or queued: the served sheet reflects every edit received. */
  settled: boolean;
}

export class ShotFailure extends Error {
  readonly kind: ShotFailureKind;
  constructor(kind: ShotFailureKind, message: string) {
    super(message);
    this.kind = kind;
    this.name = "ShotFailure";
  }
}

/** Test-only conditions for a shot. */
export interface ShootOptions {
  /**
   * CDP CPU throttling for the shot's page, applied just before the capture (tests: a slow
   * renderer, the condition under which Chromium's full-page capture used to race — captureSettled).
   */
  cpuThrottlingRate?: number;
}

export interface ShotRequest {
  page: MirroredPage;
  /** The role the page is viewed as (sent as ?role=; an unknown value makes the page show a marker). */
  role: string;
  /** Every role the shot stands for (the matrix groups roles with the same visible set). */
  roles: string[];
  width: number;
  height: number;
  /** The page case (sent as ?case=; src/data/cases.ts). Absent = the default case. */
  case?: string;
}

/**
 * sha256 of the two stylesheets exactly as the dev server served them to the shot's page:
 * `/@mirror/theme.css` (the live compile of the checkout's SCSS, Inter import rewritten) and
 * `/@mirror/dist/widgets.css`. What the pixels were rendered with — not Studio Pro's
 * theme.compiled.css, which an uncompiled SCSS edit in the checkout leaves behind.
 */
export interface ServedCss {
  theme: string;
  widgets: string;
}

export interface Shot {
  request: ShotRequest;
  png: Buffer;
  styles: StyleDump;
  /** console.error lines (reported, not fatal). */
  consoleErrors: string[];
  /** The theme the page showed: the settled state read before the shot, confirmed after it. */
  theme: ThemeState;
  /** The stylesheets it was rendered with (the reference screenshots' theme check, src/app/reference.ts). */
  css: ServedCss;
  /**
   * The unresolved markers the page showed. Always empty for a page with sample data — a marker
   * there is a shot FAILURE. For a page without it (M5 P3), one per unbound data source.
   */
  unresolved: string[];
}

export interface MirrorSession {
  base: string;
  cfg: MirrorConfig;
  /** The dev server's theme state: when the session opened, then as of the latest shot. */
  theme: ThemeState;
  /** The Mendix version check the session passed (src/config.ts → checkMendixVersions). */
  mendix: MendixVersionCheck;
  shoot(request: ShotRequest, options?: ShootOptions): Promise<Shot>;
  /** Loads `path` in a fresh page and waits like a shot does, without capturing (tests). */
  open(path: string, viewport?: { width: number; height: number }): Promise<Page>;
  /** The session's Chromium (tests drive the app shell with it). */
  browser: Browser;
  close(): Promise<void>;
}

const COLLECT_SOURCE = readFileSync(fileURLToPath(new URL("./collect-styles.browser.js", import.meta.url)), "utf8")
  .replace(/^\/\*[\s\S]*?\*\/\s*/, "")
  .trim()
  .replace(/;$/, "");

const READY_TIMEOUT_MS = 60_000;

interface DocState {
  stylesheets: string | undefined;
  page: string | undefined;
  error: string | undefined;
}

async function readState(page: Page): Promise<DocState> {
  return (await page.evaluate(
    `(function () { var d = document.documentElement.dataset; return { stylesheets: d.mirrorStylesheets, page: d.mirrorPage, error: d.mirrorPageError }; })()`,
  )) as DocState;
}

/** Waits for the page document to settle; survives a reload (Vite's dependency optimizer may reload once). */
async function waitForSettled(page: Page, timeoutMs: number): Promise<DocState> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await page.waitForFunction(
        `(function () { var d = document.documentElement.dataset; return d.mirrorPage === "ready" || d.mirrorPage === "error" || d.mirrorStylesheets === "error"; })()`,
        null,
        { timeout: Math.max(1, deadline - Date.now()), polling: 100 },
      );
      return await readState(page);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/context was destroyed|navigat|Target closed/i.test(msg) && Date.now() < deadline) continue;
      if (/Timeout/i.test(msg)) {
        let state: DocState = { stylesheets: undefined, page: undefined, error: undefined };
        try {
          state = await readState(page);
        } catch {
          // keep the unknown state
        }
        throw new ShotFailure(
          state.stylesheets !== "ready" ? "stylesheets" : "page",
          `the page never became ready within ${Math.round(timeoutMs / 1000)} s: stylesheets "${state.stylesheets ?? "absent"}", page "${state.page ?? "absent"}"`,
        );
      }
      throw err;
    }
  }
}

/*
 * In-page code is passed as SOURCE TEXT, never as a function: `node --import tsx` compiles with
 * esbuild's keepNames, which wraps named inner functions in a `__name(…)` helper that does not
 * exist in the page.
 */

/**
 * True when `fixtures/data/sample.json` has data for this page — the six pages mirrored before
 * M5 P3. Only those must show no unresolved marker: a page seeded by `seed:all` has none of its
 * data sources bound, so it shows one per source until it enters Gate 3 (M5 P3).
 *
 * READ FROM DISK ON EVERY CALL, and that is the whole point (2026-09-19). It used to read
 * `SAMPLE_DATA` (src/data/dataset.ts), a static ESM import of the same file — evaluated once, when
 * the module graph loaded, and never again. In `shot --serve` that moment is the DAEMON'S START and
 * the process then lives for hours, across exactly the edit Gate 2 Lane A prescribes ("if the page
 * has no sample data for the case you are changing, add it"). The browser re-imports the JSON
 * through Vite and renders with the new bindings; the frozen Node-side copy still said the page had
 * no data, so the `ShotFailure("unresolved")` gate below was SKIPPED — a page covered in markers,
 * a PNG written, exit 0, where the same command with `--no-daemon` exits 1. `readRoleDefaults` has
 * always re-read per request; within one shot the PLAN then used the new file and the GATE the old
 * one, which is what made the diagnosis certain. The file is 36 KB: re-reading it per shot (~7 s of
 * work) costs nothing measurable.
 */
export function hasSampleData(page: string, cfg: MirrorConfig = loadConfig()): boolean {
  const data = JSON.parse(readFileSync(sampleDataFile(cfg), "utf8")) as { pages?: Readonly<Record<string, unknown>> };
  return Object.prototype.hasOwnProperty.call(data.pages ?? {}, page);
}

/** `fixtures/data/sample.json` — the one path the Node side reads the sample data from. */
export function sampleDataFile(cfg: MirrorConfig): string {
  return resolve(cfg.uiRoot, "fixtures", "data", "sample.json");
}

/** Every unresolved marker in the page (see src/data/unresolved.ts), as text. */
const MARKERS_SOURCE = `(function (o) {
  var out = [];
  var banners = Array.prototype.slice.call(document.querySelectorAll("[" + o.attr + "]"));
  banners.forEach(function (b) {
    var entries = b.querySelectorAll("[" + o.entryAttr + "]");
    if (entries.length === 0) out.push("banner: " + (b.textContent || ""));
    Array.prototype.forEach.call(entries, function (e) { out.push(e.textContent || ""); });
  });
  function inBanner(n) { return banners.some(function (b) { return b.contains(n); }); }
  Array.prototype.forEach.call(document.querySelectorAll(o.selector), function (el) {
    if (!el.hasAttribute(o.attr) && !inBanner(el)) out.push('marker class on <' + el.localName + ' class="' + el.className + '">');
  });
  var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (var n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeValue && n.nodeValue.indexOf(o.text) >= 0 && !inBanner(n)) out.push("marker text in <" + (n.parentElement && n.parentElement.localName) + ">: " + n.nodeValue);
  }
  Array.prototype.forEach.call(document.querySelectorAll("input, textarea"), function (el) {
    if ((el.value || "").indexOf(o.text) >= 0) out.push("marker value in <" + el.localName + ">");
  });
  return out;
})`;

async function unresolvedMarkers(page: Page): Promise<string[]> {
  const o = { selector: UNRESOLVED_SELECTOR, attr: UNRESOLVED_ATTR, entryAttr: UNRESOLVED_ENTRY_ATTR, text: UNRESOLVED_TEXT };
  return (await page.evaluate(`${MARKERS_SOURCE}(${JSON.stringify(o)})`)) as string[];
}

/**
 * Before the capture — WITHOUT CHANGING THE PAGE: any animation finished (an infinite one cancelled;
 * step 3 already did, this catches one started since), the fonts ready, two frames. Returns the
 * full-page size exactly as Playwright measures it, the viewport, and the focused element when it
 * is editable. Carets are not hidden by writing to the page (Playwright's `caret: "hide"` sets an
 * inline caret-color on every input): that write repaints the inputs just before the copy, and
 * whether that repaint is in the copy is itself a race (±1 at an input's rounded corners). Instead
 * the capture refuses a page whose focused element is editable — its caret would blink into the shot.
 */
const CAPTURE_PREPARE_SOURCE = `(async function () {
  document.getAnimations().forEach(function (a) { try { a.finish(); } catch (e) { a.cancel(); } });
  await document.fonts.ready;
  await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(function () { r(); }); }); });
  var d = document.documentElement, b = document.body, f = document.activeElement;
  return {
    width: Math.max(b.scrollWidth, d.scrollWidth, b.offsetWidth, d.offsetWidth, b.clientWidth, d.clientWidth),
    height: Math.max(b.scrollHeight, d.scrollHeight, b.offsetHeight, d.offsetHeight, b.clientHeight, d.clientHeight),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    focusedEditable: f && f.matches("input, textarea, select, [contenteditable]:not([contenteditable=false])") ? "<" + f.localName + ' class="' + f.className + '">' : null
  };
})()`;

/** How long the capture waits for the page's main thread to be held. */
const HOLD_TIMEOUT_MS = 30_000;

/**
 * The page's pixels, full page, CSS pixels — the page's SETTLED composite, at any renderer speed.
 *
 * WHY (M5 P1; it reproduced at 86e8d92, before P1). Playwright's full-page screenshot is ONE
 * `Page.captureScreenshot` with `captureBeyondViewport`, which enlarges the view to the page's height
 * for the copy. Whether the renderer's main thread runs a lifecycle update for the enlarged view
 * before the copy is taken is a race. On one dashboard page that update re-composites the nested
 * line-item row, a squashed layer (the page's `backface-visibility: hidden` links make it one): the
 * recorded pictures and the layer geometry are identical, the raster is not — ±1 at the anti-aliased
 * corners of the row's inputs, 79 pixels. A renderer fast enough to win the race copied that
 * transient; a slow one (CPU-throttled, a machine short of memory) copied the page's settled
 * composite, which is what a plain viewport copy shows at any speed and after any idle time.
 * Holding the main thread for that whole copy is not enough either: the compositor can then draw a
 * composited layer (the top bar's menu item) from tiles that do not yet match its final position.
 *
 * THE CAPTURE, therefore:
 *   1. the viewport — or the whole page when it fits — with a plain copy: no enlargement, the main
 *      thread free, so the copy waits for a frame of the page's current, settled state;
 *   2. only when the page is taller than the viewport: the rows BELOW it, which a viewport copy
 *      cannot reach, from an enlarged copy taken while the page's main thread is held in the
 *      DevTools debugger (Debugger.pause, resumed right after) — the enlargement cannot re-composite
 *      anything during it;
 *   3. the two stacked into one PNG.
 * Nothing is written to the page (CAPTURE_PREPARE_SOURCE). A page wider than its viewport has no
 * plain copy of its full width: it is captured in one held, enlarged copy.
 */
async function captureSettled(page: Page): Promise<Buffer> {
  const size = (await page.evaluate(CAPTURE_PREPARE_SOURCE)) as { width: number; height: number; viewportWidth: number; viewportHeight: number; focusedEditable: string | null };
  if (size.focusedEditable) throw new ShotFailure("page", `an editable element has focus (${size.focusedEditable}): its blinking caret would make the shot depend on timing`);
  const cdp = await page.context().newCDPSession(page);
  const copy = async (clip: { x: number; y: number; width: number; height: number }, beyond: boolean): Promise<Buffer> => {
    const r = (await cdp.send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 }, captureBeyondViewport: beyond })) as { data: string };
    return Buffer.from(r.data, "base64");
  };
  /** A copy taken with the page's main thread held. */
  const held = async (clip: { x: number; y: number; width: number; height: number }): Promise<Buffer> => {
    await cdp.send("Debugger.enable");
    const paused = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new ShotFailure("page", `the page's main thread could not be held for the capture within ${HOLD_TIMEOUT_MS / 1000} s`)), HOLD_TIMEOUT_MS);
      cdp.once("Debugger.paused", () => {
        clearTimeout(timer);
        resolve();
      });
    });
    await cdp.send("Debugger.pause");
    // An idle page runs no script to stop at: give the pause one. It completes when resumed.
    const nudge = cdp.send("Runtime.evaluate", { expression: "void 0" }).catch(() => undefined);
    await paused;
    try {
      return await copy(clip, true);
    } finally {
      await cdp.send("Debugger.resume");
      await nudge;
      await cdp.send("Debugger.disable");
    }
  };
  try {
    const { width, height, viewportWidth, viewportHeight } = size;
    if (width > viewportWidth) return await held({ x: 0, y: 0, width, height });
    const top = await copy({ x: 0, y: 0, width, height: Math.min(height, viewportHeight) }, false);
    if (height <= viewportHeight) return top;
    const below = await agreedCopy(() => held({ x: 0, y: viewportHeight, width, height: height - viewportHeight }));
    return stackPngs(top, below);
  } finally {
    await cdp.detach().catch(() => undefined);
  }
}

/** How many held copies `agreedCopy` takes at most before it returns the last one. */
const AGREED_COPY_TRIES = 5;

/**
 * The rows below the viewport, copied until two consecutive held copies are byte-identical.
 *
 * WHY (2026-10-07, a report page). Holding the main thread stops a relayout during the
 * enlarged copy, but about one copy in eighteen of that page still came back with the rows below
 * the fold drawn 1–3 px lower (2422 pixels): the same compositor race captureSettled describes,
 * on a page whose layout depends on the viewport's height (a 1100 px viewport renders it
 * differently from 800). Above the fold the two variants were identical, and the computed styles
 * were too. A copy that agrees with the next one is the settled composite; one that does not was
 * caught mid-raster. Read-only, and `--update-reference` still shoots each page twice and refuses
 * a page whose two shots differ.
 */
async function agreedCopy(take: () => Promise<Buffer>): Promise<Buffer> {
  let previous = await take();
  for (let i = 1; i < AGREED_COPY_TRIES; i++) {
    const next = await take();
    if (next.equals(previous)) return next;
    previous = next;
  }
  return previous;
}

/** Two PNGs of the same width, one above the other. */
function stackPngs(upper: Buffer, lower: Buffer): Buffer {
  const a = PNG.sync.read(upper);
  const b = PNG.sync.read(lower);
  if (a.width !== b.width) throw new Error(`stackPngs: widths differ (${a.width} vs ${b.width})`);
  const out = new PNG({ width: a.width, height: a.height + b.height });
  a.data.copy(out.data, 0);
  b.data.copy(out.data, a.data.length);
  return PNG.sync.write(out);
}

/** Finishes every finite animation / transition (infinite ones are cancelled), then two frames. */
async function settleAnimations(page: Page): Promise<void> {
  await page.evaluate(`(async function () {
    await document.fonts.ready;
    document.getAnimations().forEach(function (a) { try { a.finish(); } catch (e) { a.cancel(); } });
    await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(function () { r(); }); }); });
    await document.fonts.ready;
  })()`);
}

export interface OpenOptions {
  log?: (line: string) => void;
  /** Load one page before the first shot, so a one-time dependency-optimizer reload happens then. Default true. */
  warmup?: boolean;
}

/** How long a shot waits for the theme to settle (a compile in flight, an editor's burst of saves). */
const THEME_SETTLE_TIMEOUT_MS = 30_000;

async function readTheme(base: string): Promise<ThemeState> {
  const status = (await (await fetch(`${base}@mirror/status.json`, { cache: "no-store" })).json()) as { theme: ThemeState };
  const t = status.theme;
  return { version: t.version, ok: t.ok, compiledAt: t.compiledAt, error: t.error, settled: t.settled };
}

/** The theme once it has settled; FAIL (theme) when it does not settle in time or did not compile. */
async function settledTheme(base: string, timeoutMs = THEME_SETTLE_TIMEOUT_MS): Promise<ThemeState> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const t = await readTheme(base);
    if (t.settled) {
      if (!t.ok) throw new ShotFailure("theme", `the theme did not compile (Sass, v${t.version}): ${t.error ?? "unknown error"}`);
      return t;
    }
    if (Date.now() > deadline) throw new ShotFailure("theme", `the theme never settled within ${Math.round(timeoutMs / 1000)} s (a compile kept running or queued; v${t.version})`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** The served stylesheets' sha256 (ServedCss); FAIL (theme) when one cannot be fetched. */
async function readServedCss(base: string): Promise<ServedCss> {
  const hash = async (path: string): Promise<string> => {
    const r = await fetch(`${base}${path}`, { cache: "no-store" });
    if (!r.ok) throw new ShotFailure("theme", `${path} answered HTTP ${r.status}`);
    return createHash("sha256").update(Buffer.from(await r.arrayBuffer())).digest("hex");
  };
  return { theme: await hash("@mirror/theme.css"), widgets: await hash("@mirror/dist/widgets.css") };
}

const isLocalUrl = (u: URL) => u.protocol === "data:" || u.protocol === "blob:" || u.hostname === "127.0.0.1";

/** Blocks every request off 127.0.0.1 in `context` (aborts it) and records it in `offHost`. */
async function blockOffHost(context: BrowserContext, offHost: string[]): Promise<void> {
  await context.route(
    (u) => !isLocalUrl(u),
    (route) => {
      offHost.push(route.request().url());
      return route.abort("blockedbyclient");
    },
  );
}

/** Starts the mirror's dev server and Chromium. Close the session when done. */
export async function openMirror(options: OpenOptions = {}): Promise<MirrorSession> {
  const cfg = loadConfig();
  const log = options.log ?? (() => undefined);
  const mendix = checkMendixVersions(cfg);
  if (!mendix.ok) throw new ShotFailure("version", `${mendix.message} — the golden-tested components cannot vouch for this build; re-point .claude/mendix-project.json (or MIRROR_MENDIX_INSTALL) at the matching install, or rebuild with it`);
  // W10: a Deploy for Eclipse build takes deployment/web/widgets/ (the real widget code the pages
  // import) with pages/ — say so, rather than let Vite fail on an unresolved import.
  const w10 = checkCompiledOutput(cfg.deploymentWeb);
  if (w10.length > 0) throw new ShotFailure("build", new CompiledOutputMissing(cfg.deploymentWeb, w10).message);
  let server: ViteDevServer | undefined;
  let browser: Browser | undefined;
  try {
    server = await createServer({
      configFile: resolve(cfg.uiRoot, "vite.config.ts"),
      root: cfg.uiRoot,
      logLevel: "error",
      clearScreen: false,
      server: { host: "127.0.0.1", port: 0, strictPort: false },
    });
    await server.listen();
    const base = server.resolvedUrls?.local[0];
    if (!base || !/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base)) throw new Error(`the dev server is not on 127.0.0.1: ${base}`);
    log(`dev server ${base} (checkout ${cfg.checkout}${cfg.checkoutOverridden ? `, ${cfg.checkoutOverrideEnv}` : ""})`);

    // The session's first theme state: settled, and compiled (else nothing can be shot).
    const session = { theme: await settledTheme(base) };

    browser = await chromium.launch();
    const b = browser;
    const s = server;

    const open = async (path: string, viewport = { width: DEFAULT_WIDTH, height: heightFor(DEFAULT_WIDTH) }): Promise<Page> => {
      const context = await b.newContext({ viewport, deviceScaleFactor: 1 });
      await blockOffHost(context, []);
      const page = await context.newPage();
      await page.goto(new URL(path.replace(/^\//, ""), base).href, { waitUntil: "load" });
      await waitForSettled(page, READY_TIMEOUT_MS);
      return page;
    };

    const shoot = async (req: ShotRequest, options: ShootOptions = {}): Promise<Shot> => {
      // The theme this shot must show: settled (no compile in flight) and compiled — per shot, not
      // once per session: an SCSS edit while `shot --all` / `diff` runs recompiles between shots.
      const theme = await settledTheme(base);
      session.theme = theme;
      const context = await b.newContext({ viewport: { width: req.width, height: req.height }, deviceScaleFactor: 1 });
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      const offHost: string[] = [];
      const assetErrors: string[] = [];
      await blockOffHost(context, offHost);
      const page = await context.newPage();
      page.on("pageerror", (e) => pageErrors.push(String(e)));
      page.on("console", (m) => {
        if (m.type() === "error") consoleErrors.push(m.text());
      });
      page.on("response", (r) => {
        if (r.status() >= 400) assetErrors.push(`HTTP ${r.status()} ${r.url()}`);
      });
      page.on("requestfailed", (r) => {
        // Off-host requests fail because they are blocked; they are reported as off-host.
        if (isLocalUrl(new URL(r.url()))) assetErrors.push(`request failed (${r.failure()?.errorText ?? "unknown"}) ${r.url()}`);
      });
      try {
        const path = pageDocumentPath(req.page.name, req.role, req.case);
        await page.goto(new URL(path.replace(/^\//, ""), base).href, { waitUntil: "load" });
        const state = await waitForSettled(page, READY_TIMEOUT_MS);
        if (state.stylesheets !== "ready") {
          throw new ShotFailure("stylesheets", `the stylesheets never reached "ready" (state "${state.stylesheets ?? "absent"}")${state.error ? `: ${state.error}` : ""}`);
        }
        if (state.page !== "ready") throw new ShotFailure("page", `the page document failed: ${state.error ?? state.page ?? "unknown"}`);
        await settleAnimations(page);
        const markers = await unresolvedMarkers(page);
        if (markers.length > 0 && hasSampleData(req.page.name, cfg)) {
          throw new ShotFailure("unresolved", `the page shows ${markers.length} unresolved marker(s):\n  ${markers.join("\n  ")}`);
        }
        if (pageErrors.length > 0) throw new ShotFailure("page-error", `the page threw:\n  ${pageErrors.join("\n  ")}`);
        if (offHost.length > 0) throw new ShotFailure("off-host", `the page tried to fetch off-host (blocked):\n  ${offHost.join("\n  ")}`);
        const doc = (await page.evaluate(
          `(function () { var d = document.documentElement.dataset; return { fonts: d.mirrorFontErrors || null, theme: d.mirrorThemeVersion || null }; })()`,
        )) as { fonts: string | null; theme: string | null };
        const fontErrors = doc.fonts ? (JSON.parse(doc.fonts) as string[]).map((f) => `font face failed to load: ${f}`) : [];
        if (assetErrors.length > 0 || fontErrors.length > 0) {
          const all = [...assetErrors, ...fontErrors];
          throw new ShotFailure("asset", `the page is missing ${all.length} asset(s) — it would be captured with a fallback or a hole:\n  ${all.join("\n  ")}`);
        }
        const after = await readTheme(base);
        if (doc.theme !== String(theme.version) || after.version !== theme.version || !after.settled) {
          throw new ShotFailure(
            "theme",
            `the theme changed during the shot: status.json said v${theme.version} before, v${after.version}${after.settled ? "" : " (compiling)"} after; the page shows v${doc.theme ?? "?"}`,
          );
        }
        // A test may reproduce a slow renderer for the capture (the race captureSettled removes).
        // (The session stays attached: a detached session's emulation is dropped. The context closes after.)
        if (options.cpuThrottlingRate !== undefined) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: options.cpuThrottlingRate });
        const png = await captureSettled(page);
        const collected = (await page.evaluate(`(${COLLECT_SOURCE})(${JSON.stringify({
          properties: STYLE_PROPERTIES,
          pseudoProperties: PSEUDO_PROPERTIES,
          bannerSelector: `[${UNRESOLVED_ATTR}]`,
        })})`)) as Pick<StyleDump, "url" | "viewport" | "document" | "count" | "elements">;
        const styles: StyleDump = {
          schema: 1,
          page: req.page.name,
          role: req.role,
          ...(req.case !== undefined ? { case: req.case } : {}),
          width: req.width,
          height: req.height,
          properties: STYLE_PROPERTIES,
          ...collected,
        };
        // The sheets it rendered with — fetched after the capture, and valid only if the theme is
        // still the version the page showed.
        const css = await readServedCss(base);
        const last = await readTheme(base);
        if (last.version !== theme.version || !last.settled) {
          throw new ShotFailure("theme", `the theme changed during the shot: v${theme.version} before, v${last.version}${last.settled ? "" : " (compiling)"} after the capture`);
        }
        return { request: req, png, styles, consoleErrors, theme, css, unresolved: markers };
      } finally {
        await context.close();
      }
    };

    if (options.warmup !== false) {
      const first = MIRRORED_PAGES[0]!;
      const p = await open(pageDocumentPath(first.name));
      await p.context().close();
    }

    return {
      base,
      cfg,
      get theme() {
        return session.theme;
      },
      mendix,
      shoot,
      open,
      browser: b,
      async close() {
        await b.close();
        await s.close();
      },
    };
  } catch (err) {
    await browser?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    throw err;
  }
}

// ------------------------------------------------------------------------------ planning

export interface PlanOptions {
  role?: string;
  width?: number;
  all?: boolean;
  /** One case (src/data/cases.ts); `all` without it shoots the default case and every case of the page. */
  case?: string;
}

/** The sample dataset's role defaults (fixtures/data/sample.json). */
export function readRoleDefaults(cfg: MirrorConfig): RoleDefaults {
  const dataset = JSON.parse(readFileSync(sampleDataFile(cfg), "utf8")) as RoleDefaults;
  // The project's `mirror.defaultRole` comes after the dataset's own default (matrix.ts → defaultRoleFor).
  return dataset.defaultRole === undefined && cfg.defaultRole !== null ? { ...dataset, defaultRole: cfg.defaultRole as UserRole } : dataset;
}

/**
 * The shots for a page. Default: ONE — width 1280 (or --width), the page's default role (or
 * --role), the default case (or --case). `all`: every width in WIDTHS (unless --width) × every role
 * group (unless --role) × the default case and each of the page's cases (unless --case).
 */
export function planShots(page: MirroredPage, options: PlanOptions, table: GateTable, dataset: RoleDefaults): ShotRequest[] {
  const widths = options.width !== undefined ? [options.width] : options.all ? WIDTHS.map((w) => w.width) : [DEFAULT_WIDTH];
  const roles: Array<{ role: string; roles: string[] }> =
    options.role !== undefined
      ? [{ role: options.role, roles: [options.role] }]
      : options.all
        ? roleGroups(page, table, dataset).map((g) => ({ role: g.representative, roles: g.roles }))
        : [{ role: defaultRoleFor(page.name, dataset), roles: [defaultRoleFor(page.name, dataset)] }];
  const cases: Array<string | undefined> = options.case !== undefined ? [options.case] : options.all ? [undefined, ...casesFor(page.name, dataset)] : [undefined];
  const out: ShotRequest[] = [];
  for (const width of widths) {
    for (const r of roles) {
      for (const c of cases) out.push({ page, role: r.role, roles: r.roles, width, height: heightFor(width), ...(c !== undefined ? { case: c } : {}) });
    }
  }
  return out;
}

export function isKnownRole(role: string): role is UserRole {
  return (USER_ROLES as readonly string[]).includes(role);
}

// ------------------------------------------------------------------------------ files

export type ShotSet = "current" | "baseline";

/** Environment variable that moves the shot folder (tests use a temporary one). */
export const SHOTS_DIR_ENV = "MIRROR_SHOTS_DIR";

/** out/shots under the mirror repo, or MIRROR_SHOTS_DIR (absolute) when set. */
export function shotRoot(cfg: MirrorConfig): string {
  const override = process.env[SHOTS_DIR_ENV];
  if (override) {
    if (!isAbsolute(override)) throw new Error(`${SHOTS_DIR_ENV} must be an absolute path, got "${override}"`);
    // setDir / writeShotSet / the diff folders rmSync this root recursively: never inside the model checkout.
    assertNotRealCheckout(resolve(override), cfg);
    return resolve(override);
  }
  return resolve(cfg.uiRoot, "out", "shots");
}

export function setDir(cfg: MirrorConfig, page: string, set: ShotSet): string {
  return resolve(shotRoot(cfg), page, set);
}

export function shotBaseName(page: string, width: number, role: string, pageCase?: string): string {
  return `${page}@${width}@${role}${pageCase ? `@${pageCase}` : ""}`;
}

export interface ManifestShot {
  png: string;
  styles: string;
  width: number;
  height: number;
  role: string;
  roles: string[];
  /** The page case, when not the default one. */
  case?: string;
  elements: number;
  consoleErrors: string[];
  /** The theme this shot showed (version, compile time). */
  theme: Pick<ThemeState, "version" | "compiledAt">;
}

export interface Manifest {
  schema: 1;
  page: string;
  set: ShotSet;
  takenAt: string;
  checkout: string;
  checkoutOverridden: boolean;
  head: GitHead;
  /** The theme the set was shot with — the last shot's, which every shot confirmed was settled and compiled. */
  theme: ThemeState;
  /** The Mendix versions the session checked (pinned, project, install, build). */
  mendix?: Pick<MendixVersionCheck, "pinned" | "project" | "install" | "build">;
  /** How the shots were chosen, so `diff` can shoot the same set again. */
  plan: PlanOptions;
  shots: ManifestShot[];
}

/** Replaces the set's folder with these shots; returns the manifest written. */
export function writeShotSet(session: Pick<MirrorSession, "cfg" | "theme"> & Partial<Pick<MirrorSession, "mendix">>, page: string, set: ShotSet, plan: PlanOptions, shots: Shot[]): Manifest {
  const dir = setDir(session.cfg, page, set);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const entries: ManifestShot[] = [];
  for (const s of shots) {
    const name = shotBaseName(page, s.request.width, s.request.role, s.request.case);
    writeFileSync(resolve(dir, `${name}.png`), s.png);
    writeFileSync(resolve(dir, `${name}.styles.json`), `${JSON.stringify(s.styles, null, 1)}\n`);
    entries.push({
      png: `${name}.png`,
      styles: `${name}.styles.json`,
      width: s.request.width,
      height: s.request.height,
      role: s.request.role,
      roles: s.request.roles,
      ...(s.request.case !== undefined ? { case: s.request.case } : {}),
      elements: s.styles.count,
      consoleErrors: s.consoleErrors,
      theme: { version: s.theme.version, compiledAt: s.theme.compiledAt },
    });
  }
  const manifest: Manifest = {
    schema: 1,
    page,
    set,
    takenAt: new Date().toISOString(),
    checkout: session.cfg.checkout,
    checkoutOverridden: session.cfg.checkoutOverridden,
    head: readHead(session.cfg.checkout),
    theme: shots.at(-1)?.theme ?? session.theme,
    ...(session.mendix ? { mendix: { pinned: session.mendix.pinned, project: session.mendix.project, install: session.mendix.install, build: session.mendix.build } } : {}),
    plan,
    shots: entries,
  };
  writeFileSync(resolve(dir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

export function readManifest(cfg: MirrorConfig, page: string, set: ShotSet): Manifest | undefined {
  try {
    return JSON.parse(readFileSync(resolve(setDir(cfg, page, set), "manifest.json"), "utf8")) as Manifest;
  } catch {
    return undefined;
  }
}

export { readGateTable };
