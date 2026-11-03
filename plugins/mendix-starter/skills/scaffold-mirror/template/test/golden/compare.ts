/**
 * DOM normalization, comparison and the four negative controls — browser-safe (no Node, no
 * Vitest), so the same code runs in jsdom (Vitest) and in real Chromium (the vite-dev spike page).
 *
 * The comparison rules and the normalization list N1–N4 are written, with their justifications,
 * at the top of ./harness.ts. This file implements exactly those; each normalization site is
 * tagged N1–N4. Change them together.
 */

/** U+00A0 NO-BREAK SPACE, built from its code point so no editor or tool can fold it. */
export const NBSP = String.fromCharCode(0xa0);

// ---------------------------------------------------------------------------- normalize

export type NormNode =
  | {
      kind: "element";
      name: string;
      ns: string;
      hasClass: boolean;
      classes: string[]; // sorted, unique
      attrs: Array<[string, string]>; // sorted by name, excluding class
      children: NormNode[];
    }
  | { kind: "text"; value: string }
  | { kind: "comment"; value: string };

/** HTML's ASCII whitespace (space, tab, LF, FF, CR). Never `\s`, which also matches U+00A0. */
const ASCII_WS = /[\t\n\f\r ]+/;

const ID_REF_ATTRS = new Set([
  "id",
  "for",
  "aria-labelledby",
  "aria-describedby",
  "aria-controls",
  "aria-owns",
  "aria-activedescendant",
  "headers",
  "list",
  "form",
]);
/** N3: React useId shapes across React 18/19 builds. */
const USE_ID_TOKEN = /«r[0-9a-z]+»|:r[0-9a-z]+:|_r_[0-9a-z]+_/g;
/** N4: `<WidgetName>@<counter>`. */
const INSTANCE_COUNTER = /([A-Za-z][A-Za-z0-9]*)@([0-9]+)/g;
/**
 * N5: the *Toggle show password* widget's button id. The real widget builds it from
 * `Math.floor(Math.random() * 1000000)`, so it is a different value on every render and cannot be
 * compared; the mirror counts instead (`toggle-password-button-mirror-<n>`). Both collapse to
 * `togglePassword#n` by first appearance, so the button's PRESENCE, position and references are
 * still compared exactly — only the unreproducible number is dropped. No stylesheet targets it.
 */
const TOGGLE_PASSWORD_ID = /toggle-password-button-(?:mirror-)?[0-9]+/g;

class IdCanon {
  private readonly seen = new Map<string, string>();
  canon(raw: string, make: (n: number) => string): string {
    let v = this.seen.get(raw);
    if (v === undefined) {
      v = make(this.seen.size + 1);
      this.seen.set(raw, v);
    }
    return v;
  }
}

function normalizeAttrValue(name: string, value: string, useIds: IdCanon, counters: IdCanon): string {
  if (!ID_REF_ATTRS.has(name)) return value;
  return value
    .replace(TOGGLE_PASSWORD_ID, (tok) => useIds.canon(tok, (n) => `togglePassword#${n}`))
    .replace(USE_ID_TOKEN, (tok) => useIds.canon(tok, (n) => `useId#${n}`))
    .replace(INSTANCE_COUNTER, (_m, widget: string, count: string) =>
      `${widget}@${counters.canon(`${widget}@${count}`, (n) => `#${n}`)}`,
    );
}

function normalizeChildren(nodes: ArrayLike<Node>, useIds: IdCanon, counters: IdCanon): NormNode[] {
  const out: NormNode[] = [];
  for (const node of Array.from(nodes)) {
    if (node.nodeType === 3 /* TEXT */) {
      const value = (node as Text).data;
      const last = out[out.length - 1];
      if (last && last.kind === "text") last.value += value; // N1
      else out.push({ kind: "text", value });
    } else if (node.nodeType === 1 /* ELEMENT */) {
      const el = node as Element;
      const classAttr = el.getAttribute("class");
      const attrs: Array<[string, string]> = [];
      for (const a of Array.from(el.attributes)) {
        if (a.name === "class") continue;
        attrs.push([a.name, normalizeAttrValue(a.name, a.value, useIds, counters)]);
      }
      attrs.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
      const classes =
        classAttr === null ? [] : [...new Set(classAttr.split(ASCII_WS).filter((c) => c.length > 0))].sort();
      out.push({
        kind: "element",
        name: el.localName,
        ns: el.namespaceURI ?? "",
        hasClass: classAttr !== null,
        classes,
        attrs,
        children: normalizeChildren(el.childNodes, useIds, counters),
      });
    } else if (node.nodeType === 8 /* COMMENT */) {
      out.push({ kind: "comment", value: (node as Comment).data });
    }
  }
  return out.filter((n) => !(n.kind === "text" && n.value.length === 0)); // N2
}

/** Normalizes the child nodes of `root` (a render container, or any element). */
export function normalize(root: ParentNode): NormNode[] {
  return normalizeChildren(root.childNodes, new IdCanon(), new IdCanon());
}

// ------------------------------------------------------------------------------ compare

/** Makes U+00A0 and other invisible characters visible in diff output. */
export function showText(s: string): string {
  return JSON.stringify(s).replace(new RegExp(NBSP, "g"), "\\u00a0");
}

function describeNode(n: NormNode | undefined): string {
  if (!n) return "(nothing)";
  if (n.kind === "text") return `text ${showText(n.value)}`;
  if (n.kind === "comment") return `comment ${showText(n.value)}`;
  return `<${n.name}${n.hasClass ? ` class="${n.classes.join(" ")}"` : ""}>`;
}

function compareLists(a: NormNode[], b: NormNode[], path: string, diffs: string[]): void {
  const len = Math.max(a.length, b.length);
  if (a.length !== b.length) {
    diffs.push(`${path}: oracle has ${a.length} child node(s), mirror has ${b.length}`);
  }
  for (let i = 0; i < len; i++) compareNode(a[i], b[i], `${path}/${i}`, diffs);
}

function compareNode(a: NormNode | undefined, b: NormNode | undefined, path: string, diffs: string[]): void {
  if (!a || !b || a.kind !== b.kind) {
    diffs.push(`${path}: oracle ${describeNode(a)} vs mirror ${describeNode(b)}`);
    return;
  }
  if (a.kind === "text" || a.kind === "comment") {
    const bv = (b as { value: string }).value;
    if (a.value !== bv) diffs.push(`${path}: ${a.kind} oracle ${showText(a.value)} vs mirror ${showText(bv)}`);
    return;
  }
  const be = b as Extract<NormNode, { kind: "element" }>;
  const here = `${path}<${a.name}>`;
  if (a.name !== be.name || a.ns !== be.ns) {
    diffs.push(`${path}: oracle <${a.name}> (${a.ns}) vs mirror <${be.name}> (${be.ns})`);
  }
  if (a.hasClass !== be.hasClass) {
    diffs.push(`${here}: class attribute ${a.hasClass ? "present" : "absent"} in oracle, ${be.hasClass ? "present" : "absent"} in mirror`);
  }
  const onlyA = a.classes.filter((c) => !be.classes.includes(c));
  const onlyB = be.classes.filter((c) => !a.classes.includes(c));
  if (onlyA.length || onlyB.length) {
    diffs.push(`${here}: classes only in oracle [${onlyA.join(" ")}], only in mirror [${onlyB.join(" ")}]`);
  }
  const key = ([n, v]: [string, string]) => `${n}=${JSON.stringify(v)}`;
  const aa = new Set(a.attrs.map(key));
  const ba = new Set(be.attrs.map(key));
  const attrOnlyA = [...aa].filter((x) => !ba.has(x));
  const attrOnlyB = [...ba].filter((x) => !aa.has(x));
  if (attrOnlyA.length || attrOnlyB.length) {
    diffs.push(`${here}: attributes only in oracle [${attrOnlyA.join(" ")}], only in mirror [${attrOnlyB.join(" ")}]`);
  }
  compareLists(a.children, be.children, here, diffs);
}

export interface Comparison {
  equal: boolean;
  diffs: string[];
}

/** Compares two DOM subtrees (the child nodes of each root) under the rules above. */
export function compareDom(oracle: ParentNode, mirror: ParentNode): Comparison {
  const diffs: string[] = [];
  compareLists(normalize(oracle), normalize(mirror), "", diffs);
  return { equal: diffs.length === 0, diffs };
}

/** A readable, normalized serialization (for snapshots and failure messages). */
export function serialize(root: ParentNode): string {
  const lines: string[] = [];
  const walk = (nodes: NormNode[], depth: number) => {
    for (const n of nodes) {
      const pad = "  ".repeat(depth);
      if (n.kind === "element") {
        const attrs = [
          ...(n.hasClass ? [`class="${n.classes.join(" ")}"`] : []),
          ...n.attrs.map(([k, v]) => `${k}=${JSON.stringify(v)}`),
        ];
        lines.push(`${pad}<${n.name}${attrs.length ? " " + attrs.join(" ") : ""}>`);
        walk(n.children, depth + 1);
      } else {
        lines.push(`${pad}${n.kind === "text" ? "#text" : "#comment"} ${showText(n.value)}`);
      }
    }
  };
  walk(normalize(root), 0);
  return lines.join("\n");
}

// --------------------------------------------------------------------- negative controls

export type ControlId = "a-class" | "b-nbsp" | "c-wrapper" | "d-tag";

/** The four controls every golden case carries: (a) one class changed, (b) U+00A0 → "",
 *  (c) an extra wrapper element, (d) a changed tag name. */
export const CONTROL_IDS: readonly ControlId[] = ["a-class", "b-nbsp", "c-wrapper", "d-tag"];

export interface ControlResult {
  id: ControlId;
  /** What was actually mutated (the variant used when the DOM offered no ideal target). */
  mutation: string;
  /** True when the comparison failed, as it must. */
  failed: boolean;
  diffs: string[];
}

function firstElement(root: ParentNode): Element | null {
  return root.querySelector("*");
}

function textNodes(root: Node): Text[] {
  const out: Text[] = [];
  const walker = (root.ownerDocument ?? document).createTreeWalker(root, 4 /* SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
  return out;
}

/** (a) one class changed: the first class token of the first classed element is renamed. */
function controlClass(root: HTMLElement): string {
  const el = root.querySelector("[class]");
  const token = el?.getAttribute("class")?.split(ASCII_WS).find((c) => c.length > 0);
  if (el && token) {
    const next = el.getAttribute("class")!.split(ASCII_WS).map((c) => (c === token ? `${token}--mutated` : c));
    el.setAttribute("class", next.join(" "));
    return `class "${token}" → "${token}--mutated" on <${el.localName}>`;
  }
  const first = firstElement(root);
  if (first) {
    first.setAttribute("class", "mutated");
    return `no classed element: added class "mutated" to <${first.localName}>`;
  }
  root.appendChild(root.ownerDocument.createElement("span")).setAttribute("class", "mutated");
  return "no element: appended <span class=\"mutated\">";
}

/**
 * (b) U+00A0 → "". When the DOM has no U+00A0, the control still attacks whitespace handling:
 * first choice turns an ASCII space into U+00A0 (catches a `\s`-based normalizer), then appends
 * U+00A0 to a non-empty text (catches trim()), then inserts a U+00A0-only text node.
 */
function controlNbsp(root: HTMLElement): string {
  const texts = textNodes(root);
  const withNbsp = texts.find((t) => t.data.includes(NBSP));
  if (withNbsp) {
    const i = withNbsp.data.indexOf(NBSP);
    withNbsp.data = withNbsp.data.slice(0, i) + withNbsp.data.slice(i + 1);
    return "removed one U+00A0";
  }
  const withSpace = texts.find((t) => t.data.includes(" "));
  if (withSpace) {
    withSpace.data = withSpace.data.replace(" ", NBSP);
    return "no U+00A0 in this case: turned one ASCII space into U+00A0";
  }
  const nonEmpty = texts.find((t) => t.data.length > 0);
  if (nonEmpty) {
    nonEmpty.data = nonEmpty.data + NBSP;
    return "no U+00A0 or space in this case: appended U+00A0 to a text node";
  }
  const host = firstElement(root) ?? root;
  host.appendChild(root.ownerDocument.createTextNode(NBSP));
  return `no text in this case: inserted a U+00A0 text node into <${host.localName}>`;
}

/** (c) an extra wrapper element around the first element (or the first node). */
function controlWrapper(root: HTMLElement): string {
  const target = firstElement(root) ?? root.firstChild;
  const wrapper = root.ownerDocument.createElement("div");
  if (!target || !target.parentNode) {
    root.appendChild(wrapper);
    return "empty render: appended an empty <div>";
  }
  target.parentNode.replaceChild(wrapper, target);
  wrapper.appendChild(target);
  return `wrapped <${(target as Element).localName ?? "#text"}> in <div>`;
}

/** (d) a changed tag name on the first element, keeping its attributes and children. */
function controlTag(root: HTMLElement): string {
  const el = firstElement(root);
  if (!el || !el.parentNode) {
    root.appendChild(root.ownerDocument.createElement("span"));
    return "no element: appended a <span>";
  }
  const nextName = el.localName === "div" ? "section" : "div";
  const repl = root.ownerDocument.createElementNS(el.namespaceURI, nextName);
  for (const a of Array.from(el.attributes)) repl.setAttributeNS(a.namespaceURI, a.name, a.value);
  while (el.firstChild) repl.appendChild(el.firstChild);
  el.parentNode.replaceChild(repl, el);
  return `<${el.localName}> → <${nextName}>`;
}

const CONTROLS: Record<ControlId, (root: HTMLElement) => string> = {
  "a-class": controlClass,
  "b-nbsp": controlNbsp,
  "c-wrapper": controlWrapper,
  "d-tag": controlTag,
};

/** Runs all four negative controls against a clone of the mirror DOM. Never touches `mirror`. */
export function runControls(oracle: ParentNode, mirror: HTMLElement): ControlResult[] {
  return CONTROL_IDS.map((id) => {
    const clone = mirror.cloneNode(true) as HTMLElement;
    const mutation = CONTROLS[id](clone);
    const { equal, diffs } = compareDom(oracle, clone);
    return { id, mutation, failed: !equal, diffs };
  });
}
