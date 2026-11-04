/**
 * The expression oracle: for every expression string in a page's model JSON, parse + lower it
 * (./parse.ts, ./lower.ts) and compare the result with the tree the page compiler wrote for the
 * SAME widget in `deployment/web/pages/<Page>.js` (matched by widget name → `$widgetId`).
 *
 * What is compared, per model property:
 *   appearance.dynamicClasses                → `class={DynamicClassProperty({ dynamicClasses })}` on
 *                                              `p.<Page>.<name>` (or `…$formGroup` for an input)
 *   conditionalVisibilitySettings.expression → `visible` of the `…<name>$visibility` wrapper
 *   conditionalEditabilitySettings.expression→ `isEditable` in the widget's AttributeProperty;
 *                                              for a DATA VIEW: `isEditable` of every input inside it (N4)
 *   ct:* templates with parameters           → the widget's caption-like ExpressionProperty,
 *                                              flattened as ./template.ts describes; on a pluggable
 *                                              widget the property is the template's key without
 *                                              `ct:` (Badge `ct:value` → `value={ExpressionProperty}`)
 *   *ParameterMapping.expression             → `argMap[<parameter>].expression` in the widget's action
 *
 * Normalizations — only what the compiler provably changes:
 *   N1  the lowering rules L1–L13 (./lower.ts);
 *   N2  a caption template is one `+` expression (./template.ts);
 *   N3  a widget that ALSO has a role gate (from the security of the action it runs, or the model's
 *       module roles) compiles its visibility to `_hasSomeRole(…) and <expression>`, i.e.
 *       conditional(_hasSomeRole(…), <expression>, false). The gate is stripped before comparing
 *       (and recorded in the gate table, src/data/gates.ts).
 *   N4  a data view's conditional editability is not compiled onto the data view (its object
 *       property only says `editable: true`): the compiler pushes it DOWN into every input inside
 *       it, as that input's AttributeProperty `isEditable` (a data view `dvOrderDetails` whose Editable is
 *       `false` → isEditable literal false on each of its text boxes and radio buttons). So the data
 *       view's expression is compared with EACH such input. Only inputs whose own Editable is
 *       "Always", with no non-"Always" data view in between, are compared — how the compiler
 *       combines two conditions is not in the corpus; those, and pluggable inputs (their own
 *       `customEditability`), are listed as skipped in the case, never guessed.
 * Whitespace and line breaks in the model string are not part of either tree, so they need no rule.
 */
import type { CompiledExpression, ExprNode } from "./ast.ts";
import { exprEquals } from "./ast.ts";
import { expressionsIn, isCall, type CompiledElement, type CompiledPage } from "./compiled.ts";
import { compileExpression, type LoweringStats } from "./lower.ts";
import { ExpressionSyntaxError } from "./parse.ts";
import { templateTree, type RawClientTemplate } from "./template.ts";
import type { DomainModel } from "../data/domain.ts";
import { USER_ROLES } from "../context.ts";

export type OracleKind = "dynamicClass" | "visible" | "editable" | "caption" | "actionArgument";

export interface OracleCase {
  widget: string;
  widgetType: string;
  kind: OracleKind;
  /** JSON path of the expression (or template) in the model page. */
  modelPath: string;
  /** The model expression string; for a caption, the template text. */
  source: string;
  /** Model expression strings this case covers (a caption counts its expression parameters). */
  expressions: number;
  status: "match" | "mismatch" | "not-found" | "parse-error";
  /** Where the compiled tree was found: `<$widgetId><path>`. */
  compiledAt?: string;
  normalizations: string[];
  /** How many compiled trees it was compared with (more than 1 only for N4). */
  compiledTargets?: number;
  /** N4: the inputs a data view's editability was pushed down to, and the ones not compared. */
  pushdown?: { targets: string[]; skipped: string[] };
  detail?: string;
  lowered?: ExprNode;
  compiled?: ExprNode;
}

export interface OracleReport {
  page: string;
  cases: OracleCase[];
  /** Lowering rules that fired, with counts. */
  lowering: LoweringStats;
}

interface Found {
  widget: string;
  widgetType: string;
  kind: OracleKind;
  path: string;
  source: string;
  expressions: number;
  build: (stats: LoweringStats) => ExprNode;
  /** ct:* key or action key, for locating the compiled property. */
  key?: string;
  parameter?: string;
  /** N4: a data view's editability — the inputs it is pushed down to, and the ones not compared. */
  pushdown?: { targets: string[]; skipped: string[] };
}

/** Pages$ input widgets: they carry `editable` and an `attributeRef`. */
function isPagesInput(o: Record<string, unknown>): boolean {
  return typeof o.$Type === "string" && o.$Type.startsWith("Pages$") && typeof o.editable === "string" && o.attributeRef !== undefined && typeof o.name === "string";
}

/** N4 targets: the inputs a data view's conditional editability is pushed down to. */
function pushdownTargets(dataView: Record<string, unknown>): { targets: string[]; skipped: string[] } {
  const targets: string[] = [];
  const skipped: string[] = [];
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) {
      v.forEach(walk);
      return;
    }
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if (o.$Type === "Pages$DataView" && o.editability !== "Always") {
      skipped.push(`${String(o.name)} (a nested data view with editability ${String(o.editability)})`);
      return;
    }
    if (isPagesInput(o)) {
      if (o.editable === "Always") targets.push(o.name as string);
      else skipped.push(`${o.name as string} (its own Editable is ${o.editable as string})`);
      return;
    }
    if (o.$Type === "CustomWidgets$CustomWidget" && typeof o.editable === "string") {
      skipped.push(`${String(o.name)} (a pluggable widget: its own customEditability)`);
    }
    for (const x of Object.values(o)) walk(x);
  };
  walk(dataView.widgets);
  walk(dataView.footerWidgets);
  return { targets, skipped };
}

const CAPTION_PROPS: Readonly<Record<string, readonly string[]>> = {
  "ct:content": ["caption"],
  "ct:caption": ["caption"],
  "ct:labelTemplate": ["caption", "label", "labelCaption"],
  "ct:placeholderTemplate": ["placeholder"],
  "ct:screenReaderLabel": ["ariaLabel", "screenReaderLabel"],
};

const ACTION_KEYS: Readonly<Record<string, string>> = {
  onChangeAction: "/onChange/",
  onEnterAction: "/onEnter/",
  onLeaveAction: "/onLeave/",
  action: "/action/",
  clickAction: "/onClick/",
};

function isWidget(o: Record<string, unknown>): boolean {
  return typeof o.name === "string" && typeof o.$Type === "string" && /^(Pages\$|CustomWidgets\$CustomWidget$)/.test(o.$Type) && !/Parameter|Variable|Mapping|Settings|Source/.test(o.$Type);
}

/**
 * The page compiler emits NO element for a widget whose *Visibility* expression is the literal
 * `false` — it is hidden for everyone, always. There is then nothing to compare it with, so its
 * expressions are skipped rather than reported as "not found in the compiled page". Measured over
 * one app's 59 main-module pages (M5 P3, 11.12.2): one such widget, a text with literal `false`
 * visibility, 0 compiled elements. Its widgets' expressions are skipped with it (nothing under it compiles either).
 */
function droppedByCompiler(o: Record<string, unknown>): boolean {
  const cvs = o.conditionalVisibilitySettings as { expression?: unknown } | undefined;
  return !!cvs && cvs.expression === "false";
}

/** Every expression-bearing property in a model page, with the widget that owns it. */
export function modelExpressions(page: unknown, domain: DomainModel): Found[] {
  const out: Found[] = [];
  const walk = (v: unknown, path: string, owner: { name: string; type: string }, actionKey: string | undefined): void => {
    if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, `${path}/${i}`, owner, actionKey));
      return;
    }
    if (typeof v !== "object" || v === null) return;
    const o = v as Record<string, unknown>;
    if (isWidget(o) && droppedByCompiler(o)) return;
    const own = isWidget(o) ? { name: o.name as string, type: o.$Type as string } : owner;
    const add = (f: Omit<Found, "widget" | "widgetType">) => out.push({ widget: own.name, widgetType: own.type, ...f });
    const appearance = o.appearance as { dynamicClasses?: string } | undefined;
    if (isWidget(o) && appearance?.dynamicClasses) {
      const src = appearance.dynamicClasses;
      add({ kind: "dynamicClass", path: `${path}/appearance/dynamicClasses`, source: src, expressions: 1, build: (s) => compileExpression(src, s) });
    }
    for (const [k, x] of Object.entries(o)) {
      const p = `${path}/${k}`;
      if (k === "conditionalVisibilitySettings" && x && typeof (x as { expression?: string }).expression === "string" && (x as { expression: string }).expression !== "") {
        const src = (x as { expression: string }).expression;
        add({ kind: "visible", path: `${p}/expression`, source: src, expressions: 1, build: (s) => compileExpression(src, s) });
        continue;
      }
      if (k === "conditionalEditabilitySettings" && x && typeof (x as { expression?: string }).expression === "string" && (x as { expression: string }).expression !== "") {
        const src = (x as { expression: string }).expression;
        add({
          kind: "editable",
          path: `${p}/expression`,
          source: src,
          expressions: 1,
          build: (s) => compileExpression(src, s),
          ...(o.$Type === "Pages$DataView" ? { pushdown: pushdownTargets(o) } : {}),
        });
        continue;
      }
      if (k.startsWith("ct:") && x && typeof x === "object" && ((x as RawClientTemplate).parameters?.length ?? 0) > 0) {
        const t = x as RawClientTemplate;
        const exprCount = (t.parameters ?? []).filter((q) => q.expression).length;
        add({
          kind: "caption",
          path: p,
          source: ((t["t:template"]?.translations ?? [])[0]?.text) ?? "",
          expressions: exprCount,
          key: k,
          build: (s) => templateTree(t, domain, s),
        });
        // an expression parameter's own nested objects hold nothing else to collect
        continue;
      }
      if (typeof o.$Type === "string" && /ParameterMapping$/.test(o.$Type) && k === "expression" && typeof x === "string" && x !== "") {
        const src = x;
        const param = String(o.parameter ?? "").split(".").pop() ?? "";
        add({ kind: "actionArgument", path: p, source: src, expressions: 1, key: actionKey, parameter: param, build: (s) => compileExpression(src, s) });
        continue;
      }
      walk(x, p, own, k in ACTION_KEYS ? k : isWidget(o) ? undefined : actionKey);
    }
  };
  walk(page, "", { name: "<page>", type: "Pages$Page" }, undefined);
  return out;
}

/** The five user roles a named (non-guest) user can have — what `_isNamedUser()` admits. */
export const NAMED_USER_ROLES: readonly string[] = USER_ROLES.filter((r) => r !== "Anonymous");

/**
 * Splits a compiled visibility into its role gate and the rest (rule N3):
 *   _hasSomeRole(…)                        → roles, no rest
 *   conditional(_hasSomeRole(…), X, false) → roles, X
 *   _isNamedUser() (and the same conditional form) → the five named roles, `namedUser: true`
 *     (the client: `!getSession().isGuest()` — every role but Anonymous)
 */
export function splitRoleGate(expr: ExprNode): { roles: string[] | undefined; rest: ExprNode | undefined; namedUser?: boolean } {
  const gateOf = (f: ExprNode): { roles: string[]; namedUser?: boolean } | undefined => {
    if (f.type !== "function") return undefined;
    if (f.name === "_hasSomeRole") return { roles: f.parameters.map((p) => (p.type === "literal" ? String(p.value) : "?")) };
    if (f.name === "_isNamedUser" && f.parameters.length === 0) return { roles: [...NAMED_USER_ROLES], namedUser: true };
    return undefined;
  };
  const whole = gateOf(expr);
  if (whole) return { ...whole, rest: undefined };
  if (expr.type === "conditional" && expr.else.type === "literal" && expr.else.value === false) {
    const g = gateOf(expr.condition);
    if (g) return { ...g, rest: expr.then };
  }
  return { roles: undefined, rest: expr };
}

function ownExpressions(el: CompiledElement | undefined) {
  return el ? expressionsIn(el) : [];
}

/** Locates the compiled tree for one model expression. */
function locate(
  f: Found,
  compiled: CompiledPage,
): { at: string; expr: CompiledExpression; normalizations: string[]; all?: CompiledExpression[] } | { error: string } {
  const id = `p.${compiled.page}.${f.widget}`;
  const el = compiled.byId.get(id);
  const fg = compiled.byId.get(`${id}$formGroup`);
  switch (f.kind) {
    case "dynamicClass": {
      for (const e of [el, fg]) {
        const hit = ownExpressions(e).find((x) => x.role === "dynamicClasses");
        if (hit) return { at: `${hit.element.widgetId}${hit.path}`, expr: hit.expression, normalizations: ["N1"] };
      }
      return { error: `no DynamicClassProperty on ${id} or ${id}$formGroup` };
    }
    case "visible": {
      const w = compiled.byId.get(`${id}$visibility`);
      const v = w?.props.visible;
      if (!w || !isCall(v, "ExpressionProperty")) return { error: `no ${id}$visibility wrapper` };
      const ce = (v.arg as { expression: CompiledExpression }).expression;
      const { roles, rest } = splitRoleGate(ce.expr);
      if (roles && rest) return { at: `${w.widgetId}/visible/arg/expression/expr/then`, expr: { expr: rest, args: ce.args }, normalizations: ["N1", "N3"] };
      if (roles) return { error: `${id}$visibility is a role gate only (${roles.join(", ")}); the model expression is missing from it` };
      return { at: `${w.widgetId}/visible/arg/expression`, expr: ce, normalizations: ["N1"] };
    }
    case "editable": {
      if (f.pushdown) {
        const hits: Array<{ at: string; expr: CompiledExpression }> = [];
        for (const t of f.pushdown.targets) {
          const h = ownExpressions(compiled.byId.get(`p.${compiled.page}.${t}`)).find((x) => x.role === "isEditable");
          if (!h) return { error: `data view ${f.widget}: its input ${t} has no isEditable (rule N4 expects the pushed-down expression)` };
          hits.push({ at: `${h.element.widgetId}${h.path}`, expr: h.expression });
        }
        if (hits.length === 0) {
          return { error: `data view ${f.widget}: no input to push its editability down to (skipped: ${f.pushdown.skipped.join("; ") || "none"})` };
        }
        return { at: hits.map((h) => h.at).join(" | "), expr: hits[0]!.expr, normalizations: ["N1", "N4"], all: hits.map((h) => h.expr) };
      }
      const hit = ownExpressions(el).find((x) => x.role === "isEditable");
      if (hit) return { at: `${hit.element.widgetId}${hit.path}`, expr: hit.expression, normalizations: ["N1"] };
      return { error: `no isEditable on ${id}` };
    }
    case "caption": {
      // A pluggable widget's template compiles to the property named by its key (`ct:value` → `value`).
      const props = CAPTION_PROPS[f.key ?? ""] ?? (f.key?.startsWith("ct:") ? [f.key.slice(3)] : []);
      for (const e of [el, fg]) {
        if (!e) continue;
        for (const name of props) {
          const v = e.props[name];
          if (isCall(v, "ExpressionProperty")) {
            return { at: `${e.widgetId}/${name}/arg/expression`, expr: (v.arg as { expression: CompiledExpression }).expression, normalizations: ["N1", "N2"] };
          }
        }
      }
      return { error: `no ${props.join("/")} ExpressionProperty on ${id}` };
    }
    case "actionArgument": {
      const cands = ownExpressions(el).filter((x) => x.role === "actionArgument" && x.path.endsWith(`/argMap/${f.parameter}/expression`));
      const narrowed = cands.length > 1 && f.key && ACTION_KEYS[f.key] ? cands.filter((x) => x.path.includes(ACTION_KEYS[f.key!]!)) : cands;
      if (narrowed.length === 1) return { at: `${narrowed[0]!.element.widgetId}${narrowed[0]!.path}`, expr: narrowed[0]!.expression, normalizations: ["N1"] };
      return { error: `${narrowed.length} compiled argument(s) named ${f.parameter} on ${id}` };
    }
  }
}

/** Runs the oracle for one page. */
export function runOracle(modelPage: unknown, compiled: CompiledPage, domain: DomainModel): OracleReport {
  const lowering: LoweringStats = new Map();
  const cases: OracleCase[] = [];
  for (const f of modelExpressions(modelPage, domain)) {
    const base = { widget: f.widget, widgetType: f.widgetType, kind: f.kind, modelPath: f.path, source: f.source, expressions: f.expressions };
    let lowered: ExprNode;
    try {
      lowered = f.build(lowering);
    } catch (e) {
      cases.push({ ...base, status: "parse-error", normalizations: [], detail: e instanceof ExpressionSyntaxError || e instanceof Error ? e.message : String(e) });
      continue;
    }
    const hit = locate(f, compiled);
    if ("error" in hit) {
      cases.push({ ...base, status: "not-found", normalizations: [], detail: hit.error, lowered });
      continue;
    }
    const all = hit.all ?? [hit.expr];
    const bad = all.find((e) => !exprEquals(lowered, e.expr));
    const match = bad === undefined;
    cases.push({
      ...base,
      status: match ? "match" : "mismatch",
      compiledAt: hit.at,
      compiledTargets: all.length,
      ...(f.pushdown ? { pushdown: f.pushdown } : {}),
      normalizations: hit.normalizations,
      lowered,
      compiled: hit.expr.expr,
      ...(match ? {} : { detail: `lowered ${JSON.stringify(lowered)}\ncompiled ${JSON.stringify((bad ?? hit.expr).expr)}` }),
    });
  }
  return { page: compiled.page, cases, lowering };
}
