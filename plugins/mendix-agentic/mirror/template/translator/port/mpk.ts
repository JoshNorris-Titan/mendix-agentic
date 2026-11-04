/**
 * Pluggable-widget definitions, read from the checkout's `widgets/*.mpk` — the input to P2's
 * pre-flight check (e), §3j **W3**.
 *
 * W3: a pluggable-widget property keyed `type` CANNOT be written through `pg_patch_page`. Root
 * replace and op-by-op both silently reset it to the widget's default, and the now-hidden properties
 * that depended on it are dropped (`ExamplePage.progressBar1` lost its whole expression
 * configuration on an IDENTITY write). So a page holding a non-default `type` is refused for every
 * MCP write, and the only way to know the default is the widget's own XML.
 *
 * An `.mpk` is a zip. This reads it with `node:zlib` alone (no dependency): the End of Central
 * Directory record, the central directory, then `inflateRawSync` per entry. Only the widget XMLs are
 * inflated (`*.xml`, not `package.xml`); the JS, the icons and the tiles are skipped.
 *
 * The XML is scanned with a small tag reader, not a full parser: `<widget id=…>` gives the id that
 * `pg_read_page` puts in `widgetId`, and the `<property key=… type=… defaultValue=…>` tree — flat
 * through `<propertyGroup>`, nested through a property's own `<properties>` (a Data Grid 2 column,
 * a Gallery filter) — gives the defaults. Read-only, Node only.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

// ------------------------------------------------------------------------------------ zip

interface ZipEntry {
  name: string;
  method: number;
  offset: number;
  compressedSize: number;
}

const EOCD = 0x06054b50;
const CEN = 0x02014b50;
const LOC = 0x04034b50;

/** The entries of a zip's central directory. */
function readCentralDirectory(buf: Buffer): ZipEntry[] {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 0xffff; i--) {
    if (buf.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip: no end-of-central-directory record");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== CEN) throw new Error(`zip: bad central directory entry ${i}`);
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    out.push({ name: buf.toString("utf8", p + 46, p + 46 + nameLen), method, offset, compressedSize });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** One entry's bytes. */
function readEntry(buf: Buffer, e: ZipEntry): Buffer {
  if (buf.readUInt32LE(e.offset) !== LOC) throw new Error(`zip: bad local header for ${e.name}`);
  const nameLen = buf.readUInt16LE(e.offset + 26);
  const extraLen = buf.readUInt16LE(e.offset + 28);
  const start = e.offset + 30 + nameLen + extraLen;
  const raw = buf.subarray(start, start + e.compressedSize);
  if (e.method === 0) return Buffer.from(raw);
  if (e.method === 8) return inflateRawSync(raw);
  throw new Error(`zip: unsupported compression method ${e.method} for ${e.name}`);
}

/** The widget XML documents inside one `.mpk` (an `.mpk` may hold several widgets). */
export function readMpkWidgetXml(file: string): string[] {
  const buf = readFileSync(file);
  const out: string[] = [];
  for (const e of readCentralDirectory(buf)) {
    const base = e.name.slice(e.name.lastIndexOf("/") + 1);
    if (!base.toLowerCase().endsWith(".xml") || base.toLowerCase() === "package.xml") continue;
    const text = readEntry(buf, e).toString("utf8");
    if (/<widget\b/.test(text)) out.push(text);
  }
  return out;
}

// ------------------------------------------------------------------------------------ the XML

export interface WidgetPropertyDef {
  key: string;
  /** The `type` attribute: enumeration, string, object, widgets, attribute, expression, … */
  type?: string;
  /** The `defaultValue` attribute, verbatim (absent when the XML gives none). */
  defaultValue?: string;
  /** `isList="true"` — the model value is an array of objects. */
  isList?: boolean;
  /** An `object` property's own `<properties>`: a list item's shape. */
  properties?: WidgetPropertyDef[];
  /** An enumeration's option keys, in XML order. */
  enumerationValues?: string[];
}

export interface WidgetDefinition {
  /** `<widget id=…>` — what `pg_read_page` reports as `widgetId`. */
  id: string;
  /** `<name>`. */
  name: string;
  /** The `.mpk` it came from. */
  file: string;
  properties: WidgetPropertyDef[];
}

export type WidgetDefinitions = Readonly<Record<string, WidgetDefinition>>;

interface Tag {
  name: string;
  attrs: Record<string, string>;
  /** `<x/>`. */
  selfClosing: boolean;
  /** `</x>`. */
  closing: boolean;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function unescapeXml(s: string): string {
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e.startsWith("#x") || e.startsWith("#X")) return String.fromCodePoint(Number.parseInt(e.slice(2), 16));
    if (e.startsWith("#")) return String.fromCodePoint(Number.parseInt(e.slice(1), 10));
    return ENTITIES[e] ?? m;
  });
}

/** The tags of an XML document, in order; comments, the declaration and CDATA are skipped. */
function* tags(xml: string): Generator<Tag> {
  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) return;
    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt);
      i = end < 0 ? xml.length : end + 3;
      continue;
    }
    if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt);
      i = end < 0 ? xml.length : end + 3;
      continue;
    }
    if (xml.startsWith("<?", lt) || xml.startsWith("<!", lt)) {
      const end = xml.indexOf(">", lt);
      i = end < 0 ? xml.length : end + 1;
      continue;
    }
    // scan to the matching ">", respecting quoted attribute values
    let j = lt + 1;
    let quote: string | undefined;
    while (j < xml.length) {
      const ch = xml[j]!;
      if (quote) {
        if (ch === quote) quote = undefined;
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === ">") break;
      j++;
    }
    const inner = xml.slice(lt + 1, j);
    i = j + 1;
    const closing = inner.startsWith("/");
    const selfClosing = inner.endsWith("/");
    const body = inner.replace(/^\//, "").replace(/\/$/, "").trim();
    const m = /^([A-Za-z_:][-\w.:]*)/.exec(body);
    if (!m) continue;
    const attrs: Record<string, string> = {};
    const re = /([A-Za-z_:][-\w.:]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let a: RegExpExecArray | null;
    while ((a = re.exec(body.slice(m[0].length))) !== null) attrs[a[1]!] = unescapeXml(a[3] ?? a[4] ?? "");
    yield { name: m[1]!, attrs, selfClosing, closing };
  }
}

/**
 * One widget XML → its definition. `<propertyGroup>` is transparent (its properties belong to the
 * enclosing list); a `<property>`'s own `<properties>` nests.
 */
export function parseWidgetXml(xml: string, file = "(xml)"): WidgetDefinition | undefined {
  const root: WidgetPropertyDef[] = [];
  /** The property list every `<property>` at the current depth is appended to. */
  const listStack: WidgetPropertyDef[][] = [root];
  /** The open `<property>` elements, innermost last. */
  const propStack: WidgetPropertyDef[] = [];
  /** One frame per open element that is not transparent, saying what to pop. */
  const frames: Array<"property" | "properties" | "other"> = [];
  let id: string | undefined;

  for (const t of tags(xml)) {
    if (t.name === "widget" && !t.closing) {
      id = t.attrs.id;
      continue;
    }
    if (t.name === "property") {
      if (t.closing) {
        if (frames.pop() === "property") propStack.pop();
        continue;
      }
      const def: WidgetPropertyDef = { key: t.attrs.key ?? "" };
      if (t.attrs.type !== undefined) def.type = t.attrs.type;
      if (t.attrs.defaultValue !== undefined) def.defaultValue = t.attrs.defaultValue;
      if (t.attrs.isList === "true") def.isList = true;
      listStack[listStack.length - 1]!.push(def);
      if (!t.selfClosing) {
        propStack.push(def);
        frames.push("property");
      }
      continue;
    }
    if (t.name === "properties") {
      // The widget's own list, or a property's nested one.
      if (t.closing) {
        if (frames.pop() === "properties") listStack.pop();
        continue;
      }
      if (t.selfClosing) continue;
      const owner = propStack[propStack.length - 1];
      if (owner) {
        owner.properties ??= [];
        listStack.push(owner.properties);
      } else listStack.push(root);
      frames.push("properties");
      continue;
    }
    if (t.name === "enumerationValue" && !t.closing) {
      const owner = propStack[propStack.length - 1];
      if (owner && t.attrs.key !== undefined) (owner.enumerationValues ??= []).push(t.attrs.key);
      continue;
    }
  }
  if (!id) return undefined;
  // `<name>` text: the tag reader yields tags, not text, so take it from the raw XML.
  const nm = /<name>([^<]*)<\/name>/.exec(xml);
  return { id, name: nm ? unescapeXml(nm[1]!).trim() : id, file, properties: root };
}

const defsCache = new Map<string, WidgetDefinitions>();

/** Every pluggable widget of a checkout, by `widgetId` (cached per checkout). */
export function loadWidgetDefinitions(checkout: string): WidgetDefinitions {
  const hit = defsCache.get(checkout);
  if (hit) return hit;
  const dir = join(checkout, "widgets");
  const out: Record<string, WidgetDefinition> = {};
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".mpk")) continue;
    const file = join(dir, f);
    let xmls: string[];
    try {
      xmls = readMpkWidgetXml(file);
    } catch {
      continue; // an .mpk this reader cannot open is reported by the pre-flight as "no definition"
    }
    for (const xml of xmls) {
      const def = parseWidgetXml(xml, file);
      if (def) out[def.id] = def;
    }
  }
  defsCache.set(checkout, out);
  return out;
}

/** Drops the cache. */
export function clearWidgetDefinitionCache(): void {
  defsCache.clear();
}

/** The version in an `.mpk`'s package.xml (`<clientModule … version="2.5.0">`), or null. */
export function readMpkVersion(file: string): string | null {
  const buf = readFileSync(file);
  for (const e of readCentralDirectory(buf)) {
    if (e.name.toLowerCase() !== "package.xml") continue;
    const m = /<clientModule\b[^>]*\bversion="([^"]+)"/.exec(readEntry(buf, e).toString("utf8"));
    return m?.[1] ?? null;
  }
  return null;
}

/**
 * Each pluggable widget's version in a checkout, by `widgetId` (`com.mendix.widget.web.fileuploader.FileUploader`
 * → `"2.5.0"`). A widget's look can change between its versions (the file uploader's hidden file box did,
 * between 2.0.0 and 2.5.0), so components that differ read this (src/model/mendix-version.ts →
 * MIRROR_SETTINGS.widgetVersions, filled by vite.config.ts). An `.mpk` this cannot read is left out;
 * a checkout with no widgets folder gives `{}`.
 */
export function loadWidgetVersions(checkout: string): Record<string, string> {
  const dir = join(checkout, "widgets");
  let files: string[];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".mpk"));
  } catch {
    return {};
  }
  const out: Record<string, string> = {};
  for (const f of files) {
    try {
      const file = join(dir, f);
      const version = readMpkVersion(file);
      if (!version) continue;
      for (const xml of readMpkWidgetXml(file)) {
        const id = /<widget\b[^>]*\bid="([^"]+)"/.exec(xml)?.[1];
        if (id) out[id] = version;
      }
    } catch {
      // unreadable package: the component falls back to its default for an unknown version
    }
  }
  return out;
}
