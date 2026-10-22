/**
 * Layout shells. A page picks the component named after its model `layout` (translator/specs.ts →
 * LAYOUTS) and passes its content in the prop named after the placeholder (`Main`):
 *
 *   "<App>.<ContentLayout>"  → <AppContentLayout Main={…} class? style? />   (written per app, ./app/)
 *   "Atlas_Core.PopupLayout" → <PopupLayout title="…" Main={…} popupWidth? popupHeight? popupResizable? location? />
 *
 * They read the page's PageContext (wrap them in <PageContext.Provider>), and the page's data /
 * roles / expressions through the other context.ts providers. Atlas Core's two popup layouts stay
 * here because Atlas Core stays installed in every starter app; everything else is the app's own.
 */
export { MainPlaceholder, ScrollPopup, type ContentLayoutProps } from "./SimpleLayouts.tsx";
export { PopupLayout, POPUP_LAYOUT, POPUP_LAYOUT_CLASS, type PopupLayoutProps } from "./PopupLayout.tsx";
export { PopupLayoutNoHeader, POPUP_LAYOUT_NOHEADER, POPUP_LAYOUT_NOHEADER_CLASS } from "./SimpleLayouts.tsx";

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
} from "./ScrollContainer.tsx";
export { Placeholder, type PlaceholderProps } from "./Placeholder.tsx";
export { LayoutGrid, LayoutGridRow, LayoutGridColumn, type LayoutGridProps, type LayoutGridRowProps, type LayoutGridColumnProps, type ColumnWeight } from "./LayoutGrid.tsx";
export { MenuBar, type MenuBarProps, type MenuItem, type MenuItemAction } from "./MenuBar.tsx";
export { PopupMenu, type PopupMenuProps, type PopupMenuBasicItem, type PopupMenuCustomItem } from "./PopupMenu.tsx";
export { RESPONSIVE_MENU } from "./navigation.ts";
export { RoleGate, roleAllowed, isNamedUser, type RoleGateProps } from "./roles.ts";
export { LayoutScope, SnippetScope, PageContent } from "./scope.tsx";
