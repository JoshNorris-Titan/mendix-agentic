/**
 * Codecs — how one model value becomes one TSX prop value and back (a hole's `as`, ./template.ts).
 *
 * Each codec has `toTsx` (seed) and `fromTsx` (emit). `fromTsx` builds the value CANONICALLY; seed
 * checks `fromTsx(toTsx(v)) === v` (key order included) for every hole and pins the original
 * where it is not (./seed.ts), so no codec has to reproduce every oddity of the model to be
 * lossless — only to be right after an edit.
 *
 *   caption   Pages$ClientTemplate  ↔ Caption (a string, or { template, parameters, fallback? })
 *   text      Texts$Text            ↔ string (its en_US text)
 *   style     a CSS string          ↔ a React style object (as the compiler turns *Style* into one;
 *                                     a number is written as React renders it, `8` → `8px`)
 *   design    appearance.designProperties ↔ the `designProperties` prop (kind prefixes dropped)
 *   icon      Pages$IconCollectionIcon    ↔ its image, e.g. "Atlas_Core.Atlas.add";
 *             Pages$GlyphIcon             ↔ { glyph: <code>, iconClass } (./glyphicons.ts, from the compiled theme)
 *   formatting Pages$FormattingInfo       ↔ the same object without `$Type`
 *   attrVisibility  attribute-based conditionalVisibilitySettings ↔ the equivalent expression
 *   attrEditability attribute-based conditionalEditabilitySettings ↔ the equivalent expression
 *   attrRef   DomainModels$AttributeRef ↔ its qualified attribute name (S8's composites)
 *
 * A codec throws `Refuse` when a value cannot be carried by the component's prop at all; seed then
 * falls back to `Unmodelled` for the whole widget rather than render it wrongly.
 */
import { ICON_COLLECTIONS } from "../src/components/Icon.tsx";
import { designPropertiesFromModel, designPropertiesToModel, type DesignProperties } from "../src/components/designProperties.ts";
import { GLYPHICONS } from "./glyphicons.ts";
import { clone, isPlainObject, type JsonValue } from "./ir.ts";
import type { Hole } from "./template.ts";

/** Thrown when a model value cannot be expressed by the component: the widget becomes Unmodelled. */
export class Refuse extends Error {}

/** What a codec may need at seed time. */
export interface CodecEnv {
  /** "Shop.Order.Status" → its enumeration ("Shop.ENUM_OrderStatus"), kind. Undefined = unknown. */
  attribute(qualifiedName: string): { kind: string; enumeration?: string } | undefined;
}

export interface Codec {
  toTsx(model: JsonValue, hole: Hole, env: CodecEnv): JsonValue;
  fromTsx(tsx: JsonValue, hole: Hole): JsonValue;
}

type Obj = Record<string, JsonValue>;

function asObj(v: JsonValue | undefined, what: string): Obj {
  if (!isPlainObject(v)) throw new Refuse(`${what} is not an object`);
  return v as Obj;
}

// ------------------------------------------------------------------------------ translations

const EN = "en_US";

interface SplitText {
  en: string;
  /** Non-en_US translations (and any second en_US entry), verbatim, with their index. */
  others: Array<[number, JsonValue]>;
}

function splitText(t: JsonValue | undefined, what: string): SplitText {
  const o = asObj(t, what);
  if (o.$Type !== "Texts$Text" || !Array.isArray(o.translations)) throw new Refuse(`${what} is not a Texts$Text`);
  let en: string | undefined;
  const others: Array<[number, JsonValue]> = [];
  o.translations.forEach((tr, i) => {
    const x = isPlainObject(tr) ? (tr as Obj) : undefined;
    if (en === undefined && x?.languageCode === EN && typeof x.text === "string") en = x.text;
    else others.push([i, clone(tr)]);
  });
  return { en: en ?? "", others };
}

function joinText(en: string, others: ReadonlyArray<[number, JsonValue]> | undefined): JsonValue {
  const translations: JsonValue[] = en === "" ? [] : [{ $Type: "Texts$Translation", languageCode: EN, text: en }];
  for (const [i, tr] of others ?? []) translations.splice(Math.min(i, translations.length), 0, clone(tr));
  return { $Type: "Texts$Text", translations };
}

function residueOthers(hole: Hole, key: string): Array<[number, JsonValue]> | undefined {
  const r = hole.translations;
  if (!isPlainObject(r)) return undefined;
  const v = (r as Obj)[key];
  return Array.isArray(v) ? (v as Array<[number, JsonValue]>) : undefined;
}

function recordOthers(hole: Hole, key: string, others: Array<[number, JsonValue]>): void {
  if (others.length === 0) return;
  const r = (isPlainObject(hole.translations) ? hole.translations : (hole.translations = {})) as Obj;
  r[key] = others as unknown as JsonValue;
}

// --------------------------------------------------------------------------------- text

const text: Codec = {
  toTsx(model, hole) {
    const s = splitText(model, "text");
    recordOthers(hole, "text", s.others);
    return s.en;
  },
  fromTsx(tsx, hole) {
    if (typeof tsx !== "string") throw new Error(`a text prop must be a string, got ${JSON.stringify(tsx)}`);
    return joinText(tsx, residueOthers(hole, "text"));
  },
};

// ------------------------------------------------------------------------------ captions

function formattingToTsx(f: JsonValue | undefined): Obj {
  const o = asObj(f, "formattingInfo");
  if (o.$Type !== "Pages$FormattingInfo") throw new Refuse("formattingInfo is not a Pages$FormattingInfo");
  const out: Obj = {};
  for (const [k, v] of Object.entries(o)) {
    if (k === "$Type") continue;
    if (typeof v === "object" && v !== null) throw new Refuse(`formattingInfo.${k} is not a scalar`);
    out[k] = v;
  }
  return out;
}

function formattingFromTsx(t: JsonValue): Obj {
  const o = asObj(t, "formattingInfo");
  return { $Type: "Pages$FormattingInfo", ...clone(o) };
}

function parameterToTsx(p: JsonValue): Obj {
  const o = asObj(p, "caption parameter");
  if (o.$Type !== "Pages$ClientTemplateParameter") throw new Refuse(`caption parameter is a ${String(o.$Type)}`);
  const known = new Set(["$Type", "attributeRef", "formattingInfo", "expression", "sourceVariable"]);
  for (const k of Object.keys(o)) if (!known.has(k)) throw new Refuse(`caption parameter has an unknown key "${k}"`);
  const fi = o.formattingInfo === undefined ? undefined : formattingToTsx(o.formattingInfo);
  if (typeof o.expression === "string" && o.attributeRef === undefined && o.sourceVariable === undefined) {
    return { expression: o.expression, ...(fi ? { formattingInfo: fi } : {}) };
  }
  if (o.expression === undefined && o.attributeRef !== undefined) {
    const ar = asObj(o.attributeRef, "caption parameter attributeRef");
    if (ar.$Type !== "DomainModels$AttributeRef" || typeof ar.attribute !== "string") throw new Refuse("caption parameter attributeRef is not a DomainModels$AttributeRef");
    for (const k of Object.keys(ar)) if (!["$Type", "attribute", "entityRef"].includes(k)) throw new Refuse(`caption parameter attributeRef has an unknown key "${k}"`);
    return {
      attribute: ar.attribute,
      ...(fi ? { formattingInfo: fi } : {}),
      ...(ar.entityRef !== undefined ? { entityRef: clone(ar.entityRef) } : {}),
      ...(o.sourceVariable !== undefined ? { sourceVariable: clone(o.sourceVariable) } : {}),
    };
  }
  throw new Refuse("caption parameter is neither an expression nor an attribute");
}

function parameterFromTsx(t: JsonValue): Obj {
  const o = asObj(t, "caption parameter");
  const fi: Obj = o.formattingInfo === undefined ? {} : { formattingInfo: formattingFromTsx(o.formattingInfo) };
  if (typeof o.expression === "string") return { $Type: "Pages$ClientTemplateParameter", ...fi, expression: o.expression };
  if (typeof o.attribute !== "string") throw new Error(`caption parameter needs "expression" or "attribute": ${JSON.stringify(o)}`);
  return {
    $Type: "Pages$ClientTemplateParameter",
    // The model writes entityRef BEFORE attribute (every fixture).
    attributeRef: { $Type: "DomainModels$AttributeRef", ...(o.entityRef !== undefined ? { entityRef: clone(o.entityRef) } : {}), attribute: o.attribute },
    ...fi,
    ...(o.sourceVariable !== undefined ? { sourceVariable: clone(o.sourceVariable) } : {}),
  };
}

const caption: Codec = {
  toTsx(model, hole) {
    const o = asObj(model, "caption");
    if (o.$Type !== "Pages$ClientTemplate" || !Array.isArray(o.parameters)) throw new Refuse("caption is not a Pages$ClientTemplate");
    const tpl = splitText(o["t:template"], "caption template");
    const fb = splitText(o["t:fallback"], "caption fallback");
    recordOthers(hole, "template", tpl.others);
    recordOthers(hole, "fallback", fb.others);
    const parameters = o.parameters.map(parameterToTsx);
    if (parameters.length === 0 && fb.en === "") return tpl.en;
    return { template: tpl.en, parameters, ...(fb.en !== "" ? { fallback: fb.en } : {}) };
  },
  fromTsx(tsx, hole) {
    let template: string;
    let parameters: JsonValue[] = [];
    let fallback = "";
    if (typeof tsx === "string") template = tsx;
    else {
      const o = asObj(tsx, "caption");
      if (typeof o.template !== "string" || !Array.isArray(o.parameters)) throw new Error(`a caption object needs "template" and "parameters": ${JSON.stringify(tsx)}`);
      template = o.template;
      parameters = o.parameters;
      if (o.fallback !== undefined) {
        if (typeof o.fallback !== "string") throw new Error("a caption's fallback must be a string");
        fallback = o.fallback;
      }
    }
    return {
      $Type: "Pages$ClientTemplate",
      "t:template": joinText(template, residueOthers(hole, "template")),
      parameters: parameters.map(parameterFromTsx),
      "t:fallback": joinText(fallback, residueOthers(hole, "fallback")),
    };
  },
};

// --------------------------------------------------------------------------------- style

/** CSS property → React style key, as the compiler writes it ("font-size" → "fontSize"). */
export function cssToReactKey(prop: string): string {
  if (prop.startsWith("--")) return prop;
  const p = prop.toLowerCase();
  const camel = (s: string) => s.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
  if (p.startsWith("-ms-")) return camel(p.slice(1));
  if (p.startsWith("-")) {
    const c = camel(p.slice(1));
    return c.charAt(0).toUpperCase() + c.slice(1);
  }
  return camel(p);
}

/** React style key → CSS property (the inverse of cssToReactKey for what it produces). */
export function reactKeyToCss(key: string): string {
  if (key.startsWith("--")) return key;
  const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  if (/^ms[A-Z]/.test(key)) return `-${kebab(key)}`;
  if (/^[A-Z]/.test(key)) return `-${kebab(key.charAt(0).toLowerCase() + key.slice(1))}`;
  return kebab(key);
}

/** Splits a CSS declaration list on `;` outside parentheses and quotes. */
function splitDeclarations(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | undefined;
  let cur = "";
  for (const ch of s) {
    if (quote) {
      if (ch === quote) quote = undefined;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === ";" && depth === 0) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

/** A *Style* string as a React style object (what the compiled page passes as `style`). */
export function parseStyle(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const decl of splitDeclarations(s)) {
    if (decl.trim() === "") continue;
    const i = decl.indexOf(":");
    if (i <= 0) throw new Refuse(`style ${JSON.stringify(s)}: "${decl.trim()}" is not a declaration`);
    const prop = decl.slice(0, i).trim();
    const value = decl.slice(i + 1).trim();
    if (prop === "" || !/^-?-?[A-Za-z][A-Za-z0-9-]*$/.test(prop)) throw new Refuse(`style ${JSON.stringify(s)}: "${prop}" is not a property name`);
    out[cssToReactKey(prop)] = value;
  }
  return out;
}

/**
 * The style keys React writes a number to WITHOUT a unit — react-dom 19.2.3's `unitlessNumbers`
 * (node_modules/react-dom/cjs/react-dom-client.development.js), verbatim, including its
 * `WebKitBoxFlexGroup` spelling. test/S6/style-codec.test.ts proves the result against React itself.
 */
const REACT_UNITLESS = new Set(
  (
    "animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow " +
    "flexPositive flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart gridColumn gridColumnEnd gridColumnSpan gridColumnStart " +
    "fontWeight lineClamp lineHeight opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity stopOpacity strokeDasharray strokeDashoffset " +
    "strokeMiterlimit strokeOpacity strokeWidth MozAnimationIterationCount MozBoxFlex MozBoxFlexGroup MozLineClamp msAnimationIterationCount msFlex msZoom msFlexGrow " +
    "msFlexNegative msFlexOrder msFlexPositive msFlexShrink msGridColumn msGridColumnSpan msGridRow msGridRowSpan WebkitAnimationIterationCount WebkitBoxFlex " +
    "WebKitBoxFlexGroup WebkitBoxOrdinalGroup WebkitColumnCount WebkitColumns WebkitFlex WebkitFlexGrow WebkitFlexPositive WebkitFlexShrink WebkitLineClamp"
  ).split(" "),
);

/**
 * One style value as the CSS text React renders for it (react-dom `setValueForStyle`): a number
 * gets "px" unless it is 0, the key is in React's unitless list, or the key is a custom property
 * (`--x`, passed through as is). The mirror renders the TSX's style object through React, so this is
 * what the designer saw; writing `8` where React showed `8px` would put invalid CSS in the model.
 * Anything that is not a string or a number has no CSS text (React drops null / booleans) — refused.
 */
function styleValue(key: string, v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" && Number.isFinite(v)) return v === 0 || key.startsWith("--") || REACT_UNITLESS.has(key) ? String(v) : `${v}px`;
  throw new Error(`style value of "${key}" must be a string or a number (as React renders it), got ${JSON.stringify(v)}`);
}

/** The canonical *Style* string for a style object: `prop: value;` joined by spaces, numbers as React renders them. */
export function serializeStyle(style: Record<string, unknown>): string {
  return Object.entries(style)
    .map(([k, v]) => `${reactKeyToCss(k)}: ${styleValue(k, v)};`)
    .join(" ");
}

const style: Codec = {
  toTsx(model) {
    if (typeof model !== "string") throw new Refuse("style is not a string");
    return parseStyle(model);
  },
  fromTsx(tsx) {
    return serializeStyle(asObj(tsx, "style"));
  },
};

// ------------------------------------------------------------------------ design properties

const design: Codec = {
  toTsx(model) {
    return designPropertiesFromModel(asObj(model, "designProperties")) as JsonValue;
  },
  fromTsx(tsx) {
    return designPropertiesToModel(asObj(tsx, "designProperties") as DesignProperties) as JsonValue;
  },
};

// ----------------------------------------------------------------------------------- icon

const icon: Codec = {
  toTsx(model) {
    const o = asObj(model, "icon");
    // Pages$GlyphIcon: the code, and the class the client compiles it to (measured on 11.12.0; on
    // 11.15.0 3 of 3 in Ameristar's FeedbackModule.ShareFeedback compile to the same classes, SPB-135).
    if (o.$Type === "Pages$GlyphIcon" && typeof o.code === "number" && Object.keys(o).length === 2) {
      const iconClass = GLYPHICONS[o.code];
      if (!iconClass) throw new Refuse(`icon: glyph code ${o.code} has no glyphicon class in the compiled theme (translator/glyphicons.ts)`);
      return { glyph: o.code, iconClass };
    }
    if (o.$Type !== "Pages$IconCollectionIcon" || typeof o.image !== "string" || Object.keys(o).length !== 2) {
      throw new Refuse(`icon ${JSON.stringify(model)} is not an icon-collection or glyph icon (the mirror's Icon needs the compiled image URL for other kinds)`);
    }
    const collection = o.image.slice(0, o.image.lastIndexOf("."));
    if (!ICON_COLLECTIONS[collection]) throw new Refuse(`icon ${o.image}: collection "${collection}" is not one the mirror's Icon knows`);
    return o.image;
  },
  fromTsx(tsx) {
    if (isPlainObject(tsx) && typeof tsx.glyph === "number") return { $Type: "Pages$GlyphIcon", code: tsx.glyph } as JsonValue;
    if (typeof tsx !== "string") throw new Error(`an icon prop must be a string (an icon-collection image) or { glyph, iconClass }, got ${JSON.stringify(tsx)}`);
    return { $Type: "Pages$IconCollectionIcon", image: tsx };
  },
};

// ------------------------------------------------------------------------------ formatting

const formatting: Codec = {
  toTsx: (model) => formattingToTsx(model),
  fromTsx: (tsx) => formattingFromTsx(tsx),
};

// ---------------------------------------------------------------------- attribute visibility

/**
 * An attribute-based visibility condition as the expression the page compiler turns it into
 * (verified in deployment/web/pages/*.js on 11.12.2 — two containers and a button):
 *   Boolean, visible for true only   → `$currentObject/X`
 *   Boolean, visible for false only  → `not($currentObject/X)`
 *   Enumeration                      → `$currentObject/X = Module.Enum.A or … or $currentObject/X = empty`,
 *                                      the visible values in the conditions' order ("(empty)" → empty)
 *   every value visible / none       → `true` / `false`
 * A condition on an ENCLOSING data view's object (`sourceVariable`, a `Pages$PageVariable` naming
 * that `widget`) reads that widget's variable instead: `$dataView1/X` (measured on 11.12.0 only). A
 * `sourceVariable` in any other shape is refused (the widget becomes Unmodelled and round-trips).
 * The same rule serves attribute-based editability (`attrEditability`).
 */
export function attributeVisibilityExpression(cvs: Obj, env: CodecEnv): string {
  const attr = cvs.attribute;
  if (typeof attr !== "string") throw new Error("attribute visibility without an attribute");
  const info = env.attribute(attr);
  // REFUSE, not throw: the widget becomes <Unmodelled> and still round-trips. The mirror's domain
  // fixtures cover only the modules the project mirrors, so a document in another module — a
  // snippet outside them, since M5 P3 made snippets readable — can name an attribute it does not know.
  if (!info) throw new Refuse(`visibility on attribute ${attr}: the attribute is not in the domain model (fixtures/domain)`);
  const conditions = Array.isArray(cvs.conditions) ? (cvs.conditions as Obj[]) : [];
  const visible = conditions.filter((c) => c.editableVisible === true).map((c) => String(c.attributeValue));
  const short = attr.slice(attr.lastIndexOf(".") + 1);
  const sv = cvs.sourceVariable;
  let source = "currentObject";
  if (sv !== undefined && sv !== null) {
    const svo = isPlainObject(sv) ? (sv as Obj) : {};
    if (svo.$Type !== "Pages$PageVariable" || typeof svo.widget !== "string" || svo.widget === "") {
      throw new Refuse(`condition on attribute ${attr}: its source ${JSON.stringify(sv)} is not an enclosing data view the mirror reproduces`);
    }
    source = svo.widget;
  }
  const path = `$${source}/${short}`;
  if (visible.length === conditions.length && conditions.length > 0) return "true";
  if (visible.length === 0) return "false";
  if (info.kind === "Boolean") {
    if (visible.length === 1 && visible[0] === "true") return path;
    if (visible.length === 1 && visible[0] === "false") return `not(${path})`;
    throw new Error(`visibility on Boolean ${attr}: unexpected conditions ${JSON.stringify(visible)}`);
  }
  if (info.kind === "Enumeration" && info.enumeration) {
    return visible.map((v) => `${path} = ${v === "(empty)" ? "empty" : `${info.enumeration}.${v}`}`).join(" or ");
  }
  throw new Error(`visibility on ${info.kind} attribute ${attr} is not reproduced`);
}

const attrVisibility: Codec = {
  toTsx(model, _hole, env) {
    return attributeVisibilityExpression(asObj(model, "conditionalVisibilitySettings"), env);
  },
  fromTsx(tsx, hole) {
    if (typeof tsx !== "string") throw new Error("visible must be an expression string");
    const original = isPlainObject(hole.pin?.model) ? (hole.pin!.model as Obj) : {};
    return {
      $Type: "Pages$ConditionalVisibilitySettings",
      conditions: [],
      expression: tsx,
      moduleRoles: clone(original.moduleRoles ?? []),
      ignoreSecurity: original.ignoreSecurity ?? false,
    };
  },
};

// ---------------------------------------------------------------------- attribute reference

/**
 * `DomainModels$AttributeRef` ↔ a pluggable widget's attribute property (S8's composites).
 *
 *   direct    { $Type, attribute }              ↔ "Shop.Product.Name"
 *   indirect  { $Type, entityRef, attribute }   ↔ { attribute: "Shop.Product.Name", entityRef: … }
 *
 * An INDIRECT reference reads the attribute over association steps
 * (`OrderLine_Product/Product.Name`) — M5 §3i's first coverage gap, and the only reason all four
 * of the app's remaining Data Grid 2s were unmodelled. The steps are carried verbatim (they name
 * both the association and its destination entity, and the destination is not derivable from the
 * association name), in the model's own key order: the model writes `entityRef` before `attribute`
 * — every fixture, and `src/model/property-order.json`. The direct form stays a bare string, so
 * nothing already seeded moves.
 */
const attrRef: Codec = {
  toTsx(model) {
    const o = asObj(model, "attribute reference");
    if (o.$Type !== "DomainModels$AttributeRef" || typeof o.attribute !== "string") {
      throw new Refuse(`attribute reference ${JSON.stringify(model)} is not a DomainModels$AttributeRef`);
    }
    const keys = Object.keys(o);
    if (keys.length === 2) return o.attribute;
    if (keys.length === 3 && o.entityRef !== undefined) return { attribute: o.attribute, entityRef: clone(o.entityRef) };
    throw new Refuse(`attribute reference ${JSON.stringify(model)} has keys beyond $Type, entityRef and attribute`);
  },
  fromTsx(tsx): Obj {
    if (typeof tsx === "string") return { $Type: "DomainModels$AttributeRef", attribute: tsx };
    const o = asObj(tsx, "attribute prop");
    const entityRef = o.entityRef;
    if (typeof o.attribute !== "string" || entityRef === undefined || Object.keys(o).length !== 2) {
      throw new Error(`an attribute prop must be a qualified attribute name, or { attribute, entityRef }, got ${JSON.stringify(tsx)}`);
    }
    return { $Type: "DomainModels$AttributeRef", entityRef: clone(entityRef), attribute: o.attribute };
  },
};

/**
 * Attribute-based EDITABILITY (`Pages$ConditionalEditabilitySettings` with an `attribute` and
 * `conditions`): the same rule as visibility — the values marked editable become the expression
 * (e.g. a currency field editable only while it is empty). Measured on 11.12.0 only.
 *
 * An UNCHANGED condition goes back as the model had it through the hole's pin (seed pins it, since
 * the canonical form below is not the model's attribute form); an EDITED one is written as an
 * expression condition, the shape of the `editability` macro (./template.ts).
 */
const attrEditability: Codec = {
  toTsx(model, _hole, env) {
    return attributeVisibilityExpression(asObj(model, "conditionalEditabilitySettings"), env);
  },
  fromTsx(tsx) {
    if (typeof tsx !== "string") throw new Error("editabilityCondition must be an expression string");
    return { $Type: "Pages$ConditionalEditabilitySettings", conditions: [], expression: tsx };
  },
};

export const CODECS: Readonly<Record<string, Codec>> = { text, caption, style, design, icon, formatting, attrVisibility, attrEditability, attrRef };

export function codec(name: string): Codec {
  const c = CODECS[name];
  if (!c) throw new Error(`unknown codec "${name}"`);
  return c;
}
