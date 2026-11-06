// @vitest-environment node
/**
 * P1 in Chromium, on the MIRROR'S OWN dev server (127.0.0.1, random port; src/app/shot-core.ts →
 * openMirror) over the real checkout, read-only. Never the Mendix F5 app, never a deployed environment.
 *
 * A shot starts from a fresh session: a change committed in another browser context (the page document's
 * world, mirrored to sessionStorage) never reaches it (M5 plan R1: a shot is a pure function of model,
 * seed, role, clock and case) — the second shot is the first, byte for byte.
 *
 * Suite test (SPB-172): split from Titan Time's test/P1/interactive.browser.test.ts, whose typing, Cancel /
 * Save, navigation, chrome, button, sign-in and filter checks on its own pages stay in its own file. What
 * it picks from the app: the first page `shot` can take on its own that shoots cleanly (./shootable.ts),
 * viewed as its default role, and the first object of its sample data with a text member, which the
 * page document's world changes and commits. No such page or object, or no build, is NOT RUN.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SESSION_STORAGE_KEY } from "../../../src/app/routes.ts";
import { openMirror, type MirrorSession } from "../../../src/app/shot-core.ts";
import { loadConfig } from "../../../src/config.ts";
import { SAMPLE_DATA } from "../../../src/data/dataset.ts";
import { NO_BUILD } from "../S4/build.ts";
import { notHere } from "../support/not-here.ts";
import { firstCleanShot, shootablePages } from "./shootable.ts";

const cfg = loadConfig();
/** The first sample object with a plain text member: [id, member]. */
const target = (() => {
  for (const list of Object.values(SAMPLE_DATA.objects ?? {})) {
    for (const o of list as unknown as Array<Record<string, unknown>>) {
      const member = Object.keys(o).find((k) => !k.startsWith("$") && !k.includes(".") && typeof o[k] === "string" && !/^\d{4}-\d\d-\d\d/.test(o[k] as string));
      if (typeof o.$id === "string" && member) return [o.$id, member] as const;
    }
  }
  return undefined;
})();
const SKIP =
  NO_BUILD ??
  (shootablePages(cfg).length === 0 ? "this app has no mirrored content page with a sample-data entry that passes it no parameter" : undefined) ??
  (target ? undefined : "this app's sample data has no object with a text member to change");
let session: MirrorSession | undefined;

beforeAll(async () => {
  if (SKIP) return;
  expect(cfg.checkoutOverridden, "this test reads the configured checkout; run it without MIRROR_CHECKOUT").toBe(false);
  session = await openMirror();
}, 180_000);

afterAll(async () => {
  await session?.close();
}, 60_000);

describe("a shot starts from a fresh session (R1)", () => {
  it("a change committed in another browser context never reaches a shot: the PNG is byte-identical", async (ctx) => {
    if (SKIP) return notHere(ctx, SKIP);
    const clean = await firstCleanShot(cfg, session!);
    if ("none" in clean) return notHere(ctx, clean.none);
    const { request } = clean;
    const tab = await session!.open(`/?render=${request.page.name}&role=${request.role}`, { width: 1280, height: 900 });
    try {
      await tab.waitForFunction(() => document.documentElement.dataset.mirrorPage === "ready", null, { timeout: 90_000 });
      await tab.evaluate(([id, member]) => {
        const objects = window.__mirrorWorld!.objects;
        objects.set(id!, member!, "Dirty SPB-172");
        objects.commit();
      }, target!);
      expect(await tab.evaluate((key) => sessionStorage.getItem(key) !== null, SESSION_STORAGE_KEY), "the committed change is in the tab's session storage").toBe(true);
      const again = await session!.shoot(request);
      expect(again.png.equals(clean.shot.png), `${request.page.name}: the second shot is the first, byte for byte`).toBe(true);
    } finally {
      await tab.context().close();
    }
  }, 180_000);
});
