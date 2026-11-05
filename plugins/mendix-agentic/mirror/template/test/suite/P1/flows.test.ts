/**
 * P1 step 2 — D7's flow registry (src/flows/registry.ts), the binding adapter, the arguments, and the
 * runtime calling through `flows.call`. The cases are in ./flows.cases.ts, on the synthetic app in
 * ./sample.ts.
 *
 * The runtime they drive imports the mirror's components, which read the client's system texts from
 * the app's build (deployment/web/index.js). An app that has never been built has none, so the file
 * is NOT RUN there instead of failing to load.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, vi } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { notHere } from "../support/not-here.ts";

// The synthetic `Sample` module (./sample.ts) next to the app's own domain model and enumerations.
vi.mock("../../../fixtures/domain/index.ts", async (orig) => (await import("./sample.ts")).withSampleDomain(await orig()));
vi.mock("../../../fixtures/data/enumerations.json", async (orig) => (await import("./sample.ts")).withSampleEnumerations(await orig()));

const BUILD = resolve(loadConfig().checkout, "deployment", "web", "index.js");

if (existsSync(BUILD)) {
  await import("./flows.cases.ts");
} else {
  describe("the flow registry and the runtime calling through it", () => {
    it("every case", (ctx) => notHere(ctx, `the app has no build (${BUILD} is missing): the runtime reads the build's system texts — run the app once`));
  });
}
