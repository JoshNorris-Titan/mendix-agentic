/**
 * Reads the pluggable widgets' own property definitions — the widget XML inside each `.mpk` in
 * the checkout's `widgets/` folder — and turns them into src/components/composites/definitions.ts.
 *
 * Why: the compiled page passes a pluggable widget every property its XML declares, and for a
 * property the MODEL does not have (added by a widget upgrade after the widget was placed) the page
 * compiler fills in the XML's default — e.g. Datagrid 3.11.2's `loadMoreButtonCaption` "Load More"
 * on a page's dataGrid2_1 whose model object has no `ct:loadMoreButtonCaption`. The
 * XML also says what each property IS (a text template bound to the data source → a per-item
 * value; an expression's return type; which widgets slot is an item template), which is what the
 * adapter (src/components/composites/adapter.ts) needs to build the runtime values.
 *
 * Shared by scripts/widget-definitions.mjs (`npm run generate` → "widgets") and the S8 test that
 * checks the generated files (test/suite/S8/definitions.test.ts); moved here from test/suite/S8/
 * so no script imports test code (SPB-175).
 *
 * Node only: a minimal ZIP reader (stored + deflate entries, via node:zlib) and a
 * minimal XML reader (elements, attributes, text, the five predefined entities, comments) — enough
 * for these files, and they fail loudly on anything else.
 */
import { readFileSync, existsSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import type { PropertyDefinition, WidgetDefinition } from "../src/components/composites/definition-types.ts";

// ---------------------------------------------------------------------------------------- zip

/** The bytes of one entry in a ZIP file. Throws when the entry is absent or uses another method. */
export function readZipEntry(zipPath: string, entryName: string): Buffer {
  const buf = readFileSync(zipPath);
  // End of central directory: signature 0x06054b50, within the last 64 KiB + 22 bytes.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error(`${zipPath}: not a ZIP file (no end-of-central-directory record)`);
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const names: string[] = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error(`${zipPath}: bad central directory entry`);
    const method = buf.readUInt16LE(p + 10);
    const compressed = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    names.push(name);
    if (name === entryName) {
      if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`${zipPath}: bad local header for ${name}`);
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + compressed);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data);
      throw new Error(`${zipPath}: ${name} uses compression method ${method}`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`${zipPath} has no entry ${entryName} (entries: ${names.join(", ")})`);
}

// ---------------------------------------------------------------------------------------- xml

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  text: string;
}

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (m, e: string) => {
    if (e.startsWith("#x")) return String.fromCodePoint(parseInt(e.slice(2), 16));
    if (e.startsWith("#")) return String.fromCodePoint(parseInt(e.slice(1), 10));
    const v = ENTITIES[e];
    if (v === undefined) throw new Error(`unknown XML entity ${m}`);
    return v;
  });
}

/** Parses an XML document into its root element. */
export function parseXml(src: string): XmlElement {
  const root: XmlElement = { name: "#document", attrs: {}, children: [], text: "" };
  const stack: XmlElement[] = [root];
  const tag = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  let consumed = 0;
  while ((m = tag.exec(src)) !== null) {
    if (m.index !== consumed) throw new Error(`XML: unexpected content at ${consumed}: ${JSON.stringify(src.slice(consumed, consumed + 40))}`);
    consumed = tag.lastIndex;
    const top = stack[stack.length - 1]!;
    if (m[0].startsWith("<!--") || m[0].startsWith("<?")) continue;
    if (m[1] !== undefined) {
      top.text += m[1];
      continue;
    }
    if (m[6] !== undefined) {
      top.text += decode(m[6]);
      continue;
    }
    const [, , closing, name, rawAttrs, selfClosing] = m;
    if (closing) {
      if (top.name !== name) throw new Error(`XML: </${name}> closes <${top.name}>`);
      stack.pop();
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of (rawAttrs ?? "").matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) attrs[a[1]!] = decode(a[3] ?? a[4] ?? "");
    const el: XmlElement = { name: name!, attrs, children: [], text: "" };
    top.children.push(el);
    if (!selfClosing) stack.push(el);
  }
  if (consumed !== src.length) throw new Error(`XML: trailing content at ${consumed}`);
  if (stack.length !== 1) throw new Error(`XML: <${stack[stack.length - 1]!.name}> is never closed`);
  const els = root.children;
  if (els.length !== 1) throw new Error(`XML: expected one root element, found ${els.length}`);
  return els[0]!;
}

// -------------------------------------------------------------------------------- definitions

function child(el: XmlElement, name: string): XmlElement | undefined {
  return el.children.find((c) => c.name === name);
}

/** The `<property>` elements under `el`, through any `<propertyGroup>` nesting, in document order. */
function propertiesUnder(el: XmlElement): { properties: XmlElement[]; system: string[] } {
  const properties: XmlElement[] = [];
  const system: string[] = [];
  const walk = (e: XmlElement) => {
    for (const c of e.children) {
      if (c.name === "property") properties.push(c);
      else if (c.name === "systemProperty") system.push(c.attrs.key!);
      else if (c.name === "propertyGroup") walk(c);
    }
  };
  walk(el);
  return { properties, system };
}

function propertyDefinition(p: XmlElement): PropertyDefinition {
  const a = p.attrs;
  const d: PropertyDefinition = { key: a.key!, type: a.type! };
  if (a.isList === "true") d.isList = true;
  if (a.dataSource !== undefined) d.dataSource = a.dataSource;
  if (a.required === "false") d.optional = true;
  if (a.defaultValue !== undefined) d.defaultValue = a.defaultValue;
  if (a.selectableObjects !== undefined) d.selectableObjects = a.selectableObjects;
  if (a.isMetaData === "true") d.isMetaData = true;
  if (a.onChange !== undefined) d.onChange = a.onChange;
  const translations = child(p, "translations");
  if (translations) {
    const en = translations.children.find((t) => t.name === "translation" && t.attrs.lang === "en_US");
    if (en) d.defaultText = en.text;
  }
  const rt = child(p, "returnType");
  if (rt) d.returnType = rt.attrs.type ?? `assignableTo:${rt.attrs.assignableTo}`;
  const st = child(p, "selectionTypes");
  if (st) d.selectionTypes = st.children.map((s) => s.attrs.name!);
  const ev = child(p, "enumerationValues");
  if (ev) d.enumerationValues = ev.children.map((e) => e.attrs.key!);
  if (a.type === "object") {
    const props = child(p, "properties");
    d.properties = props ? propertiesUnder(props).properties.map(propertyDefinition) : [];
  }
  return d;
}

/** The definition of one widget, from its widget XML and its package.xml. */
export function widgetDefinition(widgetXml: string, packageXml: string, packageFile: string): WidgetDefinition {
  const w = parseXml(widgetXml);
  if (w.name !== "widget") throw new Error(`${packageFile}: the widget XML's root is <${w.name}>`);
  const pkg = parseXml(packageXml);
  const cm = child(pkg, "clientModule");
  if (!cm) throw new Error(`${packageFile}: package.xml has no <clientModule>`);
  const props = child(w, "properties");
  if (!props) throw new Error(`${packageFile}: the widget XML has no <properties>`);
  const { properties, system } = propertiesUnder(props);
  return {
    id: w.attrs.id!,
    name: child(w, "name")?.text ?? cm.attrs.name!,
    version: cm.attrs.version!,
    package: packageFile,
    systemProperties: system,
    properties: properties.map(propertyDefinition),
  };
}

/** The widget XML file named in package.xml (`<widgetFile path="…"/>`). */
export function widgetFileOf(packageXml: string): string {
  const files: string[] = [];
  const walk = (e: XmlElement) => {
    if (e.name === "widgetFile") files.push(e.attrs.path!);
    e.children.forEach(walk);
  };
  walk(parseXml(packageXml));
  if (files.length !== 1) throw new Error(`package.xml names ${files.length} widget files`);
  return files[0]!;
}

/** The composites S8 builds: widget id → its package in the checkout's widgets/ folder. */
export const COMPOSITE_PACKAGES: Readonly<Record<string, string>> = {
  "com.mendix.widget.web.datagrid.Datagrid": "com.mendix.widget.web.Datagrid.mpk",
  "com.mendix.widget.web.datagridtextfilter.DatagridTextFilter": "com.mendix.widget.web.DatagridTextFilter.mpk",
  "com.mendix.widget.web.datagridnumberfilter.DatagridNumberFilter": "com.mendix.widget.web.DatagridNumberFilter.mpk",
  "com.mendix.widget.web.datagriddatefilter.DatagridDateFilter": "com.mendix.widget.web.DatagridDateFilter.mpk",
  "com.mendix.widget.web.datagriddropdownfilter.DatagridDropdownFilter": "com.mendix.widget.web.DatagridDropdownFilter.mpk",
  "com.mendix.widget.web.gallery.Gallery": "com.mendix.widget.web.Gallery.mpk",
  "com.mendix.widget.web.combobox.Combobox": "com.mendix.widget.web.Combobox.mpk",
  // Marketplace widget (ITvisors); carried over from the engine's definitions, not evidence that this app installs it.
  "itvisors.keyboardshortcut.KeyboardShortcut": "itvisors.KeyboardShortcut.mpk",
};

/**
 * Reads every composite's definition from the checkout's `widgets/` folder. A package this app does
 * not install (the Marketplace KeyboardShortcut) keeps the definition `carried` over from the engine's
 * committed one, so the mirror component and the translator spec for it stay whole; the second result
 * names those, so a test can say so.
 */
export function readCompositeDefinitions(widgetsDir: string, carried: Readonly<Record<string, WidgetDefinition>> = {}): Record<string, WidgetDefinition> {
  const out: Record<string, WidgetDefinition> = {};
  for (const [id, pkgFile] of Object.entries(COMPOSITE_PACKAGES)) {
    const mpk = `${widgetsDir}/${pkgFile}`;
    if (!existsSync(mpk) && carried[id]) {
      out[id] = carried[id]!;
      continue;
    }
    const packageXml = readZipEntry(mpk, "package.xml").toString("utf8");
    const def = widgetDefinition(readZipEntry(mpk, widgetFileOf(packageXml)).toString("utf8"), packageXml, pkgFile);
    if (def.id !== id) throw new Error(`${pkgFile} defines ${def.id}, expected ${id}`);
    out[id] = def;
  }
  return out;
}

/** The generated module's source (src/components/composites/definitions.ts). */
export function definitionsModule(defs: Record<string, WidgetDefinition>): string {
  return [
    "/**",
    " * GENERATED — do not edit. The property definitions of the pluggable widgets S8 renders, read from",
    " * the widget XML inside each `.mpk` in the checkout's widgets/ folder by translator/widget-xml.ts (npm run generate).",
    " * test/suite/S8/definitions.test.ts fails when this file no longer matches the checkout's packages;",
    " * regenerate with `S8_WRITE_DEFINITIONS=1 npx vitest run test/suite/S8/definitions.test.ts`.",
    " *",
    " * Erasable-only TypeScript (no JSON import), so plain Node can load it through translator/specs.ts.",
    " */",
    'import type { WidgetDefinition } from "./definition-types.ts";',
    "",
    `export const WIDGET_DEFINITIONS: Readonly<Record<string, WidgetDefinition>> = ${JSON.stringify(defs, null, 2)};`,
    "",
  ].join("\n");
}

/** The mirror component each composite is: widget id → component name. */
export const COMPOSITE_COMPONENTS: Readonly<Record<string, string>> = {
  "com.mendix.widget.web.datagrid.Datagrid": "Datagrid",
  "com.mendix.widget.web.datagridtextfilter.DatagridTextFilter": "DatagridTextFilter",
  "com.mendix.widget.web.datagridnumberfilter.DatagridNumberFilter": "DatagridNumberFilter",
  "com.mendix.widget.web.datagriddatefilter.DatagridDateFilter": "DatagridDateFilter",
  "com.mendix.widget.web.datagriddropdownfilter.DatagridDropdownFilter": "DatagridDropdownFilter",
  "com.mendix.widget.web.gallery.Gallery": "Gallery",
  "com.mendix.widget.web.combobox.Combobox": "Combobox",
  "itvisors.keyboardshortcut.KeyboardShortcut": "KeyboardShortcut",
};

/** A property key as a TS member name (quoted only when it has to be). */
function tsKey(k: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
}

/** The TS type of one property's MIRROR prop (see src/components/composites/adapter.ts, PROPS IN). */
function propType(p: PropertyDefinition, ind: string): string {
  const union = (vs: readonly string[]) => vs.map((v) => JSON.stringify(v)).join(" | ");
  switch (p.type) {
    case "textTemplate":
      return "Caption";
    case "attribute":
      return "AttributeProp";
    case "expression":
    case "string":
      return "string";
    case "association":
    case "datasource":
    case "action":
      return "ModelJson";
    case "widgets":
      return "ReactNode";
    case "selection":
      return union(["None", ...(p.selectionTypes ?? []).filter((t) => t !== "None")]);
    case "enumeration":
      return union(p.enumerationValues ?? []);
    case "boolean":
      return "boolean";
    case "integer":
    case "decimal":
      return "number";
    case "object": {
      const inner = (p.properties ?? []).map((q) => `${ind}    ${tsKey(q.key)}?: ${propType(q, `${ind}  `)};`);
      const obj = ["{", ...inner, `${ind}  }`].join("\n");
      return p.isList ? `ReadonlyArray<${obj}>` : obj;
    }
    default:
      return "never";
  }
}

/** The generated props module (src/components/composites/model-props.ts): one interface per composite. */
export function modelPropsModule(defs: Record<string, WidgetDefinition>): string {
  const lines = [
    "/**",
    " * GENERATED — do not edit. The model props of each composite: one prop per property of the widget's",
    " * `object` (its widget XML, ./definitions.ts), named after the model key with a text template's",
    " * `ct:` dropped, typed as the translator seeds it (adapter.ts → PROPS IN). Every prop is optional:",
    " * the model has no key for a property added by a later widget version, and the page compiler then",
    " * uses the XML default (so does the adapter). Enumerations are the XML's value keys.",
    " * Regenerate with test/suite/S8/definitions.test.ts (see ./definitions.ts).",
    " */",
    'import type { ReactNode } from "react";',
    'import type { ModelJson } from "../../context.ts";',
    'import type { Caption } from "../caption.ts";',
    "",
    "/**",
    " * An *attribute* property: the qualified attribute name, or — when the model reads the attribute",
    " * over association steps (`OrderLine_Product/Product.Name`, M5 §3i's indirect `AttributeRef`) —",
    " * the name with those steps, which the resolver follows from the object in scope.",
    " */",
    "export type AttributeProp = string | { attribute: string; entityRef: ModelJson };",
    "",
  ];
  for (const [id, def] of Object.entries(defs)) {
    const name = COMPOSITE_COMPONENTS[id];
    if (!name) throw new Error(`no component name for ${id}`);
    lines.push(`/** ${def.name} ${def.version} (${id}). */`, `export interface ${name}ModelProps {`);
    for (const p of def.properties) lines.push(`  ${tsKey(p.key)}?: ${propType(p, "")};`);
    lines.push("}", "");
  }
  return lines.join("\n");
}
