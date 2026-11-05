// @vitest-environment node
/**
 * S7 acceptance 4 (the banner) — the dev banner warns when a compiled page and its fixture differ.
 * In Chromium, on the MIRROR'S OWN dev server (127.0.0.1, random port) over a TEMPORARY COPY of the
 * checkout (src/app/checkout-copy.ts; MIRROR_CHECKOUT points at it). Never the Mendix F5 app, never
 * a deployed environment, and nothing in the real checkout is written.
 *
 *   1. the copy as built: the banner's "fixtures vs build" says in sync (or, if the real build has
 *      drifted elsewhere, whatever the copy starts with);
 *   2. one class added in the copy's compiled page, while the server runs: the provenance endpoint
 *      and — after the shell's next poll — the banner name the page, the widget and its class change
 *      on top of the initial state, and the older side (the fixtures: the page was just built);
 *   3. the Mendix version in the banner, and a MISMATCH once the copy's build names another install.
 * Saves the banner as out/S7/stale-banner.png (gitignored).
 *
 * THE WIDGET is this app's, picked by what it is: on a mirrored page in sync today, a text or
 * container without design properties whose compiled class is exactly its fixture's (one with a class
 * of its own when there is one). An app with no build, or no such widget, is NOT RUN.
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyCheckout, readInCopy, removeCopy, writeInCopy } from "../../../src/app/checkout-copy.ts";
import type { Provenance } from "../../../src/app/provenance.ts";
import { PROVENANCE_URL } from "../../../src/app/routes.ts";
import type { MirrorSession } from "../../../src/app/shot-core.ts";
import { loadConfig } from "../../../src/config.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { isPlainObject, type JsonValue } from "../../../translator/ir.ts";
import { checkStale } from "../../../translator/patch/stale.ts";
import { indexWidgets } from "../../../translator/patch/tree.ts";
import { notHere } from "../support/not-here.ts";
import { NO_MIRRORED_PAGE } from "./helpers.ts";

const cfg = loadConfig();
const PAGES_DIR = resolve(cfg.deploymentWeb, "pages");
const EXTRA = "mirror-test-extra";
const tokens = (s: unknown) => (typeof s === "string" ? s : "").split(/\s+/).filter(Boolean);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The widget under test (see the header), or why there is none. */
function pick(): { page: string; widget: string; fixtureClass: string; literal: string } | string {
  if (MIRRORED_PAGES.length === 0) return NO_MIRRORED_PAGE;
  if (!existsSync(PAGES_DIR)) return "the checkout has no compiled pages (deployment/web/pages): it has not been built";
  let found: { page: string; widget: string; fixtureClass: string; literal: string } | undefined;
  for (const p of checkStale(cfg).pages.filter((x) => x.status === "in-sync")) {
    const fixture = resolve(cfg.uiRoot, "fixtures", "model", `${p.page}.json`);
    const compiled = resolve(PAGES_DIR, `${p.page}.js`);
    if (!existsSync(fixture) || !existsSync(compiled)) continue;
    const source = readFileSync(compiled, "utf8");
    for (const w of indexWidgets(JSON.parse(readFileSync(fixture, "utf8")) as JsonValue).values()) {
      if ((w.$Type !== "Pages$DynamicText" && w.$Type !== "Pages$DivContainer") || w.customSlot) continue;
      const appearance = isPlainObject(w.json.appearance) ? (w.json.appearance as Record<string, JsonValue>) : {};
      if (isPlainObject(appearance.designProperties) && Object.keys(appearance.designProperties as object).length > 0) continue;
      const lits = source.match(new RegExp(`"mx-name-${escapeRe(w.name)}(?: [^"]*)?"`, "g")) ?? [];
      if (lits.length !== 1) continue;
      const classes = tokens(lits[0]!.slice(1, -1)).filter((t) => !t.startsWith("mx-name-"));
      if (classes.join(" ") !== tokens(appearance.class).join(" ")) continue;
      if (classes.length > 0) return { page: p.page, widget: w.name, fixtureClass: classes.join(" "), literal: lits[0]! };
      found ??= { page: p.page, widget: w.name, fixtureClass: "", literal: lits[0]! };
    }
  }
  return found ?? "no mirrored page in sync today has a text or container without design properties whose compiled class is its fixture's";
}

const picked = pick();
const target = typeof picked === "string" ? undefined : picked;

/**
 * The mirror's chrome lives in a shadow root (src/app/Chrome.tsx), so a test reaches a field
 * through the host rather than by selector. `part` is its `data-mirror-chrome` value.
 */
const chromeText = (page: Page, part: string): Promise<string> =>
  page.evaluate(
    (p) => (document.getElementById("mirror-chrome")?.shadowRoot?.querySelector(`[data-mirror-chrome="${p}"]`) as HTMLElement | null)?.innerText ?? "",
    part,
  );

const chromeCount = (page: Page, part: string): Promise<number> =>
  page.evaluate((p) => document.getElementById("mirror-chrome")?.shadowRoot?.querySelectorAll(`[data-mirror-chrome="${p}"]`).length ?? 0, part);

const clickChrome = (page: Page, part: string): Promise<void> =>
  page.evaluate((p) => (document.getElementById("mirror-chrome")!.shadowRoot!.querySelector(`[data-mirror-chrome="${p}"]`) as HTMLElement).click(), part);

/** Waits for the chrome, and opens its provenance panel (folded away by default). */
async function openProvenance(page: Page): Promise<void> {
  await page.waitForFunction(() => document.documentElement.dataset.mirrorChrome === "ready", null, { timeout: 30_000 });
  await page.waitForFunction(
    () => {
      const t = document.getElementById("mirror-chrome")?.shadowRoot?.querySelector('[data-mirror-chrome="provenance-toggle"]')?.textContent ?? "";
      return t !== "" && t !== "loading…";
    },
    null,
    { timeout: 60_000 },
  );
  if ((await chromeCount(page, "provenance")) === 0) await clickChrome(page, "provenance-toggle");
}

const saved = process.env.MIRROR_CHECKOUT;
let copy: string | undefined;
let session: MirrorSession | undefined;
/**
 * Why the dev server cannot run over a copy of this build, when it cannot. Today one case (an ENGINE
 * gap, reported in SPB-164): a build that records its Mendix version only in deployment/web/dist/chunks
 * or deployment/variables.gradle (11.15 writes no rollup.config.mjs) loses it in the copy, because
 * src/app/checkout-copy.ts → MIRROR_COPY_PATHS carries rollup.config.mjs only.
 */
let noSession: string | undefined;

const BUILT = existsSync(PAGES_DIR);
const NOT_BUILT = "the checkout has no compiled pages (deployment/web/pages): it has not been built";

beforeAll(async () => {
  if (!BUILT) return;
  copy = copyCheckout("s7-banner");
  process.env.MIRROR_CHECKOUT = copy;
  const { openMirror } = await import("../../../src/app/shot-core.ts");
  try {
    session = await openMirror();
  } catch (e) {
    const m = (e as Error).message;
    if (!/MENDIX VERSION MISMATCH .*unreadable/.test(m) || existsSync(resolve(cfg.deploymentWeb, "rollup.config.mjs"))) throw e;
    noSession = "a temporary copy of this build cannot tell its Mendix version (this build has no deployment/web/rollup.config.mjs, the one version source src/app/checkout-copy.ts copies)";
    return;
  }
  expect(session.cfg.checkout).toBe(copy);
}, 180_000);

afterAll(async () => {
  await session?.close();
  if (saved === undefined) delete process.env.MIRROR_CHECKOUT;
  else process.env.MIRROR_CHECKOUT = saved;
  removeCopy(copy);
});

const url = (path: string) => new URL(path.replace(/^\//, ""), session!.base).href;

async function provenance(): Promise<Provenance> {
  const res = await fetch(url(PROVENANCE_URL));
  expect(res.status).toBe(200);
  return (await res.json()) as Provenance;
}

async function shell(): Promise<Page> {
  const context = await session!.browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  // The chrome starts folded into a pill (src/app/Chrome.tsx); these tests read the open bar.
  await context.addInitScript(() => sessionStorage.setItem("mirror:chrome-open", "1"));
  const page = await context.newPage();
  await page.goto(url("/"));
  await openProvenance(page);
  return page;
}

/*
 * The precondition is CONTROLLED, not whatever the real checkout's last build happens to be: the
 * widget under test is one whose compiled class is its fixture's, and every other assertion is made
 * RELATIVE to the copy's own initial state. A real build that has drifted elsewhere (another page,
 * another widget) does not fail this test; it only shows up in `before`.
 */
describe("the dev banner shows `stale`'s warning", () => {
  it("the copy's initial state; STALE with the widget once a compiled class changes", async (ctx) => {
    if (!target) return notHere(ctx, picked as string);
    if (noSession) return notHere(ctx, noSession);
    const { page: PAGE, widget: WIDGET, fixtureClass, literal } = target;
    const rel = `deployment/web/pages/${PAGE}.js`;
    const before = await provenance();
    expect(before.checkout.path).toBe(copy);
    expect(before.stale.pages.map((p) => p.page)).toEqual(MIRRORED_PAGES.map((p) => p.name));
    const pageBefore = before.stale.pages.find((p) => p.page === PAGE)!;
    expect(pageBefore.widgets.map((w) => w.widget)).not.toContain(WIDGET);

    const page = await shell();
    const initialField = await chromeText(page, "stale");
    if (before.stale.inSync) {
      expect(initialField).toMatch(new RegExp(String.raw`fixtures vs build\s*in sync \(` + MIRRORED_PAGES.length + String.raw` page(s)?\)`));
      expect(await chromeCount(page, "stale-widgets")).toBe(0);
    } else {
      console.log(`[S7] the copy's build already differs from the fixtures (the real checkout's last build): ${before.stale.pages.filter((p) => p.status !== "in-sync").map((p) => `${p.page} ${p.status}`).join("; ")}`);
      expect(initialField).toContain("STALE");
    }

    // One class added in the copy's compiled page, with the server running.
    const text = readInCopy(copy!, rel);
    expect(text.split(literal)).toHaveLength(2);
    const changedClass = [...tokens(fixtureClass), EXTRA].join(" ");
    writeInCopy(copy!, rel, text.replace(literal, `"mx-name-${WIDGET} ${changedClass}"`));
    expect(loadConfig().checkout).toBe(copy);

    const after = await provenance();
    expect(after.stale.inSync).toBe(false);
    const pageAfter = after.stale.pages.find((p) => p.page === PAGE)!;
    expect(pageAfter).toMatchObject({ page: PAGE, status: "differs", older: "fixtures" });
    expect(pageAfter.widgets).toEqual([...pageBefore.widgets, { widget: WIDGET, kind: "class", fixture: fixtureClass, compiled: changedClass, added: [EXTRA], removed: [] }]);
    // every other page exactly as it was
    const others = (r: typeof after.stale) => r.pages.filter((p) => p.page !== PAGE).map((p) => [p.page, p.status, p.widgets]);
    expect(others(after.stale)).toEqual(others(before.stale));

    // The banner polls every 5 s: it names the change without a reload.
    const expected = `${PAGE}: ${pageBefore.widgets.length + 1} widget(s) differ, older side: fixtures`;
    await page.waitForFunction(
      (want) => document.getElementById("mirror-chrome")?.shadowRoot?.querySelector('[data-mirror-chrome="stale"]')?.textContent?.includes(want),
      expected,
      { timeout: 20_000 },
    );
    const field = await chromeText(page, "stale");
    // "STALE — " heads the field; the pages that differ follow it, separated by "; " (this page among them)
    expect(field).toMatch(/STALE — /);
    expect(field.split(/STALE — |; /)).toContain(expected);
    const widgets = await chromeText(page, "stale-widgets");
    expect(widgets).toContain(`${PAGE} › ${WIDGET} +${EXTRA}`);

    // out/ (gitignored): the banner shows the temp copy's path, so the PNG differs on every run.
    const dir = resolve(session!.cfg.uiRoot, "out", "S7");
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: resolve(dir, "stale-banner.png") });
    await page.context().close();
  }, 120_000);

  // R4 (Gate 3, 2026-09-13): the dev server never checked the Mendix version; only the golden tests did.
  it("the banner shows the Mendix version, and a MISMATCH once the copy's build names another install", async (ctx) => {
    if (!BUILT) return notHere(ctx, NOT_BUILT);
    if (noSession) return notHere(ctx, noSession);
    const rel = "deployment/web/rollup.config.mjs";
    const pinned = session!.cfg.mendixVersion;
    const before = await provenance();
    expect(before.mendix).toMatchObject({ ok: true, pinned });
    const page = await shell();
    await openProvenance(page);
    expect(await chromeText(page, "mendix")).toMatch(new RegExp(`Mendix\\s*${pinned.replace(/\./g, "\\.")}`));

    const text = readInCopy(copy!, rel);
    expect(text).toContain(`Mendix/${pinned}/modeler/`);
    writeInCopy(copy!, rel, text.split(`Mendix/${pinned}/modeler/`).join("Mendix/0.0.0/modeler/"));
    const after = await provenance();
    expect(after.mendix.ok).toBe(false);
    expect(after.mendix.build.version).toBe("0.0.0");
    await page.waitForFunction(
      () => document.getElementById("mirror-chrome")?.shadowRoot?.querySelector('[data-mirror-chrome="mendix"]')?.textContent?.includes("MENDIX VERSION MISMATCH"),
      null,
      { timeout: 20_000 },
    );
    expect(await chromeText(page, "mendix")).toMatch(/MENDIX VERSION MISMATCH — pinned .*build .*0\.0\.0/);
    await page.context().close();
  }, 120_000);
});
