/**
 * IR → TSX source, formatted like the hand-built pages (src/pages/*.tsx): one prop per line when
 * an element does not fit on one, JSX-valued props (`Main={…}`, `footer={…}`) on their own lines,
 * children indented. Every value is printed as a literal that ./parse.ts reads back exactly:
 * strings as attribute strings only when nothing in them would be decoded or trimmed, otherwise as
 * JS string / template literals; text children bare only when JSX whitespace rules leave them
 * alone.
 */
import { isPlainObject, JsxElement, JsxExpression, JsxFragment, JsxText, type JsxChild, type PropValue } from "./ir.ts";
import { moduleOf } from "./specs.ts";

const WIDTH = 130;

export interface PrintModuleOptions {
  root: JsxElement;
  kind: "page" | "subtree";
  /** The exported function's name. */
  componentName: string;
  /** Pages: the exported page-name constant, printed as `page={NAME}` on <MirrorRuntime>. */
  constant?: { name: string; value: string };
  /** Import path from the file to ui/src. */
  importBase: string;
  /** Doc-comment lines. */
  header: string[];
}

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const BACKSLASH = String.fromCharCode(92);
const BACKTICK = String.fromCharCode(96);
const NBSP = String.fromCharCode(0xa0);
const LF = String.fromCharCode(10);
const CR = String.fromCharCode(13);
const TAB = String.fromCharCode(9);

/** A character that must never appear raw in printed source: C0 controls, DEL, line/paragraph separators. */
function isControl(c: number): boolean {
  return c < 0x20 || c === 0x7f || c === 0x2028 || c === 0x2029;
}

/** Safe as a JSX attribute string: nothing babel would decode (`&`) and nothing that needs escaping. */
function attrSafe(s: string): boolean {
  for (const ch of s) {
    if (ch === '"' || ch === "&" || ch === BACKSLASH || isControl(ch.codePointAt(0)!)) return false;
  }
  return true;
}

/** Safe as bare JSX text on its own line: JSX whitespace rules and entity decoding leave it unchanged. */
function textSafe(s: string): boolean {
  if (s.length === 0 || s !== s.trim()) return false;
  for (const ch of s) {
    if ("{}<>&".includes(ch) || ch === BACKSLASH || ch === NBSP || isControl(ch.codePointAt(0)!)) return false;
  }
  return true;
}

/** A JS string literal: JSON for one line; a template literal for text with line breaks. */
export function printString(s: string): string {
  if (!s.includes(LF) && !s.includes(CR)) return JSON.stringify(s);
  let body = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    const c = s.charCodeAt(i);
    if (ch === BACKSLASH) body += BACKSLASH + BACKSLASH;
    else if (ch === BACKTICK) body += BACKSLASH + BACKTICK;
    else if (ch === "$" && s[i + 1] === "{") body += BACKSLASH + "$";
    else if (ch === CR) body += BACKSLASH + "r";
    else if (ch !== LF && ch !== TAB && isControl(c)) body += BACKSLASH + "u" + c.toString(16).padStart(4, "0");
    else body += ch;
  }
  return BACKTICK + body + BACKTICK;
}

function printNumber(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`cannot print ${n}`);
  return Object.is(n, -0) ? "-0" : String(n);
}

function printKey(k: string): string {
  return IDENT.test(k) && k !== "__proto__" ? k : JSON.stringify(k);
}

/** A JS value (for `{…}`); `ind` is the column the value's own lines are indented from. */
function printValue(v: PropValue, ind: number): string {
  if (v === null) return "null";
  if (typeof v === "string") return printString(v);
  if (typeof v === "number") return printNumber(v);
  if (typeof v === "boolean") return String(v);
  if (v instanceof JsxElement || v instanceof JsxFragment) return LF + printNode(v, ind + 2).join(LF) + LF + " ".repeat(ind);
  const pad = " ".repeat(ind);
  const inner = " ".repeat(ind + 2);
  if (Array.isArray(v)) {
    if (v.length === 0) return "[]";
    const items = v.map((x) => printValue(x, ind + 2));
    const inline = `[${items.join(", ")}]`;
    if (!inline.includes(LF) && ind + inline.length <= WIDTH) return inline;
    return "[" + LF + items.map((x) => `${inner}${x},`).join(LF) + LF + pad + "]";
  }
  if (isPlainObject(v)) {
    const entries = Object.entries(v as Record<string, PropValue>);
    if (entries.length === 0) return "{}";
    // JSX as an object value (an `objects` item's widgets, e.g. a Datagrid column's `content`) is
    // parenthesized on its own lines; parse.ts reads the element, the parentheses leave no trace.
    const items = entries.map(([k, x]) =>
      x instanceof JsxElement || x instanceof JsxFragment
        ? `${printKey(k)}: (${LF}${printNode(x, ind + 4).join(LF)}${LF}${inner})`
        : `${printKey(k)}: ${printValue(x, ind + 2)}`,
    );
    const inline = `{ ${items.join(", ")} }`;
    if (!inline.includes(LF) && ind + inline.length <= WIDTH) return inline;
    return "{" + LF + items.map((x) => `${inner}${x},`).join(LF) + LF + pad + "}";
  }
  throw new Error(`cannot print ${String(v)}`);
}

let constants: { name: string; value: string } | undefined;

function printAttr(el: JsxElement, name: string, v: PropValue, ind: number): string {
  if (el.name === "MirrorRuntime" && name === "page" && constants && v === constants.value) return `page={${constants.name}}`;
  if (typeof v === "string" && attrSafe(v)) return `${name}="${v}"`;
  return `${name}={${printValue(v, ind)}}`;
}

/** The lines of one JSX node, indented `ind` columns. */
export function printNode(node: JsxElement | JsxFragment, ind: number): string[] {
  const pad = " ".repeat(ind);
  if (node instanceof JsxFragment) {
    return [`${pad}<>`, ...node.children.flatMap((c) => printChild(c, ind + 2)), `${pad}</>`];
  }
  const hasChildren = node.children.length > 0;
  const attrs = node.props.map(([k, v]) => printAttr(node, k, v, ind + 2));
  const oneLine = `${pad}<${node.name}${attrs.length ? ` ${attrs.join(" ")}` : ""}${hasChildren ? ">" : " />"}`;
  const open =
    !attrs.some((a) => a.includes(LF)) && oneLine.length <= WIDTH
      ? [oneLine]
      : [`${pad}<${node.name}`, ...attrs.map((a) => `${" ".repeat(ind + 2)}${a}`), `${pad}${hasChildren ? ">" : "/>"}`];
  if (!hasChildren) return open;
  return [...open, ...node.children.flatMap((c) => printChild(c, ind + 2)), `${pad}</${node.name}>`];
}

function printChild(c: JsxChild, ind: number): string[] {
  const pad = " ".repeat(ind);
  if (c instanceof JsxText) return [textSafe(c.value) ? `${pad}${c.value}` : `${pad}{${printString(c.value)}}`];
  if (c instanceof JsxExpression) return `${pad}{${printValue(c.value, ind)}}`.split(LF);
  return printNode(c, ind);
}

/** Every component name used in a tree. */
export function componentsIn(node: JsxElement | JsxFragment, out = new Set<string>()): Set<string> {
  if (node instanceof JsxElement) {
    out.add(node.name);
    for (const [, v] of node.props) visitValue(v, out);
  }
  for (const c of node.children) {
    if (c instanceof JsxElement || c instanceof JsxFragment) componentsIn(c, out);
    else if (c instanceof JsxExpression) visitValue(c.value, out);
  }
  return out;
}

function visitValue(v: PropValue, out: Set<string>): void {
  if (v instanceof JsxElement || v instanceof JsxFragment) componentsIn(v, out);
  else if (Array.isArray(v)) v.forEach((x) => visitValue(x, out));
  else if (isPlainObject(v)) Object.values(v as Record<string, PropValue>).forEach((x) => visitValue(x, out));
}

/** A whole seeded module: header, imports, the page constant, and the exported component. */
export function printModule(o: PrintModuleOptions): string {
  constants = o.constant;
  try {
    const used = [...componentsIn(o.root)].sort();
    const byModule = new Map<string, string[]>();
    for (const c of used) {
      const m = moduleOf(c);
      byModule.set(m, [...(byModule.get(m) ?? []), c]);
    }
    const lines: string[] = ["/**", ...o.header.map((l) => (l ? ` * ${l}` : " *")), " */", 'import type { ReactNode } from "react";'];
    for (const m of ["components", "data", "layouts"]) {
      const names = byModule.get(m);
      if (names) lines.push(`import { ${names.join(", ")} } from "${o.importBase}/${m}/index.ts";`);
    }
    lines.push("");
    if (o.constant) lines.push(`export const ${o.constant.name} = ${JSON.stringify(o.constant.value)};`, "");
    lines.push(`export function ${o.componentName}(): ReactNode {`, "  return (", ...printNode(o.root, 4), "  );", "}", "");
    return lines.join(LF);
  } finally {
    constants = undefined;
  }
}
