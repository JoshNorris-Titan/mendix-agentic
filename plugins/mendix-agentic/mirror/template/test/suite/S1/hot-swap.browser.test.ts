// @vitest-environment node
/**
 * S1 under `vite dev`, driven by Playwright against the MIRROR'S OWN dev server only
 * (127.0.0.1, random port), with MIRROR_CHECKOUT pointed at a temporary copy of the checkout.
 * Never the Mendix F5 app, never a deployed environment.
 *
 * Acceptance 3: editing one colour rule in the copy's theme SCSS
 *   (a) changes the probe texts' computed colour within 5 s, without a reload;
 *   (b) makes css:verify report CHANGED, listing exactly that one file.
 * Plus: the two sheets are served in the client's order, byte-faithful; fonts/resources resolve
 * from the checkout; the theme's fonts load from the checkout (Inter from the local cache, where the
 * theme imports it) and nothing is fetched off-host.
 *
 * The suite's copy (SPB-164): the rule, the fonts and the resource files are picked from THIS app's
 * theme and build (./theme-picks.ts → pickColourRule: a class whose one compiled rule sets only its
 * colour, written once in one input), and the probe page renders two texts carrying that class.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { resolve } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rewriteInterImport } from "../../../theme/inter.ts";
import type { MirrorThemeStatus } from "../../../theme/vite-plugin.ts";
import { verifyCss, type CssVerifyResult } from "../../../theme/verify.ts";
import { notHere } from "../support/not-here.ts";
import { configFor, copyCheckout, readInCopy, realConfig, removeCopy, writeInCopy } from "./checkout-copy.ts";
import { editedReason, editedSinceCompile, localFontFaces, pickColourRule } from "./theme-picks.ts";

const real = realConfig();
/** The rule this file edits, picked from the real checkout's theme (read-only). */
const BUILT = existsSync(resolve(real.realCheckout, "deployment", "web", "dist", "widgets.css"));
const PICK = BUILT ? pickColourRule(real.realCheckout) : undefined;
const NO_RULE = BUILT
  ? "this app's theme has no class styled by exactly one compiled `color` rule written once in one input"
  : "this app's checkout has no build output (deployment/web/dist/widgets.css): run the app once (F5) to build it";
const CUSTOM = PICK?.rel ?? "";
const EDITED_COLOUR = "rgb(11, 22, 33)";

let copy: string;
let server: ViteDevServer;
let browser: Browser;
let page: Page;
let base: string;
const previousOverride = process.env.MIRROR_CHECKOUT;
const offHost: string[] = [];
const pageErrors: string[] = [];
const fontRequests: string[] = [];

async function status(): Promise<MirrorThemeStatus> {
  return (await (await fetch(`${base}@mirror/status.json`)).json()) as MirrorThemeStatus;
}

async function waitFor<T>(what: string, probe: () => Promise<T | undefined>, timeoutMs = 15_000): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const v = await probe();
    if (v !== undefined) return v;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

const sha1 = (text: string) => createHash("sha1").update(text).digest("hex");

/**
 * The compile of exactly `content` in `rel`: the pipeline is settled (nothing compiling,
 * debouncing or queued) and the last compile that `rel` triggered read that content. Not "some
 * newer version" — a compile triggered by an earlier edit, still in flight when this edit was
 * written, can never satisfy it.
 */
async function waitForCompileOf(rel: string, content: string): Promise<MirrorThemeStatus> {
  const want = sha1(content);
  let last: MirrorThemeStatus | undefined;
  try {
    return await waitFor(`the compile of ${rel} @ ${want.slice(0, 8)}`, async () => {
      last = await status();
      return last.theme.settled && last.theme.inputs[rel] === want ? last : undefined;
    });
  } catch (err) {
    throw new Error(`${(err as Error).message}; last status history: ${JSON.stringify(last?.theme.history)}`);
  }
}

/** The page shows the server's latest theme, which is `version` or newer, and nothing is in flight. */
async function waitForPageAt(version: number): Promise<void> {
  await waitFor(`the page to show theme v${version} or later`, async () => {
    const [st, shown] = await Promise.all([status(), page.evaluate(() => document.documentElement.dataset.mirrorThemeVersion)]);
    return st.theme.settled && st.theme.version >= version && shown === String(st.theme.version) ? true : undefined;
  });
}

/** GET with the path sent exactly as written. */
function rawStatus(path: string): Promise<number> {
  const { hostname, port } = new URL(base);
  return new Promise((ok, fail) => {
    const req = request({ hostname, port, path, method: "GET" }, (res) => {
      res.resume();
      ok(res.statusCode ?? 0);
    });
    req.on("error", fail);
    req.end();
  });
}

const colour = (p: Page, name: string) =>
  p.evaluate((n) => {
    const el = document.querySelector(`.mx-name-${n}`);
    return el ? getComputedStyle(el).color : null;
  }, name);

/** Files under `dir` (checkout-relative, forward slashes), sorted; `deep` walks sub-folders. */
function filesIn(checkout: string, dir: string, deep: boolean, keep: (name: string) => boolean = () => true): string[] {
  const out: string[] = [];
  const walk = (rel: string) => {
    let entries;
    try {
      entries = readdirSync(resolve(checkout, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of [...entries].sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.isDirectory()) {
        if (deep) walk(`${rel}/${e.name}`);
      } else if (e.isFile() && keep(e.name)) out.push(`${rel}/${e.name}`);
    }
  };
  walk(dir);
  return out;
}

beforeAll(async () => {
  if (!PICK) return;
  // with deployment/web/widgets too: Vite's dependency scan crawls every page
  copy = copyCheckout("dev", { widgets: true });
  process.env.MIRROR_CHECKOUT = copy;
  server = await createServer({
    configFile: resolve(real.uiRoot, "vite.config.ts"),
    root: real.uiRoot,
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  });
  await server.listen();
  base = server.resolvedUrls!.local[0]!;
  expect(base).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
  browser = await chromium.launch();
  page = await browser.newPage();
  page.on("request", (req) => {
    const u = new URL(req.url());
    if (u.hostname !== "127.0.0.1" && u.protocol !== "data:") offHost.push(req.url());
    if (u.pathname.startsWith("/@mirror/inter/")) fontRequests.push(u.pathname);
  });
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") pageErrors.push(m.text());
  });
}, 120_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
  if (previousOverride === undefined) delete process.env.MIRROR_CHECKOUT;
  else process.env.MIRROR_CHECKOUT = previousOverride;
  removeCopy(copy);
});

describe("stylesheet pipeline under vite dev (temporary copy)", () => {
  it("the dev server compiles the copy, not the real checkout", async (ctx) => {
    if (!PICK) return notHere(ctx, NO_RULE);
    const s = await waitFor("first compile", async () => {
      const st = await status();
      return st.theme.version > 0 && st.watching ? st : undefined;
    });
    expect(s.checkout).toBe(copy);
    expect(s.checkoutOverridden).toBe(true);
    expect(s.theme.ok, s.theme.error ?? "").toBe(true);
    // the serve-time rewrite replaced exactly the Google Inter imports the compiled theme has (Atlas's own theme has none)
    expect(s.theme.interRewritten).toBe(rewriteInterImport(readFileSync(resolve(copy, "theme-cache/web/theme.compiled.css"), "utf8")).rewritten);
    expect(s.theme.remoteUrls).toEqual([]);
  }, 30_000);

  it("serves widgets.css byte for byte, and the theme = the compiled bytes with only the Inter import rewritten", async (ctx) => {
    if (!PICK) return notHere(ctx, NO_RULE);
    const widgets = Buffer.from(await (await fetch(`${base}@mirror/dist/widgets.css`)).arrayBuffer());
    expect(widgets.equals(readFileSync(resolve(copy, "deployment/web/dist/widgets.css")))).toBe(true);
    // the dev server compiles the copy's CURRENT sources: equal to Studio Pro's file only when nothing was edited since
    const edited = editedSinceCompile(real.realCheckout);
    if (edited.length > 0) return notHere(ctx, editedReason(edited));
    const res = await fetch(`${base}@mirror/theme.css?v=anything`);
    expect(res.headers.get("content-type")).toBe("text/css; charset=utf-8");
    const served = await res.text();
    const studioPro = readFileSync(resolve(copy, "theme-cache/web/theme.compiled.css"), "utf8");
    expect(served).toBe(rewriteInterImport(studioPro).css);
  });

  it("resolves the sheets' fonts and resources from the checkout, and refuses to escape it", async (ctx) => {
    if (!PICK) return notHere(ctx, NO_RULE);
    const ok = async (path: string, file: string) => {
      const r = await fetch(`${base}${path}`);
      expect(r.status, path).toBe(200);
      expect(Buffer.from(await r.arrayBuffer()).equals(readFileSync(resolve(copy, file))), path).toBe(true);
    };
    const url = (rel: string, from: string) => rel.slice(from.length).split("/").map(encodeURIComponent).join("/");
    // One file of each folder the sheets reach, picked from this app's build.
    const font = filesIn(copy, "deployment/web/fonts", false)[0];
    const resource = filesIn(copy, "deployment/web/resources", false)[0];
    const nested = filesIn(copy, "deployment/web/resources", true).find((f) => f.split("/").length > 4);
    const asset = filesIn(copy, "deployment/web/dist/com", true, (n) => !/\.(m?js|css|map)$/i.test(n))[0];
    const picked = { font, resource, nested, asset };
    const missing = Object.entries(picked).filter(([, v]) => !v).map(([k]) => k);
    if (missing.length > 0) return notHere(ctx, `this app's build has no file to serve for: ${missing.join(", ")}`);
    await ok(`@mirror/fonts${url(font!, "deployment/web/fonts")}`, font!);
    await ok(`@mirror/resources${url(resource!, "deployment/web/resources")}`, resource!);
    await ok(`resources${url(nested!, "deployment/web/resources")}`, nested!);
    await ok(`@mirror/dist/com${url(asset!, "deployment/web/dist/com")}`, asset!);
    // Raw paths: fetch would normalise the dot segments away before they reach the server.
    for (const bad of [
      "/@mirror/fonts/..%2F..%2Fsass%2Fmain.scss",
      "/@mirror/fonts/%2e%2e/%2e%2e/sass/main.scss",
      "/@mirror/fonts/../../sass/main.scss",
      "/@mirror/resources/..%5C..%5Csass%5Cmain.scss",
      "/@mirror/nope.css",
    ]) {
      expect(await rawStatus(bad), bad).toBe(404);
    }
  });

  it("a page gets widgets.css then the theme, in the Mendix client's order, and the theme's fonts from the checkout", async (ctx) => {
    if (!PICK) return notHere(ctx, NO_RULE);
    await page.goto(`${base}test/suite/S1/page/index.html?class=${encodeURIComponent(PICK.cls)}`);
    await page.waitForFunction(() => document.documentElement.dataset.mirrorStylesheets === "ready", null, { timeout: 15_000 });
    await page.waitForFunction(() => document.documentElement.dataset.mirrorHmr === "connected", null, { timeout: 15_000 });
    const sheets = await page.evaluate(() =>
      [...document.styleSheets].map((s) => (s.href ? new URL(s.href).pathname : "<inline>")).filter((h) => h.startsWith("/@mirror/")),
    );
    expect(sheets).toEqual(["/@mirror/dist/widgets.css", "/@mirror/theme.css"]);
    // the theme applies: the probes carry the picked class, whose rule gives a colour that is not the browser's black
    const shown = await colour(page, "probeOne");
    expect(shown).toMatch(/^(rgb|color)\(/); // a var() colour computes to `color(srgb …)` in current Chromium
    expect(shown).not.toBe("rgb(0, 0, 0)");
    expect(shown).not.toBe(EDITED_COLOUR);
    expect(await colour(page, "probeTwo")).toBe(shown);

    const compiled = readFileSync(resolve(copy, "theme-cache/web/theme.compiled.css"), "utf8");
    if (rewriteInterImport(compiled).rewritten > 0) {
      const inter = await page.evaluate(async () => {
        const faces = await document.fonts.load('600 16px "Inter"', "Reports");
        await document.fonts.ready;
        return { loaded: faces.length, check: document.fonts.check('600 16px "Inter"', "Reports") };
      });
      expect(inter.loaded).toBeGreaterThan(0);
      expect(inter.check).toBe(true);
      expect(fontRequests).toContain("/@mirror/inter/inter.css");
      expect(fontRequests.some((p) => /^\/@mirror\/inter\/files\/inter-latin-600-normal\.woff2$/.test(p))).toBe(true);
    } else {
      // no Inter in this theme, so the Inter cache is never asked
      expect(fontRequests).toEqual([]);
    }
    // a font face the theme declares from a checkout file loads (the first one with a text font's
    // extension, so an icon font's private glyphs are not what is asked for)
    const face = localFontFaces(compiled).find((f) => /\.(ttf|otf|woff2?)$/i.test(f.file) && f.file.startsWith("deployment/web/resources/")) ?? localFontFaces(compiled)[0];
    expect(face, "the theme declares a font face from a checkout file").toBeTruthy();
    const spec = `${face!.style === "normal" ? "" : `${face!.style} `}${face!.weight} 16px "${face!.family}"`;
    const loaded = await page.evaluate(async (s) => {
      const faces = await document.fonts.load(s, "A probe text");
      await document.fonts.ready;
      return { loaded: faces.length, check: document.fonts.check(s, "A probe text") };
    }, spec);
    expect(loaded.loaded, spec).toBeGreaterThan(0);
    expect(loaded.check, spec).toBe(true);
    expect(offHost).toEqual([]);
    expect(pageErrors).toEqual([]);
  }, 60_000);

  // The engine origin's bound was 2 s (its Sass compile took 0.8 s); a bigger Atlas theme's edit compiles
  // in ~1.5 s alone, so the suite's bound is 5 s — the property is that a save changes the page WITHOUT a
  // reload shortly after, with the Sass compile named in the log line below. It is timing-bound, so it
  // runs in the serial `browser-serial` project (vitest.config.ts).
  it("acceptance 3a: editing the picked colour rule in the copy changes the probes' computed colour within 5 s, without a reload", async (ctx) => {
    if (!PICK) return notHere(ctx, NO_RULE);
    const before = await status();
    await page.evaluate(() => {
      (window as unknown as { __s1NoReload: string }).__s1NoReload = "same document";
    });
    const scss = readInCopy(copy, CUSTOM);
    expect(scss).toMatch(PICK.rule);
    const edited = scss.replace(PICK.rule, `$1${EDITED_COLOUR}$3`);

    const t0 = Date.now();
    writeInCopy(copy, CUSTOM, edited);
    const inTime = await page
      .waitForFunction(
        () => {
          const el = document.querySelector(".mx-name-probeOne");
          return !!el && getComputedStyle(el).color === "rgb(11, 22, 33)";
        },
        null,
        { timeout: 5_000, polling: 10 },
      )
      .then(
        () => true,
        () => false,
      );
    const elapsed = Date.now() - t0;
    // Which compile read the edit, and how long Sass took for it — reported pass or fail.
    const compiled = await waitForCompileOf(CUSTOM, edited);
    const compileMs = compiled.theme.history.at(-1)!.durationMs;
    console.log(`[S1] 3a: .${PICK.cls} in ${CUSTOM}: colour changed ${inTime ? `after ${elapsed} ms` : "NOT within 5000 ms"}; the edit's Sass compile took ${compileMs} ms`);
    expect(inTime, `the probes' colour did not change within 5 s of the edit (its Sass compile alone took ${compileMs} ms)`).toBe(true);
    expect(elapsed).toBeLessThan(5_000);

    expect(await colour(page, "probeOne")).toBe(EDITED_COLOUR);
    expect(await colour(page, "probeTwo")).toBe(EDITED_COLOUR);
    expect(await page.evaluate(() => (window as unknown as { __s1NoReload?: string }).__s1NoReload)).toBe("same document");
    // one link per sheet after the swap, order kept
    const links = await page.evaluate(() =>
      [...document.head.querySelectorAll("link[data-mirror-sheet]")].map((l) => l.getAttribute("data-mirror-sheet")),
    );
    expect(links).toEqual(["widgets", "theme"]);
    const after = compiled;
    expect(after.theme.version).toBeGreaterThan(before.theme.version);
    expect(after.theme.ok).toBe(true);
    expect(after.theme.history.at(-1)!.trigger).toContain(CUSTOM);
    await waitForPageAt(after.theme.version);
    expect(pageErrors).toEqual([]);
  }, 30_000);

  it("acceptance 3b: css:verify on the copy → CHANGED, listing exactly the edited file (function and CLI, exit 2)", async (ctx) => {
    if (!PICK) return notHere(ctx, NO_RULE);
    // "exactly the edited file" needs a checkout with no other edit since Studio Pro compiled
    const before = editedSinceCompile(real.realCheckout);
    if (before.length > 0) return notHere(ctx, editedReason(before));
    const r = await verifyCss(configFor(copy));
    expect(r.status, r.message).toBe("CHANGED");
    expect(r.changed.map((f) => f.path)).toEqual([CUSTOM]);

    const out = spawnSync(process.execPath, ["--import", "tsx", resolve(real.uiRoot, "scripts", "css-verify.mjs"), "--json"], {
      cwd: real.uiRoot,
      env: { ...process.env, MIRROR_CHECKOUT: copy },
      encoding: "utf8",
      timeout: 60_000,
    });
    expect(out.status, out.stderr).toBe(2);
    const json = JSON.parse(out.stdout) as CssVerifyResult;
    expect(json.status).toBe("CHANGED");
    expect(json.changed.map((f) => f.path)).toEqual([CUSTOM]);
    expect(json.compiledCss!.mtime).toMatch(/^\d{4}-\d\d-\d\dT/);
  }, 60_000);

  it("a Sass error swaps in Sass's error sheet (as Studio Pro does); fixing it recovers", async (ctx) => {
    if (!PICK) return notHere(ctx, NO_RULE);
    const good = readInCopy(copy, CUSTOM);
    expect(good).toContain(EDITED_COLOUR); // 3a's edit
    const brokenScss = `${good}\n.mirror-s1-broken {\n`;
    writeInCopy(copy, CUSTOM, brokenScss);
    const broken = await waitForCompileOf(CUSTOM, brokenScss);
    expect(broken.theme.ok).toBe(false);
    expect(broken.theme.error).toMatch(/expected "}"/i);
    expect(broken.theme.history.at(-1)).toMatchObject({ version: broken.theme.version, ok: false, inputs: { [CUSTOM]: sha1(brokenScss) } });
    await waitForPageAt(broken.theme.version);
    expect(await colour(page, "probeOne")).not.toBe(EDITED_COLOUR); // the error sheet, not the theme
    expect(pageErrors.some((e) => e.includes("Sass error"))).toBe(true);
    pageErrors.length = 0;

    writeInCopy(copy, CUSTOM, good);
    const fixed = await waitForCompileOf(CUSTOM, good);
    expect(fixed.theme.ok).toBe(true);
    expect(fixed.theme.version).toBeGreaterThan(broken.theme.version);
    await waitForPageAt(fixed.theme.version);
    expect(await colour(page, "probeOne")).toBe(EDITED_COLOUR);
    expect(pageErrors).toEqual([]);
  }, 60_000);
});
