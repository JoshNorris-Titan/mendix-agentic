/**
 * The S8 suite tests' helpers: find a widget in model JSON, and render a seeded element tree with the
 * mirror's library components (what a seeded page renders).
 */
import { createElement, Fragment, type ReactElement, type ReactNode } from "react";
import * as Components from "../../../src/components/index.ts";
import * as Layouts from "../../../src/layouts/index.ts";
import { MirrorRuntime } from "../../../src/data/index.ts";
import { JsxElement, JsxExpression, JsxFragment, JsxText, type JsxChild, type PropValue } from "../../../translator/ir.ts";
import { seed } from "../../../translator/index.ts";

/** The first object in `tree` (depth first) that `pred` accepts. */
export function findIn(tree: unknown, pred: (o: Record<string, unknown>) => boolean): Record<string, unknown> | undefined {
  if (Array.isArray(tree)) {
    for (const x of tree) {
      const r = findIn(x, pred);
      if (r) return r;
    }
    return undefined;
  }
  if (tree && typeof tree === "object") {
    const o = tree as Record<string, unknown>;
    if (pred(o)) return o;
    for (const v of Object.values(o)) {
      const r = findIn(v, pred);
      if (r) return r;
    }
  }
  return undefined;
}

const LIBRARY: Record<string, unknown> = { ...Components, ...Layouts, MirrorRuntime };

/** A translator IR value as React props / children (JSX anywhere inside becomes elements). */
export function irValue(v: PropValue): unknown {
  if (v instanceof JsxElement || v instanceof JsxFragment) return irNode(v);
  if (Array.isArray(v)) return v.map(irValue);
  if (v !== null && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = irValue(x as PropValue);
    return out;
  }
  return v;
}

function irChild(c: JsxChild): unknown {
  if (c instanceof JsxText) return c.value;
  if (c instanceof JsxExpression) return irValue(c.value);
  return irNode(c);
}

/** Renders a seeded element tree with the library components it names. */
export function irNode(n: JsxElement | JsxFragment): ReactElement {
  if (n instanceof JsxFragment) return createElement(Fragment, null, ...(n.children.map(irChild) as ReactNode[]));
  const type = LIBRARY[n.name];
  if (typeof type !== "function" && typeof type !== "object") throw new Error(`<${n.name}> is not a library component`);
  const props: Record<string, unknown> = {};
  for (const [k, v] of n.props) props[k] = irValue(v);
  return createElement(type as never, props, ...(n.children.map(irChild) as ReactNode[]));
}

/** One widget's model JSON, seeded on its own; refuses a tree that seeds with Unmodelled widgets. */
export function seededJson(json: Record<string, unknown>): JsxElement {
  const s = seed(json);
  if (s.report.unmodelled && Object.keys(s.report.unmodelled).length) throw new Error(`${String(json.name)} seeds with Unmodelled widgets: ${JSON.stringify(s.report.unmodelled)}`);
  return s.root;
}
