// @vitest-environment node
/**
 * S0 spikes under `vite dev`, checked with Playwright against the MIRROR'S OWN dev server only
 * (127.0.0.1, random port, started here from vite.config.ts). Never the Mendix F5 app, never a
 * deployed environment.
 *
 * Also proves, from the dev server's own resolver, that the real widgets' `react`, `react-dom`
 * and `big.js` imports resolve to this repo's single copy (the dedupe) and that `mendix/…`
 * resolves into the Mendix install (the alias).
 *
 * Each page must load exactly once. A second main-frame navigation means the dev server reloaded
 * the page mid-run (e.g. its dependency optimizer re-ran), and results read afterwards would come
 * from a half-finished second run — so it fails here, by name. See vite.config.ts → cacheDir for
 * the one cause of that seen so far (servers sharing one optimizer cache).
 *
 * What it checks is picked from this app: the real widgets from the build's deployment path
 * (Datagrid.mjs, Badge.mjs, Image.mjs) are checked where the build has them, and `/` must land on the
 * page src/app/landing.ts picks from the app's navigation profile. A case with nothing to check here is
 * NOT RUN with the reason.
 */
import { existsSync, readdirSync } from "node:fs";
import { relative, resolve } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isInside, loadConfig } from "../../../src/config.ts";
import { landing } from "../../../src/app/landing.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { notHere } from "../support/not-here.ts";
import { serverCacheRoot } from "../../../vite.config.ts";
import { pathForPage } from "../../../src/app/routes.ts";
import { NAVIGATION } from "../../../src/data/home.ts";

const cfg = loadConfig();

/** The deployment-path widgets the spike page renders, and whether this app's build has each. */
const DEPLOYMENT_SPIKES: Record<string, boolean> = {
  "Datagrid.mjs": existsSync(resolve(cfg.deploymentWidgets, "com/mendix/widget/web/datagrid/Datagrid.mjs")),
  "Badge.mjs": existsSync(resolve(cfg.deploymentWidgets, "com/mendix/widget/custom/badge/Badge.mjs")),
  "Image.mjs": existsSync(resolve(cfg.deploymentWidgets, "com/mendix/widget/web/image/Image.mjs")),
};
const CORE_SPIKES = ["golden: Container div", "golden: Text non-empty", "golden: Text empty", "DataView", "TextBox"];

/** Every widget module the build ships (for the resolution check), Datagrid.mjs first when there is one. */
function deploymentWidgetModules(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(resolve(dir, e.name));
      else if (e.name.endsWith(".mjs")) out.push(resolve(dir, e.name));
    }
  };
  if (existsSync(cfg.deploymentWidgets)) walk(cfg.deploymentWidgets);
  return out.sort((a, b) => Number(b.endsWith("Datagrid.mjs")) - Number(a.endsWith("Datagrid.mjs")));
}

let server: ViteDevServer;
let browser: Browser;
let base: string;

beforeAll(async () => {
  server = await createServer({
    configFile: resolve(cfg.uiRoot, "vite.config.ts"),
    root: cfg.uiRoot,
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  });
  await server.listen();
  base = server.resolvedUrls!.local[0]!;
  expect(base).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
  browser = await chromium.launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

/** Counts main-frame navigations: 1 after the first goto; more means the page was reloaded. */
function countNavigations(page: Page): () => string[] {
  const urls: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) urls.push(frame.url());
  });
  return () => urls;
}

async function resolveFrom(id: string, importer: string): Promise<string> {
  const r = await server.environments.client.pluginContainer.resolveId(id, importer);
  if (!r) throw new Error(`could not resolve ${id} from ${importer}`);
  return r.id.split("?")[0]!;
}

// The first resolutions warm the dev server's resolver: seconds under a parallel run.
describe("vite dev: resolution", { timeout: 30_000 }, () => {
  const textBox = resolve(cfg.mendixWidgets, "TextBox.js");
  /** A widget from the build's deployment path (the Data grid 2 where the build has one). */
  const deployed = deploymentWidgetModules().find((f) => !f.includes("plotly"));
  const uiModules = resolve(cfg.uiRoot, "node_modules");

  async function expectSharedCopies(importer: string, ids: readonly string[]): Promise<void> {
    for (const id of ids) {
      const got = await resolveFrom(id, importer);
      expect(isInside(uiModules, got), `${id} from ${importer} → ${got}`).toBe(true);
    }
  }

  it("the install's widgets' react / react/jsx-runtime / big.js resolve to this repo's single copy", async () => {
    await expectSharedCopies(textBox, ["react", "react/jsx-runtime", "big.js"]);
  });

  it("the build's own widgets' react / react-dom / big.js resolve to this repo's single copy", async (ctx) => {
    if (!deployed) notHere(ctx, `this app's build ships no pluggable widget code (${cfg.deploymentWidgets})`);
    await expectSharedCopies(deployed!, ["react", "react-dom", "big.js"]);
  });

  it("mendix/… resolves into the Mendix install, not the typings package (from the install's widgets)", async () => {
    const got = await resolveFrom("mendix/filters/builders", textBox);
    expect(isInside(cfg.mendixPackage, got), got).toBe(true);
  });

  it("mendix/… resolves into the Mendix install from the build's own widgets too", async (ctx) => {
    if (!deployed) notHere(ctx, `this app's build ships no pluggable widget code (${cfg.deploymentWidgets})`);
    const got = await resolveFrom("mendix/filters/builders", deployed!);
    expect(isInside(cfg.mendixPackage, got), `${relative(cfg.deploymentWidgets, deployed!)} → ${got}`).toBe(true);
  });
});

describe("vite dev: optimizer cache", () => {
  it("each dev server gets its own optimizer cache, removed when it closes", async () => {
    const root = serverCacheRoot(cfg.uiRoot);
    const mine = server.config.cacheDir;
    expect(isInside(root, mine), mine).toBe(true);
    const other = await createServer({
      configFile: resolve(cfg.uiRoot, "vite.config.ts"),
      root: cfg.uiRoot,
      logLevel: "error",
      server: { host: "127.0.0.1", port: 0, strictPort: false },
    });
    const theirs = other.config.cacheDir;
    expect(isInside(root, theirs), theirs).toBe(true);
    expect(theirs).not.toBe(mine);
    expect(existsSync(theirs)).toBe(true);
    await other.close();
    expect(existsSync(theirs)).toBe(false);
    expect(existsSync(mine)).toBe(true);
  }, 60_000);
});

describe("vite dev: pages", () => {
  it("serves the app at / — a real page, not a blank shell", async (ctx) => {
    if (!MIRRORED_PAGES.length) notHere(ctx, "this app's mirror has no mirrored page for / to open");
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    const navigations = countNavigations(page);
    await page.goto(base);
    await page.waitForFunction(() => document.documentElement.dataset.mirrorChrome === "ready", null, { timeout: 15_000 });
    // `/` used to be a blank shell whose iframe held the page. Since 2026-09-17 it IS the page:
    // one document, the landing page in #root (src/app/landing.ts) and the mirror's chrome in a
    // shadow root beside it. So the title is the page's and #root is not empty.
    expect(await page.title(), "the page's title, not the mirror's").not.toBe(cfg.instance);
    expect(await page.locator("#root").innerHTML(), "the page renders in #root").not.toBe("");
    expect(await page.evaluate(() => document.getElementById("mirror-chrome")?.shadowRoot !== null), "the chrome is in a shadow root").toBe(true);
    // Two frame navigations, and the second must be the SAME-DOCUMENT `replaceState` that writes the
    // landing page into the URL (src/app/boot.tsx) — never a reload, which would throw the session
    // away before anyone had touched it.
    const seen = navigations();
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(base);
    // And the landing page is the NAVIGATION PROFILE's home page, read from the model
    // (fixtures/data/navigation.json) — usually the login screen. Not "some page": opening the mirror
    // on the app's own first screen is the whole point of src/app/landing.ts. Where the mirror does
    // not have that page, landing.ts's own fallback (it names the wanted page in `insteadOf`) opens.
    const home = NAVIGATION.home && "page" in NAVIGATION.home ? NAVIGATION.home.page : undefined;
    const land = landing(undefined);
    if (home && !land.insteadOf) expect(land.page, "a mirrored home page is where / lands").toBe(home);
    expect(seen[1], "the URL gains the landing page as a PATH (/<Module>/<Page>), in place").toBe(new URL(pathForPage(land.page), base).href);
    expect(await page.evaluate(() => performance.getEntriesByType("navigation").length), "one document load, not two").toBe(1);
    expect(errors).toEqual([]);
    await page.close();
  }, 30_000);

  /** The spike page's results, from one load of it (shared by the two cases below). */
  type SpikeRun = {
    results: Record<string, { ok: boolean; detail: string; error?: string }>;
    skipped: Record<string, string>;
    errors: string[];
    navigations: string[];
    datagrids: number;
  };
  let spikeRun: Promise<SpikeRun> | undefined;
  function runSpikePage(): Promise<SpikeRun> {
    spikeRun ??= (async () => {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      const navigations = countNavigations(page);
      await page.goto(`${base}test/suite/S0/spike/index.html`);
      await page.waitForFunction(() => window.__suiteSpike?.done === true, null, { timeout: 30_000 });
      const { results, skipped } = (await page.evaluate(() => ({ results: window.__suiteSpike!.results, skipped: window.__suiteSpike!.skipped }))) as Pick<SpikeRun, "results" | "skipped">;
      const datagrids = await page.locator("[data-spike='Datagrid.mjs'] .widget-datagrid").count();
      await page.close();
      return { results, skipped, errors, navigations: navigations(), datagrids };
    })();
    return spikeRun;
  }

  it("the spike page renders the install's widgets and the golden cases pass in Chromium", async () => {
    const run = await runSpikePage();
    expect(run.navigations, "the spike page was reloaded mid-run: results would be from a second, partial run").toHaveLength(1);
    const has = (k: string) => DEPLOYMENT_SPIKES[k] === true;
    // Every spike in the page's own order; a deployment widget runs exactly where the build has it.
    expect(Object.keys(run.results)).toEqual([
      ...(has("Datagrid.mjs") ? ["Datagrid.mjs"] : []),
      ...CORE_SPIKES,
      ...(has("Badge.mjs") ? ["Badge.mjs"] : []),
      ...(has("Image.mjs") ? ["Image.mjs"] : []),
    ]);
    expect(Object.keys(run.skipped).sort()).toEqual(Object.keys(DEPLOYMENT_SPIKES).filter((k) => !has(k)).sort());
    for (const name of CORE_SPIKES) {
      const r = run.results[name]!;
      expect(r.ok, `${name}: ${r.detail} ${r.error ?? ""}`).toBe(true);
    }
    expect(run.errors).toEqual([]);
  }, 60_000);

  it("the spike page renders the build's own widgets (deployment path) in Chromium", async (ctx) => {
    const ran = Object.keys(DEPLOYMENT_SPIKES).filter((k) => DEPLOYMENT_SPIKES[k]);
    if (!ran.length) notHere(ctx, `this app's build has none of ${Object.keys(DEPLOYMENT_SPIKES).join(", ")} (${cfg.deploymentWidgets})`);
    const run = await runSpikePage();
    for (const name of ran) {
      const r = run.results[name];
      expect(r?.ok, `${name}: ${r?.detail} ${r?.error ?? ""}`).toBe(true);
    }
    expect(run.datagrids).toBe(DEPLOYMENT_SPIKES["Datagrid.mjs"] ? 1 : 0);
    expect(run.errors).toEqual([]);
  }, 60_000);
});
