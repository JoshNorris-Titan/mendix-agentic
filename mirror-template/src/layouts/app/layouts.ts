/**
 * The app's layouts the mirror reproduces: model layout name → the component in ./index.ts, its
 * placeholder props, and whether it takes the page title (popups do). App content; starts empty.
 * Pure data (no React), because translator/specs.ts reads it in Node as well as in the browser.
 *
 *   "MyApp_Theme.TopBar": { component: "AppTopBarLayout", slots: ["Main"], title: false },
 */
export const APP_LAYOUTS: Readonly<Record<string, { component: string; slots: readonly string[]; title: boolean }>> = {};
