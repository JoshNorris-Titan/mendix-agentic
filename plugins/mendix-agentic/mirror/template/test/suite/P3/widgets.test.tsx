/**
 * P3 — the two pluggable widgets M5 §3i's coverage table left unmodelled (ProgressBar, FileUploader),
 * each golden against its real `.mjs` in the app's build. The cases are in ./widgets.cases.tsx.
 *
 * A golden needs the app's build: the harness checks the build's Mendix version when it loads, and
 * the mirror's components read the build's system texts. An app that has never been built
 * (no deployment/model/metadata.json) has neither, so the whole file is NOT RUN there instead of
 * failing to load; a built app that does not ship one of the widgets skips that widget's cases.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();
const BUILD = resolve(cfg.checkout, "deployment", "model", "metadata.json");

if (existsSync(BUILD)) {
  await import("./widgets.cases.tsx");
} else {
  describe("P3 widget goldens", () => {
    it("ProgressBar and FileUploader against the real widgets", (ctx) => notHere(ctx, `the app has no build (${BUILD} is missing): there is no real widget or Mendix version to compare against — run the app once`));
  });
}
