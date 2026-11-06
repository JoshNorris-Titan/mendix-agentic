// @vitest-environment node
/**
 * P1 follow-up — a shot does not depend on the renderer's speed (src/app/shot-core.ts → captureSettled),
 * on the mirror's own dev server (127.0.0.1) over the real checkout, read-only. Never the Mendix F5 app,
 * never a deployed environment.
 *
 * The flake it guards: Chromium's one-shot full-page capture (`captureBeyondViewport`) enlarges the view
 * for the copy, and a renderer fast enough re-composites a nested row mid-copy (±1 at its inputs'
 * corners) while a slow one does not, so a normal shot and a CPU-throttled shot of the same page
 * differed. The reproduction: CDP CPU throttling (20×) for the capture — ShootOptions.cpuThrottlingRate.
 *
 * Suite test (SPB-172): generalised from Titan Time's test/P1/shot-settled.browser.test.ts, which keeps
 * its own check of the page that showed the flake (against its committed reference) and that page's
 * viewport-rows check. What it picks from the app: the first page `shot` can take on its own that shoots
 * cleanly (./shootable.ts), viewed as its default role. No such page, or no build, is NOT RUN.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { diffPixels } from "../../../src/app/diff-core.ts";
import { openMirror, type MirrorSession } from "../../../src/app/shot-core.ts";
import { loadConfig } from "../../../src/config.ts";
import { NO_BUILD } from "../S4/build.ts";
import { notHere } from "../support/not-here.ts";
import { firstCleanShot, shootablePages } from "./shootable.ts";

const cfg = loadConfig();
const SKIP = NO_BUILD ?? (shootablePages(cfg).length === 0 ? "this app has no mirrored content page with a sample-data entry that passes it no parameter" : undefined);
let session: MirrorSession | undefined;

beforeAll(async () => {
  if (SKIP) return;
  expect(cfg.checkoutOverridden, "this test reads the configured checkout; run it without MIRROR_CHECKOUT").toBe(false);
  session = await openMirror();
}, 180_000);

afterAll(async () => {
  await session?.close();
}, 60_000);

describe("a shot does not depend on the renderer's speed", () => {
  it("a normal shot and a 20×-throttled shot of the page are the same pixels", async (ctx) => {
    if (SKIP) return notHere(ctx, SKIP);
    const clean = await firstCleanShot(cfg, session!);
    if ("none" in clean) return notHere(ctx, clean.none);
    const { request, shot: fast } = clean;
    const slow = await session!.shoot(request, { cpuThrottlingRate: 20 });
    expect(diffPixels(fast.png, slow.png).changed, `${request.page.name}: normal vs 20× CPU-throttled capture`).toBe(0);
    expect(fast.png.equals(slow.png), "byte for byte").toBe(true);
  }, 240_000);
});
