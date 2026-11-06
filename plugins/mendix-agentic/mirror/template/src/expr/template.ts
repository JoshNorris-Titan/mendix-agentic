/**
 * Caption templates (Pages$ClientTemplate) as the compiler flattens them: ONE string expression,
 * the literal pieces of the template joined with `+` to each parameter, left to right.
 *
 *   "{1} · {2} – {3}"  →  ((({1} + " · ") + {2}) + " – ") + {3}
 *
 * Verified on one app's page captions (11.12.2) by the oracle test.
 * Empty literal pieces are dropped; a template that is exactly one parameter is that parameter.
 *
 * A non-empty FALLBACK text (`t:fallback`) wraps the whole tree: `_catchEmptyVar(tree, "fallback")`
 * (compiled by 11.15.0, Ameristar's Main.Order_FinalExam_Details tbCorrected screen-reader label;
 * SPB-174). The client's `_catchEmptyVar` is `arg1 ?? arg2` with an error handler that turns an
 * EmptyVariableAccessError in its FIRST argument into `undefined` — the same code in 11.12.6's and
 * 11.15.0's mendix package — so the fallback shows when the caption is unavailable or empty-valued.
 * An empty fallback compiles to no wrapper.
 *
 * A parameter becomes:
 *   expression parameter → the lowered expression;
 *   attribute parameter  → the attribute, read from the object in scope (`currentObject`), or from
 *                          the page variable / widget in `sourceVariable`, through the
 *                          `attributeRef.entityRef` association steps, then formatted by type:
 *     String              → the value as is
 *     Enumeration         → getCaption(value, "Module.Enumeration")
 *     Decimal             → _format(value, '{"decimalPrecision":N}')
 *     DateTime            → _format(value, '{"type":"date"|"time"|"datetime"}') or
 *                           _format(value, '{"type":"custom","pattern":"…"}')
 *     Integer / Long / AutoNumber / Boolean → _format(value, '{}')
 * The number and date config strings were read from the compiled pages (`{"decimalPrecision":2}`,
 * `{"type":"custom","pattern":"MMM d"}`, …); which ones the oracle actually proved is in its report.
 */
import type { ExprNode } from "./ast.ts";
import { compileExpression, type LoweringStats } from "./lower.ts";
import type { DomainModel } from "../data/domain.ts";

interface RawText {
  translations?: Array<{ languageCode: string; text: string }>;
}

export interface RawTemplateParameter {
  $Type?: string;
  expression?: string;
  attributeRef?: { attribute: string; entityRef?: { $Type?: string; steps?: Array<{ association: string; destinationEntity: string }> } | null } | null;
  sourceVariable?: { pageParameter?: string; widget?: string; localVariable?: string; snippetParameter?: string } | null;
  formattingInfo?: { decimalPrecision?: number; groupDigits?: boolean; dateFormat?: string; customDateFormat?: string; enumFormat?: string };
}

export interface RawClientTemplate {
  "t:template"?: RawText;
  "t:fallback"?: RawText;
  parameters?: RawTemplateParameter[];
}

/** The en_US text of a model `Texts$Text` ("" when it has none). */
export function englishText(t: RawText | undefined): string {
  const tr = t?.translations ?? [];
  return (tr.find((x) => x.languageCode === "en_US") ?? tr[0])?.text ?? "";
}

/** Splits a template into literal pieces and 1-based parameter numbers. */
export function templatePieces(template: string): Array<string | number> {
  const out: Array<string | number> = [];
  let last = 0;
  for (const m of template.matchAll(/\{(\d+)\}/g)) {
    if (m.index! > last) out.push(template.slice(last, m.index));
    out.push(Number(m[1]));
    last = m.index! + m[0].length;
  }
  if (last < template.length) out.push(template.slice(last));
  return out;
}

/** The variable an attribute parameter reads from: `currentObject`, a page parameter, a widget. */
export function parameterVariable(p: RawTemplateParameter): string {
  const sv = p.sourceVariable;
  if (!sv) return "currentObject";
  const name = sv.pageParameter || sv.widget || sv.localVariable || sv.snippetParameter;
  if (!name) throw new Error(`caption parameter: unsupported sourceVariable ${JSON.stringify(sv)}`);
  return name;
}

/** The compiled tree of one attribute parameter (see the header). */
export function attributeParameterTree(p: RawTemplateParameter, domain: DomainModel): ExprNode {
  const attrRef = p.attributeRef;
  if (!attrRef) throw new Error("caption parameter has neither an expression nor an attribute");
  const found = domain.attributeByQualifiedName(attrRef.attribute);
  if (!found) throw new Error(`caption parameter: attribute ${attrRef.attribute} is not in the domain model`);
  const steps = attrRef.entityRef?.steps ?? [];
  const path = [...steps.flatMap((s) => [s.association, s.destinationEntity]), found.info.name].join("/");
  const value: ExprNode = { type: "variable", variable: parameterVariable(p), path };
  const f = p.formattingInfo ?? {};
  const format = (config: string): ExprNode => ({ type: "function", name: "_format", parameters: [value, { type: "literal", value: config }] });
  switch (found.info.kind) {
    case "String":
    case "HashString":
      return value;
    case "Enumeration":
      return { type: "function", name: "getCaption", parameters: [value, { type: "literal", value: found.info.enumeration ?? "" }] };
    case "Decimal":
      return format(JSON.stringify(f.groupDigits ? { groupDigits: true, decimalPrecision: f.decimalPrecision ?? 2 } : { decimalPrecision: f.decimalPrecision ?? 2 }));
    case "DateTime": {
      const df = f.dateFormat ?? "Date";
      if (df === "Custom") return format(JSON.stringify({ type: "custom", pattern: f.customDateFormat ?? "" }));
      return format(JSON.stringify({ type: df.toLowerCase() }));
    }
    default:
      return format(f.groupDigits ? JSON.stringify({ groupDigits: true }) : "{}");
  }
}

/** The compiled tree of a whole caption template (see the header). */
export function templateTree(template: RawClientTemplate, domain: DomainModel, stats?: LoweringStats): ExprNode {
  const params = template.parameters ?? [];
  const parts: ExprNode[] = templatePieces(englishText(template["t:template"])).map((piece) => {
    if (typeof piece === "string") return { type: "literal", value: piece };
    const p = params[piece - 1];
    if (!p) throw new Error(`caption template uses {${piece}} but has ${params.length} parameter(s)`);
    return p.expression ? compileExpression(p.expression, stats) : attributeParameterTree(p, domain);
  });
  const joined: ExprNode =
    parts.length === 0 ? { type: "literal", value: "" } : parts.slice(1).reduce<ExprNode>((acc, x) => ({ type: "function", name: "+", parameters: [acc, x] }), parts[0]!);
  return withFallback(joined, englishText(template["t:fallback"]));
}

/** `tree` wrapped as the compiler wraps a caption with a non-empty fallback text (see the header). */
export function withFallback(tree: ExprNode, fallback: string | undefined): ExprNode {
  if (!fallback) return tree;
  return { type: "function", name: "_catchEmptyVar", parameters: [tree, { type: "literal", value: fallback }] };
}
