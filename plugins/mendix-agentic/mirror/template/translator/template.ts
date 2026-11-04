/**
 * The raw sidecar: `<Page>.raw.json`, written next to the seeded `<Page>.tsx`.
 *
 * FORMAT (`mendix-mirror/raw-sidecar@1`)
 *
 *   {
 *     "$sidecar": { "format": "mendix-mirror/raw-sidecar@1", "kind": "page" | "subtree", "page"?: "Shop.Order_Overview", "root"?: "layoutGrid1" },
 *     "$page":    <template of the page object — title, layout, parameters, variables, widgets>,   (pages only)
 *     "<widget name>": <template of that widget>,                                                  (document order)
 *     …
 *   }
 *
 * A TEMPLATE is the model JSON of one widget (or of the page object) with every value the TSX
 * expresses replaced by a HOLE, so the sidecar holds exactly what the TSX does not: `$Type`s, key
 * order, empty texts, other translations, action and data-source JSON the component does not take,
 * and — for an `Unmodelled` widget — everything. A child widget is never inside its parent's
 * template; it is its own entry, referenced from the parent through a `widgets` hole (the TSX
 * children / slot prop) or a `{ "$child": "<name>" }` hole (an Unmodelled widget's nested widgets).
 *
 *   { "$tsx": "<prop path>" }                      the TSX prop, verbatim (a JSON literal)
 *   { "$tsx": "<prop path>", "as": "<codec>" }     the TSX prop through a codec (./codecs.ts)
 *     + "empty": <model value>    the TSX omits the prop when the model holds this value
 *     + "omitEmpty": true         the TSX omits the prop when the codec's value is empty ("")
 *     + "pin": { "model": <v>, "tsx"?: <t> }   the codec cannot rebuild this exact model value:
 *                                  while the TSX value still equals `tsx` (absent: the prop is
 *                                  absent), emit writes `model` verbatim; after an edit, the codec
 *                                  builds the value canonically
 *     + codec residue (e.g. "translations": the non-en_US translations, by position)
 *   { "$child": "<widget name>" }                  a nested widget of an Unmodelled widget
 *   { "$macro": "<name>" }                         shorthand for a standard template (MACROS below)
 *
 * A prop path is a prop name, or `raw.<key>[.<key>…]` into the `raw` prop; `children` is the JSX
 * children. No model object has a `$tsx`, `$child` or `$macro` key (seed checks), so a hole can
 * never be confused with model data.
 */
import type { JsonValue } from "./ir.ts";

export const SIDECAR_FORMAT = "mendix-mirror/raw-sidecar@1";

export interface SidecarMeta {
  format: typeof SIDECAR_FORMAT;
  kind: "page" | "subtree";
  /** The page's qualified name (not part of the model JSON; used for the TSX's `<MirrorRuntime page>`). */
  page?: string;
  /** Subtrees: the root widget's name. */
  root?: string;
}

export type Template = JsonValue;

export interface Hole {
  $tsx: string;
  as?: string;
  empty?: JsonValue;
  omitEmpty?: boolean;
  pin?: { model: JsonValue; tsx?: JsonValue };
  [residue: string]: JsonValue | undefined;
}

export interface ChildHole {
  $child: string;
}

export interface MacroHole {
  $macro: string;
}

export type Sidecar = { $sidecar: SidecarMeta; $page?: Template } & { [name: string]: Template | SidecarMeta | undefined };

export const HOLE_KEYS = ["$tsx", "$child", "$macro"] as const;

function obj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function isHole(v: unknown): v is Hole {
  return obj(v) && typeof v.$tsx === "string";
}

export function isChildHole(v: unknown): v is ChildHole {
  return obj(v) && typeof v.$child === "string";
}

export function isMacroHole(v: unknown): v is MacroHole {
  return obj(v) && typeof v.$macro === "string";
}

/**
 * Standard templates, written as `{ "$macro": name }` when a model value has exactly this shape —
 * so the sidecar of an ordinary widget stays short. Expanded before emit fills holes.
 */
export const MACROS: Readonly<Record<string, Template>> = {
  /** `appearance` → class, style, dynamicClass, designProperties. */
  appearance: {
    $Type: "Pages$Appearance",
    class: { $tsx: "class", empty: "" },
    style: { $tsx: "style", as: "style", empty: "" },
    dynamicClasses: { $tsx: "dynamicClass", empty: "" },
    designProperties: { $tsx: "designProperties", as: "design", empty: {} },
  },
  /** `conditionalVisibilitySettings` with an expression → visible. */
  visibility: {
    $Type: "Pages$ConditionalVisibilitySettings",
    conditions: [],
    expression: { $tsx: "visible" },
    moduleRoles: [],
    ignoreSecurity: false,
  },
  /** `conditionalEditabilitySettings` with an expression → editabilityCondition. */
  editability: {
    $Type: "Pages$ConditionalEditabilitySettings",
    conditions: [],
    expression: { $tsx: "editabilityCondition" },
  },
  /** `attributeRef` → attribute. */
  attributeRef: {
    $Type: "DomainModels$AttributeRef",
    attribute: { $tsx: "attribute" },
  },
};

/** The macro a template equals, if any (compared with key order). */
export function macroFor(template: Template): string | undefined {
  const s = JSON.stringify(template);
  for (const [name, m] of Object.entries(MACROS)) if (JSON.stringify(m) === s) return name;
  return undefined;
}

/** True when a model value contains a key that would read as a hole (or `__proto__`, which JS objects cannot carry as data). */
export function hasHoleKey(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(hasHoleKey);
  if (obj(v)) return HOLE_KEYS.some((k) => Object.prototype.hasOwnProperty.call(v, k)) || Object.prototype.hasOwnProperty.call(v, "__proto__") || Object.values(v).some(hasHoleKey);
  return false;
}
