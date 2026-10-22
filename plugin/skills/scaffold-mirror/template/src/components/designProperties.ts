/**
 * Design properties — Studio Pro's *Design* tab (the model's `appearance.designProperties`), and
 * the classes and inline style they compile to. Added by S6 (plan §6 S6, the design-property
 * exception to the library being read-only).
 *
 * THE MODEL ENCODING (pg_read_page, every fixture): an ordered object whose keys carry the kind —
 *   "option:<Property>":   "<Option>"                       Dropdown, ToggleButtonGroup, ColorPicker
 *   "toggle:<Property>":   true                             Toggle
 *   "compound:<Property>": { "option:<sub>": "<Option>" }   Spacing: sub = margin|padding-top|right|bottom|left
 *   "compound:<Property>": { "toggle:<Option>": true }       a MULTI-SELECT ToggleButtonGroup: one
 *                                                            entry per selected option
 *
 * THE MIRROR'S PROP (`designProperties`, universal): the same object with the kind prefixes dropped —
 *   { Weight: "Semibold", "Full width": true, Spacing: { "margin-bottom": "M" } }
 * The prefix is recoverable from the value's type (string → option, boolean → toggle, object →
 * compound, its sub-keys option), so the translator needs no definitions to turn it back
 * (`designPropertiesToModel`). A key that already carries a prefix is kept as it is: that is how
 * the translator writes a value whose prefix does not match its type.
 *
 * THE COMPILED RULE — verified against deployment/web/pages/*.js (test/S6/design-properties.test.ts):
 *   static class = "mx-name-{name} {Class} {design classes}", then the dynamic classes at runtime.
 *   Design classes follow the MODEL KEY ORDER (not the order of design-properties.json): e.g.
 *   Main.ConsultantDashboard.txtWeekRange {Alignment: Center, Size: Large, Weight: Bold} →
 *   "mx-name-txtWeekRange text-center d-block text-large text-bold". Per value:
 *   - Toggle true → the property's `class`; false → nothing.
 *   - An option → the option's `class` (may be several classes, e.g. "text-center d-block"); an
 *     option with a `variable` on a property with a `property` → inline style
 *     `{ [property]: "var(<variable>)" }` and no class (image1 "Icon color: Brand Primary" →
 *     `style={{ color: "var(--brand-primary)" }}`). The property is spelled as React's style
 *     object wants it — `border-color` → `borderColor` (LayoutGridColumn's *Border color*, which
 *     M5 P3 was the first to render); React ignores a hyphenated key with a console warning.
 *   - Spacing → per sub-key, in the sub-key order, the class of the named step on that side
 *     (`margin-left: S` → `spacing-outer-left`).
 *   Definitions come from EVERY module's themesource/<module>/web/design-properties.json, merged
 *   per widget type; the "Widget" list applies to every widget type (not to layout-grid rows and
 *   columns, nor to pages). A name or option is also matched by its `oldNames`.
 *
 * MULTI-SELECT — VERIFIED 2026-09-15 (M5 P3), which is what the disk reader's 59 pages added: a
 * multi-select ToggleButtonGroup (LayoutGridColumn's *Borders*) is stored as a COMPOUND of
 * toggles, `{"toggle:Right": true, "toggle:Left": true, "toggle:Bottom": true}`, and compiles to
 * each selected option's class in the sub-key order —
 * `div-border-toggle-right div-border-toggle-left div-border-toggle-bottom`
 * (Main.MonthlyExportPDF, model ⇄ deployment/web/pages/Main.MonthlyExportPDF.js; the four values
 * the app uses are All, Right, Right+Bottom and Right+Left+Bottom, all four in the compiled page).
 *
 * NOT VERIFIED — throws instead of guessing: a compound kind that is neither Spacing nor a
 * multi-select ToggleButtonGroup; an unknown property or option (the compiler would reject or
 * ignore it — which, is not known). How design-property style merges with the *Style* property when both set
 * the same CSS property is not verified either: the design property is applied after (wins).
 */

/** One value of the `designProperties` prop (friendly or prefixed key). */
export type DesignPropertyValue = string | boolean | Readonly<Record<string, string | boolean>>;

/** The `designProperties` prop: ordered, as the model stores it (key order drives class order). */
export type DesignProperties = Readonly<Record<string, DesignPropertyValue>>;

export interface DesignOption {
  name: string;
  class?: string;
  variable?: string;
  oldNames?: readonly string[];
}

export interface SpacingStep {
  name: string;
  top?: { class: string };
  right?: { class: string };
  bottom?: { class: string };
  left?: { class: string };
}

/** One property in a design-properties.json list. */
export interface DesignDefinition {
  name: string;
  type: string;
  class?: string;
  property?: string;
  options?: readonly DesignOption[];
  margin?: readonly SpacingStep[];
  padding?: readonly SpacingStep[];
  oldNames?: readonly string[];
  multiSelect?: boolean;
}

/** Widget type → the merged list of its design properties. */
export type DesignDefinitions = Readonly<Record<string, readonly DesignDefinition[]>>;

/** What a widget's design properties compile to. */
export interface ResolvedDesign {
  /** Classes, in model key order, space-joined ("" when none). */
  classes: string;
  /** Inline style entries from variable-setting options, in order. */
  style: Readonly<Record<string, string>>;
}

/** Widget types that do not inherit the "Widget" list. */
const NOT_WIDGETS = new Set(["LayoutGridRow", "LayoutGridColumn", "FormBase", "Page"]);

const PREFIXES = ["option:", "toggle:", "compound:"] as const;

function prefixOf(key: string): (typeof PREFIXES)[number] | undefined {
  return PREFIXES.find((p) => key.startsWith(p));
}

/**
 * Merges design-properties.json files (path → parsed JSON) into one definition table. Files are
 * taken in path order; a property name defined twice for one widget type throws.
 */
export function mergeDesignDefinitions(files: Readonly<Record<string, unknown>>): DesignDefinitions {
  const out: Record<string, DesignDefinition[]> = {};
  for (const path of Object.keys(files).sort()) {
    const file = files[path];
    if (!file || typeof file !== "object" || Array.isArray(file)) throw new Error(`${path}: not a design-properties object`);
    for (const [widgetType, list] of Object.entries(file as Record<string, unknown>)) {
      if (!Array.isArray(list)) throw new Error(`${path}: "${widgetType}" is not a list`);
      const target = (out[widgetType] ??= []);
      for (const def of list as DesignDefinition[]) {
        if (target.some((d) => d.name === def.name)) {
          throw new Error(`${path}: design property "${def.name}" of ${widgetType} is also defined by another module`);
        }
        target.push(def);
      }
    }
  }
  return out;
}

/** The definitions that apply to a widget type: its own, then "Widget" (widgets only). */
export function definitionsFor(defs: DesignDefinitions, widgetType: string): readonly DesignDefinition[] {
  const own = defs[widgetType] ?? [];
  return NOT_WIDGETS.has(widgetType) ? own : [...own, ...(defs.Widget ?? [])];
}

function findDefinition(list: readonly DesignDefinition[], name: string): DesignDefinition | undefined {
  return list.find((d) => d.name === name) ?? list.find((d) => d.oldNames?.includes(name));
}

function findOption<T extends { name: string; oldNames?: readonly string[] }>(options: readonly T[] | undefined, name: string): T | undefined {
  return options?.find((o) => o.name === name) ?? options?.find((o) => o.oldNames?.includes(name));
}

const SIDES = ["top", "right", "bottom", "left"] as const;

/** A CSS property name as React's style object spells it: `border-color` → `borderColor`. */
function reactStyleKey(property: string): string {
  if (property.startsWith("--")) return property; // a custom property keeps its name
  const camel = property.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  return property.startsWith("-ms-") ? `ms${camel.slice(3)}` : camel;
}

/** The classes and style of one widget's design properties (see the header for the rule). */
export function resolveDesignProperties(values: DesignProperties | undefined, widgetType: string, defs: DesignDefinitions): ResolvedDesign {
  const classes: string[] = [];
  const style: Record<string, string> = {};
  if (!values) return { classes: "", style };
  const list = definitionsFor(defs, widgetType);
  for (const [key, value] of Object.entries(designPropertiesToModel(values))) {
    const prefix = prefixOf(key)!;
    const name = key.slice(prefix.length);
    const def = findDefinition(list, name);
    const where = `design property "${name}" of ${widgetType}`;
    if (!def) throw new Error(`${where} is not defined in any design-properties.json`);
    if (prefix === "toggle:") {
      if (typeof value !== "boolean") throw new Error(`${where}: a toggle value must be true or false, got ${JSON.stringify(value)}`);
      if (def.type !== "Toggle") throw new Error(`${where} is a ${def.type}, not a Toggle`);
      if (value && def.class) classes.push(def.class);
      continue;
    }
    if (prefix === "compound:") {
      if (!value || typeof value !== "object") throw new Error(`${where}: a compound value must be an object`);
      if (def.multiSelect) {
        // A multi-select ToggleButtonGroup: one `toggle:<Option>` entry per selected option, each
        // contributing its class, in the model's sub-key order (see the header).
        for (const [subKey, on] of Object.entries(value)) {
          if (!subKey.startsWith("toggle:") || typeof on !== "boolean") throw new Error(`${where}: "${subKey}" is not a "toggle:<Option>": true entry of a multi-select group`);
          const option = findOption(def.options, subKey.slice("toggle:".length));
          if (!option) throw new Error(`${where} has no option "${subKey.slice("toggle:".length)}"`);
          if (on && option.class) classes.push(option.class);
        }
        continue;
      }
      if (def.type !== "Spacing") throw new Error(`${where}: compound kind ${def.type} is not reproduced (only Spacing and a multi-select group)`);
      for (const [subKey, step] of Object.entries(value)) {
        const m = /^option:(margin|padding)-(top|right|bottom|left)$/.exec(subKey);
        if (!m) throw new Error(`${where}: unknown Spacing entry "${subKey}"`);
        const steps = m[1] === "margin" ? def.margin : def.padding;
        const side = m[2] as (typeof SIDES)[number];
        if (typeof step !== "string") throw new Error(`${where}: Spacing entry "${subKey}" is not a step name`);
        const cls = findOption(steps, step)?.[side]?.class;
        if (cls === undefined) throw new Error(`${where}: ${m[1]}-${side} has no step "${step}"`);
        classes.push(cls);
      }
      continue;
    }
    if (typeof value !== "string") throw new Error(`${where}: an option value must be a string, got ${JSON.stringify(value)}`);
    const option = findOption(def.options, value);
    if (!option) {
      const multi = def.multiSelect ? " (multi-select values other than a single option are not verified)" : "";
      throw new Error(`${where} has no option "${value}"${multi}`);
    }
    if (option.class) classes.push(option.class);
    if (option.variable !== undefined) {
      if (!def.property) throw new Error(`${where}: option "${value}" sets a variable but the property names no CSS property`);
      // The definition names a CSS property (`border-color`); React's style object wants the DOM
      // spelling (`borderColor`), and silently ignores a hyphenated key with a console warning.
      style[reactStyleKey(def.property)] = `var(${option.variable})`;
    }
  }
  return { classes: classes.join(" "), style };
}

/** True when a value is a plain (non-array) object. */
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Model → prop: drops the kind prefixes where the value's type makes them recoverable. Keys keep
 * their order. A key whose prefix does not match its value (or that is not prefixed at all) is kept
 * verbatim, so the conversion is always reversible by `designPropertiesToModel`.
 */
export function designPropertiesFromModel(model: Readonly<Record<string, unknown>>): Record<string, DesignPropertyValue> {
  const out: Record<string, DesignPropertyValue> = {};
  const friendly = (key: string, value: unknown): [string, DesignPropertyValue] | undefined => {
    const prefix = prefixOf(key);
    const name = prefix ? key.slice(prefix.length) : "";
    if (!prefix || name === "" || prefixOf(name) || name in out) return undefined;
    if (prefix === "option:" && typeof value === "string") return [name, value];
    if (prefix === "toggle:" && typeof value === "boolean") return [name, value];
    if (prefix === "compound:" && isRecord(value)) {
      const sub: Record<string, string> = {};
      for (const [k, v] of Object.entries(value)) {
        if (!k.startsWith("option:") || typeof v !== "string" || prefixOf(k.slice(7)) || k.length === 7) return undefined;
        sub[k.slice(7)] = v;
      }
      return [name, sub];
    }
    return undefined;
  };
  for (const [key, value] of Object.entries(model)) {
    const f = friendly(key, value);
    if (f) out[f[0]] = f[1];
    else out[key] = value as DesignPropertyValue;
  }
  // A verbatim key must not be mistaken for a friendly one on the way back: re-check the whole map.
  const back = designPropertiesToModel(out);
  if (JSON.stringify(back) !== JSON.stringify(model)) {
    return { ...(model as Record<string, DesignPropertyValue>) };
  }
  return out;
}

/** Prop → model: re-adds the kind prefixes from the value types (see the header). Keeps key order. */
export function designPropertiesToModel(values: DesignProperties): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (prefixOf(key)) {
      out[key] = value;
    } else if (typeof value === "boolean") {
      out[`toggle:${key}`] = value;
    } else if (typeof value === "string") {
      out[`option:${key}`] = value;
    } else if (isRecord(value)) {
      const sub: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) sub[prefixOf(k) ? k : `option:${k}`] = v;
      out[`compound:${key}`] = sub;
    } else {
      throw new Error(`design property "${key}": ${JSON.stringify(value)} is not a string, boolean or object`);
    }
  }
  return out;
}
