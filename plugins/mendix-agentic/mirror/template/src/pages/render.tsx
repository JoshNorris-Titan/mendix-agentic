/**
 * THE PAGE INTERPRETER — a mirrored page rendered from `fixtures/model/<Page>.json` at runtime,
 * instead of from a checked-in `.tsx`.
 *
 * A page is DATA, not code (eslint.config.js:4). Until 2026-09-19 the mirror held that data TWICE:
 * once as the model JSON in `fixtures/model/`, and once as `seed`'s TSX rendering of it in
 * `src/pages/` — one file per page, every one of them derivable from the first. This file
 * removes the second copy for the pages nobody is editing.
 *
 * HOW IT CANNOT DRIFT. It does not re-implement `seed`; it IS `seed`, stopped one step earlier.
 * `seedTree` (translator/seed.ts) walks the model JSON through `translator/specs.ts` and builds the
 * JSX IR — the element names, the props and the children that the generator then PRINTS as TSX.
 * The interpreter takes that same IR and calls `createElement` on it. So "the interpreted page" and
 * "the generated page" are the same tree expressed two ways, and the only thing that could separate
 * them is the round trip through printed source and back through the JSX compiler. That is exactly
 * what `test/P7/interpreter.test.tsx` holds: every page that still has a module is rendered BOTH
 * ways, for every role, and the two DOMs must be identical.
 *
 * WHAT IT IS NOT. It is not a second renderer. Every element it creates is a library component
 * (src/components, src/layouts) resolved through `translator/specs.ts` -> `moduleOf`, which is the
 * same table the generator's import list comes from. There is no widget logic here at all.
 *
 * MATERIALIZING. A page being hand-edited (Gate 2 Lane A) still needs a real file to edit:
 * `npm run materialize -- <Page>` writes `seed`'s TSX into `src/pages/` and re-points the loader at
 * it; `npm run dematerialize -- <Page>` takes it away again once the edit has been ported. The
 * pages that are materialized today, and why each one is, are in `translator/patch/pages.ts` ->
 * `materializedPages`.
 *
 * SNIPPETS. A snippet placed on a page (a snippet call) is rendered the same way: its widgets
 * (`fixtures/snippets/<Snippet>.json`) are seeded and interpreted by `renderSnippetWidgets`, which
 * the SnippetCall component (src/components/SnippetCall.tsx) places in the snippet's widget-id scope.
 */
import { createElement, Fragment, type ReactNode } from "react";
import { isPlainObject, JsxElement, JsxExpression, JsxFragment, JsxText, type JsxChild, type PropValue } from "../../translator/ir.ts";
import { seedTree } from "../../translator/seed.ts";
import { moduleOf } from "../../translator/specs.ts";
import * as componentLibrary from "../components/index.ts";
import { MirrorRuntime } from "../data/index.ts";
import * as layoutLibrary from "../layouts/index.ts";
import type { PageComponent } from "./pages.ts";

/** The three modules a seeded page imports from — `moduleOf` says which one a component name is in. */
const LIBRARIES: Readonly<Record<"components" | "layouts" | "data", Readonly<Record<string, unknown>>>> = {
  components: componentLibrary,
  layouts: layoutLibrary,
  data: { MirrorRuntime },
};

/** The component a seeded element names, resolved exactly as the generator's import list resolves it. */
function componentFor(name: string): unknown {
  const where = moduleOf(name);
  const found = LIBRARIES[where][name];
  if (typeof found !== "function") {
    throw new Error(`the page interpreter has no component "${name}" — translator/specs.ts says it comes from src/${where}/index.ts, which does not export it`);
  }
  return found;
}

/** A prop value: JSON through unchanged, JSX inside it (a slot prop, a Datagrid column) to React. */
function toValue(v: PropValue): unknown {
  if (v instanceof JsxElement || v instanceof JsxFragment) return toNode(v);
  if (Array.isArray(v)) return v.map(toValue);
  if (isPlainObject(v)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = toValue(x as PropValue);
    return out;
  }
  return v;
}

/**
 * One child. A `JsxText` is JSX text (a caption), a `JsxExpression` is a `{...}` child — which for
 * a `Text` whose content is a caption TEMPLATE is an object, and is the component's to resolve, as
 * it is in the generated file.
 */
function toChild(c: JsxChild): ReactNode {
  if (c instanceof JsxText) return c.value;
  if (c instanceof JsxExpression) return toValue(c.value) as ReactNode;
  return toNode(c);
}

/**
 * One element. Children are passed as VARARGS, never as an array, so React treats them as static
 * children exactly as the compiled JSX does — no keys, and no key warning.
 */
function toNode(n: JsxElement | JsxFragment): ReactNode {
  const children = n.children.map(toChild);
  if (n instanceof JsxFragment) return createElement(Fragment, null, ...children);
  const props: Record<string, unknown> = {};
  for (const [k, v] of n.props) props[k] = toValue(v);
  return createElement(componentFor(n.name) as never, props, ...children);
}

/** Seeded IR per page. The seed is pure in the model JSON, so it is computed once and reused. */
const trees = new Map<string, JsxElement>();

/** The seeded IR of a page — the tree the generator would have printed. */
function pageTree(page: string, model: unknown): JsxElement {
  let root = trees.get(page);
  if (root === undefined) {
    root = seedTree(model, { page }).root;
    trees.set(page, root);
  }
  return root;
}

/**
 * The component of a page the mirror does not keep a `.tsx` for. The tree is REBUILT on every
 * render, as a generated module's JSX is, so React sees fresh elements and cannot bail out of a
 * subtree the module would have re-rendered.
 */
export function pageFromModel(page: string, model: unknown): PageComponent {
  const root = pageTree(page, model);
  return function InterpretedPage(): ReactNode {
    return toNode(root);
  };
}

/** Seeded IR per snippet: its top-level widgets, in order. */
const snippetTrees = new Map<string, readonly JsxElement[]>();

/**
 * A snippet's widgets (`fixtures/snippets/<Snippet>.json`), seeded and rendered the way a page is.
 * A snippet call compiles to a Fragment, so there is no wrapper element; the caller (SnippetCall)
 * supplies the snippet's widget-id scope.
 */
export function renderSnippetWidgets(snippet: string, model: unknown): ReactNode {
  let roots = snippetTrees.get(snippet);
  if (roots === undefined) {
    const content = (model as { widgets?: Array<{ widgets?: unknown[] }> }).widgets ?? [];
    roots = content.flatMap((c) => c.widgets ?? []).map((w) => seedTree(w).root);
    snippetTrees.set(snippet, roots);
  }
  return createElement(Fragment, null, ...roots.map(toNode));
}
