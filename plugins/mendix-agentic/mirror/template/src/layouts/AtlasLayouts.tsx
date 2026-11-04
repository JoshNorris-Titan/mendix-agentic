/**
 * Atlas Core's three content layouts, which every app made from the standard starting point has,
 * reproduced from the compiled output in deployment/web/layouts/Atlas_Core.*.js (the build clock;
 * MCP cannot read layouts) — widget for widget, class for class. Measured on 11.12.0.
 *
 *   div.mx-page.{layout class}.{page class}                                    ← the client's page wrapper (./MxPage.tsx)
 *     ScrollContainer layoutContainer (per region)                             ← ./ScrollContainer.tsx
 *       top    (region-topbar)  feedback tab + the bar's containers
 *       left   (region-sidebar) NavigationTree, a toggleable sidebar (232px)
 *       center (region-content) div.mx-placeholder › the page's `Main`
 *
 * | Layout                    | Layout class                                 | Mode     | Sidebar        | Slots         |
 * |---------------------------|----------------------------------------------|----------|----------------|---------------|
 * | `Atlas_Core.Atlas_TopBar` | layout-atlas layout-atlas-responsive-topbar  | Sidebar  | Slide, closed  | Main          |
 * | `Atlas_Core.Atlas_Default`| layout-atlas layout-atlas-responsive-default | Headline | Shrink, closed | Main          |
 * | `Atlas_Core.Atlas_SideBar`| layout-atlas layout-atlas-responsive-sidebar | Sidebar  | Shrink, open   | Main, Topbar  |
 *
 * (The popup layouts are ./PopupLayout.tsx and ./SimpleLayouts.tsx. The layout table the
 * translator and seed:all read is ./layoutTable.ts → ATLAS_LAYOUTS.)
 *
 * WHAT THE APP SUPPLIES. The layouts place two snippets whose widgets depend on the app: the
 * Feedback tab (Atlas_Core.FeedbackWidget) and the language selector
 * (Atlas_Core.LanguageSelectorWidget, `_Dark` in Atlas_SideBar). Each comes from the app's
 * ./app/snippets.tsx → APP_SNIPPETS; a snippet the app has not supplied shows as an
 * `unmodelled: Pages$SnippetCallWidget` marker. The menu is ./navigation.ts → RESPONSIVE_MENU
 * (app content). The static logo is served from the checkout's `img/` folder, as the client does.
 *
 * VERSION. Read from the 11.12 Atlas Core; the toggleable sidebar is the 11.12 client's
 * (./ScrollContainer.tsx). On 11.15 the layouts are not yet rechecked, so a page on one of them
 * renders inside `<Unmodelled type="Layout">` (its content shows, its chrome does not), as it did
 * before the engine had these layouts.
 *
 * HOW A PAGE USES A LAYOUT: the page's content goes in the prop named after the placeholder, inside
 * the page's own PageContext —
 *
 *   <PageContext.Provider value={{ qualifiedName: "Shop.Order_Overview" }}>
 *     <AtlasTopBarLayout Main={<LayoutGrid …/>} />
 *   </PageContext.Provider>
 *
 * The layout's own widgets get the layout's scope — compiled ids `l.Atlas_Core.Atlas_TopBar.{name}`
 * (./scope.tsx); the placeholder content gets the page's context back.
 */
import type { ComponentType, CSSProperties, ReactNode } from "react";
import { Container } from "../components/Container.tsx";
import { Image } from "../components/marketplace/Image.tsx";
import { Unmodelled } from "../components/Unmodelled.tsx";
import { joinClasses } from "../components/universal.ts";
import { MIRROR_SETTINGS, versionAtLeast } from "../model/mendix-version.ts";
import { MenuBar } from "./MenuBar.tsx";
import { MxPage } from "./MxPage.tsx";
import { NavigationTree } from "./NavigationTree.tsx";
import { RESPONSIVE_MENU } from "./navigation.ts";
import { Placeholder } from "./Placeholder.tsx";
import { LayoutScope, PageContent, SnippetScope, useHostPage } from "./scope.tsx";
import { ScrollContainer } from "./ScrollContainer.tsx";
import { SidebarToggle } from "./SidebarToggle.tsx";
import { MainPlaceholder, type ContentLayoutProps } from "./SimpleLayouts.tsx";

/** The layouts with a second placeholder, `Topbar` (Atlas_SideBar). */
export interface SideBarLayoutProps extends ContentLayoutProps {
  Topbar?: ReactNode;
}

export const ATLAS_TOPBAR_LAYOUT = "Atlas_Core.Atlas_TopBar";
export const ATLAS_TOPBAR_LAYOUT_CLASS = "layout-atlas layout-atlas-responsive-topbar";
export const ATLAS_DEFAULT_LAYOUT = "Atlas_Core.Atlas_Default";
export const ATLAS_DEFAULT_LAYOUT_CLASS = "layout-atlas layout-atlas-responsive-default";
export const ATLAS_SIDEBAR_LAYOUT = "Atlas_Core.Atlas_SideBar";
export const ATLAS_SIDEBAR_LAYOUT_CLASS = "layout-atlas layout-atlas-responsive-sidebar";

/** Measured on 11.12.x only (header → VERSION). */
const ATLAS_MEASURED = !versionAtLeast(MIRROR_SETTINGS.mendixVersion, "11.15.0");

/** The app's snippet components (./app/snippets.tsx), when the app has that file. */
const APP_SNIPPET_FILES = import.meta.glob<{ APP_SNIPPETS?: Readonly<Record<string, ComponentType>> }>("./app/snippets.tsx", { eager: true });
const APP_SNIPPETS: Readonly<Record<string, ComponentType>> = Object.values(APP_SNIPPET_FILES)[0]?.APP_SNIPPETS ?? {};

/** A snippet call in an Atlas layout: the app's component for it, in the snippet's scope, or a marker. */
function LayoutSnippet({ snippet }: { snippet: string }): ReactNode {
  const Snippet = APP_SNIPPETS[snippet];
  if (Snippet === undefined) return <Unmodelled type="Pages$SnippetCallWidget" name={snippet} />;
  return (
    <SnippetScope snippet={snippet}>
      <Snippet />
    </SnippetScope>
  );
}

/** `img/Atlas_Core$Layout$logo.svg` — the static image all three layouts place. */
const LOGO = { image: "Atlas_Core.Layout.logo", uri: "img/Atlas_Core$Layout$logo.svg" } as const;

const MENU_ICON = "Atlas_Core.Atlas_Filled.navigation-menu";
const SPACING_INNER = "spacing-inner-top spacing-inner-right spacing-inner-bottom spacing-inner-left";

/** The layout's static logo Image, as all three compile it (auto width / height unless given). */
function Logo({ name, class: className, width }: { name: string; class?: string; width?: number }): ReactNode {
  return (
    <Image
      name={name}
      class={className}
      datasource="image"
      imageObject={LOGO}
      imageUrl=""
      isBackgroundImage={false}
      onClickType="action"
      alternativeText=""
      widthUnit={width ? "pixels" : "auto"}
      width={width ?? 100}
      heightUnit="auto"
      height={100}
      iconSize={14}
      displayAs="fullImage"
      responsive={false}
      minHeightUnit="none"
      minHeight={0}
      maxHeightUnit="none"
      maxHeight={0}
    />
  );
}

/** On 11.15 (not yet rechecked): the page's content inside the unknown-layout marker. */
function NotMeasured({ layout, children }: { layout: string; children?: ReactNode }): ReactNode {
  return (
    <Unmodelled type="Layout" name={layout}>
      {children}
    </Unmodelled>
  );
}

/** Atlas_Core.Atlas_TopBar: a top bar (logo, menu bar), the menu in a slide-in sidebar on small screens. */
export function AtlasTopBarLayout(props: ContentLayoutProps): ReactNode {
  if (!ATLAS_MEASURED) return <NotMeasured layout={ATLAS_TOPBAR_LAYOUT}>{props.Main}</NotMeasured>;
  return (
    <MxPage classes={joinClasses(ATLAS_TOPBAR_LAYOUT_CLASS, props.class)} style={props.style}>
      <LayoutScope layout={ATLAS_TOPBAR_LAYOUT}>
        <ScrollContainer
          name="layoutContainer"
          layoutMode="Sidebar"
          scrollBehavior="PerRegion"
          top={{
            class: "region-topbar",
            sizeMode: "Auto",
            children: (
              <>
                <LayoutSnippet snippet="Atlas_Core.FeedbackWidget" />
                <Container name="container1" class="topbar-wrapper">
                  <Container name="container2" class="flex-row align-y-center" style={{ "--flex-gap": "var(--spacing-small)" } as CSSProperties}>
                    <SidebarToggle
                      name="sidebarToggle3"
                      class={`toggle-btn ${SPACING_INNER} btn-lg hide-desktop`}
                      buttonClass="btn-primary"
                      tooltip="Toggle Menu"
                      icon={MENU_ICON}
                    />
                    <Container name="container3" class="navbar-brand">
                      <Logo name="staticImage2" />
                    </Container>
                  </Container>
                  <Container name="container4">
                    <MenuBar name="menuBar2" class="hide-tablet hide-phone" menu={RESPONSIVE_MENU} />
                  </Container>
                  <Container name="container5" style={{ justifySelf: "end" }}>
                    <LayoutSnippet snippet="Atlas_Core.LanguageSelectorWidget" />
                  </Container>
                </Container>
              </>
            ),
          }}
          left={{
            class: "region-sidebar",
            sizeMode: "Pixels",
            size: 232,
            toggleMode: "Slide",
            initiallyOpen: false,
            children: <NavigationTree name="navigationTree1" menu={RESPONSIVE_MENU} />,
          }}
          centerRegion={{ class: "region-content", children: <MainPlaceholder>{props.Main}</MainPlaceholder> }}
        />
      </LayoutScope>
    </MxPage>
  );
}

/** Atlas_Core.Atlas_Default: a header (menu toggle, logo) over the content, the menu in a shrinking sidebar. */
export function AtlasDefaultLayout(props: ContentLayoutProps): ReactNode {
  if (!ATLAS_MEASURED) return <NotMeasured layout={ATLAS_DEFAULT_LAYOUT}>{props.Main}</NotMeasured>;
  return (
    <MxPage classes={joinClasses(ATLAS_DEFAULT_LAYOUT_CLASS, props.class)} style={props.style}>
      <LayoutScope layout={ATLAS_DEFAULT_LAYOUT}>
        <ScrollContainer
          name="layoutContainer"
          layoutMode="Headline"
          scrollBehavior="PerRegion"
          top={{
            class: "region-topbar",
            sizeMode: "Auto",
            children: (
              <>
                <LayoutSnippet snippet="Atlas_Core.FeedbackWidget" />
                <Container name="container1" class="topbar-content flex-row flex-nowrap align-y-center">
                  <SidebarToggle
                    name="sidebarToggle3"
                    class={`toggle-btn btn-lg ${SPACING_INNER}`}
                    buttonClass="btn-primary"
                    tooltip="Toggle Menu"
                    icon={MENU_ICON}
                  />
                  <Container name="container2" class="flex-row align-x-between flex-nowrap align-y-center" style={{ flex: "var(--flex-1)" }}>
                    <Container name="container3" class="navbar-brand" style={{ flex: "var(--flex-shrink)" }}>
                      <Logo name="staticImage1" />
                    </Container>
                    <LayoutSnippet snippet="Atlas_Core.LanguageSelectorWidget" />
                  </Container>
                </Container>
              </>
            ),
          }}
          left={{
            class: "region-sidebar",
            sizeMode: "Pixels",
            size: 232,
            toggleMode: "Shrink",
            initiallyOpen: false,
            children: <NavigationTree name="navigationTree3" menu={RESPONSIVE_MENU} />,
          }}
          centerRegion={{ class: "region-content", children: <MainPlaceholder>{props.Main}</MainPlaceholder> }}
        />
      </LayoutScope>
    </MxPage>
  );
}

/** The `Topbar` placeholder of Atlas_SideBar, with the page's own context restored around its content. */
function TopbarPlaceholder({ children }: { children?: ReactNode }): ReactNode {
  const page = useHostPage();
  return (
    <Placeholder name="Topbar">
      <PageContent page={page}>{children}</PageContent>
    </Placeholder>
  );
}

/** Atlas_Core.Atlas_SideBar: a permanent sidebar (logo, menu) beside a slim top bar the page fills (`Topbar`). */
export function AtlasSideBarLayout(props: SideBarLayoutProps): ReactNode {
  if (!ATLAS_MEASURED) {
    return (
      <NotMeasured layout={ATLAS_SIDEBAR_LAYOUT}>
        {props.Topbar}
        {props.Main}
      </NotMeasured>
    );
  }
  return (
    <MxPage classes={joinClasses(ATLAS_SIDEBAR_LAYOUT_CLASS, props.class)} style={props.style}>
      <LayoutScope layout={ATLAS_SIDEBAR_LAYOUT}>
        <ScrollContainer
          name="layoutContainer"
          layoutMode="Sidebar"
          scrollBehavior="PerRegion"
          top={{
            class: "border-bottom region-topbar topbar-secondary",
            sizeMode: "Auto",
            children: (
              <>
                <LayoutSnippet snippet="Atlas_Core.FeedbackWidget" />
                <Container name="container4" class="flex-row align-y-center flex-nowrap">
                  <Container
                    name="container6"
                    class="spacing-inner-right-medium spacing-inner-left-medium flex-row align-y-center flex-nowrap"
                    style={{ flex: "var(--flex-grow)" }}
                  >
                    <SidebarToggle
                      name="sidebarToggle6"
                      class={`toggle-btn-sidebar-mobile ${SPACING_INNER} hide-desktop hide-tablet btn-lg`}
                      buttonClass="btn-primary"
                      tooltip="Toggle Menu"
                      icon={MENU_ICON}
                    />
                    <TopbarPlaceholder>{props.Topbar}</TopbarPlaceholder>
                  </Container>
                  <LayoutSnippet snippet="Atlas_Core.LanguageSelectorWidget_Dark" />
                </Container>
              </>
            ),
          }}
          left={{
            class: "region-sidebar",
            sizeMode: "Pixels",
            size: 232,
            toggleMode: "Shrink",
            initiallyOpen: true,
            children: (
              <Container name="container1" class="sidebar-wrapper">
                <Logo name="staticImage1" class="sidebar-brand-logo" width={36} />
                <SidebarToggle
                  name="sidebarToggle4"
                  class="toggle-btn-sidebar hide-phone"
                  buttonClass="btn-default"
                  tooltip="Toggle Menu"
                  icon="Atlas_Core.Atlas_Filled.chevron-right"
                />
                <NavigationTree name="navigationTree3" class="spacing-outer-top-large" menu={RESPONSIVE_MENU} />
              </Container>
            ),
          }}
          centerRegion={{ class: "region-content", children: <MainPlaceholder>{props.Main}</MainPlaceholder> }}
        />
      </LayoutScope>
    </MxPage>
  );
}
