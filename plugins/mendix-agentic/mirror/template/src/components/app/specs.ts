/**
 * THE TRANSLATOR'S SPECS FOR THE APP'S OWN WIDGETS — app content, not machinery. Starts empty.
 *
 * Each widget in ./index.ts → APP_WIDGETS gets one spec here, so a page holding it seeds to its
 * component instead of `<Unmodelled>`: its model `$Type` (and `widgetId` for a pluggable widget),
 * the component's export name, and where each model key goes. The rules and helpers are the
 * engine's (translator/spec-rules.ts; the rule kinds are described in translator/specs.ts). Pure
 * data, no React: the translator reads it in Node. A spec here wins over the engine's for the same
 * widget type.
 *
 *   import { caption, PLUGGABLE, widgets } from "../../../translator/spec-rules.ts";
 *
 *   {
 *     $Type: "CustomWidgets$CustomWidget",
 *     widgetId: "com.example.widget.ShippingLabel",
 *     component: "ShippingLabel",
 *     keys: {
 *       ...PLUGGABLE,
 *       object: { t: "object", strict: true, keys: { content: widgets("content"), "ct:hintText": caption("hintText") } },
 *     },
 *   },
 */
import type { WidgetSpec } from "../../../translator/spec-rules.ts";

export const APP_SPECS: readonly WidgetSpec[] = [];
