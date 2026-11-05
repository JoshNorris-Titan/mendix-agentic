/**
 * The suite's tests run in every app's mirror and pick what they check from that app (a page, a role, a
 * stylesheet rule). When an app has nothing suitable, the test is NOT RUN, never passed (SPB-164):
 *
 *   it("…", (ctx) => {
 *     const page = mirroredPages().find((p) => p.parameter);
 *     if (!page) return notHere(ctx, "no mirrored page takes a parameter");
 *     …
 *   });
 *
 * `notHere` prints `NOT RUN: <test>: <reason>` (scripts/verify.mjs counts these as not run) and skips the
 * test with the reason as its note. For a whole block, `describe.skipIf(!x)` loses the reason: prefer a
 * per-test `notHere`, or `notHereAll(reason)` from a `beforeAll`-free top-level check.
 */
import type { TestContext } from "vitest";

export function notHere(ctx: TestContext, reason: string): never {
  console.log(`NOT RUN: ${ctx.task.name}: ${reason}`);
  return ctx.skip(reason);
}
