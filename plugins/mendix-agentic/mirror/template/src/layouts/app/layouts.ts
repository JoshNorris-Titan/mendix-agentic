/**
 * The app's layouts the mirror reproduces: model layout name → the component in ./index.ts, its
 * placeholder props, whether it takes the page title, and whether it is a pop-up layout. App
 * content; starts empty. Pure data (no React), because translator/specs.ts reads it in Node as well
 * as in the browser. The shape is the engine's (../layoutTable.ts); Atlas Core's three content
 * layouts are already the engine's (../layoutTable.ts → ATLAS_LAYOUTS), so list them here only to
 * replace them.
 *
 *   "Shop_Theme.TopBar": { component: "ShopTopBarLayout", slots: ["Main"], title: false, menu: true },
 *   "Shop_Theme.Popup":  { component: "ShopPopupLayout", slots: ["Main"], title: true, popup: true },
 */
import type { LayoutEntry } from "../layoutTable.ts";

export type AppLayout = LayoutEntry;

export const APP_LAYOUTS: Readonly<Record<string, AppLayout>> = {};
