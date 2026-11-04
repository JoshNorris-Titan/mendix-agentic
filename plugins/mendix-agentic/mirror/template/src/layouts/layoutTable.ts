/**
 * What the mirror needs to know about a layout it reproduces, and the Atlas Core layouts the engine
 * itself reproduces (./AtlasLayouts.tsx). Pure data (no React), because translator/specs.ts and
 * scripts/seed-all.mjs read it in Node as well as in the browser.
 *
 * An app's own layouts use the same shape in ./app/layouts.ts → APP_LAYOUTS; an app entry under the
 * same layout name wins over the engine's (it is spread after).
 */

export interface LayoutEntry {
  /** The component's export name in ./index.ts (the engine's) or ./app/index.ts (the app's). */
  component: string;
  /** The placeholder props it takes (`["Main"]`). */
  slots: readonly string[];
  /** True when it takes the page title (popup layouts). */
  title: boolean;
  /** True when it is a pop-up layout: its pages open in the runtime's popup window and take the
   *  pop-up size props (width, height, resizable). Default false. */
  popup?: boolean;
  /** True when it shows the Responsive navigation menu (./navigation.ts); its items are role-filtered. */
  menu?: boolean;
  /** Snippets it places, so the role matrix reads their gates too. */
  snippets?: readonly string[];
}

/** Atlas Core's three content layouts (in every app made from the standard starting point). */
export const ATLAS_LAYOUTS: Readonly<Record<string, LayoutEntry>> = {
  "Atlas_Core.Atlas_TopBar": {
    component: "AtlasTopBarLayout",
    slots: ["Main"],
    title: false,
    menu: true,
    snippets: ["Atlas_Core.FeedbackWidget", "Atlas_Core.LanguageSelectorWidget"],
  },
  "Atlas_Core.Atlas_Default": {
    component: "AtlasDefaultLayout",
    slots: ["Main"],
    title: false,
    menu: true,
    snippets: ["Atlas_Core.FeedbackWidget", "Atlas_Core.LanguageSelectorWidget"],
  },
  "Atlas_Core.Atlas_SideBar": {
    component: "AtlasSideBarLayout",
    slots: ["Main", "Topbar"],
    title: false,
    menu: true,
    snippets: ["Atlas_Core.FeedbackWidget", "Atlas_Core.LanguageSelectorWidget_Dark"],
  },
};
