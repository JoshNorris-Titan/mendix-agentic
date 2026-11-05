/**
 * S6 — <Unmodelled>: a widget the library has no component for renders a visible
 * "unmodelled: {type}" marker that S4's unresolved detector finds (so `shot` fails on the page),
 * with the widget's nested widgets still rendered inside it.
 *
 * The components and the golden harness are loaded on first use: they read the checkout's compiled
 * client (deployment/web/), which a checkout Studio Pro never built does not have, so a static import
 * would fail the whole file there. Those tests are NOT RUN in such an app; the seed-only ones still run.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { emit, parseModule, seed } from "../../../translator/index.ts";
import type { Rendered } from "../../golden/harness.ts";
import { notHere } from "../support/not-here.ts";
import { ACCOUNT_EDIT, cfg, corpusFile, corpusPageName, defs, unmodelledWithChildren } from "./helpers.ts";

const BUILT = existsSync(resolve(cfg.checkout, "deployment", "web", "index.js"));
const NOT_BUILT = "the checkout has no build (deployment/web/index.js): the components cannot load";

/**
 * The first test pays the components' cold load (the checkout's compiled client, through Vite): over
 * the 20 s unit default when the whole suite runs in parallel (measured on Titan Time, 2026-11-05).
 * Bounded work, sized, not retried.
 */
const RENDER_TIMEOUT = 90_000;

const load = async () => ({
  ...(await import("../../../src/components/index.ts")),
  ...(await import("../../../src/data/unresolved.ts")),
  MirrorRuntime: (await import("../../../src/data/index.ts")).MirrorRuntime,
  render: (await import("../../golden/harness.ts")).render,
});

let mounted: Rendered | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
});

describe("<Unmodelled>", () => {
  it("shows a visible 'unmodelled: Pages$X' marker, carries no app class, and renders its children inside", async (ctx) => {
    if (!BUILT) return notHere(ctx, NOT_BUILT);
    const { Text, Unmodelled, UNMODELLED_SELECTOR, render } = await load();
    mounted = await render(
      <Unmodelled type="Pages$LayoutGrid" name="layoutGrid1">
        <Text name="txtInside">Inside the grid</Text>
      </Unmodelled>,
    );
    const marker = mounted.container.querySelector(UNMODELLED_SELECTOR)!;
    expect(marker).not.toBeNull();
    expect(marker.getAttribute("data-mirror-unmodelled")).toBe("Pages$LayoutGrid");
    expect(marker.getAttribute("data-mirror-widget")).toBe("layoutGrid1");
    expect(marker.textContent).toContain("unmodelled: Pages$LayoutGrid · layoutGrid1");
    expect([...marker.classList].some((c) => c.startsWith("mx-name-"))).toBe(false);
    expect((marker as HTMLElement).style.border).not.toBe(""); // visible chrome
    const inner = marker.querySelector(".mx-name-txtInside")!;
    expect(inner.textContent).toBe("Inside the grid");
  }, RENDER_TIMEOUT);

  it("is found by the unresolved detector — findUnresolved (jsdom) and the selector `shot` uses", async (ctx) => {
    if (!BUILT) return notHere(ctx, NOT_BUILT);
    const { Unmodelled, MirrorRuntime, findUnresolved, UNRESOLVED_SELECTOR, render } = await load();
    mounted = await render(
      <MirrorRuntime page={ACCOUNT_EDIT.page}>
        <Unmodelled type="com.mendix.widget.web.gallery.Gallery" name="gal1" />
      </MirrorRuntime>,
    );
    const found = findUnresolved(document);
    expect(found).toHaveLength(1);
    expect(found[0]!.how).toBe("class");
    expect(found[0]!.text).toContain("unmodelled: com.mendix.widget.web.gallery.Gallery");
    expect(document.querySelectorAll(UNRESOLVED_SELECTOR)).toHaveLength(1);
  }, RENDER_TIMEOUT);

  it("a page without one has no marker (control)", async (ctx) => {
    if (!BUILT) return notHere(ctx, NOT_BUILT);
    const { Text, findUnresolved, render } = await load();
    mounted = await render(<Text name="t">x</Text>);
    expect(findUnresolved(document)).toEqual([]);
  }, RENDER_TIMEOUT);

  it("an unmodelled widget with nested widgets renders them inside the marker, and still round-trips", async (ctx) => {
    // The layout grid is a library component, so the marker with children is a SYNTHETIC custom
    // widget wrapped around two real text boxes of a shipped page (helpers.ts).
    const json = unmodelledWithChildren();
    const s = seed(json, { designDefinitions: defs });
    const root = parseModule(s.tsx).root;
    expect(root.name).toBe("Unmodelled");
    expect(root.children.length).toBeGreaterThan(0);
    expect(emit(s.tsx, JSON.parse(JSON.stringify(s.sidecar))).json).toEqual(json);
    if (!BUILT) return notHere(ctx, `${NOT_BUILT} (the seed and emit half passed)`);
    const { Text, Unmodelled, render } = await load();
    const textName = (root.children[0] as { prop(n: string): unknown }).prop("name") as string;
    // Render the same tree the TSX describes (a widget inside the marker).
    mounted = await render(
      <Unmodelled type={String(root.prop("type"))} name={String(root.prop("name"))}>
        <Text name={textName}>{"caption"}</Text>
      </Unmodelled>,
    );
    expect(mounted.container.querySelector(`[data-mirror-unmodelled] .mx-name-${textName}`)).not.toBeNull();
  }, RENDER_TIMEOUT);

  it("an unknown layout seeds to <Unmodelled type=\"Layout\"> with the slot widgets as children", () => {
    // Atlas_Core's layouts are library layouts; a layout the mirror has no component for is not.
    const f = corpusFile(ACCOUNT_EDIT.fixture);
    const json = { ...(f.json as Record<string, unknown>), layout: "Sample.Unknown_Layout" };
    const s = seed(json, { page: corpusPageName(f), designDefinitions: defs });
    const layout = parseModule(s.tsx).root.children[0] as { name: string; prop(n: string): unknown; children: unknown[] };
    expect(layout.name).toBe("Unmodelled");
    expect(layout.prop("type")).toBe("Layout");
    expect(layout.prop("name")).toBe("Sample.Unknown_Layout");
    expect(layout.children.length).toBe(1);
  });
});
