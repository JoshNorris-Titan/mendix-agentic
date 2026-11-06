// @vitest-environment node
/**
 * A temporary copy of the checkout (src/app/checkout-copy.ts) names the same build Mendix version as
 * the real checkout (SPB-174). Studio Pro 11.15 writes no deployment/web/rollup.config.mjs: its
 * version is in deployment/web/dist/chunks' file names; 11.12's is in deployment/variables.gradle.
 * Before the fix the copy carried rollup.config.mjs only, so every shot of a copy of an 11.15 build
 * was refused as a version mismatch. NOT RUN when the real checkout itself cannot name a version
 * (never built).
 */
import { afterAll, describe, expect, it } from "vitest";
import { copyCheckout, realConfig, removeCopy } from "../../../src/app/checkout-copy.ts";
import { readBuildInstallVersion } from "../../../src/config.ts";
import { notHere } from "../support/not-here.ts";

let copy: string | undefined;
afterAll(() => removeCopy(copy));

describe("a temporary checkout copy", () => {
  it("reads the build's Mendix version as the real checkout does", (ctx) => {
    let real: { version: string; source: string };
    try {
      real = readBuildInstallVersion(realConfig().realCheckout);
    } catch (e) {
      return notHere(ctx, `the real checkout cannot name its build's Mendix version either: ${(e as Error).message}`);
    }
    copy = copyCheckout("copy-version");
    expect(readBuildInstallVersion(copy).version).toBe(real.version);
  });
});
