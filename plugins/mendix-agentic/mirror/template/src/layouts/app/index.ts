/**
 * THE APP'S OWN LAYOUT COMPONENTS — app content, not machinery. Starts empty.
 *
 * The mirror has no layout interpreter: each layout a page uses is one hand-written React
 * component that reproduces the compiled layout (`<checkout>/deployment/web/layouts/<Layout>.js`)
 * with the shells in ../ (MxPage, ScrollContainer, Placeholder via MainPlaceholder, PopupWindow via
 * ScrollPopup, MenuBar and NavigationTree with ../navigation.ts, SidebarToggle). Until a layout has a component here, a page that
 * uses it renders inside <Unmodelled type="Layout"> — its content shows, its chrome does not.
 *
 * To add one:
 *   1. Write the component in this folder (e.g. `AppTopBarLayout.tsx`), export it below.
 *   2. Add its entry to ./layouts.ts → APP_LAYOUTS (layout name → component, slots, title, and
 *      `popup: true` for a pop-up layout).
 *   3. `npm run seed:all --registries-only` is not needed; the interpreter reads APP_LAYOUTS live.
 *
 * Atlas Core's three content layouts are already the engine's (../AtlasLayouts.tsx, the worked
 * example of a layout with a menu, a toggleable sidebar and snippets); the snippets they place that
 * depend on the app come from ./snippets.tsx. A layout of the app's own (its theme module's) goes
 * here.
 */
export {};
