// @vitest-environment node
/**
 * The profile class in a real browser, on the mirror's own dev server: `profile-<device>` is on #root,
 * from the user agent as the Mendix client decides it (or `?device=`), never from the window width.
 * Also the favicon, and the harness bar that starts collapsed.
 *
 * Suite test (SPB-172): split from WebCoQuote's test/S5/profile.browser.test.ts. Which of the app's
 * layout widgets each profile shows (its theme's hide-* rules) stays with the app. Picks from the app:
 * one page `shot` can take on its own (./picks.ts → shootablePage) — NOT RUN when it has none or no build.
 */
import type { Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";
import { pathForPage } from "../../../src/app/routes.ts";
import { openMirror, type MirrorSession } from "../../../src/app/shot-core.ts";
import { loadConfig } from "../../../src/config.ts";
import type { MirroredPage } from "../../../src/pages/registry.ts";
import { NO_BUILD } from "../S4/build.ts";
import { notHere } from "../support/not-here.ts";
import { shootablePage } from "./picks.ts";

const cfg = loadConfig();
const PAGE: MirroredPage | undefined = NO_BUILD ? undefined : shootablePage(cfg);
const WHY_NOT: string | undefined = NO_BUILD ?? (PAGE ? undefined : "this app has no mirrored content page with a sample-data entry that passes it no parameter");
let session: MirrorSession | undefined;

beforeAll(async () => {
  if (WHY_NOT) return;
  session = await openMirror();
}, 180_000);
afterAll(async () => {
  await session?.close();
});

const DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

async function open(ctx: TestContext, width: number, query = "", userAgent = DESKTOP_UA): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  if (WHY_NOT) notHere(ctx, WHY_NOT);
  const context = await session!.browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1, userAgent });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(new URL(`${pathForPage(PAGE!.name).replace(/^\//, "")}${query}`, session!.base).href);
  await page.waitForFunction(() => document.documentElement.dataset.mirrorChrome === "ready", null, { timeout: 30_000 });
  return { page, errors, close: () => context.close() };
}

const rootClass = (page: Page) => page.evaluate(() => document.getElementById("root")!.className);

describe("the profile class", () => {
  it("a desktop browser is profile-desktop at 1280, 800 and 375 alike (the width does not choose it)", async (ctx) => {
    for (const width of [1280, 800, 375]) {
      const { page, errors, close } = await open(ctx, width);
      expect(await rootClass(page), `width ${width}`).toBe("profile-desktop");
      expect(errors).toEqual([]);
      await close();
    }
  }, 120_000);

  it("?device=tablet is profile-tablet; a phone user agent is profile-phone", async (ctx) => {
    const tablet = await open(ctx, 1280, "?device=tablet");
    expect(await rootClass(tablet.page)).toBe("profile-tablet");
    await tablet.close();
    const phone = await open(ctx, 375, "", IPHONE_UA);
    expect(await rootClass(phone.page)).toBe("profile-phone");
    await phone.close();
  }, 90_000);
});

describe("the page's own furniture", () => {
  it("the favicon links resolve (no 404)", async (ctx) => {
    const { page, close } = await open(ctx, 1280);
    const hrefs = await page.evaluate(() => [...document.querySelectorAll<HTMLLinkElement>("link[rel=icon]")].map((l) => l.href));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const h of hrefs) expect((await fetch(h)).status, h).toBe(200);
    await close();
  }, 60_000);

  it("the harness bar starts collapsed, a small pill in the corner, and opens on ?chrome=open", async (ctx) => {
    const { page, close } = await open(ctx, 1280);
    const pill = await page.evaluate(() => {
      const bar = document.getElementById("mirror-chrome")!.shadowRoot!.querySelector<HTMLElement>('[data-mirror-chrome="bar"]')!;
      const r = bar.getBoundingClientRect();
      return { collapsed: bar.dataset.mirrorChromeCollapsed, width: r.width, height: r.height };
    });
    expect(pill.collapsed).toBe("true");
    expect(pill.height).toBeLessThan(60);
    expect(pill.width).toBeLessThan(200);
    await close();
    const opened = await open(ctx, 1280, "?chrome=open");
    expect(await opened.page.evaluate(() => document.getElementById("mirror-chrome")!.shadowRoot!.querySelector('[data-mirror-chrome="behaviour"]') !== null)).toBe(true);
    await opened.close();
  }, 90_000);
});
