/**
 * S1 — the page-side stylesheet API (theme/client.ts) under jsdom, which loads no stylesheet: each
 * `load` is dispatched by hand, so the order of events is exact.
 *
 * The Gate 3 finding (2026-09-13): an HMR swap that arrives while the page's FIRST load is still in
 * flight removes the link the initial `Promise.all` waits on; a removed link never fires `load`, so
 * `installMirrorStylesheets()` never resolved and the page never became ready.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyStylesheetEvent, installMirrorStylesheets, type MirrorStylesheetEvent } from "../../../theme/client.ts";

const links = (sheet: string) => [...document.head.querySelectorAll<HTMLLinkElement>(`link[data-mirror-sheet="${sheet}"]`)];
const event = (version: number): MirrorStylesheetEvent => ({ sheet: "theme", version, ok: true, error: null, durationMs: 1, trigger: ["themesource/x.scss"] });
const within = <T,>(p: Promise<T>, ms: number, what: string) =>
  Promise.race([p, new Promise<never>((_, fail) => setTimeout(() => fail(new Error(`${what} did not settle within ${ms} ms`)), ms))]);

beforeEach(() => {
  document.head.innerHTML = "";
  delete document.documentElement.dataset.mirrorStylesheets;
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ theme: { version: 1 }, widgets: { version: 1 } })));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("installMirrorStylesheets and hot swaps", () => {
  it("resolves when both sheets load, in the client's order", async () => {
    const done = installMirrorStylesheets(document);
    await vi.waitFor(() => expect(links("theme")).toHaveLength(1));
    expect([...document.head.querySelectorAll("link")].map((l) => l.getAttribute("data-mirror-sheet"))).toEqual(["widgets", "theme"]);
    links("widgets")[0]!.dispatchEvent(new Event("load"));
    links("theme")[0]!.dispatchEvent(new Event("load"));
    await within(done, 2000, "the initial load");
    expect(document.documentElement.dataset.mirrorStylesheets).toBe("ready");
  });

  it("a swap during the initial load (the first theme link replaced before it loaded) still lets the load finish", async () => {
    const done = installMirrorStylesheets(document);
    await vi.waitFor(() => expect(links("theme")).toHaveLength(1));
    const first = links("theme")[0]!;
    links("widgets")[0]!.dispatchEvent(new Event("load"));

    // a recompile lands before the first theme link has loaded
    const swapped = applyStylesheetEvent(event(2));
    await vi.waitFor(() => expect(links("theme")).toHaveLength(2));
    const next = links("theme")[1]!;
    expect(next.getAttribute("href")).toBe("/@mirror/theme.css?v=2");
    next.dispatchEvent(new Event("load"));
    await within(swapped, 2000, "the swap");
    expect(first.isConnected).toBe(false); // the link the initial load was waiting on is gone

    await within(done, 2000, "the initial load after a swap replaced its link");
    expect(document.documentElement.dataset.mirrorStylesheets).toBe("ready");
    expect(document.documentElement.dataset.mirrorThemeVersion).toBe("2");
    expect(links("theme")).toEqual([next]);
  });

  it("a swap whose new sheet fails keeps the old link, and the initial load still waits for it", async () => {
    const done = installMirrorStylesheets(document);
    await vi.waitFor(() => expect(links("theme")).toHaveLength(1));
    const first = links("theme")[0]!;
    links("widgets")[0]!.dispatchEvent(new Event("load"));
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const swapped = applyStylesheetEvent(event(3));
    await vi.waitFor(() => expect(links("theme")).toHaveLength(2));
    links("theme")[1]!.dispatchEvent(new Event("error"));
    await within(swapped, 2000, "the failed swap");
    errors.mockRestore();
    expect(links("theme")).toEqual([first]);
    first.dispatchEvent(new Event("load"));
    await within(done, 2000, "the initial load");
    expect(document.documentElement.dataset.mirrorStylesheets).toBe("ready");
  });
});
