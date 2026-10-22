/**
 * THE APP'S OWN LAYOUT COMPONENTS — app content, not machinery. Starts empty.
 *
 * The mirror has no layout interpreter: each layout a page uses is one hand-written React
 * component that reproduces the compiled layout (`<checkout>/deployment/web/layouts/<Layout>.js`)
 * with the shells in ../ (MxPage, ScrollContainer, Placeholder via MainPlaceholder, PopupWindow via
 * ScrollPopup, MenuBar with ../navigation.ts). Until a layout has a component here, a page that
 * uses it renders inside <Unmodelled type="Layout"> — its content shows, its chrome does not.
 *
 * To add one:
 *   1. Write the component in this folder (e.g. `AppTopBarLayout.tsx`), export it below.
 *   2. Add its entry to ./layouts.ts → APP_LAYOUTS (layout name → component, slots, title).
 *   3. `npm run seed:all --registries-only` is not needed; the interpreter reads APP_LAYOUTS live.
 *
 * Titan Time's TitanTopBarLayout.tsx is the worked example of a top-bar layout with a menu and a
 * profile snippet (Titan Time/ui/src/layouts/), read it; do not copy its classes or names.
 */
export {};
