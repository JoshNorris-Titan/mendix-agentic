/**
 * THE APP'S OWN WIDGET COMPONENTS — app content, not machinery. Starts empty.
 *
 * A pluggable widget that is not a standard Mendix one (an add-on the app built or bought, with no
 * component in ../ or ../marketplace/) gets its component here, so a suite upgrade never touches it.
 * ../index.ts re-exports everything below, so pages and the page interpreter (src/pages/render.tsx)
 * find the component by name like any library component.
 *
 * To add one:
 *   1. Write the component in this folder (e.g. `ShippingLabel.tsx`, with `useUniversal` from
 *      ../universal.ts), and export it below by name.
 *   2. Add it to APP_WIDGETS: the widget's type id (its `widgetId` in the model, e.g.
 *      "com.example.widget.ShippingLabel") → the component.
 *   3. Give the translator its spec in ./specs.ts → APP_SPECS (a list of `WidgetSpec`, built with the
 *      helpers in translator/spec-rules.ts), so a page holding the widget seeds to it.
 */
import type { ComponentType } from "react";

/** Widget type id → the app's component for it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each component has its own props
export const APP_WIDGETS: Readonly<Record<string, ComponentType<any>>> = {};
