/**
 * Whether this app has been BUILT (run once in Studio Pro), which most of the suite's S3 / S4 tests
 * need: the engine's system texts (src/components/systemTexts.ts) and the client environment read
 * the checkout's deployment/web/index.js, and the golden harness's version check reads
 * deployment/model/metadata.json. A test module that needs them fails to LOAD without them, so such a
 * test file is a thin guard that loads its cases only on a built app:
 *
 *   await casesWhenBuilt("caption templates", () => import("./caption-template.cases.tsx"));
 *
 * On an app with no build it registers one test that is NOT RUN with the reason.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();

/** Why this app's build is not usable, or undefined when it is. */
export const NO_BUILD: string | undefined = (() => {
  const need = [resolve(cfg.checkout, "deployment", "web", "index.js"), resolve(cfg.checkout, "deployment", "model", "metadata.json")];
  const missing = need.filter((p) => !existsSync(p));
  return missing.length ? `the app has not been built (no ${missing.join(", ")}): run it once in Studio Pro` : undefined;
})();

/** Loads the cases module on a built app; otherwise one NOT RUN test named `what`. */
export async function casesWhenBuilt(what: string, load: () => Promise<unknown>): Promise<void> {
  if (NO_BUILD) {
    const reason = NO_BUILD;
    it(what, (ctx) => notHere(ctx, reason));
    return;
  }
  await load();
}
