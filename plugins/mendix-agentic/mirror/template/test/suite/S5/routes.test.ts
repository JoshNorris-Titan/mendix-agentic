/**
 * S5 — THE MIRROR'S URLs (src/app/routes.ts).
 *
 * Since 2026-09-18 a page in the app IS a URL — `/Sample/Reports` — and the query string carries only
 * what is about the *viewing*: `?role=`, `?user=`, `?case=`. Two things this file exists to hold:
 *
 *   1. the page ALONE is still `/?render=<Module.Page>`, untouched. Every baseline in baselines/ was
 *      captured through that URL and `shot` still asks for it, so a change here would silently
 *      re-point 200-odd screenshots at a different loader;
 *   2. a page URL carries the other parameters and drops `?page=`, the old form. `?page=` is honoured
 *      exactly once, by boot, which redirects it in place — nothing writes it again.
 */
import { describe, expect, it } from "vitest";
import { PAGE_PARAM, pageFromPath, pageFromUrl, pathForPage, RENDER_PARAM, urlForPage } from "../../../src/app/routes.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { notHere } from "../support/not-here.ts";

describe("a page's path", () => {
  it("is the qualified name with the dot as the separator, both ways", () => {
    expect(pathForPage("Sample.Reports")).toBe("/Sample/Reports");
    expect(pageFromPath("/Sample/Reports")).toBe("Sample.Reports");
    expect(pathForPage("Library.Login")).toBe("/Library/Login");
    expect(pageFromPath("/Library/Login")).toBe("Library.Login");
  });

  it("round-trips underscored names", () => {
    // Mendix page names are full of them — Sample.Booking_NewEdit, Sample.Confirm_Action — and a
    // separator that collided with one would break a real page rather than a made-up one.
    for (const name of ["Sample.Booking_NewEdit", "Sample.Confirm_Action", "Sample_Module.Order__Line_"]) {
      expect(pageFromPath(pathForPage(name)), name).toBe(name);
    }
  });

  it("round-trips every page this app mirrors", (ctx) => {
    if (MIRRORED_PAGES.length === 0) return notHere(ctx, "this app has no mirrored page yet");
    for (const p of MIRRORED_PAGES) expect(pageFromPath(pathForPage(p.name)), p.name).toBe(p.name);
  });

  it("is not something every path is — a path that is not two identifiers names no page", () => {
    // boot reports each of these rather than opening whatever sorts first (src/app/boot.tsx).
    expect(pageFromPath("/")).toBeUndefined();
    expect(pageFromPath("/Sample")).toBeUndefined();
    expect(pageFromPath("/Sample/Reports/extra")).toBeUndefined();
    expect(pageFromPath("/Sample/9Reports"), "a segment must be a Mendix identifier").toBeUndefined();
    expect(pageFromPath("/Sample/Rep-orts")).toBeUndefined();
    expect(pageFromPath("/@mirror/theme.css")).toBeUndefined();
    expect(pageFromPath("/img/logo.png")).toBeUndefined();
    expect(pageFromPath("/%E0%A4%A")).toBeUndefined(); // malformed escape: undefined, never a throw
  });
});

describe("which page a URL names", () => {
  it("the app reads the path; the page alone reads ?render=", () => {
    expect(pageFromUrl(PAGE_PARAM, "/Sample/Reports", "?role=SampleRole")).toBe("Sample.Reports");
    expect(pageFromUrl(RENDER_PARAM, "/", "?render=Sample.Reports&role=SampleRole")).toBe("Sample.Reports");
    // CONTROL: each ignores the other's form, so one document can never be shown two pages.
    expect(pageFromUrl(PAGE_PARAM, "/", "?render=Sample.Reports")).toBeUndefined();
    expect(pageFromUrl(RENDER_PARAM, "/Sample/Reports", "")).toBeUndefined();
  });
});

describe("the URL for a page", () => {
  it("keeps the other parameters — the role, the account, the case", () => {
    expect(urlForPage("Sample.Reports", PAGE_PARAM, "?role=SampleRole&user=sam&case=new")).toBe("/Sample/Reports?role=SampleRole&user=sam&case=new");
    expect(urlForPage("Sample.Reports", PAGE_PARAM, "")).toBe("/Sample/Reports");
  });

  it("drops the old ?page=, which nothing writes any more", () => {
    expect(urlForPage("Sample.Reports", PAGE_PARAM, "?page=Sample.Dashboard&role=SampleRole")).toBe("/Sample/Reports?role=SampleRole");
  });

  it("is still the query form for the page alone — what every baseline was taken through", () => {
    expect(urlForPage("Sample.Reports", RENDER_PARAM, "?role=SampleRole")).toBe("/?role=SampleRole&render=Sample.Reports");
    expect(pageFromUrl(RENDER_PARAM, "/", urlForPage("Sample.Reports", RENDER_PARAM, "").replace("/", ""))).toBe("Sample.Reports");
  });
});
