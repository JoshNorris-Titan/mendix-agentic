/**
 * Hand fixtures — for a widget whose real code cannot render outside the Mendix client (only
 * TabContainer), the golden "oracle" is an HTML file written by hand from the widget contract and
 * a reading of the widget's source. This turns such a file into a React element, so it goes
 * through the same golden() comparison (and the same four negative controls) as a real oracle.
 *
 * A hand fixture is weaker evidence than a real oracle: it proves the mirror matches what the
 * author read, not what Mendix renders. Every test that uses one says so in its name.
 *
 * File format: an optional leading `<!-- … -->` provenance comment (dropped), then the markup.
 * Whitespace-only text containing a line break is formatting and is dropped; every other text is
 * kept exactly (U+00A0 included). Attributes are converted to React props (class → className,
 * for → htmlFor, tabindex → tabIndex, style → a style object) and rendered back by React.
 */
import { createElement, type CSSProperties, type ReactElement, type ReactNode } from "react";

function styleObject(css: string): CSSProperties {
  const out: Record<string, string> = {};
  for (const decl of css.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim();
    const value = decl.slice(i + 1).trim();
    if (prop) out[prop.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())] = value;
  }
  return out as CSSProperties;
}

const RENAMED: Record<string, string> = { class: "className", for: "htmlFor", tabindex: "tabIndex" };

function toReact(node: Node, key: number): ReactNode {
  if (node.nodeType === 3) {
    const text = (node as Text).data;
    return /^[\t\n\r ]*$/.test(text) && /[\n\r]/.test(text) ? null : text;
  }
  if (node.nodeType !== 1) return null;
  const el = node as Element;
  const props: Record<string, unknown> = { key };
  for (const a of Array.from(el.attributes)) {
    props[RENAMED[a.name] ?? a.name] = a.name === "style" ? styleObject(a.value) : a.value;
  }
  const children = Array.from(el.childNodes).map(toReact).filter((c) => c !== null);
  return createElement(el.localName, props, ...children);
}

/** The hand fixture `html` as a React element (a fragment of its top-level nodes). */
export function handFixture(html: string): ReactElement {
  const template = document.createElement("template");
  template.innerHTML = html.replace(/^[\t\n\r ]*<!--[\s\S]*?-->/, "");
  const nodes = Array.from(template.content.childNodes).map(toReact).filter((c) => c !== null);
  return <>{nodes}</>;
}
