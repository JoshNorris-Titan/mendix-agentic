/**
 * Layout shells. A page picks the component named after its model `layout` (translator/specs.ts →
 * LAYOUTS) and passes its content in the prop named after the placeholder (`Main`; Atlas_SideBar
 * also has `Topbar`):
 *
 *   "Atlas_Core.Atlas_TopBar" → <AtlasTopBarLayout Main={…} class? style? />   (also Atlas_Default, Atlas_SideBar)
 *   "Atlas_Core.PopupLayout"  → <PopupLayout title="…" Main={…} popupWidth? popupHeight? popupResizable? location? />
 *   "<App>.<ContentLayout>"   → <AppContentLayout Main={…} class? style? />    (written per app, ./app/)
 *
 * They read the page's PageContext (wrap them in <PageContext.Provider>), and the page's data /
 * roles / expressions through the other context.ts providers. Atlas Core's layouts are here because
 * Atlas Core is installed in every app made from the standard starting point (./layoutTable.ts);
 * everything else is the app's own.
 */
export { MainPlaceholder, ScrollPopup, type ContentLayoutProps } from "./SimpleLayouts.tsx";
export { PopupLayout, POPUP_LAYOUT, POPUP_LAYOUT_CLASS, type PopupLayoutProps } from "./PopupLayout.tsx";
export { PopupLayoutNoHeader, POPUP_LAYOUT_NOHEADER, POPUP_LAYOUT_NOHEADER_CLASS } from "./SimpleLayouts.tsx";
export {
  AtlasTopBarLayout,
  AtlasDefaultLayout,
  AtlasSideBarLayout,
  ATLAS_TOPBAR_LAYOUT,
  ATLAS_TOPBAR_LAYOUT_CLASS,
  ATLAS_DEFAULT_LAYOUT,
  ATLAS_DEFAULT_LAYOUT_CLASS,
  ATLAS_SIDEBAR_LAYOUT,
  ATLAS_SIDEBAR_LAYOUT_CLASS,
  type SideBarLayoutProps,
} from "./AtlasLayouts.tsx";
export { ATLAS_LAYOUTS, type LayoutEntry } from "./layoutTable.ts";

// The app's own layouts (written per app; see ./app/index.ts).
export * from "./app/index.ts";

// The runtime chrome around a page.
export { MxPage, type MxPageProps } from "./MxPage.tsx";
export { PopupWindow, FIRST_WINDOW_ID, FIRST_WINDOW_Z_INDEX, FIRST_UNDERLAY_Z_INDEX, type PopupWindowProps } from "./PopupWindow.tsx";

// Layout-owned widgets.
export {
  ScrollContainer,
  type ScrollContainerProps,
  type ScrollContainerRegion,
  type ScrollContainerCenterRegion,
  type ScrollContainerLayoutMode,
  type ScrollBehavior,
  type RegionSizeMode,
  type ToggleMode,
  type SidebarToggleState,
  SidebarToggleContext,
} from "./ScrollContainer.tsx";
export { SidebarToggle, type SidebarToggleProps } from "./SidebarToggle.tsx";
export { NavigationTree, type NavigationTreeProps } from "./NavigationTree.tsx";
export { Placeholder, type PlaceholderProps } from "./Placeholder.tsx";
export { LayoutGrid, LayoutGridRow, LayoutGridColumn, type LayoutGridProps, type LayoutGridRowProps, type LayoutGridColumnProps, type ColumnWeight } from "./LayoutGrid.tsx";
export { MenuBar, type MenuBarProps, type MenuItem, type MenuItemAction } from "./MenuBar.tsx";
export { PopupMenu, type PopupMenuProps, type PopupMenuBasicItem, type PopupMenuCustomItem } from "./PopupMenu.tsx";
export { RESPONSIVE_MENU } from "./navigation.ts";
export { RoleGate, roleAllowed, isNamedUser, type RoleGateProps } from "./roles.ts";
export { LayoutScope, SnippetScope, PageContent, useHostPage } from "./scope.tsx";
