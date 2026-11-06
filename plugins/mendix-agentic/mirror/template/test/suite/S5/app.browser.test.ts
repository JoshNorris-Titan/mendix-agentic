// @vitest-environment node
/**
 * S5 — the app and the page document in Chromium, on the MIRROR'S OWN dev server (127.0.0.1, random
 * port) over the real checkout, read-only (the theme compile writes to ui/.cache only; nothing here
 * edits SCSS). Never the Mendix F5 app, never a deployed environment.
 *
 *   - /@mirror-app/provenance.json: checkout, HEAD, Studio Pro's compile time, css:verify, the gate
 *     table's build-staleness, the mirrored pages;
 *   - /@fs/ refuses the checkout's credentials, the model and git; a session's page cannot reach off
 *     127.0.0.1; /img/ serves the checkout's deployment/web/img, and a missing file is a 404;
 *   - the app at /: the page document itself, with the mirror's chrome in a SHADOW ROOT below it — no
 *     shell, no iframe. Nothing of the chrome is in the page's own tree;
 *   - `?render=` is the page ALONE: not one node, style or side effect of the chrome reaches it, which
 *     is what makes it safe for `shot`, `diff` and every baseline;
 *   - the page at / carries exactly the computed styles the page document `shot` captures;
 *   - a page is a URL, `?user=` signs in, an unknown `?user=` is loud, the old `?page=` URL lands, and
 *     a path that names no page still opens the app.
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S5/app.browser.test.ts. What the
 * app's own menu shows and where it navigates, and the screens saved for the orchestrator, stay with
 * each app. Picks from the app (./picks.ts): one page `shot` can take on its own (shootablePage), the
 * image that page shows from img/ (pageImage), and the first login its sample data gives
 * (src/data/accounts.ts → MIRROR_LOGINS). NOT RUN when the app has no build or no such page (each case
 * says which), and when MIRROR_CHECKOUT points away from the configured checkout.
 */
import { readdirSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import type { Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";
import { diffStyles } from "../../../src/app/diff-core.ts";
import { defaultRoleFor, heightFor, type RoleDefaults } from "../../../src/app/matrix.ts";
import type { Provenance } from "../../../src/app/provenance.ts";
import { readHead } from "../../../src/app/provenance.ts";
import { pathForPage, PROVENANCE_URL } from "../../../src/app/routes.ts";
import { openMirror, PSEUDO_PROPERTIES, STYLE_PROPERTIES, type MirrorSession, type StyleDump } from "../../../src/app/shot-core.ts";
import { loadConfig, toPosix } from "../../../src/config.ts";
import { USER_ROLES } from "../../../src/context.ts";
import { MIRROR_LOGINS } from "../../../src/data/accounts.ts";
import { SAMPLE_DATA } from "../../../src/data/dataset.ts";
import { NAVIGATION } from "../../../src/data/home.ts";
import { MIRRORED_PAGES, pageDocumentPath, type MirroredPage } from "../../../src/pages/registry.ts";
import { NO_BUILD } from "../S4/build.ts";
import { notHere } from "../support/not-here.ts";
import { pageImage, shootablePage } from "./picks.ts";

const cfg = loadConfig();
/** The page every case opens: picked from this app (see the header). */
const PAGE: MirroredPage | undefined = NO_BUILD ? undefined : shootablePage(cfg);
/** Why nothing here can run, or undefined. */
const WHY_NOT: string | undefined = cfg.checkoutOverridden
  ? "this test reads the configured checkout; MIRROR_CHECKOUT points elsewhere"
  : (NO_BUILD ?? (PAGE ? undefined : "this app has no mirrored content page with a sample-data entry that passes it no parameter"));
let session: MirrorSession | undefined;
let base = "";

beforeAll(async () => {
  if (WHY_NOT) return;
  session = await openMirror();
  base = session.base;
}, 120_000);

afterAll(async () => {
  await session?.close();
});

/** NOT RUN with the reason when the session could not be opened here. */
const ready = (ctx: TestContext): MirrorSession => {
  if (WHY_NOT) notHere(ctx, WHY_NOT);
  return session!;
};

const url = (path: string) => new URL(path.replace(/^\//, ""), base).href;

/**
 * The role the page is shot as: its sample-data default (as `shot` takes it) when that is one of the
 * app's user roles, else the app's first non-guest role — what is compared here is the chrome, not
 * the dataset's choice of role (a default that names no role is the dataset's to fix, and `shot`
 * refuses it with an unresolved marker).
 */
const pageRole = (): string => {
  const d = defaultRoleFor(PAGE!.name, SAMPLE_DATA as RoleDefaults);
  return (USER_ROLES as readonly string[]).includes(d) ? d : (USER_ROLES.find((r) => r !== "Anonymous") ?? d);
};

/** The first file under `dir` (checkout-relative to cfg.checkout), found by name only — never read. */
function firstFile(dir: string): string | undefined {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const abs = resolve(dir, e.name);
    if (e.isFile()) return relative(cfg.checkout, abs);
    if (e.isDirectory()) {
      const f = firstFile(abs);
      if (f) return f;
    }
  }
  return undefined;
}

/** "Module.Page&role=R" → "/Module/Page?role=R"; nothing → "/", the landing page. */
function appUrl(openPage?: string): string {
  if (!openPage) return "/";
  const [name, ...rest] = openPage.split("&");
  return `${pathForPage(name!)}${rest.length > 0 ? `?${rest.join("&")}` : ""}`;
}

/** Opens the app — the page document plus the mirror's chrome, with the chrome's bar open. */
async function appPage(viewport = { width: 1400, height: 1100 }, openPage?: string, rawUrl?: string): Promise<{ page: Page; errors: string[]; offHost: string[] }> {
  const context = await session!.browser.newContext({ viewport, deviceScaleFactor: 1 });
  // The chrome starts folded into a pill (src/app/Chrome.tsx, CHROME_OPEN_KEY); these cases read the open bar.
  await context.addInitScript(() => sessionStorage.setItem("mirror:chrome-open", "1"));
  const page = await context.newPage();
  const errors: string[] = [];
  const offHost: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.protocol !== "data:" && u.hostname !== "127.0.0.1") offHost.push(r.url());
  });
  await page.goto(url(rawUrl ?? appUrl(openPage)));
  await page.waitForFunction(() => document.documentElement.dataset.mirrorChrome === "ready", null, { timeout: 30_000 });
  return { page, errors, offHost };
}

// The chrome lives in a shadow root, so a case reaches it through the host rather than by selector.
const chromePart = (part: string) => `[data-mirror-chrome="${part}"]`;
const chromeText = (page: Page, part: string): Promise<string> =>
  page.evaluate((sel) => (document.getElementById("mirror-chrome")!.shadowRoot!.querySelector(sel) as HTMLElement | null)?.innerText ?? "", chromePart(part));
const chromeCount = (page: Page, part: string): Promise<number> =>
  page.evaluate((sel) => document.getElementById("mirror-chrome")!.shadowRoot!.querySelectorAll(sel).length, chromePart(part));
const chromeValue = (page: Page, part: string): Promise<string> =>
  page.evaluate((sel) => (document.getElementById("mirror-chrome")!.shadowRoot!.querySelector(sel) as HTMLSelectElement).value, chromePart(part));
const clickChrome = (page: Page, part: string): Promise<void> =>
  page.evaluate((sel) => (document.getElementById("mirror-chrome")!.shadowRoot!.querySelector(sel) as HTMLElement).click(), chromePart(part));

describe("dev-server routes", () => {
  it("/@mirror-app/provenance.json: checkout, HEAD, Studio Pro's compile, css:verify, gate staleness, the mirrored pages", async (ctx) => {
    ready(ctx);
    const res = await fetch(url(PROVENANCE_URL));
    expect(res.status).toBe(200);
    const p = (await res.json()) as Provenance;
    expect(p.checkout).toMatchObject({ path: cfg.checkout, overridden: false, instance: cfg.instance });
    expect(p.head.sha).toMatch(/^[0-9a-f]{40}$/);
    expect(p.head.sha).toBe(readHead(cfg.checkout).sha);
    expect(p.compiledCss?.path).toBe(resolve(cfg.checkout, "theme-cache", "web", "theme.compiled.css"));
    expect(["PASS", "CHANGED"]).toContain(p.cssVerify.status);
    expect(p.cssVerify.changed.length > 0).toBe(p.cssVerify.status === "CHANGED");
    expect(p.gates.staleness).toBe("build-stale");
    expect(typeof p.gates.stale).toBe("boolean");
    expect(p.pages.map((x) => x.name)).toEqual(MIRRORED_PAGES.map((x) => x.name));
    console.log(`[S5] provenance: HEAD ${p.head.sha?.slice(0, 8)}, css:verify ${p.cssVerify.status}, gates ${p.gates.stale ? "STALE" : "current"}`);
  }, 60_000);

  it("/@fs/ refuses the checkout's runtime config (credentials), the model and git — while the pages load", async (ctx) => {
    ready(ctx);
    // Only the status is read: the body of a wrongly served config.json must never reach a log.
    const mxunit = firstFile(resolve(cfg.checkout, "mprcontents"));
    expect(mxunit, "a file under mprcontents/").toBeTruthy();
    const mpr = readdirSync(cfg.checkout).find((f) => f.toLowerCase().endsWith(".mpr"));
    expect(mpr, "the checkout's .mpr").toBeTruthy();
    for (const rel of ["deployment/model/config.json", mpr!, toPosix(mxunit!), ".git/config", ".git/HEAD", "deployment/model/model.mdp"]) {
      const res = await fetch(url(`/@fs/${toPosix(resolve(cfg.checkout, rel))}`));
      await res.body?.cancel();
      expect(res.status, rel).toBe(403);
    }
    // A folder is never listed: Vite answers with the app's own index.html (its SPA fallback).
    const app = await (await fetch(url("/"))).text();
    for (const rel of ["mprcontents", "deployment/model"]) {
      const res = await fetch(url(`/@fs/${toPosix(resolve(cfg.checkout, rel))}/`));
      expect(await res.text(), rel).toBe(app);
    }
    const meta = await fetch(url(`/@fs/${toPosix(resolve(cfg.checkout, "deployment/model/metadata.json"))}?import`));
    await meta.body?.cancel();
    expect(meta.status, "metadata.json (the runtime imports it)").toBe(200);
  });

  it("a page opened by the session cannot reach off 127.0.0.1: the request is blocked (context.route), not only reported", async (ctx) => {
    const s = ready(ctx);
    const page = await s.open(pageDocumentPath(PAGE!.name));
    const failed: string[] = [];
    page.on("requestfailed", (r) => failed.push(`${r.failure()?.errorText ?? "?"} ${r.url()}`));
    const outcome = await page.evaluate(`fetch("https://example.com/mirror-must-not-reach.png").then(function () { return "reached"; }, function () { return "blocked"; })`);
    expect(outcome).toBe("blocked");
    // route.abort("blockedbyclient"): Chromium reports it as ERR_BLOCKED_BY_CLIENT(.Inspector)
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatch(/^net::ERR_BLOCKED_BY_CLIENT\S* https:\/\/example\.com\/mirror-must-not-reach\.png$/);
    await page.context().close();
  }, 60_000);

  it("/img/ serves the checkout's deployment/web/img (an image the page shows); a missing file is a 404", async (ctx) => {
    ready(ctx);
    // a missing file is a 404 — not Vite's SPA fallback (index.html, 200), which a browser's
    // `Accept: */*` would get and which would make a missing image look served
    for (const path of ["/img/no-such-image.svg", "/resources/fonts/no-such-font/No-Such-Face.ttf"]) {
      const missing = await fetch(url(path), { headers: { accept: "image/avif,image/webp,image/*,*/*;q=0.8" } });
      await missing.body?.cancel();
      expect(missing.status, path).toBe(404);
    }
    const image = pageImage(cfg.checkout, PAGE!.name);
    if (!image) return notHere(ctx, `${PAGE!.name} shows no image from img/ that the build has (its 404s were checked)`);
    const res = await fetch(url(`/img/${image.replace(/^deployment\/web\/img\//, "")}`));
    expect(res.status, image).toBe(200);
    expect(res.headers.get("content-type"), image).toMatch(/^image\//);
    expect(Buffer.from(await res.arrayBuffer())).toEqual(readFileSync(resolve(cfg.checkout, image)));
  });
});

describe("the app at / (the mirror's chrome, in the app's own document)", () => {
  it("renders the page itself, with the chrome in a shadow root and nothing of it in the page", async (ctx) => {
    ready(ctx);
    const { page, errors, offHost } = await appPage(undefined, PAGE!.name);
    const doc = await page.evaluate(() => ({
      // The PAGE is the document — there is no iframe and no #mirror-app to put it in.
      mxPage: document.querySelector("#root > .mx-page, #root .modal-dialog") !== null,
      sheets: [...document.querySelectorAll<HTMLLinkElement>("link[data-mirror-sheet]")].map((l) => new URL(l.href).pathname),
      base: document.querySelector("base")?.getAttribute("href"),
      mirrorApp: document.getElementById("mirror-app") !== null,
      // Every chrome node is behind the shadow boundary (`<html data-mirror-chrome="ready">` is the
      // readiness flag, not chrome content — hence `document.body`).
      chromeInLightDom: document.body.querySelectorAll("[data-mirror-chrome]").length,
      chromeHost: document.getElementById("mirror-chrome") !== null,
      shadow: document.getElementById("mirror-chrome")?.shadowRoot !== null,
    }));
    expect(doc).toEqual({
      mxPage: true,
      sheets: ["/@mirror/dist/widgets.css", "/@mirror/theme.css"],
      base: "/",
      mirrorApp: false,
      chromeInLightDom: 0,
      chromeHost: true,
      shadow: true,
    });

    // The behaviour strip is ALWAYS on screen (M5 plan R2) — not behind the provenance toggle.
    expect(await chromeText(page, "behaviour")).toContain("Behaviour is simulated");
    expect(await chromeText(page, "behaviour-flows")).toMatch(/\d+ flows generated from the model/);

    // The provenance folds away, and carries what the old banner carried.
    await page.waitForFunction(
      () => {
        const t = document.getElementById("mirror-chrome")?.shadowRoot?.querySelector('[data-mirror-chrome="provenance-toggle"]')?.textContent ?? "";
        return t !== "" && t !== "loading…";
      },
      null,
      { timeout: 60_000 },
    );
    expect(await chromeCount(page, "provenance"), "folded away until asked for").toBe(0);
    await clickChrome(page, "provenance-toggle");
    const provenance = await chromeText(page, "provenance");
    expect(provenance).toContain("never evidence about behaviour");
    expect(provenance).toContain(cfg.checkout);
    expect(provenance).toMatch(/HEAD\s*[0-9a-f]{8}/);
    expect(provenance).toMatch(/css:verify\s*(PASS|CHANGED)/);
    expect(provenance).toContain("role gates");

    expect(errors).toEqual([]);
    expect(offHost).toEqual([]);
    await page.context().close();
  }, 120_000);

  it("?render= is the page ALONE: not one node, style or side effect of the chrome reaches it", async (ctx) => {
    const s = ready(ctx);
    // `shot`, `diff` and every baseline load `?render=`; if this regresses, every screenshot moves.
    const context = await s.browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto(url(`/?render=${PAGE!.name}`));
    await page.waitForFunction(() => document.documentElement.dataset.mirrorPage === "ready", null, { timeout: 30_000 });
    expect(
      await page.evaluate(() => ({
        chromeHost: document.getElementById("mirror-chrome") !== null,
        chromeNodes: document.querySelectorAll("[data-mirror-chrome]").length,
        chromeReadyFlag: document.documentElement.dataset.mirrorChrome ?? null,
        // the chrome reserves nothing anywhere; this would catch it starting to
        bodyPaddingBottom: document.body.style.paddingBottom,
      })),
    ).toEqual({ chromeHost: false, chromeNodes: 0, chromeReadyFlag: null, bodyPaddingBottom: "" });
    await context.close();
  }, 120_000);

  it("the page at / is the page `shot` captures — the same computed style on every element, with nothing reserved", async (ctx) => {
    const s = ready(ctx);
    // One document, and the chrome OVERLAYS rather than reserving room: the layout at `/` is the
    // layout the Mendix app has. An earlier cut padded the body by the bar's height.
    const collect = readFileSync(resolve(cfg.uiRoot, "src/app/collect-styles.browser.js"), "utf8")
      .replace(/^\/\*[\s\S]*?\*\/\s*/, "")
      .trim()
      .replace(/;$/, "");
    const call = `(${collect})(${JSON.stringify({ properties: STYLE_PROPERTIES, pseudoProperties: PSEUDO_PROPERTIES, bannerSelector: "[data-mirror-unresolved]" })})`;
    const as = pageRole();
    const alone = await s.shoot({ page: PAGE!, role: as, roles: [as], width: 1280, height: heightFor(1280) });

    const { page } = await appPage({ width: 1280, height: heightFor(1280) }, `${PAGE!.name}&role=${as}`);
    await page.mouse.move(0, 0);
    // A page with an entrance animation (a card that fades and slides in) is dumped settled, as `shot` takes it.
    // (Finite ones only: an endless one, a spinner, never finishes.)
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
    );
    const withChrome = (await page.evaluate(call)) as Pick<StyleDump, "elements" | "count">;

    expect(await page.evaluate(() => document.body.style.paddingBottom), "the chrome reserves nothing on the page").toBe("");

    // The document at `/` holds ONE element the page document does not: the chrome's shadow host.
    // A real Combo box (downshift) appends an empty live-region div to <body> a moment after it mounts,
    // so whether a dump has caught it is a matter of timing on either side: it is left out of the count.
    const LIVE_REGION = "div#a11y-status-message";
    const live = (k: string) => k.endsWith(LIVE_REGION);
    const extra = Object.keys(withChrome.elements).filter((k) => !(k in alone.styles.elements) && !live(k));
    const liveCount = (d: { elements: object }) => Object.keys(d.elements).filter(live).length;
    expect(extra.filter((k) => !k.includes("mirror-chrome")), "the only extra element is the chrome's shadow host").toEqual([]);
    expect(extra.length, "and there is exactly one of it").toBe(1);
    expect(withChrome.count - liveCount(withChrome)).toBe(alone.styles.count - liveCount(alone.styles) + 1);

    const changes = diffStyles(alone.styles, { ...alone.styles, ...withChrome }).filter((c) => !extra.includes(c.key) && !live(c.key));
    expect(changes, "the page renders identically with the chrome there and without it").toEqual([]);
    console.log(`[S5] / vs ?render=: ${changes.length} style change(s) over ${withChrome.count} elements`);
    await page.context().close();
  }, 120_000);
});

describe("a page is a URL, and ?user= says who is looking at it", () => {
  it("opens a page at its own path, signed in as the account ?user= names", async (ctx) => {
    ready(ctx);
    const who = MIRROR_LOGINS[0];
    if (!who) return notHere(ctx, "the app's sample data gives no login (src/data/accounts.ts → MIRROR_LOGINS)");
    const { page, errors } = await appPage(undefined, `${PAGE!.name}&user=${who.username}`);
    expect(await page.evaluate(() => location.pathname + location.search)).toBe(`${pathForPage(PAGE!.name)}?user=${who.username}`);
    expect(await chromeText(page, "signed-in"), "no login page in the way").toBe(`${who.fullName} (${who.role})`);
    expect(await chromeValue(page, "page")).toBe(PAGE!.name);
    // CONTROL: the same page without the parameter is opened by nobody — so the assertion above is
    // about `?user=` and not about the mirror signing somebody in on its own.
    const { page: cold } = await appPage(undefined, PAGE!.name);
    expect(await chromeText(cold, "signed-in")).toBe("nobody");
    expect(errors).toEqual([]);
    await page.context().close();
    await cold.context().close();
  }, 120_000);

  it("a ?user= that names nobody is loud, and signs nobody in", async (ctx) => {
    ready(ctx);
    const { page } = await appPage(undefined, `${PAGE!.name}&user=not-an-account`);
    expect(await page.evaluate(() => document.documentElement.dataset.mirrorSignInError)).toMatch(/names no account/);
    expect(await chromeText(page, "signed-in")).toBe("nobody");
    expect(await chromeText(page, "sign-in-error"), "and it is on the bar, not only in the DOM").toMatch(/names no account/);
    await page.context().close();
  }, 120_000);

  it("the old ?page= URL still lands, and is rewritten to the path in place", async (ctx) => {
    ready(ctx);
    const role = pageRole();
    const { page } = await appPage(undefined, undefined, `/?page=${PAGE!.name}&role=${role}`);
    expect(await page.evaluate(() => location.pathname + location.search)).toBe(`${pathForPage(PAGE!.name)}?role=${role}`);
    expect(await chromeValue(page, "page")).toBe(PAGE!.name);
    // In place: one document load, so a bookmark from before 2026-09-18 does not cost a reload.
    expect(await page.evaluate(() => performance.getEntriesByType("navigation").length)).toBe(1);
    await page.context().close();
  }, 120_000);

  it("a path that names no mirrored page opens the app anyway, and says what it did", async (ctx) => {
    ready(ctx);
    const module = PAGE!.name.slice(0, PAGE!.name.indexOf("."));
    const { page } = await appPage(undefined, undefined, `/${module}/NoSuchPage`);
    expect(await page.evaluate(() => document.documentElement.dataset.mirrorUrlError)).toMatch(/not a mirrored page/);
    // The app is USABLE — a typed URL must not leave a blank document with a message in it.
    expect(await page.evaluate(() => document.querySelector("#root .mx-page, #root .modal-dialog") !== null)).toBe(true);
    expect(await page.evaluate(() => location.pathname)).toBe(pathForPage(NAVIGATION.home && "page" in NAVIGATION.home ? NAVIGATION.home.page : ""));
    await page.context().close();
  }, 120_000);
});
