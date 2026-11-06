/**
 * S3 — the three stock Atlas layouts (Atlas_Core.Atlas_TopBar, Atlas_Default, Atlas_SideBar), each
 * against this app's build of it (deployment/web/layouts/Atlas_Core.*.js; a layout the build does not
 * have is NOT RUN): every class list the compiled layout emits is on its own element of the
 * mirror (a drift check, in the way the engine origin's `topbar` golden was), the page's content sits in the
 * `Main` placeholder with the page's own widget ids while the layout's widgets are scoped to their
 * document, and a layout widget can be denied by role without touching the page's.
 *
 * NOT covered here, on purpose: the Feedback button (a build's SprintrFeedback portals into
 * `.mx-scrollcontainer-center`, the mirror's into <body>: a known divergence). A golden of the whole
 * layout against the real widgets is not ported: it would be a hand transcription of compiled files.
 * The page content is synthetic (./fixtures/content.tsx); the role is the app's first non-Anonymous one.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ActionButton, Text } from "../../../src/components/index.ts";
import { loadConfig } from "../../../src/config.ts";
import { USER_ROLES } from "../../../src/context.ts";
import { APP_SNIPPETS } from "../../../src/layouts/app/snippets.tsx";
import { compiledSource } from "../../../src/expr/compiled-files.ts";
import { AtlasDefaultLayout, AtlasSideBarLayout, AtlasTopBarLayout, LayoutGrid, type ContentLayoutProps } from "../../../src/layouts/index.ts";
import { render } from "../../golden/harness.ts";
import { mirror, testSession } from "./env.tsx";
import { HOME_PAGE, HomeContent } from "./fixtures/content.tsx";
import { notHere } from "../support/not-here.ts";

const web = loadConfig().deploymentWeb;
const ROLE = USER_ROLES.find((r) => r !== "Anonymous") ?? USER_ROLES[0];

const checkout = loadConfig().checkout;

/**
 * WHICH ATLAS THE ENGINE REPRODUCES. src/layouts/AtlasLayouts.tsx was read from Atlas Core 4.3.7's
 * compiled layouts on Studio Pro 11.12, and rechecked against 4.5.0's on 11.15.0 (SPB-135: every
 * class list outside the two app snippets matched; Ameristar). Another Atlas Core release compiles other widgets into the same layouts (4.3.2's
 * Atlas_TopBar has a layout grid where 4.3.7's has containers), so the drift check below only means
 * something on the release the engine was read from. Add a release here once the engine is checked
 * against it.
 */
const ENGINE_ATLAS_CORE: readonly string[] = ["4.3.7", "4.5.0"];
const atlasCoreVersion = (() => {
  try {
    return readFileSync(resolve(checkout, "themesource", "atlas_core", ".version"), "utf8").trim();
  } catch {
    return undefined;
  }
})();

/** Why the engine's `layout` cannot be checked against this app's build at all, or undefined. */
const notBuilt = (layout: string): string | undefined =>
  existsSync(resolve(web, "layouts", `${layout}.js`)) ? undefined : `this app's build has no ${layout} (deployment/web/layouts/${layout}.js)`;

/** The language-selector snippet each layout places (the Feedback tab is left out, see the header). */
const SNIPPET: Readonly<Record<string, string>> = {
  "Atlas_Core.Atlas_TopBar": "Atlas_Core.LanguageSelectorWidget",
  "Atlas_Core.Atlas_Default": "Atlas_Core.LanguageSelectorWidget",
  "Atlas_Core.Atlas_SideBar": "Atlas_Core.LanguageSelectorWidget_Dark",
};

/**
 * True when the compiled layout INLINES the snippet's widgets (their `l.<Snippet>.<widget>` keys are in
 * the layout's file: 11.12.x builds), false when it imports the snippet as one component from
 * deployment/web/snippets/<Snippet>.js (11.15.0, Ameristar; SPB-135).
 */
const snippetInlined = (layout: string): boolean => compiledSource(web, `layouts/${layout}.js`).includes(`"l.${SNIPPET[layout]!}.`);

/**
 * Why the compiled class lists of `layout` are not the engine's to match, or undefined. A snippet the
 * app has not supplied (src/layouts/app/snippets.tsx → APP_SNIPPETS) is a marker in the mirror; that
 * stops the check only where the build inlines the snippet's widgets into the layout's file. Where the
 * build imports it, none of the layout file's class lists is a snippet widget's, so the check runs.
 */
const notStock = (layout: string): string | undefined =>
  notBuilt(layout) ??
  (!atlasCoreVersion || !ENGINE_ATLAS_CORE.includes(atlasCoreVersion)
    ? `this app's Atlas Core is ${atlasCoreVersion ?? "unknown (no themesource/atlas_core/.version)"}; the engine's layouts reproduce Atlas Core ${ENGINE_ATLAS_CORE.join(", ")}`
    : !APP_SNIPPETS[SNIPPET[layout]!] && snippetInlined(layout)
      ? `the app has not supplied the ${SNIPPET[layout]} snippet the layout places (src/layouts/app/snippets.tsx → APP_SNIPPETS), and this build inlines its widgets into the layout, so they would be a marker`
      : undefined);

interface LayoutCase {
  name: string;
  Layout: (p: ContentLayoutProps) => React.ReactNode;
  pageClass: string;
}
const CASES: readonly LayoutCase[] = [
  { name: "Atlas_Core.Atlas_TopBar", Layout: AtlasTopBarLayout, pageClass: "layout-atlas layout-atlas-responsive-topbar" },
  { name: "Atlas_Core.Atlas_Default", Layout: AtlasDefaultLayout, pageClass: "layout-atlas layout-atlas-responsive-default" },
  { name: "Atlas_Core.Atlas_SideBar", Layout: AtlasSideBarLayout, pageClass: "layout-atlas layout-atlas-responsive-sidebar" },
];

/** Every class list in the compiled layout, in source order, minus the Feedback button. */
function compiledClassLists(layout: string): string[] {
  const src = compiledSource(web, `layouts/${layout}.js`);
  return [...src.matchAll(/class=\{"([^"]*)"\}|"class": "([^"]*)"/g)]
    .map((m) => (m[1] ?? m[2])!)
    .filter((cls) => !cls.split(" ").includes("mx-name-feedback1"));
}

describe.each(CASES)("$name against the compiled layout", ({ name, Layout, pageClass }) => {
  it("every compiled class list is on its own element of the mirror", async (ctx) => {
    const why = notStock(name);
    if (why) return notHere(ctx, why);
    const expected = compiledClassLists(name);
    expect(expected.length).toBeGreaterThan(5);
    const r = await render(mirror(<Layout Main={<HomeContent />} />, { page: HOME_PAGE, session: testSession(ROLE) }));
    const elements = [...r.container.querySelectorAll("[class]")];
    const setOf = (s: string) => [...new Set(s.split(" ").filter(Boolean))].sort().join(" ");
    // Source order is not document order, so each compiled list claims its own element, in any order.
    const used = new Set<Element>();
    for (const cls of expected) {
      const want = setOf(cls);
      // A widget prepends its own base classes (mx-scrollcontainer…, navbar…, mx-image-viewer): the
      // compiled list must be a subset of the element's classes.
      const el = elements.find((e) => !used.has(e) && want.split(" ").every((c) => e.classList.contains(c)));
      expect(el, `compiled class list "${cls}" is on no (unclaimed) element of the mirror`).toBeDefined();
      used.add(el!);
    }
    await r.unmount();
  });

  it(".mx-page carries the layout's classes, and the page content sits in the Main placeholder", async (ctx) => {
    const why = notBuilt(name);
    if (why) return notHere(ctx, why);
    const r = await render(mirror(<Layout Main={<HomeContent />} />, { page: HOME_PAGE }));
    const page = r.container.firstElementChild!;
    expect(page.classList.contains("mx-page")).toBe(true);
    for (const c of pageClass.split(" ")) expect(page.classList.contains(c), c).toBe(true);
    expect(r.container.querySelector(".region-content .mx-placeholder .mx-name-cntPage")).not.toBeNull();
    await r.unmount();
  });

  it("a page class is appended to .mx-page", async (ctx) => {
    const why = notBuilt(name);
    if (why) return notHere(ctx, why);
    const r = await render(mirror(<Layout class="task-page" Main={null} />, { page: HOME_PAGE }));
    expect(r.container.firstElementChild!.classList.contains("task-page")).toBe(true);
    await r.unmount();
  });
});

describe("Atlas layouts: scopes and roles", () => {
  it("the page's content keeps the page's widget ids; the layout's widgets get their compiled l. ids", async (ctx) => {
    const why = notBuilt("Atlas_Core.Atlas_TopBar");
    if (why) return notHere(ctx, why);
    const r = await render(
      mirror(<AtlasTopBarLayout Main={<ActionButton name="menuBar2">Page button</ActionButton>} />, {
        page: HOME_PAGE,
        // Deny the PAGE's `menuBar2`: the layout's menu bar must stay.
        session: testSession(ROLE, [`p.${HOME_PAGE}.menuBar2`]),
      }),
    );
    expect(r.container.querySelector(".mx-name-menuBar2.mx-navbar")).not.toBeNull();
    expect(r.container.querySelector("button.mx-name-menuBar2")).toBeNull();
    await r.unmount();

    const r2 = await render(
      mirror(<AtlasTopBarLayout Main={<ActionButton name="btnX">Page button</ActionButton>} />, {
        page: HOME_PAGE,
        session: testSession(ROLE, ["l.Atlas_Core.Atlas_TopBar.menuBar2"]),
      }),
    );
    expect(r2.container.querySelector(".mx-navbar")).toBeNull();
    expect(r2.container.querySelector("button.mx-name-btnX")!.getAttribute("data-button-id")).toBe(`p.${HOME_PAGE}.btnX`);
    await r2.unmount();
  });
});

describe("LayoutGrid rows (the grids pages put in the layouts' Main)", () => {
  const row = (verticalAlignment: "None" | "Center" | "Start") => (
    <LayoutGrid
      name="grid"
      rows={[{ verticalAlignment, columns: [{ weight: -1, tabletWeight: -1, phoneWeight: -1, children: <Text name="t">x</Text> }] }]}
    />
  );
  it("a row's vertical alignment Start compiles to align-children-start (as compiled grids have); Center to align-children-center", async () => {
    const start = await render(row("Start"));
    expect(start.container.querySelector(".mx-name-grid > .row")!.className).toBe("row align-children-start");
    await start.unmount();
    const center = await render(row("Center"));
    expect(center.container.querySelector(".mx-name-grid > .row")!.className).toBe("row align-children-center");
    await center.unmount();
    const none = await render(row("None"));
    expect(none.container.querySelector(".mx-name-grid > .row")!.className).toBe("row");
    await none.unmount();
  });

  it("End is still refused, not guessed: no compiled grid in the build has it", async () => {
    await expect(render(<LayoutGrid name="g" rows={[{ verticalAlignment: "End" as never, columns: [] }]} />)).rejects.toThrow(/vertical alignment "End" is not reproduced/);
  });
});
