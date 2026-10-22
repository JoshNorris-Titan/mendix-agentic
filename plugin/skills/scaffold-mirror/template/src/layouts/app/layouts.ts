/**
 * The app's layouts the mirror reproduces: model layout name → the component in ./index.ts, its
 * placeholder props, and whether it takes the page title (popups do). App content; starts empty.
 * Pure data (no React), because translator/specs.ts reads it in Node as well as in the browser.
 *
 *   "MyApp_Theme.TopBar": { component: "AppTopBarLayout", slots: ["Main"], title: false, menu: true },
 */
export interface AppLayout {
  /** The component's export name in ./index.ts. */
  component: string;
  /** The placeholder props it takes (`["Main"]`). */
  slots: readonly string[];
  /** True when it takes the page title (popup layouts). */
  title: boolean;
  /** True when it shows the Responsive navigation menu (../navigation.ts); its items are role-filtered. */
  menu?: boolean;
  /** Snippets it places, so the role matrix reads their gates too. The starter uses no snippets. */
  snippets?: readonly string[];
}

export const APP_LAYOUTS: Readonly<Record<string, AppLayout>> = {};
