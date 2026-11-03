/**
 * "Re-seeding reproduces the hand-built page" (plan §6 S6), made concrete: parse both TSX files
 * (./parse.ts — formatting, comments and import paths drop out) and compare the element trees —
 * the same components, in the same order, with the same props (as a set of names; values deep-equal
 * INCLUDING object key order, since key order is data here), and the same children. Every
 * difference is reported with its path; a difference is accepted only when an `allow` entry names
 * it and the DIVERGENCES.md item that explains it.
 */
import { firstDifference, JsxElement, JsxExpression, JsxFragment, JsxText, type JsxChild, type PropValue } from "./ir.ts";

export interface TreeDifference {
  path: string;
  what: string;
  seeded?: unknown;
  hand?: unknown;
  /** The DIVERGENCES.md entry that accepts it, when one does. */
  allowedBy?: string;
}

export interface Allowance {
  /** Component the prop is on. */
  component: string;
  /** The prop that may differ (present on one side only, or with a different value). */
  prop: string;
  /** DIVERGENCES.md id, e.g. "C14". */
  divergence: string;
  why: string;
}

function label(el: JsxElement): string {
  const n = el.prop("name");
  return `<${el.name}${typeof n === "string" ? ` name="${n}"` : ""}>`;
}

function show(v: unknown): unknown {
  if (v instanceof JsxElement) return label(v);
  if (v instanceof JsxFragment) return "<>…</>";
  return v;
}

export function compareTrees(seeded: JsxElement | JsxFragment, hand: JsxElement | JsxFragment, allow: readonly Allowance[] = [], path = ""): TreeDifference[] {
  const out: TreeDifference[] = [];
  if (seeded instanceof JsxFragment || hand instanceof JsxFragment) {
    if (!(seeded instanceof JsxFragment && hand instanceof JsxFragment)) return [{ path, what: "fragment vs element", seeded: show(seeded), hand: show(hand) }];
    return compareChildren(seeded.children, hand.children, allow, `${path}<>`);
  }
  const here = `${path}${label(seeded)}`;
  if (seeded.name !== hand.name) return [{ path: here, what: "different component", seeded: seeded.name, hand: hand.name }];
  const names = new Set([...seeded.props.map(([k]) => k), ...hand.props.map(([k]) => k)]);
  for (const name of names) {
    const a = seeded.prop(name);
    const b = hand.prop(name);
    const allowed = allow.find((x) => x.component === seeded.name && x.prop === name);
    const diff = (what: string, extra: Partial<TreeDifference> = {}) =>
      out.push({ path: `${here}.${name}`, what, seeded: show(a), hand: show(b), ...extra, ...(allowed ? { allowedBy: allowed.divergence } : {}) });
    if (a === undefined) diff("prop only in the hand-built page");
    else if (b === undefined) diff("prop only in the seeded page");
    else if ((a instanceof JsxElement || a instanceof JsxFragment) && (b instanceof JsxElement || b instanceof JsxFragment)) {
      out.push(...compareTrees(a, b, allow, `${here}.${name}=`));
    } else {
      const d = firstDifference(a as PropValue, b as PropValue, "", true);
      if (d) diff(`value differs at ${d.path || "(value)"}`, { seeded: show(d.a), hand: show(d.b) });
    }
  }
  out.push(...compareChildren(seeded.children, hand.children, allow, here));
  return out;
}

function compareChildren(a: readonly JsxChild[], b: readonly JsxChild[], allow: readonly Allowance[], path: string): TreeDifference[] {
  const out: TreeDifference[] = [];
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i];
    const y = b[i];
    const p = `${path}/${i}`;
    if (x === undefined || y === undefined) {
      out.push({ path: p, what: x === undefined ? "child only in the hand-built page" : "child only in the seeded page", seeded: show(x), hand: show(y) });
    } else if ((x instanceof JsxElement || x instanceof JsxFragment) && (y instanceof JsxElement || y instanceof JsxFragment)) {
      out.push(...compareTrees(x, y, allow, `${p}/`));
    } else if (x instanceof JsxText && y instanceof JsxText) {
      if (x.value !== y.value) out.push({ path: p, what: "text differs", seeded: x.value, hand: y.value });
    } else if (x instanceof JsxExpression && y instanceof JsxExpression) {
      const d = firstDifference(x.value, y.value, "", true);
      if (d) out.push({ path: p, what: `expression differs at ${d.path}`, seeded: d.a, hand: d.b });
    } else {
      out.push({ path: p, what: "different kinds of child", seeded: show(x), hand: show(y) });
    }
  }
  return out;
}
