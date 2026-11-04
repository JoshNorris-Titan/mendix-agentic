/**
 * seed — model JSON (pg_read_page output) → a TSX page built from library components + its raw
 * sidecar (./template.ts has the sidecar format). The TSX carries every value a component has a
 * prop for, as a literal, named after the model property; the sidecar carries the rest; nothing is
 * dropped. `emit` (./emit.ts) is the inverse, and `seed` checks every hole against it as it goes.
 *
 * What it walks:
 * - the page object: `title` (PopupLayout's `title`; otherwise sidecar), `layout` (the layout
 *   component; an unknown layout seeds to <Unmodelled type="Layout">), `parameters`, `variables`;
 * - each `Pages$Content` slot → the layout component's placeholder prop (`Main={…}`);
 * - every widget, depth-first — including the widgets nested in a pluggable widget's `object`
 *   (Gallery / Datagrid / Tooltip bodies) and in a layout grid's rows and columns;
 * - captions (`ct:` client templates, `{n}` parameters, every translation), dynamic classes and
 *   visibility as expression strings, design properties (./codecs.ts);
 * - `Pages$SnippetCallWidget` seeds to <SnippetCall snippetCall={…}>; the snippet itself is fixtures/snippets/.
 * A widget type the library has no component for — or a value its component cannot carry — seeds
 * to <Unmodelled> with its whole JSON in the sidecar and its nested widgets as children.
 */
import { resolveDesignProperties, type DesignDefinitions, type DesignProperties } from "../src/components/designProperties.ts";
import { appDomain } from "../src/data/domain.ts";
import { codec, Refuse, type CodecEnv } from "./codecs.ts";
import { clone, deepEqual, isPlainObject, JsxElement, JsxExpression, JsxFragment, JsxText, type JsonValue, type JsxChild, type PropValue } from "./ir.ts";
import { printModule } from "./print.ts";
import { holeValue, DROP } from "./holes.ts";
import { isEmptyDefault, isWidget, LAYOUTS, specFor, type Rule, type WidgetSpec } from "./specs.ts";
import { hasHoleKey, macroFor, SIDECAR_FORMAT, type Hole, type Sidecar, type Template } from "./template.ts";

export interface SeedOptions {
  /** The page's qualified name ("Shop.Order_Overview"). Pages only; not part of the model JSON. */
  page?: string;
  /** The import path from the written .tsx to `ui/src` (default "../../src", right for out/seed/). */
  importBase?: string;
  /** Where the JSON came from, for the file header. */
  source?: string;
  /** Attribute lookup for attribute-based visibility (default: fixtures/domain). */
  env?: CodecEnv;
  /** Design-property definitions, to check every design property resolves (default: the checkout's). */
  designDefinitions?: DesignDefinitions;
}

export interface SeedReport {
  widgets: number;
  byComponent: Record<string, number>;
  /** Unmodelled widgets by model type. */
  unmodelled: Record<string, number>;
  /** Widgets that have a component but seeded to Unmodelled, and why. */
  refused: Array<{ widget: string; type: string; reason: string }>;
  /** Holes whose model value the codec does not rebuild canonically (pinned in the sidecar). */
  pins: Array<{ widget: string; prop: string }>;
  /** Design properties that do not resolve against design-properties.json (the widget will throw when rendered). */
  designErrors: Array<{ widget: string; message: string }>;
}

export interface SeedTree {
  kind: "page" | "subtree";
  /** The TSX's root element (<MirrorRuntime> for a page) — what the interpreter walks. */
  root: JsxElement;
  sidecar: Sidecar;
  /** The sidecar's `$sidecar` block (format, kind, page / root name). */
  meta: Sidecar["$sidecar"];
  /** The module's exported names, for the printer. */
  names: { constant: string; component: string };
  report: SeedReport;
}

export interface SeedResult {
  kind: "page" | "subtree";
  tsx: string;
  sidecar: Sidecar;
  /** The TSX's root element (<MirrorRuntime> for a page). */
  root: JsxElement;
  report: SeedReport;
}

let defaultEnv: CodecEnv | undefined;
function domainEnv(): CodecEnv {
  if (!defaultEnv) {
    const domain = appDomain();
    defaultEnv = {
      attribute(q) {
        const found = domain.attributeByQualifiedName(q);
        return found ? { kind: found.info.kind, ...(found.info.enumeration ? { enumeration: found.info.enumeration } : {}) } : undefined;
      },
    };
  }
  return defaultEnv;
}

/** Collects one element's props while its widget is seeded. */
class ElementBuilder {
  readonly props = new Map<string, PropValue>();
  readonly children: JsxChild[] = [];
  readonly component: string;

  constructor(component: string) {
    this.component = component;
  }

  set(path: string, value: PropValue): void {
    if (path === "children") {
      if (typeof value === "string") this.children.push(new JsxText(value));
      else if (Array.isArray(value) && value.every((v) => v instanceof JsxElement || v instanceof JsxFragment)) this.children.push(...(value as JsxChild[]));
      else this.children.push(new JsxExpression(value));
      return;
    }
    const [head, ...rest] = path.split(".");
    if (rest.length === 0) {
      if (this.props.has(head!)) throw new Error(`${this.component}: prop "${head}" set twice`);
      this.props.set(head!, value);
      return;
    }
    // A numeric segment indexes an array (an `objects` rule's items: "columns.0.header").
    const isIndex = (k: string | undefined) => k !== undefined && /^(0|[1-9][0-9]*)$/.test(k);
    let target = this.props.get(head!) as Record<string, PropValue> | undefined;
    if (target === undefined) {
      target = (isIndex(rest[0]) ? [] : {}) as unknown as Record<string, PropValue>;
      this.props.set(head!, target as PropValue);
    }
    for (let i = 0; i < rest.length - 1; i++) {
      const k = rest[i]!;
      target[k] ??= (isIndex(rest[i + 1]) ? [] : {}) as PropValue;
      target = target[k] as Record<string, PropValue>;
    }
    target[rest[rest.length - 1]!] = value;
  }
}

/** Print order of props: identity and appearance first, then model order, then raw, then slots. */
const FIRST = ["type", "name", "class", "style", "dynamicClass", "designProperties", "visible", "editabilityCondition"];

function orderedProps(b: ElementBuilder): Array<[string, PropValue]> {
  const entries = [...b.props.entries()];
  const rank = ([k, v]: [string, PropValue]) => {
    const i = FIRST.indexOf(k);
    if (i >= 0) return i;
    if (k === "raw") return 100;
    if (v instanceof JsxElement || v instanceof JsxFragment) return 200;
    return 50;
  };
  return entries.map((e, i) => ({ e, i })).sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i).map((x) => x.e);
}

class Seeder {
  readonly sidecar = new Map<string, Template>();
  readonly report: SeedReport = { widgets: 0, byComponent: {}, unmodelled: {}, refused: [], pins: [], designErrors: [] };
  readonly env: CodecEnv;
  readonly defs: DesignDefinitions | undefined;

  constructor(env: CodecEnv, defs: DesignDefinitions | undefined) {
    this.env = env;
    this.defs = defs;
  }

  // ---------------------------------------------------------------------------- widgets

  widget(w: Record<string, JsonValue>): JsxElement {
    const name = w.name as string;
    if (this.sidecar.has(name)) throw new Error(`two widgets are named "${name}"; the sidecar is keyed by widget name`);
    this.report.widgets++;
    const spec = specFor(w);
    if (spec) {
      // A refusal anywhere inside rolls back everything seeded for this widget (its children
      // included) before it is seeded again as Unmodelled.
      const before = new Set(this.sidecar.keys());
      const report = JSON.stringify(this.report);
      this.sidecar.set(name, null); // reserve: entries stay in document order
      try {
        const el = this.mapped(w, spec);
        this.report.byComponent[spec.component] = (this.report.byComponent[spec.component] ?? 0) + 1;
        return el;
      } catch (e) {
        if (!(e instanceof Refuse)) throw e;
        for (const k of [...this.sidecar.keys()]) if (!before.has(k)) this.sidecar.delete(k);
        Object.assign(this.report, JSON.parse(report) as SeedReport);
        this.report.refused.push({ widget: name, type: typeLabel(w), reason: e.message });
      }
    }
    return this.unmodelled(w);
  }

  private mapped(w: Record<string, JsonValue>, spec: WidgetSpec): JsxElement {
    const b = new ElementBuilder(spec.component);
    const template = this.object(w, spec.keys, b, "raw", w.name as string);
    this.sidecar.set(w.name as string, template);
    this.checkDesign(w, spec);
    return new JsxElement(spec.component, orderedProps(b), b.children);
  }

  private unmodelled(w: Record<string, JsonValue>): JsxElement {
    const name = w.name as string;
    const type = typeLabel(w);
    this.report.unmodelled[type] = (this.report.unmodelled[type] ?? 0) + 1;
    this.report.byComponent.Unmodelled = (this.report.byComponent.Unmodelled ?? 0) + 1;
    this.sidecar.set(name, null);
    const children: JsxElement[] = [];
    const template = this.withChildHoles(w, children, true);
    (template as Record<string, JsonValue>).name = { $tsx: "name" };
    this.sidecar.set(name, template);
    return new JsxElement("Unmodelled", [["type", type], ["name", name]], children);
  }

  /** Copies a value, replacing every nested widget with a `$child` hole and seeding it as a child. */
  private withChildHoles(v: JsonValue, children: JsxElement[], isRoot = false): JsonValue {
    if (!isRoot && isWidget(v)) {
      children.push(this.widget(v));
      return { $child: v.name as string };
    }
    if (Array.isArray(v)) return v.map((x) => this.withChildHoles(x, children));
    if (isPlainObject(v)) {
      const out: Record<string, JsonValue> = {};
      for (const [k, x] of Object.entries(v)) out[k] = this.withChildHoles(x as JsonValue, children);
      return out;
    }
    return v;
  }

  private checkDesign(w: Record<string, JsonValue>, spec: WidgetSpec): void {
    const dp = (w.appearance as Record<string, JsonValue> | undefined)?.designProperties;
    if (!this.defs || !isPlainObject(dp) || Object.keys(dp).length === 0) return;
    const type = spec.widgetId ?? DESIGN_TYPES[spec.component];
    if (!type) return;
    try {
      resolveDesignProperties(dp as DesignProperties, type, this.defs);
    } catch (e) {
      this.report.designErrors.push({ widget: w.name as string, message: (e as Error).message });
    }
  }

  // ----------------------------------------------------------------------- rules → template

  /** A model object through key rules. `fallback`: what a key with no rule becomes. */
  object(o: Record<string, JsonValue>, rules: Readonly<Record<string, Rule>>, b: ElementBuilder, fallback: "raw" | "literal" | "refuse", widget: string, rawPrefix = "raw", propPrefix = ""): Template {
    const out: Record<string, JsonValue> = {};
    for (const [k, v] of Object.entries(o)) {
      const rule = rules[k];
      if (rule) out[k] = this.rule(rule, k, v, b, widget, propPrefix);
      else if (fallback === "literal") out[k] = clone(v);
      else if (fallback === "refuse") throw new Refuse(`"${k}" has no prop on the component`);
      else out[k] = this.raw(`${rawPrefix}.${k}`, v, b, widget);
    }
    return out;
  }

  private raw(path: string, v: JsonValue, b: ElementBuilder, widget: string): Template {
    if (isEmptyDefault(v)) return clone(v);
    if (containsWidget(v)) throw new Refuse(`${path} holds widgets, which raw cannot render`);
    b.set(path, clone(v));
    return this.hole(path, undefined, v, b, widget, {});
  }

  /** One key through its rule. `prefix`: the prop path of the enclosing `objects` item ("columns.0."), "" at the top. */
  private rule(rule: Rule, key: string, v: JsonValue, b: ElementBuilder, widget: string, prefix = ""): Template {
    switch (rule.t) {
      case "literal":
        return clone(v);
      case "prop":
        return this.hole(prefix + rule.prop, rule.as, v, b, widget, { ...(rule.empty !== undefined ? { empty: rule.empty } : {}), ...(rule.omitEmpty ? { omitEmpty: true } : {}) });
      case "appearance": {
        if (!isPlainObject(v)) throw new Refuse("appearance is not an object");
        // `prefix` is "" for a widget's own appearance, and "rows.0." for a layout-grid row's.
        const t = this.object(v as Record<string, JsonValue>, APPEARANCE, b, "literal", widget, "raw", prefix);
        return macro(t);
      }
      case "visibility": {
        const cvs = v as Record<string, JsonValue>;
        if (!isPlainObject(v)) return clone(v);
        if (typeof cvs.attribute === "string") return this.hole(`${prefix}visible`, "attrVisibility", v, b, widget, {});
        if (typeof cvs.expression === "string" && cvs.expression !== "") {
          return macro(this.object(cvs, { expression: { t: "prop", prop: "visible" } }, b, "literal", widget, "raw", prefix));
        }
        return clone(v);
      }
      case "editability": {
        const ces = v as Record<string, JsonValue>;
        // attribute-based ("editable when this value is …"): a readable condition, as for visibility
        if (isPlainObject(v) && typeof ces.attribute === "string") return this.hole(`${prefix}editabilityCondition`, "attrEditability", v, b, widget, {});
        if (isPlainObject(v) && typeof ces.expression === "string" && ces.expression !== "") {
          return macro(this.object(ces, { expression: { t: "prop", prop: "editabilityCondition" } }, b, "literal", widget, "raw", prefix));
        }
        return clone(v);
      }
      case "attributeRef": {
        if (!isPlainObject(v)) throw new Refuse("attributeRef is not an object");
        const t = this.object(v as Record<string, JsonValue>, { $Type: { t: "literal" }, attribute: { t: "prop", prop: "attribute" } }, b, "raw", widget, `raw.${key}`);
        return macro(t);
      }
      case "widgets": {
        if (!Array.isArray(v)) throw new Refuse(`${key} is not a widget list`);
        if (!v.every(isWidget)) throw new Refuse(`${key} holds something that is not a widget`);
        const els = v.map((x) => this.widget(x as Record<string, JsonValue>));
        const path = prefix + rule.prop;
        if (path === "children") b.set("children", els);
        else if (els.length === 1) b.set(path, els[0]!);
        else if (els.length > 1) b.set(path, new JsxFragment(els));
        return { $tsx: path, as: "widgets" };
      }
      case "object": {
        if (!isPlainObject(v)) throw new Refuse(`${key} is not an object`);
        return this.object(v as Record<string, JsonValue>, rule.keys, b, rule.strict ? "refuse" : "literal", widget, "raw", prefix);
      }
      case "objects": {
        if (!Array.isArray(v)) throw new Refuse(`${key} is not a list`);
        const itemType = rule.itemType ?? "CustomWidgets$WidgetObject";
        return v.map((item, i) => {
          if (!isPlainObject(item) || (item as Record<string, JsonValue>).$Type !== itemType) {
            throw new Refuse(`${key}[${i}] is not a ${itemType}`);
          }
          const path = `${prefix}${rule.prop}.${i}`;
          b.set(path, {}); // the item exists in the TSX even when every key of it stays in the sidecar
          return this.object(item as Record<string, JsonValue>, rule.keys, b, rule.strict ? "refuse" : "literal", widget, "raw", `${path}.`);
        });
      }
    }
  }

  /** A hole for one prop (see ./template.ts), verified against emit; pinned when not exact. */
  private hole(path: string, as: string | undefined, v: JsonValue, b: ElementBuilder, widget: string, opts: { empty?: JsonValue; omitEmpty?: boolean }): Template {
    const hole: Hole = { $tsx: path };
    if (as) hole.as = as;
    if (opts.empty !== undefined) hole.empty = clone(opts.empty);
    if (opts.omitEmpty) hole.omitEmpty = true;
    const isRaw = path.startsWith("raw.");
    let tsx: PropValue | undefined;
    if (opts.empty !== undefined && deepEqual(v, opts.empty)) {
      tsx = undefined;
    } else {
      tsx = as ? codec(as).toTsx(v, hole, this.env) : clone(v);
      if (opts.omitEmpty && tsx === "") tsx = undefined;
      else if (!isRaw) b.set(path, tsx as PropValue);
    }
    const back = holeValue(hole, tsx as JsonValue | undefined);
    if (back === DROP || !deepEqual(back, v)) {
      hole.pin = { model: clone(v), ...(tsx !== undefined ? { tsx: clone(tsx as JsonValue) } : {}) };
      this.report.pins.push({ widget, prop: path });
    }
    return hole as unknown as Template;
  }

  // -------------------------------------------------------------------------------- page

  page(json: Record<string, JsonValue>): { layoutEl: JsxElement; template: Template } {
    const layoutName = json.layout;
    const layout = typeof layoutName === "string" ? LAYOUTS[layoutName] : undefined;
    const slots = Array.isArray(json.widgets) ? json.widgets.map((c) => (isContent(c) ? (c.slot as string) : undefined)) : [];
    const known = layout !== undefined && slots.every((s) => s !== undefined && layout.slots.includes(s)) && new Set(slots).size === slots.length;
    const out: Record<string, JsonValue> = {};
    if (known) {
      const b = new ElementBuilder(layout.component);
      for (const [k, v] of Object.entries(json)) {
        if (k === "title" && layout.title && typeof v === "string") {
          b.set("title", v);
          out[k] = { $tsx: "title" };
        } else if (k === "widgets") {
          out[k] = (v as JsonValue[]).map((c) => this.object(c as Record<string, JsonValue>, { widgets: { t: "widgets", prop: (c as Record<string, JsonValue>).slot as string } }, b, "literal", "$page"));
        } else out[k] = clone(v);
      }
      return { layoutEl: new JsxElement(layout.component, orderedProps(b), b.children), template: out };
    }
    // An unknown layout (or slots it does not have): <Unmodelled type="Layout" name="{layout}">,
    // every slot's widgets as its children, referenced by name from the page template.
    const children: JsxElement[] = [];
    for (const [k, v] of Object.entries(json)) {
      if (k === "layout") out[k] = { $tsx: "name" };
      else if (k === "widgets") out[k] = this.withChildHoles(v, children);
      else out[k] = clone(v);
    }
    this.report.unmodelled.Layout = (this.report.unmodelled.Layout ?? 0) + 1;
    return { layoutEl: new JsxElement("Unmodelled", [["type", "Layout"], ["name", String(layoutName)]], children), template: out };
  }
}

const APPEARANCE: Readonly<Record<string, Rule>> = {
  class: { t: "prop", prop: "class", empty: "" },
  style: { t: "prop", prop: "style", as: "style", empty: "" },
  dynamicClasses: { t: "prop", prop: "dynamicClass", empty: "" },
  designProperties: { t: "prop", prop: "designProperties", as: "design", empty: {} },
};

/** Component → design-property widget type (as the components pass it to useUniversal). */
const DESIGN_TYPES: Readonly<Record<string, string>> = {
  Container: "DivContainer",
  Text: "DynamicText",
  Label: "Label",
  DataView: "DataView",
  ListView: "ListView",
  TabContainer: "TabContainer",
  ActionButton: "Button",
  TextBox: "TextBox",
  TextArea: "TextArea",
  CheckBox: "CheckBox",
  RadioButtonGroup: "RadioButtonGroup",
  DatePicker: "DatePicker",
  LayoutGrid: "LayoutGrid",
};

function macro(t: Template): Template {
  const m = macroFor(t);
  return m ? { $macro: m } : t;
}

function isContent(v: unknown): v is Record<string, JsonValue> {
  return isPlainObject(v) && v.$Type === "Pages$Content" && typeof v.slot === "string" && Array.isArray(v.widgets);
}

function containsWidget(v: unknown): boolean {
  if (isWidget(v)) return true;
  if (Array.isArray(v)) return v.some(containsWidget);
  if (isPlainObject(v)) return Object.values(v).some(containsWidget);
  return false;
}

/** The `type` an Unmodelled widget gets: its `$Type`, or a pluggable widget's id. */
export function typeLabel(w: Record<string, unknown>): string {
  return w.$Type === "CustomWidgets$CustomWidget" && typeof w.widgetId === "string" ? w.widgetId : String(w.$Type);
}

/** The TSX names for a page: "Shop.Order_NewEdit" → ORDER_NEWEDIT, OrderNewEditPage. */
export function pageNames(qualified: string): { constant: string; component: string } {
  const short = qualified.slice(qualified.indexOf(".") + 1);
  const words = short.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const component = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("") + "Page";
  const constant = words.map((w) => w.toUpperCase()).join("_");
  return { constant: /^[A-Z_]/.test(constant) ? constant : `P_${constant}`, component: /^[A-Z]/.test(component) ? component : `P${component}` };
}

/** Is this JSON a whole page (pg_read_page of a page) or one widget (a subtree)? */
export function jsonKind(json: unknown): "page" | "subtree" | undefined {
  if (!isPlainObject(json)) return undefined;
  if (typeof json.layout === "string" && Array.isArray(json.widgets)) return "page";
  if (isWidget(json)) return "subtree";
  return undefined;
}

/**
 * The seed WITHOUT its TSX text: the JSX IR, the sidecar and the report.
 *
 * `seed` is this plus `printModule`, and the page INTERPRETER (src/pages/render.tsx) is this plus a
 * walk of `root` into React elements. Splitting the two is what lets a page be rendered from
 * `fixtures/model/<Page>.json` at runtime instead of from a checked-in `.tsx`: the interpreter and
 * the generator then agree BY CONSTRUCTION, because they are the same walk over the same
 * `./specs.ts` table, and the only thing the generator adds is the printing.
 *
 * Browser-safe: nothing in the module graph below this reads the file system.
 */
export function seedTree(json: unknown, options: SeedOptions = {}): SeedTree {
  const kind = jsonKind(json);
  if (!kind) throw new Error("not a page (title/layout/widgets) nor a widget (a $Type, name and appearance) — nothing to seed");
  if (hasHoleKey(json)) throw new Error("the JSON has a key the translator reserves ($tsx / $child / $macro / __proto__); it cannot be seeded losslessly");
  const seeder = new Seeder(options.env ?? domainEnv(), options.designDefinitions);
  let root: JsxElement;
  let meta: Sidecar["$sidecar"];
  let page: Template | undefined;
  let names: { constant: string; component: string };
  if (kind === "page") {
    const qualified = options.page ?? "Unknown.Page";
    const { layoutEl, template } = seeder.page(json as Record<string, JsonValue>);
    page = template;
    names = pageNames(qualified);
    root = new JsxElement("MirrorRuntime", [["page", qualified]], [layoutEl]);
    meta = { format: SIDECAR_FORMAT, kind, page: qualified };
  } else {
    root = seeder.widget(json as Record<string, JsonValue>);
    const name = (json as Record<string, JsonValue>).name as string;
    names = { constant: "", component: `${name.charAt(0).toUpperCase()}${name.slice(1)}Subtree` };
    meta = { format: SIDECAR_FORMAT, kind, root: name };
  }
  const sidecar: Sidecar = { $sidecar: meta } as Sidecar;
  if (page !== undefined) sidecar.$page = page;
  for (const [k, v] of seeder.sidecar) {
    if (v === null) throw new Error(`internal: sidecar entry "${k}" was reserved but never written`);
    sidecar[k] = v;
  }
  return { kind, root, sidecar, meta, names, report: seeder.report };
}

/** Seeds one model JSON (a page or a widget subtree) into TSX + its sidecar. */
export function seed(json: unknown, options: SeedOptions = {}): SeedResult {
  const { kind, root, sidecar, meta, names, report } = seedTree(json, options);
  const tsx = printModule({
    root,
    kind,
    componentName: names.component,
    constant: kind === "page" ? { name: names.constant, value: meta.page! } : undefined,
    importBase: options.importBase ?? "../../src",
    header: headerFor(kind, meta, options.source),
  });
  return { kind, tsx, sidecar, root, report };
}

function headerFor(kind: "page" | "subtree", meta: Sidecar["$sidecar"], source: string | undefined): string[] {
  const what = kind === "page" ? meta.page! : `widget subtree ${meta.root}`;
  return [
    `${what} — SEEDED by the S6 translator (\`npm run seed\`)${source ? ` from ${source}` : ""}.`,
    "",
    "One JSX element per model widget, props named after the model's properties, literal values only.",
    "Everything the TSX does not express is in the sidecar next to this file (`.raw.json`, keyed by",
    "widget name); `emit` (translator/emit.ts) turns the two back into pg_read_page JSON.",
    "<Unmodelled> marks a widget the library does not reproduce yet: its JSON is in the sidecar.",
  ];
}
