/**
 * Reads a compiled page (`deployment/web/pages/<Module.Page>.js`, the page compiler's JSX output)
 * into a flat list of widget elements, each with its props converted to plain JSON.
 *
 * Takes the source TEXT (no file system here), so it runs anywhere; `./compiled-files.ts` reads
 * the files in Node. Uses @babel/parser (JSX). Every `<$Widget $widgetId={…} …/>` element becomes
 * one `CompiledElement`; its props are JSON, where a property constructor call such as
 * `ExpressionProperty({...})` becomes `{ $call: "ExpressionProperty", arg: {...} }` and a nested
 * element (inside `content={[…]}`) becomes `{ $element: "<its $widgetId>" }` — nested elements
 * are listed separately, with `parentId` pointing back.
 */
import { parse } from "@babel/parser";
import type { CompiledExpression, ExprNode } from "./ast.ts";

export interface CompiledElement {
  /** `$widgetId`, including the compiler's suffixes (`…$visibility`, `…$formGroup`). */
  widgetId: string;
  /** The JSX tag, e.g. "$Text", "$ConditionalVisibilityWrapper". */
  component: string;
  /** Props as JSON (see the header). */
  props: Record<string, unknown>;
  /** The nearest enclosing element's `$widgetId`. */
  parentId: string | undefined;
  /** 1-based line of the element in the compiled file. */
  line: number;
}

export interface CompiledCall {
  $call: string;
  arg: unknown;
}

export interface CompiledPage {
  /** e.g. "Shop.Order_Overview" (from the widget ids, `p.{page}.{name}`), or "" when none. */
  page: string;
  elements: CompiledElement[];
  byId: ReadonlyMap<string, CompiledElement>;
}

// Minimal structural view of the Babel AST — only what this file reads.
interface BNode {
  type: string;
  [k: string]: unknown;
}

function isNode(v: unknown): v is BNode {
  return typeof v === "object" && v !== null && typeof (v as BNode).type === "string";
}

function jsxName(n: BNode): string {
  if (n.type === "JSXIdentifier") return n.name as string;
  if (n.type === "JSXMemberExpression") return `${jsxName(n.object as BNode)}.${jsxName(n.property as BNode)}`;
  return n.type;
}

function jsxWidgetId(el: BNode): string | undefined {
  const opening = el.openingElement as BNode;
  for (const a of opening.attributes as BNode[]) {
    if (a.type !== "JSXAttribute" || jsxName(a.name as BNode) !== "$widgetId") continue;
    const v = a.value as BNode | null;
    if (v?.type === "StringLiteral") return v.value as string;
    if (v?.type === "JSXExpressionContainer" && (v.expression as BNode).type === "StringLiteral") return (v.expression as BNode).value as string;
  }
  return undefined;
}

/** Parses compiled page source into its widget elements. */
export function readCompiledPage(source: string): CompiledPage {
  const ast = parse(source, { sourceType: "module", plugins: ["jsx"] }) as unknown as BNode;
  const elements: CompiledElement[] = [];

  const toJson = (n: BNode, parentId: string | undefined): unknown => {
    switch (n.type) {
      case "StringLiteral":
        return n.value;
      case "NumericLiteral":
        return n.value;
      case "BooleanLiteral":
        return n.value;
      case "NullLiteral":
        return null;
      case "Identifier":
        return n.name === "undefined" ? undefined : { $identifier: n.name };
      case "UnaryExpression":
        if (n.operator === "-" && (n.argument as BNode).type === "NumericLiteral") return -((n.argument as BNode).value as number);
        return { $unknown: n.type };
      case "TemplateLiteral": {
        const quasis = n.quasis as BNode[];
        if (quasis.length === 1) return (quasis[0]!.value as { cooked: string }).cooked;
        return { $unknown: n.type };
      }
      case "ArrayExpression":
        return (n.elements as Array<BNode | null>).map((e) => (e ? toJson(e, parentId) : null));
      case "ObjectExpression": {
        const out: Record<string, unknown> = {};
        for (const p of n.properties as BNode[]) {
          if (p.type !== "ObjectProperty") continue;
          const key = p.key as BNode;
          const name = key.type === "StringLiteral" ? (key.value as string) : key.type === "Identifier" ? (key.name as string) : String(key.value);
          out[name] = toJson(p.value as BNode, parentId);
        }
        return out;
      }
      case "CallExpression": {
        const callee = n.callee as BNode;
        const args = n.arguments as BNode[];
        const name = callee.type === "Identifier" ? (callee.name as string) : callee.type;
        return { $call: name, arg: args.length === 1 ? toJson(args[0]!, parentId) : args.map((a) => toJson(a, parentId)) } satisfies CompiledCall;
      }
      case "JSXElement":
        return { $element: visitElement(n, parentId) ?? jsxName((n.openingElement as BNode).name as BNode) };
      case "JSXFragment":
        return { $fragment: (n.children as BNode[]).filter((c) => c.type !== "JSXText").map((c) => toJson(c, parentId)) };
      case "JSXExpressionContainer":
        return toJson(n.expression as BNode, parentId);
      case "ArrowFunctionExpression": {
        // TemplatedWidgetProperty({ children: () => [ <$Widget …/> ] }) — a custom widget's item template.
        const body = n.body as BNode;
        return { $template: body.type === "BlockStatement" ? { $unknown: body.type } : toJson(body, parentId) };
      }
      default:
        return { $unknown: n.type };
    }
  };

  const visitElement = (el: BNode, parentId: string | undefined): string | undefined => {
    const id = jsxWidgetId(el);
    const opening = el.openingElement as BNode;
    const ownId = id ?? parentId;
    const props: Record<string, unknown> = {};
    for (const a of opening.attributes as BNode[]) {
      if (a.type !== "JSXAttribute") continue;
      const name = jsxName(a.name as BNode);
      const v = a.value as BNode | null;
      props[name] = v === null ? true : toJson(v, ownId);
    }
    const children = (el.children as BNode[]).filter((c) => c.type !== "JSXText" || String(c.value).trim() !== "");
    if (children.length > 0) props.children = children.map((c) => toJson(c, ownId));
    if (id !== undefined) {
      elements.push({
        widgetId: id,
        component: jsxName(opening.name as BNode),
        props,
        parentId,
        line: ((el.loc as { start: { line: number } } | undefined)?.start.line) ?? 0,
      });
    }
    return id;
  };

  // Walk the whole program; every JSXElement not reached through a prop is a root.
  const seen = new WeakSet<object>();
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (!isNode(n) || seen.has(n)) return;
    seen.add(n);
    if (n.type === "JSXElement") {
      visitElement(n, undefined);
      return;
    }
    for (const [k, v] of Object.entries(n)) {
      if (k === "loc" || k === "start" || k === "end" || k === "extra" || k === "comments" || k === "leadingComments" || k === "trailingComments") continue;
      if (typeof v === "object" && v !== null) walk(v);
    }
  };
  walk(ast);

  const byId = new Map<string, CompiledElement>();
  for (const e of elements) if (!byId.has(e.widgetId)) byId.set(e.widgetId, e);
  const first = elements.find((e) => /^p\.[^.]+\.[^.]+\./.test(e.widgetId));
  const page = first ? first.widgetId.split(".").slice(1, 3).join(".") : "";
  return { page, elements, byId };
}

/** True when `v` is a property constructor call such as `ExpressionProperty({...})`. */
export function isCall(v: unknown, name?: string): v is CompiledCall {
  return typeof v === "object" && v !== null && typeof (v as CompiledCall).$call === "string" && (name === undefined || (v as CompiledCall).$call === name);
}

/** True when `v` looks like a compiled `{ expr, args }`. */
export function isCompiledExpression(v: unknown): v is CompiledExpression {
  return typeof v === "object" && v !== null && typeof (v as CompiledExpression).expr === "object" && (v as CompiledExpression).expr !== null && typeof ((v as CompiledExpression).expr as ExprNode).type === "string";
}

/** The widget name of a compiled id: `p.Shop.Order_Overview.txtX$visibility` → "txtX". */
export function widgetNameOf(widgetId: string): string {
  const last = widgetId.split(".").pop() ?? widgetId;
  return last.split("$")[0]!;
}

/** Where an expression sits in a compiled element. */
export interface FoundExpression {
  element: CompiledElement;
  /** JSON-pointer-like path inside the element's props, e.g. `/visible/arg/expression`. */
  path: string;
  /** What the compiled property is. */
  role: "expression" | "dynamicClasses" | "isEditable" | "actionArgument" | "xpathConstraint" | "other";
  expression: CompiledExpression;
}

/**
 * Every expression tree in an element's own props (not in nested elements): expression
 * properties, dynamic classes, editability, action argument expressions, and data-source XPath
 * constraints (flagged as such — those are XPath, not client expressions).
 */
export function expressionsIn(element: CompiledElement): FoundExpression[] {
  const out: FoundExpression[] = [];
  const visit = (v: unknown, path: string, key: string, parentKey: string): void => {
    if (Array.isArray(v)) {
      v.forEach((x, i) => visit(x, `${path}/${i}`, String(i), key));
      return;
    }
    if (typeof v !== "object" || v === null) return;
    if ("$element" in (v as object)) return;
    if (isCompiledExpression(v)) {
      const role: FoundExpression["role"] =
        key === "dynamicClasses" ? "dynamicClasses" : key === "isEditable" ? "isEditable" : key === "expression" && parentKey !== "arg" && path.includes("/argMap/") ? "actionArgument" : key === "expression" ? "expression" : "other";
      out.push({ element, path, role, expression: v });
      return;
    }
    const o = v as Record<string, unknown>;
    if (key === "constraints" && typeof o.type === "string") {
      out.push({ element, path, role: "xpathConstraint", expression: { expr: o as unknown as ExprNode, args: {} } });
      return;
    }
    for (const [k, x] of Object.entries(o)) visit(x, `${path}/${k}`, k, key);
  };
  for (const [k, v] of Object.entries(element.props)) {
    if (k === "children") continue;
    visit(v, `/${k}`, k, "");
  }
  return out;
}
