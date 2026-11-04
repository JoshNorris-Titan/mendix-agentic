/**
 * Universal props — carried by every mirror component, one per Studio Pro widget.
 *
 * | Prop           | Studio Pro property                          | DOM effect                                  |
 * |----------------|----------------------------------------------|---------------------------------------------|
 * | `name`         | Name                                         | `mx-name-{name}` on the widget's class list |
 * | `class`        | Class                                        | appended after `mx-name-{name}`             |
 * | `style`        | Style (and variable-setting design props)    | `style=""` on the same element              |
 * | `dynamicClass` | Dynamic classes (a Mendix expression string) | its value appended to the same class list   |
 * | `visible`      | Visibility (`true`/`false`, or an expression)| hidden = absent from the DOM                |
 * | `designProperties` | Design tab (`appearance.designProperties`) | classes after `class`, style after `style` |
 * | `raw`          | model properties the mirror does not render  | none — carried for round-trip (S6 sidecar)  |
 *
 * `designProperties` (added by S6) is the model's object with the kind prefixes dropped, in the
 * model's key order: `{ Weight: "Semibold", Spacing: { "margin-bottom": "M" }, "Full width": true }`.
 * The compiled static class is `mx-name-{name} {class} {design classes}` and the design classes
 * follow the key order; variable-setting options add inline style (./designProperties.ts has the
 * verified rule). A component resolves them against its design-property WIDGET TYPE — the key in
 * design-properties.json ("DivContainer", "Button", a pluggable widget's id, …) — which it passes
 * to `useUniversal`; a component that passes none throws when given design properties.
 *
 * `dynamicClass` and a string `visible` are Mendix expression *source strings*, exactly as the
 * model stores them. They are evaluated by the ONE evaluator interface in `src/context.ts`
 * (`ExpressionEvaluator`, installed with `<ExpressionContext.Provider>`). The default evaluator
 * understands literals only (`'badge-draft'`, `true`, `false`) and throws on anything else, so an
 * unevaluated expression can never silently render as "no class" or "visible".
 *
 * Visibility is also gated by the session's role gate (`Session.isAllowed`, S4), checked first:
 * a gated-off widget is absent and its own expressions are never evaluated.
 *
 * Element ids: Mendix gives each input / label a DOM id from `DerivedUniqueIdProperty`, i.e.
 * `{widgetId}_{random}_{counter}` — random per session, so no CSS can target it. The mirror uses
 * a deterministic id instead: `{widgetId}` plus `_{index}` per enclosing ListView item
 * (`IdScopeContext`), so ids stay unique inside list templates and stable across renders.
 */
import { createContext, useContext, type CSSProperties } from "react";
import { DESIGN_DEFINITIONS } from "./designDefinitions.ts";
import { resolveDesignProperties, type DesignProperties } from "./designProperties.ts";
import {
  evaluateBoolean,
  evaluateString,
  usePage,
  useExpressionEvaluator,
  useObjectScope,
  useSession,
  widgetIdFor,
  type ModelJson,
  type ObjectScope,
  type WidgetRef,
} from "../context.ts";

/** Opaque model JSON the mirror carries but does not render. */
export type RawProps = ModelJson;

export interface UniversalProps {
  /** Widget name; renders as the class `mx-name-{name}`. */
  name: string;
  /** Studio Pro *Class*: space-separated classes. */
  class?: string;
  /** Studio Pro *Style*, as Mendix renders it (an inline style object). */
  style?: CSSProperties;
  /** Studio Pro *Dynamic classes*: a Mendix expression source string. */
  dynamicClass?: string;
  /** Studio Pro *Visibility*: `false` hides; a string is a Mendix expression source. Default visible. */
  visible?: boolean | string;
  /** Studio Pro *Design properties* (model `appearance.designProperties`, kind prefixes dropped). Key order matters. */
  designProperties?: DesignProperties;
  /** Model properties the mirror does not render, carried for round-trip. */
  raw?: RawProps;
}

/** The static class tokens, joined, each once (first occurrence wins) — the page compiler's own dedupe. */
export function uniqueClasses(...parts: Array<string | false | null | undefined>): string {
  return [...new Set(parts.flatMap((p) => (p ? p.split(/\s+/) : [])).filter(Boolean))].join(" ");
}

/** Joins class fragments with single spaces, skipping empty ones (the same result as Mendix's classnames). */
export function joinClasses(...parts: Array<string | false | null | undefined>): string {
  let out = "";
  for (const part of parts) {
    if (!part) continue;
    out = out ? `${out} ${part}` : part;
  }
  return out;
}

/** Suffix for element ids inside ListView items: "" outside any list, "_0", "_0_2", … inside. */
export const IdScopeContext = createContext<string>("");

/** The compiled widget id for `name` on the page in context. */
export function useWidgetRef(name: string): WidgetRef {
  return { name, widgetId: widgetIdFor(usePage(), name) };
}

/** The mirror's deterministic DOM id for a widget (see the header). */
export function useElementId(widget: WidgetRef): string {
  return `${widget.widgetId}${useContext(IdScopeContext)}`;
}

export interface ResolvedUniversal {
  /** False means: render nothing at all. */
  visible: boolean;
  /** `mx-name-{name} {class} {design classes} {dynamic classes}` — prepend or append a widget's own base classes. */
  className: string;
  style: CSSProperties | undefined;
  /** The widget, as the compiled page names it. */
  widget: WidgetRef;
  /** The object in scope for this widget's expressions and data. */
  scope: ObjectScope | null | undefined;
}

/**
 * Resolves the universal props for one widget. Every component calls this first and returns
 * `null` when `visible` is false — hidden means absent (contract §1 rule 3).
 *
 * `designType` is the component's design-property widget type (see the header); without one, a
 * non-empty `designProperties` throws rather than render without its classes.
 */
export function useUniversal(props: UniversalProps, designType?: string): ResolvedUniversal {
  const evaluator = useExpressionEvaluator();
  const session = useSession();
  const scope = useObjectScope();
  const widget = useWidgetRef(props.name);
  const design = designFor(props, designType);
  const base = { style: design.style, widget, scope };

  if (props.visible === false || !session.isAllowed(widget)) {
    return { ...base, visible: false, className: "" };
  }
  if (typeof props.visible === "string") {
    const shown = evaluateBoolean(evaluator, { source: props.visible, kind: "visible", widget, scope });
    if (!shown) return { ...base, visible: false, className: "" };
  }
  const dynamic =
    props.dynamicClass === undefined
      ? undefined
      : evaluateString(evaluator, { source: props.dynamicClass, kind: "dynamicClass", widget, scope });
  return {
    ...base,
    visible: true,
    // The compiler drops a design-property class the Class property already has, keeping the first
    // occurrence (Class "card" plus a Card style gives "card" once; "d-block" twice gives it once).
    // Dynamic classes are left out of the dedupe, as the compiler leaves them.
    className: joinClasses(uniqueClasses(`mx-name-${props.name}`, props.class, design.classes), dynamic),
  };
}

/**
 * The design classes and style of something that is NOT a widget and so has no universal props of
 * its own — a layout-grid row or column (`class`, `style`, `designProperties`; no name, no
 * visibility, no widget id). Same rule as a widget's: the design style is applied after *Style*.
 */
export function resolveNonWidgetDesign(
  part: { class?: string; style?: CSSProperties; designProperties?: DesignProperties },
  designType: string,
): { classes: string; style: CSSProperties | undefined } {
  return designFor({ name: "", class: part.class, style: part.style, designProperties: part.designProperties }, designType);
}

/** The design classes, and the style with the design properties' inline entries after *Style*. */
function designFor(props: UniversalProps, designType: string | undefined): { classes: string; style: CSSProperties | undefined } {
  const values = props.designProperties;
  if (!values || Object.keys(values).length === 0) return { classes: "", style: props.style };
  if (!designType) {
    throw new Error(`widget "${props.name}": this component does not declare a design-property widget type, so its design properties cannot be rendered`);
  }
  const resolved = resolveDesignProperties(values, designType, DESIGN_DEFINITIONS);
  const extra = Object.keys(resolved.style).length > 0;
  return { classes: resolved.classes, style: extra ? ({ ...props.style, ...resolved.style } as CSSProperties) : props.style };
}
