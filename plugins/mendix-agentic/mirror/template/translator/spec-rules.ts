/**
 * The building blocks of a widget spec (./specs.ts): the rule type, the spec type, and the small
 * helpers every spec is written with. Kept apart from ./specs.ts so an app's own specs
 * (src/components/app/specs.ts → APP_SPECS, app content) can use the same helpers without an
 * import cycle: ./specs.ts reads APP_SPECS, and APP_SPECS reads only this file.
 *
 * The rules themselves are described in ./specs.ts's header.
 */
import type { JsonValue } from "./ir.ts";

export type Rule =
  | { t: "prop"; prop: string; as?: string; empty?: JsonValue; omitEmpty?: boolean }
  | { t: "appearance" }
  | { t: "visibility" }
  | { t: "editability" }
  | { t: "attributeRef" }
  | { t: "widgets"; prop: string }
  | { t: "object"; keys: Readonly<Record<string, Rule>>; strict: boolean }
  | { t: "objects"; prop: string; keys: Readonly<Record<string, Rule>>; strict: boolean; itemType?: string }
  | { t: "literal" };

export interface WidgetSpec {
  /** The model `$Type`. */
  $Type: string;
  /** For CustomWidgets$CustomWidget: the pluggable widget's id. */
  widgetId?: string;
  /** The library component. */
  component: string;
  keys: Readonly<Record<string, Rule>>;
}

/** The TSX prop `prop`, the model value verbatim (or through codec `as`). */
export const p = (prop: string, extra: Partial<Extract<Rule, { t: "prop" }>> = {}): Rule => ({ t: "prop", prop, ...extra });
/** A client template (`ct:` key) → a Caption prop. */
export const caption = (prop: string, omitEmpty = false): Rule => ({ t: "prop", prop, as: "caption", ...(omitEmpty ? { omitEmpty } : {}) });
/** A translatable text (`t:` key) → a string prop. */
export const text = (prop: string, omitEmpty = true): Rule => ({ t: "prop", prop, as: "text", ...(omitEmpty ? { omitEmpty } : {}) });
/** A widget list → JSX children (`"children"`) or a slot prop. */
export const widgets = (prop: string): Rule => ({ t: "widgets", prop });

/** Keys every widget shares. */
export const COMMON: Readonly<Record<string, Rule>> = {
  $Type: { t: "literal" },
  name: p("name"),
  appearance: { t: "appearance" },
  conditionalVisibilitySettings: { t: "visibility" },
};

/** Keys every input widget (Pages$MemberWidget) shares — src/components/input.ts. */
export const INPUT: Readonly<Record<string, Rule>> = {
  ...COMMON,
  "ct:labelTemplate": caption("label"),
  attributeRef: { t: "attributeRef" },
  "ct:screenReaderLabel": caption("screenReaderLabel", true),
  tabIndex: p("tabIndex"),
  editable: p("editable"),
  readOnlyStyle: p("readOnlyStyle"),
  ariaRequired: p("ariaRequired"),
  conditionalEditabilitySettings: { t: "editability" },
};

/** Keys every pluggable widget shares outside its `object` (add `object` and any system properties). */
export const PLUGGABLE: Readonly<Record<string, Rule>> = {
  ...COMMON,
  widgetId: { t: "literal" },
  tabIndex: p("tabIndex"),
};
