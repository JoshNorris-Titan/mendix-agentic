/**
 * S3 — the layout-owned widgets, each golden against the real widget:
 *   ScrollContainer, Placeholder   mendix/widgets/web/{ScrollContainer,Placeholder}.js
 *   LayoutGrid (+ rows, columns)   mendix/widgets/web/Div.js with the classes the compiler emits
 *   PopupMenu (closed)             deployment/web/widgets/…/popupmenu/PopupMenu.mjs
 *   MenuBar                        mendix/widgets/web/MenuBar.js (see the note on its mocks)
 *
 * Oracle props: shaped like the compiled layouts' (deployment/web/layouts/*.js), converted as the client's
 * property wrappers do (see ./marketplace.cases.tsx). `name` is what asPluginWidget derives from
 * `$widgetId` (toWidgetName: the fourth dot-segment) — MenuBar reads it.
 *
 * MenuBar's oracle needs two store-bound hooks mocked, and nothing else: its active-item state
 * (useNavigationActiveItem) reads the page's history id (useHistoryFrameId) and a persisted
 * `{ [formId]: null }` map (usePersistentState) from the client's store. The mocks return a fixed form id
 * and plain `useState(initial)` — i.e. the state of a freshly loaded page, where no item is active.
 * Everything the DOM depends on — the numbering (preProcessMenus), the filter (filterMenu on
 * `action.isAuthorized`), the anchors (createAnchor), the Icon — runs for real. The oracle's
 * `isAuthorized` is what ActionProperty computes: `session.hasSomeRole(config.allowedRoles)` for the
 * viewed role. The two hooks live in hashed chunks of the 11.12 client (DTA3r_Sa.js, mZJhjsaS.js); on an
 * install without them the MenuBar cases are NOT RUN, naming the chunk, until they are found there.
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S3/layout-widgets.test.tsx. The
 * widget inputs are synthetic (first copied from those apps' compiled layouts). What it picks from the
 * app it runs in: the real pluggable widgets are this app's build's (a widget the build lacks is NOT RUN,
 * ./env.tsx → goldenS3); the MenuBar is fed this app's own Responsive menu (src/layouts/navigation.ts →
 * RESPONSIVE_MENU) for each of its roles (src/context.ts → USER_ROLES), and the role-gated menus use the
 * app's first two signed-in roles. WHICH items each of this app's roles sees is the app's own test.
 * SprintrFeedback's mirror component is each app's own (src/layouts/app/), so its tests stay the app's.
 * Loaded by ./layout-widgets.test.tsx only on a built app.
 */
import PopupMenu from "@checkout/deployment/web/widgets/com/mendix/widget/web/popupmenu/PopupMenu.mjs";
import { Div as MxDiv } from "mendix/widgets/web/Div";
import { MenuBar as MxMenuBar } from "mendix/widgets/web/MenuBar";
import { Placeholder as MxPlaceholder } from "mendix/widgets/web/Placeholder";
import { ScrollContainer as MxScrollContainer } from "mendix/widgets/web/ScrollContainer";
import { Text as MxText } from "mendix/widgets/web/Text";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Text } from "../../../src/components/index.ts";
import { loadConfig } from "../../../src/config.ts";
import { USER_ROLES, type UserRole } from "../../../src/context.ts";
import {
  LayoutGrid,
  LayoutGridColumn,
  LayoutGridRow,
  MenuBar,
  Placeholder,
  PopupMenu as MirrorPopupMenu,
  RESPONSIVE_MENU,
  ScrollContainer,
  SnippetScope,
  type MenuItem,
} from "../../../src/layouts/index.ts";
import { golden, render } from "../../golden/harness.ts";
import * as S from "../../golden/stubs.ts";
import { notHere } from "../support/not-here.ts";
import { goldenS3, mirror, testSession } from "./env.tsx";

vi.mock("mendix/DTA3r_Sa.js", () => ({ u: () => "form-1" }));
vi.mock("mendix/mZJhjsaS.js", () => ({
  // A named hook, so the hooks lint rule sees a hook calling useState (the client's `u` is one).
  u: function useClientState(_key: string, initial: unknown) {
    return useState(typeof initial === "function" ? (initial as () => unknown)() : initial);
  },
}));

const cfg = loadConfig();
const mxText = (name: string, caption: string) => <MxText key={name} class={`mx-name-${name}`} renderMode="span" caption={S.text(caption)} />;
const off = { enabled: false };

// ---------------------------------------------------------------------------- ScrollContainer

// top region + center: vertical standalone (a top-bar layout's layoutContainer).
goldenS3({
  name: "S3 ScrollContainer — Sidebar, top region only",
  oracle: () => (
    <MxScrollContainer
      class="mx-name-layoutContainer"
      scrollPerRegion={true}
      layoutMode="sidebar"
      top={{ enabled: true, content: [mxText("t1", "Top")], sizeMode: "auto", class: "region-topbar" }}
      bottom={off}
      left={off}
      right={off}
      center={{ content: [<MxPlaceholder key="p" content={[mxText("c1", "Content")]} />], class: "region-content" }}
    />
  ),
  mirror: () =>
    mirror(
      <ScrollContainer
        name="layoutContainer"
        layoutMode="Sidebar"
        scrollBehavior="PerRegion"
        top={{ class: "region-topbar", sizeMode: "Auto", children: <Text name="t1">Top</Text> }}
        centerRegion={{
          class: "region-content",
          children: (
            <Placeholder name="Main">
              <Text name="c1">Content</Text>
            </Placeholder>
          ),
        }}
      />,
    ),
});

// Atlas_Core.PopupLayout.scrollContainer1 — no outer regions: horizontal standalone.
goldenS3({
  name: "S3 ScrollContainer — Headline, center only (Atlas_Core.PopupLayout.scrollContainer1)",
  oracle: () => (
    <MxScrollContainer
      class="mx-name-scrollContainer1"
      scrollPerRegion={true}
      layoutMode="headline"
      top={off}
      bottom={off}
      left={off}
      right={off}
      center={{ content: [<MxPlaceholder key="p" content={[mxText("c1", "Content")]} />], class: "region-content" }}
    />
  ),
  mirror: () =>
    mirror(
      <ScrollContainer
        name="scrollContainer1"
        layoutMode="Headline"
        scrollBehavior="PerRegion"
        centerRegion={{
          class: "region-content",
          children: (
            <Placeholder name="Main">
              <Text name="c1">Content</Text>
            </Placeholder>
          ),
        }}
      />,
    ),
});

// The two nested shapes (Atlas_Default / Atlas_SideBar use them).
for (const layoutMode of ["Headline", "Sidebar"] as const) {
  goldenS3({
    name: `S3 ScrollContainer — ${layoutMode} with top, left (px) and right (%) regions, styles (inferred)`,
    oracle: () => (
      <MxScrollContainer
        class="mx-name-sc1 my-frame"
        style={{ marginTop: "2px" }}
        scrollPerRegion={true}
        layoutMode={layoutMode.toLowerCase()}
        top={{ enabled: true, content: [mxText("t", "Top")], sizeMode: "pixels", sizeValue: 48, class: "region-topbar", toggleMode: "none" }}
        bottom={off}
        left={{ enabled: true, content: [mxText("l", "Left")], sizeMode: "pixels", sizeValue: 200, class: "region-sidebar", style: { color: "blue" }, toggleMode: "none" }}
        right={{ enabled: true, content: [mxText("r", "Right")], sizeMode: "percentage", sizeValue: 20, class: "region-right", toggleMode: "none" }}
        center={{ content: [mxText("c", "Center")], class: "region-content", style: { padding: "1px" } }}
      />
    ),
    mirror: () =>
      mirror(
        <ScrollContainer
          name="sc1"
          class="my-frame"
          style={{ marginTop: "2px" }}
          layoutMode={layoutMode}
          scrollBehavior="PerRegion"
          top={{ class: "region-topbar", sizeMode: "Pixels", size: 48, children: <Text name="t">Top</Text> }}
          left={{ class: "region-sidebar", style: { color: "blue" }, sizeMode: "Pixels", size: 200, children: <Text name="l">Left</Text> }}
          right={{ class: "region-right", sizeMode: "Percentage", size: 20, children: <Text name="r">Right</Text> }}
          centerRegion={{ class: "region-content", style: { padding: "1px" }, children: <Text name="c">Center</Text> }}
        />,
      ),
  });
}

goldenS3({
  name: "S3 ScrollContainer — full-page scrolling, bottom region (inferred)",
  oracle: () => (
    <MxScrollContainer
      class="mx-name-sc2"
      scrollPerRegion={false}
      layoutMode="headline"
      top={off}
      bottom={{ enabled: true, content: [mxText("b", "Bottom")], sizeMode: "auto", class: "region-bottombar" }}
      left={off}
      right={off}
      center={{ content: [mxText("c", "Center")], class: "region-content" }}
    />
  ),
  mirror: () =>
    mirror(
      <ScrollContainer
        name="sc2"
        scrollBehavior="FullPage"
        bottom={{ class: "region-bottombar", children: <Text name="b">Bottom</Text> }}
        centerRegion={{ class: "region-content", children: <Text name="c">Center</Text> }}
      />,
    ),
});

// -------------------------------------------------------------------------------- Placeholder

golden({
  name: "S3 Placeholder — empty",
  oracle: () => <MxPlaceholder content={[]} />,
  mirror: () => <Placeholder name="Main" />,
});

// ----------------------------------------------------------------------------------- LayoutGrid

// A top bar's grid: three columns, exactly as compiled.
golden({
  name: "S3 LayoutGrid — a top bar's grid, three columns",
  oracle: () => (
    <MxDiv
      class="mx-name-layoutGrid1 mx-layoutgrid mx-layoutgrid-fluid container-fluid navbar-brand"
      content={[
        <MxDiv
          key="r0"
          class="row"
          content={[
            <MxDiv key="c0" class="col-lg-4 col-md-12 col" content={[mxText("a", "A")]} />,
            <MxDiv key="c1" class="col-lg col-md col align-self-center" content={[mxText("b", "B")]} />,
            <MxDiv key="c2" class="col-lg-auto col-md-auto col align-self-center" content={[mxText("c", "C")]} />,
          ]}
        />,
      ]}
    />
  ),
  mirror: () =>
    mirror(
      <LayoutGrid name="layoutGrid1" width="FullWidth" containerFluid class="navbar-brand">
        <LayoutGridRow>
          <LayoutGridColumn weight={4} tabletWeight={12} phoneWeight={-1}>
            <Text name="a">A</Text>
          </LayoutGridColumn>
          <LayoutGridColumn weight={-1} tabletWeight={-1} phoneWeight={-1} verticalAlignment="Center">
            <Text name="b">B</Text>
          </LayoutGridColumn>
          <LayoutGridColumn weight={-2} tabletWeight={-2} phoneWeight={-1} verticalAlignment="Center">
            <Text name="c">C</Text>
          </LayoutGridColumn>
        </LayoutGridRow>
      </LayoutGrid>,
    ),
});

// A snippet's grid: no container-fluid, two single-column rows.
golden({
  name: "S3 LayoutGrid — a snippet's grid (no container-fluid)",
  oracle: () => (
    <MxDiv
      class="mx-name-layoutGrid1 mx-layoutgrid mx-layoutgrid-fluid"
      content={[
        <MxDiv key="r0" class="row" content={[<MxDiv key="c" class="col-lg col-md col" content={[mxText("text2", "A Name")]} />]} />,
        <MxDiv key="r1" class="row" content={[<MxDiv key="c" class="col-lg col-md col" content={[]} />]} />,
      ]}
    />
  ),
  // Rendered in the snippet's scope, as a layout renders it: LayoutGrid adds container-fluid to an
  // outermost grid unless it sits in a snippet (src/layouts/LayoutGrid.tsx, SPB-126).
  mirror: () =>
    mirror(
      <SnippetScope snippet="Sample.Snip_Profile">
        <LayoutGrid name="layoutGrid1" width="FullWidth">
          <LayoutGridRow>
            <LayoutGridColumn weight={-1} tabletWeight={-1} phoneWeight={-1}>
              <Text name="text2">A Name</Text>
            </LayoutGridColumn>
          </LayoutGridRow>
          <LayoutGridRow>
            <LayoutGridColumn weight={-1} tabletWeight={-1} phoneWeight={-1} />
          </LayoutGridRow>
        </LayoutGrid>
      </SnippetScope>,
    ),
});

describe("LayoutGrid column classes against the compiled pages", () => {
  // Weight triples → the compiled class, each seen in a compiled page.
  const SEEN: Array<[number, number, number, string]> = [
    [-1, -1, -1, "col-lg col-md col"],
    [12, 12, 12, "col-lg-12 col-md-12 col-12"],
    [3, -1, -1, "col-lg-3 col-md col"],
    [-2, -2, -2, "col-lg-auto col-md-auto col-auto"],
    [-2, -1, -1, "col-lg-auto col-md col"],
    [6, 12, 12, "col-lg-6 col-md-12 col-12"],
    [4, 12, -1, "col-lg-4 col-md-12 col"],
    [3, 3, 3, "col-lg-3 col-md-3 col-3"],
  ];
  for (const [w, t, p, compiled] of SEEN) {
    it(`${w}/${t}/${p} → "${compiled}"`, async () => {
      const r = await render(<LayoutGridColumn weight={w} tabletWeight={t} phoneWeight={p} />);
      expect(r.container.firstElementChild!.getAttribute("class")).toBe(compiled);
      await r.unmount();
    });
  }
  it("an impossible weight throws", async () => {
    await expect(render(<LayoutGridColumn weight={13} tabletWeight={-1} phoneWeight={-1} />)).rejects.toThrow(/weight 13/);
  });
});

// --------------------------------------------------------------------------------- PopupMenu

// A profile snippet's pop-up menu (closed), custom items.
goldenS3({
  name: "S3 PopupMenu — closed, custom items",
  oracle: () => (
    <PopupMenu
      advancedMode={true}
      menuTrigger={[mxText("text1", "AN")]}
      basicItems={[]}
      customItems={[{ content: [mxText("text2", "A Name")], visible: S.dynamic(true) }]}
      trigger="onclick"
      hoverCloseOn="onHoverLeave"
      position="bottom"
      clippingStrategy="fixed"
      menuToggle={false}
      class="mx-name-pop_upMenu1"
    />
  ),
  mirror: () =>
    mirror(
      <MirrorPopupMenu
        name="pop_upMenu1"
        advancedMode={true}
        trigger="onclick"
        hoverCloseOn="onHoverLeave"
        position="bottom"
        clippingStrategy="fixed"
        menuToggle={false}
        basicItems={[]}
        menuTrigger={<Text name="text1">AN</Text>}
        customItems={[{ content: <Text name="text2">A Name</Text>, visible: true }]}
      />,
    ),
});

goldenS3({
  name: "S3 PopupMenu — closed, open on hover, basic items (inferred)",
  oracle: () => (
    <PopupMenu
      advancedMode={false}
      menuTrigger={[mxText("t", "Menu")]}
      basicItems={[{ itemType: "item", caption: S.text("One"), styleClass: "defaultStyle", visible: S.dynamic(true) }]}
      customItems={[]}
      trigger="onhover"
      hoverCloseOn="onHoverLeave"
      position="right"
      clippingStrategy="absolute"
      menuToggle={false}
      class="mx-name-pm2 x"
      style={{ color: "red" }}
    />
  ),
  mirror: () =>
    mirror(
      <MirrorPopupMenu
        name="pm2"
        class="x"
        style={{ color: "red" }}
        advancedMode={false}
        trigger="onhover"
        position="right"
        clippingStrategy="absolute"
        basicItems={[{ itemType: "item", caption: "One", styleClass: "defaultStyle", visible: true }]}
        menuTrigger={<Text name="t">Menu</Text>}
      />,
    ),
});

// ------------------------------------------------------------------------------------ MenuBar

/** Why the MenuBar oracle cannot run on this install (its store hooks are not in the chunks mocked above), or undefined. */
const MENUBAR_GAP = ["DTA3r_Sa.js", "mZJhjsaS.js"]
  .filter((f) => !existsSync(resolve(cfg.mendixPackage, f)))
  .map((f) => `this Mendix install's client has no ${f}, the chunk holding a store hook MenuBar's oracle needs mocked (named for 11.12)`)[0];

/** The compiled menu item, as the client's property wrappers hand it to MenuBar, for a role. */
function oracleItem(item: MenuItem, role: UserRole | undefined): Record<string, unknown> {
  const iconClass = typeof item.icon === "string" ? `mx-icon-lined mx-icon-${item.icon.slice(item.icon.lastIndexOf(".") + 1)}` : undefined;
  const glyph = item.icon !== undefined && typeof item.icon === "object" && "glyph" in item.icon ? item.icon.iconClass : undefined;
  return {
    caption: S.text(item.caption),
    ...(iconClass ? { icon: S.icon(iconClass) } : glyph ? { icon: S.glyph(glyph) } : {}),
    ...(item.action ? { action: S.action({ isAuthorized: role === undefined || item.action.allowedRoles === undefined || item.action.allowedRoles.includes(role) }) } : {}),
    ...(item.items ? { items: item.items.map((i) => oracleItem(i, role)) } : {}),
  };
}

/** A MenuBar golden, or one NOT RUN test when the oracle cannot run here. */
function goldenMenu(name: string, c: Parameters<typeof golden>[0], gap: string | undefined = MENUBAR_GAP): void {
  if (gap) {
    it(`golden: ${name}`, (ctx) => notHere(ctx, gap));
    return;
  }
  golden(c);
}

// This app's own Responsive menu, for each of its roles and for no role chosen.
for (const role of [...USER_ROLES, undefined]) {
  const name = `S3 MenuBar — the app's Responsive menu as ${role ?? "no role chosen"}`;
  goldenMenu(
    name,
    {
      name,
      oracle: () => <MxMenuBar class="mx-name-menuBar2" name="menuBar2" menu={RESPONSIVE_MENU.map((i) => oracleItem(i, role))} />,
      mirror: () => mirror(<MenuBar name="menuBar2" menu={RESPONSIVE_MENU} />, { session: testSession(role) }),
    },
    MENUBAR_GAP ?? (RESPONSIVE_MENU.length === 0 ? "the app's Responsive menu (src/layouts/navigation.ts) has no items" : undefined),
  );
}

/** The app's first two signed-in roles: the role-gated menus below are built on them. */
const [ROLE_A, ROLE_B] = USER_ROLES.filter((r) => r !== "Anonymous");
const NO_TWO_ROLES = ROLE_B === undefined ? "the app has fewer than two signed-in roles (src/context.ts → USER_ROLES)" : undefined;

const nested = (a: UserRole, b: UserRole): readonly MenuItem[] => [
  { caption: "Home", icon: "Atlas_Core.Atlas.home" },
  {
    caption: "Admin",
    items: [
      { caption: "Users", action: { allowedRoles: [a] } },
      { caption: "Settings", icon: "Atlas_Core.Atlas.cog", action: { allowedRoles: [a, b] } },
    ],
  },
  { caption: "Only the first role", items: [{ caption: "Logs", action: { allowedRoles: [a] } }] },
];
for (const which of ["first", "second"] as const) {
  const name = `S3 MenuBar — sub-menus, an emptied parent dropped, as the app's ${which} signed-in role (inferred)`;
  const role = (which === "first" ? ROLE_A : ROLE_B)!;
  goldenMenu(
    name,
    {
      name,
      oracle: () => <MxMenuBar class="mx-name-menuBar1 x" style={{ color: "red" }} name="menuBar1" menu={nested(ROLE_A!, ROLE_B!).map((i) => oracleItem(i, role))} />,
      mirror: () => mirror(<MenuBar name="menuBar1" class="x" style={{ color: "red" }} menu={nested(ROLE_A!, ROLE_B!)} />, { session: testSession(role) }),
    },
    MENUBAR_GAP ?? NO_TWO_ROLES,
  );
}

describe("MenuBar role filter", () => {
  const anchors = async (menu: readonly MenuItem[], role: UserRole | undefined) => {
    const r = await render(mirror(<MenuBar name="menuBar2" menu={menu} />, { session: testSession(role) }));
    const out = [...r.container.querySelectorAll("a")].map((a) => `${a.className}:${a.textContent}`);
    await r.unmount();
    return out;
  };
  it("keeps model positions after filtering and admits exactly the allowed roles", async (ctx) => {
    if (NO_TWO_ROLES) return notHere(ctx, NO_TWO_ROLES);
    const a = ROLE_A!;
    const b = ROLE_B!;
    // A role-gated menu (synthetic, on the app's own roles). The positions follow it: this test is about the
    // filter keeping model positions, not about what any app's menu contains.
    const gated: readonly MenuItem[] = [
      { caption: "First only", action: { allowedRoles: [a] } },
      { caption: "Second only", action: { allowedRoles: [b] } },
      { caption: "Shared", action: { allowedRoles: [a, b] } },
    ];
    expect(await anchors(gated, b)).toEqual(["mx-name-menuBar2-1: Second only", "mx-name-menuBar2-2: Shared"]);
    expect(await anchors(gated, a)).toEqual(["mx-name-menuBar2-0: First only", "mx-name-menuBar2-2: Shared"]);
    expect(await anchors(gated, "Anonymous")).toEqual([]);
    expect(await anchors(gated, undefined)).toHaveLength(3);
  });
});
