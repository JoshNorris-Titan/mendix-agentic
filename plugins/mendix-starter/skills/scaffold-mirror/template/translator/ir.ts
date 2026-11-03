/**
 * The translator's JSX IR — what a seeded page is made of, independent of formatting. `seed`
 * builds it from model JSON and prints it (./print.ts); `emit` parses TSX back into it
 * (./parse.ts). Two TSX files with the same IR are the same page, however they are formatted.
 *
 * A prop value is a JSON value or a JSX node. JSX nodes are class instances, so a model object
 * that happens to have a `kind` or `name` key can never be mistaken for one.
 */

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** A prop value: JSON, or JSX (a placeholder / slot prop such as `Main={…}`, `footer={…}`). */
export type PropValue = string | number | boolean | null | PropValue[] | { [key: string]: PropValue } | JsxNode;

export class JsxElement {
  name: string;
  props: Array<[string, PropValue]>;
  children: JsxChild[];

  constructor(name: string, props: Array<[string, PropValue]> = [], children: JsxChild[] = []) {
    this.name = name;
    this.props = props;
    this.children = children;
  }

  prop(name: string): PropValue | undefined {
    return this.props.find(([n]) => n === name)?.[1];
  }

  has(name: string): boolean {
    return this.props.some(([n]) => n === name);
  }
}

export class JsxFragment {
  children: JsxChild[];

  constructor(children: JsxChild[] = []) {
    this.children = children;
  }
}

/** A text child (a caption between tags), already cleaned as React reads it. */
export class JsxText {
  value: string;

  constructor(value: string) {
    this.value = value;
  }
}

/** A `{…}` child holding a value that is not text — e.g. a caption template object. */
export class JsxExpression {
  value: PropValue;

  constructor(value: PropValue) {
    this.value = value;
  }
}

export type JsxNode = JsxElement | JsxFragment;
export type JsxChild = JsxNode | JsxText | JsxExpression;

export function isJsxNode(v: unknown): v is JsxNode {
  return v instanceof JsxElement || v instanceof JsxFragment;
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) && !isJsxNode(v) && !(v instanceof JsxText) && !(v instanceof JsxExpression);
}

/**
 * Deep equality. `ordered` (the default) also requires object keys in the same order — the
 * round-trip standard, since key order is data in this model (design properties drive class order).
 */
export function deepEqual(a: unknown, b: unknown, ordered = true): boolean {
  return firstDifference(a, b, "", ordered) === undefined;
}

/** The path and values of the first difference between two values, or undefined when equal. */
export function firstDifference(a: unknown, b: unknown, path = "", ordered = true): { path: string; a: unknown; b: unknown } | undefined {
  if (a === b) return undefined;
  if (typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b)) return undefined;
  if (a instanceof JsxText && b instanceof JsxText) return a.value === b.value ? undefined : { path, a: a.value, b: b.value };
  if (a instanceof JsxExpression && b instanceof JsxExpression) return firstDifference(a.value, b.value, `${path}{}`, ordered);
  if (a instanceof JsxElement && b instanceof JsxElement) {
    if (a.name !== b.name) return { path: `${path}<${a.name}|${b.name}>`, a: a.name, b: b.name };
    const here = `${path}<${a.name}${a.prop("name") !== undefined ? ` name=${JSON.stringify(a.prop("name"))}` : ""}>`;
    const pa = Object.fromEntries(a.props);
    const pb = Object.fromEntries(b.props);
    const d = firstDifference(pa, pb, here, false);
    if (d) return d;
    return firstDifference(a.children, b.children, `${here}.children`, ordered);
  }
  if (a instanceof JsxFragment && b instanceof JsxFragment) return firstDifference(a.children, b.children, `${path}<>`, ordered);
  if (Array.isArray(a) && Array.isArray(b)) {
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
      if (i >= a.length || i >= b.length) return { path: `${path}[${i}]`, a: a[i], b: b[i] };
      const d = firstDifference(a[i], b[i], `${path}[${i}]`, ordered);
      if (d) return d;
    }
    return undefined;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    for (const k of new Set([...ka, ...kb])) {
      if (!(k in a) || !(k in b)) return { path: `${path}.${k}`, a: a[k], b: b[k] };
      const d = firstDifference(a[k], b[k], `${path}.${k}`, ordered);
      if (d) return d;
    }
    if (ordered && JSON.stringify(ka) !== JSON.stringify(kb)) return { path: `${path} (key order)`, a: ka, b: kb };
    return undefined;
  }
  return { path: path || "(root)", a, b };
}

/** A JSON-safe deep copy (JSX nodes are not copied: they are immutable in practice). */
export function clone<T>(v: T): T {
  if (Array.isArray(v)) return v.map(clone) as T;
  if (isPlainObject(v)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = clone(x);
    return out as T;
  }
  return v;
}
