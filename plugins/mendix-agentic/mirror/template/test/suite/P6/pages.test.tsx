/**
 * P6 — the page data comes from the MODEL, not from a transcription.
 *
 * Every microflow and nanoflow data source a mirrored page calls is answered by a flow the engine
 * GENERATED from the model (src/flows/codegen). A call the engine could not generate is a `stub`; a call
 * answered from the sample data's own `pages.<page>.dataSources` is a `binding` — a hand-written answer,
 * which the sample data has to declare. So, for every page with a sample entry: no stub, and no more binding answers than the
 * page's sample entry declares (none when it declares none). And every page parameter of a page that has a
 * sample entry is bound there, or the page cannot be shown with its data.
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/P6/pages.test.tsx. It picks from
 * the app it runs in, by property: the pages are the app's own registry (src/pages/registry.ts →
 * MIRRORED_PAGES; the sweep's test names are generated from it), the role each is viewed as is the
 * page's sample default, and the parameters are the page's model fixture (fixtures/model/<page>.json).
 * WHICH bindings an app may keep, and why, is the app's own list (its test/P6/pages.test.tsx), as are its
 * marker sweep, its parameter count and the content its pages show. An app with no build, no mirrored
 * page or no sample entry is NOT RUN.
 */
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { UserRole } from "../../../src/context.ts";
import { SAMPLE_DATA } from "../../../src/data/dataset.ts";
import { createWorld, installDocumentWorld } from "../../../src/data/world.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import type { Rendered } from "../../golden/harness.ts";
import { NO_BUILD } from "../S4/build.ts";
import { notHere } from "../support/not-here.ts";

const defaultRoleOf = (page: string): UserRole => SAMPLE_DATA.pages[page]?.defaultRole ?? SAMPLE_DATA.defaultRole;
/** The pages the sample data covers (`pages.<page>`): an app adds entries page by page. */
const COVERED = MIRRORED_PAGES.filter((p) => SAMPLE_DATA.pages[p.name] !== undefined);
/** How many binding answers a page's sample entry declares (`pages.<page>.dataSources`). */
const declaredBindings = (page: string): number => Object.keys(SAMPLE_DATA.pages[page]?.dataSources ?? {}).length;

let mounted: Rendered | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
  installDocumentWorld(undefined);
  history.replaceState(null, "", "/");
  document.body.innerHTML = ""; // a popup portals its window and underlay into <body>
});

describe("the data comes from the model: generated flows, not hand-written bindings", () => {
  // Pages with a sample entry only: an app adds sample data page by page, and a page without it is not yet
  // claimed to show its data (its data sources show loud markers instead).
  if (COVERED.length === 0) {
    it("every flow call on a page with sample data is generated", (ctx) => notHere(ctx, "no mirrored page has a sample-data entry (fixtures/data/sample.json → pages)"));
  }
  for (const p of COVERED) {
    it(`${p.name} — every flow call is generated, except the bindings its sample entry declares`, { timeout: 60_000 }, async (ctx) => {
      if (NO_BUILD) return notHere(ctx, NO_BUILD);
      // Loaded on first use: they read the checkout's build, which an app with no build need not have.
      const { loadPage } = await import("../../../src/pages/pages.ts");
      const { render } = await import("../../golden/harness.ts");
      const world = createWorld(SAMPLE_DATA);
      installDocumentWorld(world);
      history.replaceState(null, "", `/?role=${defaultRoleOf(p.name)}`);
      const Page = await loadPage(p.name);
      mounted = await render(createElement(Page));
      const flows = world.status().flows;
      expect(flows.stub, `${p.name}: a stubbed flow call (the engine generated no flow for it)`).toBe(0);
      const allowed = declaredBindings(p.name);
      if (allowed === 0) expect(flows.binding, `${p.name} declares no binding in its sample entry, so no call may be answered by one`).toBe(0);
      else expect(flows.binding, `${p.name} may use at most the ${allowed} binding(s) its sample entry declares`).toBeLessThanOrEqual(allowed);
    });
  }

  it("every page parameter of every page with sample data is bound", (ctx) => {
    if (COVERED.length === 0) return notHere(ctx, "no mirrored page has a sample-data entry (fixtures/data/sample.json → pages)");
    // The fixtures are the seed's own output for each page, so this reads the model's parameter list
    // without the disk reader (which needs node:sqlite, and so cannot run in jsdom).
    const fixtures = import.meta.glob<{ parameters?: Array<{ name: string }> }>("../../../fixtures/model/*.json", { eager: true, import: "default" });
    const missing: string[] = [];
    let seen = 0;
    for (const p of COVERED) {
      const fixture = fixtures[`../../../fixtures/model/${p.name}.json`];
      expect(fixture, `no model fixture for ${p.name}`).toBeDefined();
      for (const param of fixture!.parameters ?? []) {
        seen++;
        if (SAMPLE_DATA.pages[p.name]?.parameters?.[param.name] === undefined) missing.push(`${p.name}.${param.name}`);
      }
    }
    if (seen === 0) return notHere(ctx, `none of the ${COVERED.length} page(s) with sample data takes a parameter`);
    expect(missing).toEqual([]);
  });
});
