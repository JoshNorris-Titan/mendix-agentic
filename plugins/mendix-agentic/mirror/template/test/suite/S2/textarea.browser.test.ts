// @vitest-environment node
/**
 * S2 in a real browser: the TextArea's autosize height (an inline style the real widget measures
 * in the browser) against the real TextArea.js, in Chromium, via the page test/suite/S2/browser/.
 *
 * Playwright points ONLY at the mirror's own dev server (127.0.0.1, random port, started here
 * from vite.config.ts) — never the Mendix F5 app, never a deployed environment.
 */
import { resolve } from "node:path";
import { chromium, type Browser } from "playwright";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";

const cfg = loadConfig();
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

it("the mirror TextArea's inline height matches the real TextArea.js in Chromium (5 cases, 4 controls each)", async () => {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(`${base}test/suite/S2/browser/index.html`);
  await page.waitForFunction(() => window.__suiteS2textarea?.done === true, null, { timeout: 30_000 });
  const results = (await page.evaluate(() => window.__suiteS2textarea!.results)) as Record<
    string,
    { ok: boolean; oracleHeight: string; mirrorHeight: string; detail: string }
  >;
  expect(Object.keys(results)).toEqual(["taFiveShort", "taThreeLong", "taAutoGrow", "taAutoGrowShort", "taContentBox"]);
  for (const [name, r] of Object.entries(results)) {
    expect(r.ok, `${name}: oracle ${r.oracleHeight} mirror ${r.mirrorHeight} — ${r.detail}`).toBe(true);
  }
  // The cases really differ: 3 clamped rows < 5 rows < 7 grown rows.
  const px = (n: string) => parseFloat(results[n]!.oracleHeight);
  expect(px("taThreeLong")).toBeLessThan(px("taFiveShort"));
  expect(px("taFiveShort")).toBeLessThan(px("taAutoGrow"));
  expect(px("taAutoGrowShort")).toBeLessThan(px("taFiveShort"));
  expect(errors).toEqual([]);
  await page.close();
}, 60_000);
