/**
 * Captions — the value of every Studio Pro property stored as a client template
 * (`ct:…` in the model: Pages$ClientTemplate). A plain text needs nothing; a template with
 * parameters is filled in at render time.
 *
 *   type Caption = string | CaptionTemplate
 *   interface CaptionTemplate { template: string; parameters: readonly CaptionParameter[]; fallback?: string }
 *   type CaptionParameter =
 *     | { attribute: string; formattingInfo?: FormattingInfo; entityRef?: ModelJson; sourceVariable?: ModelJson }
 *     | { expression: string; formattingInfo?: FormattingInfo }
 *
 * Model → Caption: `t:template` (its en_US text) → `template`; `parameters[]` → `parameters`, each
 * with `attributeRef.attribute` → `attribute` (plus `attributeRef.entityRef` → `entityRef`,
 * `sourceVariable` → `sourceVariable` when present) or `expression`, and `formattingInfo`;
 * `t:fallback` → `fallback`. A template with no parameters is a plain string.
 *
 * How the compiled page does it (verified in deployment/web/pages/*.js, Shop.Order_Overview
 * txtDateRange "{1} · {2} – {3}"): the compiler turns the template into ONE string expression,
 * the literal pieces joined with `+` to each parameter —
 *   expression parameter → the expression itself;
 *   attribute parameter  → the attribute formatted by type: a string as is, an enumeration through
 *                          getCaption(attr, enum), a number or date through _format(attr, config).
 * Empty values (read in the client's expression functions, BXLj1z4D.js / D2ADhpci.js): `+` turns
 * an empty operand into "", and getCaption / _format return "" for an empty value — so an empty
 * parameter leaves its slot empty and the literal pieces stay ("Hours: {1}" → "Hours: ").
 * UNAVAILABLE is different: a parameter read through an EMPTY VARIABLE (`$currentObject` in a data
 * view with no object) throws EmptyVariableAccessError, which makes the whole `+` expression — the
 * caption — unavailable, literal pieces included ("Total: {1} hrs" → ""). A caption that ends up
 * "" renders as each widget renders an empty caption (a Text: U+00A0).
 *
 * The mirror does the same. With the runtime's evaluator (src/data/runtime.ts) the WHOLE template
 * goes to `ExpressionEvaluator.evaluateTemplate`, which builds the compiler's tree
 * (src/expr/template.ts, proved against the compiled pages by S4's oracle) and evaluates it once.
 * An evaluator without `evaluateTemplate` (tests, the literal-only default) gets the parameters one
 * by one — attribute parameters → DataResolver.attribute(…).displayValue (the resolver formats by
 * type; `unavailable` makes the whole caption ""), expression parameters → the evaluator with kind
 * "caption". Without a resolver / evaluator installed a parameterized caption throws; a plain
 * string never needs either. `{n}` beyond the parameters throws.
 *
 * FALLBACK (`t:fallback`, SPB-174). The compiler wraps a caption with a non-empty fallback text in
 * `_catchEmptyVar(<the + expression>, "<fallback>")` (compiled by 11.15.0: Ameristar's
 * Main.Order_FinalExam_Details, a text box's screen-reader label "Corrected value for {1}" with
 * fallback "Corrected value"); the client's `_catchEmptyVar` is `arg1 ?? arg2` where an empty
 * variable read in `arg1` makes it undefined (identical in 11.12.6's and 11.15.0's client). The
 * `+` expression is never null itself — `+` turns an empty operand into "" and `_format` /
 * `getCaption` return "" for an empty value — so the fallback shows when the caption is UNAVAILABLE,
 * and not for an empty value. (The one exception would be a template that is exactly one String
 * attribute whose value the client holds as null rather than ""; the mirror holds an empty String as
 * undefined either way and cannot tell them apart, so it does not guess: an empty value shows "".)
 * Both paths do this: the runtime's evaluateTemplate (src/data/runtime.ts) and the parameter-by-
 * parameter one below. A template with no parameters is never unavailable, so its fallback never shows.
 */
import {
  evaluateString,
  useDataResolver,
  useExpressionEvaluator,
  type DataResolver,
  type ExpressionEvaluator,
  type FormattingInfo,
  type ModelJson,
  type ObjectScope,
  type WidgetRef,
} from "../context.ts";

export interface CaptionAttributeParameter {
  /** `attributeRef.attribute`, e.g. "Shop.Order.OrderDate". */
  attribute: string;
  formattingInfo?: FormattingInfo;
  /** `attributeRef.entityRef` — association steps to the attribute's object. */
  entityRef?: ModelJson;
  /** `sourceVariable` — the page variable the attribute is read from, instead of the object in scope. */
  sourceVariable?: ModelJson;
}

export interface CaptionExpressionParameter {
  /** The parameter's Mendix expression source. */
  expression: string;
  formattingInfo?: FormattingInfo;
}

export type CaptionParameter = CaptionAttributeParameter | CaptionExpressionParameter;

export interface CaptionTemplate {
  /** The template text with `{1}`, `{2}`, … placeholders. */
  template: string;
  parameters: readonly CaptionParameter[];
  /** `t:fallback`: shown instead of an unavailable caption — see the header. */
  fallback?: string;
}

/** A caption: plain text, or a template with parameters. */
export type Caption = string | CaptionTemplate;

export interface CaptionContext {
  evaluator: ExpressionEvaluator;
  resolver: DataResolver;
  /** The widget whose caption this is. */
  widget: WidgetRef;
  scope: ObjectScope | null | undefined;
}

/** The text a caption renders as. */
export function resolveCaption(caption: Caption, ctx: CaptionContext): string {
  if (typeof caption === "string") return caption;
  for (const m of caption.template.matchAll(/\{(\d+)\}/g)) {
    const n = Number(m[1]);
    if (n < 1 || n > caption.parameters.length) {
      throw new Error(`caption of widget "${ctx.widget.name}": template "${caption.template}" uses {${m[1]}} but has ${caption.parameters.length} parameter(s)`);
    }
  }
  // The runtime's evaluator runs the whole template as the compiler's ONE `+` expression (header).
  if (ctx.evaluator.evaluateTemplate) {
    return ctx.evaluator.evaluateTemplate({
      template: caption.template,
      parameters: caption.parameters,
      ...(caption.fallback ? { fallback: caption.fallback } : {}),
      widget: ctx.widget,
      scope: ctx.scope,
    });
  }
  // Parameter by parameter (no runtime evaluator: tests, the literal-only default). An attribute the
  // resolver reports UNAVAILABLE still makes the whole caption unavailable, as the one expression would.
  let unavailable = false;
  const values = caption.parameters.map((p) => {
    if ("expression" in p) {
      return evaluateString(ctx.evaluator, { source: p.expression, kind: "caption", widget: ctx.widget, scope: ctx.scope });
    }
    const locate: Record<string, unknown> = {};
    if (p.entityRef !== undefined) locate.entityRef = p.entityRef;
    if (p.sourceVariable !== undefined) locate.sourceVariable = p.sourceVariable;
    const state = ctx.resolver.attribute({
      attribute: p.attribute,
      formattingInfo: p.formattingInfo,
      widget: ctx.widget,
      scope: ctx.scope,
      raw: Object.keys(locate).length > 0 ? locate : undefined,
    });
    if (state.unavailable) unavailable = true;
    return state.displayValue;
  });
  if (unavailable) return caption.fallback ?? "";
  return caption.template.replace(/\{(\d+)\}/g, (_m, n: string) => values[Number(n) - 1]!);
}

/** A caption resolver bound to the context providers. Call the hook unconditionally. */
export function useCaptionResolver(): (caption: Caption | undefined, widget: WidgetRef, scope: ObjectScope | null | undefined) => string | undefined {
  const evaluator = useExpressionEvaluator();
  const resolver = useDataResolver();
  return (caption, widget, scope) => (caption === undefined ? undefined : resolveCaption(caption, { evaluator, resolver, widget, scope }));
}
