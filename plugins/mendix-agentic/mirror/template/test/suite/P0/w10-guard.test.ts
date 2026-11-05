// @vitest-environment node
/**
 * P0 — the W10 guard (src/expr/compiled-files.ts). *Deploy for Eclipse* deletes the build's
 * pre-bundle output (`deployment/web/pages/`, `layouts/`, `widgets/`) after bundling it into
 * `dist/` (M5 plan §3j W10). Every reader of the compiled pages must then FAIL, naming W10 — not
 * skip, and not answer from what is left.
 *
 * The broken states are built as small fake `deployment/web` folders in the OS temp folder (never
 * a checkout); the healthy state is the configured checkout itself, read-only.
 */
import { existsSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { notHere } from "../support/not-here.ts";
import { indexCompiledSources } from "../../../src/app/blast.ts";
import { configFor, removeCopy } from "../../../src/app/checkout-copy.ts";
import { loadConfig } from "../../../src/config.ts";
import { gateTableStaleness } from "../../../src/data/gates-build.ts";
import { COMPILED_GATES } from "../../../src/data/gates.ts";
import {
  assertCompiledOutput,
  checkCompiledOutput,
  compiledFileNames,
  CompiledOutputMissing,
  compiledSource,
  readCompiledFile,
  readCompiledFileIfAny,
} from "../../../src/expr/compiled-files.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { checkStale, staleExit } from "../../../translator/patch/stale.ts";

const cfg = loadConfig();
const NEVER_BUILT = "the checkout has never been built by Studio Pro (no deployment/web/ folder): run the app once (F5)";
const PAGE = `export const x = <$Text $widgetId={"p.Sample.A.text1"} class={"mx-name-text1"} />;\n`;

const temps: string[] = [];
afterAll(() => temps.forEach((t) => removeCopy(t)));

/** A fake checkout in the OS temp folder: `files` are paths under deployment/web → content. */
function fakeCheckout(files: Record<string, string>): { checkout: string; web: string } {
  const checkout = mkdtempSync(resolve(tmpdir(), "mirror-p0-w10-"));
  temps.push(checkout);
  const web = join(checkout, "deployment", "web");
  mkdirSync(web, { recursive: true });
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(join(web, rel, ".."), { recursive: true });
    writeFileSync(join(web, rel), content);
  }
  return { checkout, web };
}

/** A sound build: pages/ = dist/pages/, a layout, a widget. */
const SOUND = {
  "pages/Sample.A.js": PAGE,
  "pages/Sample.B.js": PAGE,
  "dist/pages/Sample.A.js": "bundled",
  "dist/pages/Sample.B.js": "bundled",
  "layouts/Atlas_Core.PopupLayout.js": PAGE,
  "widgets/x.mjs": "",
};

/** What main2 looked like after Deploy for Eclipse (2026-09-14): the bundle, and nothing before it. */
const DEPLOYED_FOR_ECLIPSE = { "dist/pages/Sample.A.js": "bundled", "dist/pages/Sample.B.js": "bundled", "index.js": "" };

describe("P0 — the W10 rule", () => {
  it("the configured checkout passes (a normal build keeps pages/, layouts/ and widgets/)", (ctx) => {
    // A checkout Studio Pro never built has no deployment/web/ at all: nothing to judge. A build with any of it
    // there (dist/ included) is judged in full.
    if (!existsSync(cfg.deploymentWeb)) return notHere(ctx, NEVER_BUILT);
    expect(checkCompiledOutput(cfg.deploymentWeb)).toEqual([]);
    expect(compiledFileNames(cfg.deploymentWeb, "pages").length).toBeGreaterThan(0);
  });

  it("a Deploy for Eclipse build fails, naming W10 and F5", () => {
    const { web } = fakeCheckout(DEPLOYED_FOR_ECLIPSE);
    expect(checkCompiledOutput(web)).toEqual([
      "no deployment/web/pages/ folder",
      "deployment/web/dist/pages/ holds 2 bundled page(s) — the build ran, and its pre-bundle output was removed",
      "deployment/web/layouts/ is missing or empty",
      "deployment/web/widgets/ is missing or empty",
    ]);
    expect(() => assertCompiledOutput(web)).toThrow(CompiledOutputMissing);
    expect(() => assertCompiledOutput(web)).toThrow(/W10: .*Deploy for Eclipse deletes deployment\/web\/pages\/.*F5/);
  });

  it("an empty pages/ (only .keep) fails", () => {
    const { web } = fakeCheckout({ "pages/.keep": "", "layouts/L.js": PAGE, "widgets/x.mjs": "" });
    expect(checkCompiledOutput(web)).toEqual(["deployment/web/pages/ holds no compiled page (*.js)"]);
  });

  it("a partial pages/ — a page bundled in dist/pages/ but absent from pages/ — fails and names it", () => {
    const { web } = fakeCheckout({ ...SOUND, "dist/pages/Sample.C.js": "bundled" });
    expect(checkCompiledOutput(web)).toEqual(["deployment/web/dist/pages/ holds 1 page(s) that pages/ lacks: Sample.C.js"]);
  });

  it("pages/ OLDER than dist/pages/ passes — that is every healthy build (Studio Pro rewrites only changed pages)", () => {
    const { web } = fakeCheckout(SOUND);
    const july = new Date("2026-07-25T18:19:08Z");
    for (const f of ["pages/Sample.A.js", "pages/Sample.B.js", "layouts/Atlas_Core.PopupLayout.js"]) utimesSync(join(web, f), july, july);
    expect(checkCompiledOutput(web)).toEqual([]);
  });

  it("a copy with no dist/pages/ (src/app/checkout-copy.ts) is judged on pages/, layouts/ and widgets/ alone", () => {
    const { web } = fakeCheckout({ "pages/Sample.A.js": PAGE, "layouts/L.js": PAGE, "widgets/x.mjs": "" });
    expect(checkCompiledOutput(web)).toEqual([]);
  });
});

describe("P0 — every guarded reader fails on a W10 build instead of reading around it", () => {
  const w10 = /W10/;

  it("compiled-files.ts: names, source, parse — and IfAny throws rather than answering 'not in the build'", () => {
    const { web } = fakeCheckout(DEPLOYED_FOR_ECLIPSE);
    expect(() => compiledFileNames(web, "pages")).toThrow(w10);
    expect(() => compiledFileNames(web, "layouts")).toThrow(w10);
    expect(() => compiledSource(web, "pages/Sample.A.js")).toThrow(w10);
    expect(() => readCompiledFile(web, "pages/Sample.A.js")).toThrow(w10);
    expect(() => readCompiledFileIfAny(web, "pages/Sample.A.js")).toThrow(w10);
  });

  it("with a sound build, a page the build lacks is an error for the reader and undefined for IfAny", () => {
    const { web } = fakeCheckout(SOUND);
    expect(readCompiledFile(web, "pages/Sample.A.js").page).toBe("Sample.A");
    expect(() => readCompiledFile(web, "pages/Sample.Z.js")).toThrow(/the build has no pages\/Sample.Z\.js/);
    expect(readCompiledFileIfAny(web, "pages/Sample.Z.js")).toBeUndefined();
  });

  it("blast's reach index throws (it used to read a missing pages/ as no page at all)", () => {
    const { checkout } = fakeCheckout(DEPLOYED_FOR_ECLIPSE);
    expect(() => indexCompiledSources(checkout)).toThrow(w10);
  });

  it("the gate table's staleness (the banner) throws", () => {
    const { checkout } = fakeCheckout(DEPLOYED_FOR_ECLIPSE);
    expect(() => gateTableStaleness(COMPILED_GATES, checkout)).toThrow(w10);
  });

  it("stale: every page CANNOT CHECK, with the W10 reason (exit 2)", () => {
    const { checkout } = fakeCheckout(DEPLOYED_FOR_ECLIPSE);
    // Every mirrored page; an app that mirrors none yet is checked on the fake build's own two pages instead.
    const r = checkStale(configFor(checkout), MIRRORED_PAGES.length > 0 ? {} : { pages: ["Sample.A", "Sample.B"] });
    expect(r.pages.length).toBeGreaterThan(0);
    for (const p of r.pages) {
      expect(p.status).toBe("cannot-check");
      expect(p.problems.join("\n")).toMatch(/W10: .*F5/);
    }
    expect(staleExit(r)).toBe(2);
  });
});
