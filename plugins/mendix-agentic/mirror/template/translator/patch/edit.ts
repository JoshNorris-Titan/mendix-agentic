/**
 * The EDITED page: a designer's TSX turned back into model JSON against the BASELINE it was seeded
 * from — the common step of `patch` and `reconcile`. Node only (it runs the translator).
 *
 *   sidecar   seed(baseline), computed in memory. out/seed/ is NOT read: it is gitignored output
 *             that can lag the fixture, and a sidecar from another baseline would silently re-type
 *             holes. The same baseline always seeds the same sidecar (test/S6/m1.test.tsx).
 *   TSX       parsed, never run (translator/parse.ts); its root must be `<MirrorRuntime page>` of
 *             THIS page (a TSX of another page is refused, not diffed). Three adjustments before `emit`:
 *   1. MIRROR-ONLY PROPS are dropped: props the mirror needs that are not model data (DIVERGENCES.md
 *      — today a pop-up layout's settings `popupResizable`, `popupWidth`, `popupHeight`, C14, on
 *      PopupLayout and on every app layout flagged `popup: true` in src/layouts/app/layouts.ts). Each is reported.
 *   2. RENAMES (`--rename old=new`): the element named `new` is emitted as `old` (its sidecar entry),
 *      and the output is renamed afterwards, so the diff sees one widget whose `name` changed —
 *      pg_patch_page's proven `replace …/name`. Without the flag a new name is a NEW widget.
 *   3. NEW WIDGETS (a name the sidecar does not have) get a template: the sidecar entry of the
 *      nearest existing widget of the same type — the same parent first, then the page in document
 *      order. That entry is a pg_read_page shape (fixtures/schema/ holds `$constructor` shapes only,
 *      which CLAUDE.md says not to copy). Before use it is made canonical — pins and other-language
 *      residue stripped, so nothing of the sibling's own values leaks in — and it is refused when it
 *      still carries a literal the TSX does not say (e.g. a role list), when the new widget is
 *      Unmodelled (its whole JSON would be the sibling's), or when the emitted widget lacks a model
 *      key the sibling has (the TSX must say it) — design properties and the visibility / editability
 *      settings are checked for PRESENCE only: their contents are the widget's own values (a new
 *      button need not copy its sibling's `option:Size`), not the type's shape.
 *      When the page has NO widget of that type, a DONOR page (`donors`, `--donor`) is searched in
 *      order instead, under the same three guards (see `DonorPage`); without one it is refused.
 *   Widget elements are found everywhere a widget can sit in the TSX: children, slot props, and JSX
 *   inside array / object props (a Data Grid 2 column's `content` and `filter`), so renames and new
 *   widgets work inside a pluggable widget's slot too.
 *   NAMES: a new name, and a --rename target, must be a Mendix widget name (`WIDGET_NAME`); a name in
 *   Studio Pro's auto-generated form (`textBox12`) is accepted with a warning.
 *   emit is given the seed-time TSX (`seedRoot`), so it also refuses a reordered list item of a
 *   pluggable widget (translator/emit.ts).
 */
import { EmitError, emitFromRoot, retargetHoles } from "../emit.ts";
import { clone, isPlainObject, JsxElement, JsxFragment, type JsonValue, type PropValue } from "../ir.ts";
import { parseModule, TsxParseError } from "../parse.ts";
import { seed, type SeedResult } from "../seed.ts";
import { LAYOUTS, specForComponent } from "../specs.ts";
import { APP_LAYOUTS } from "../../src/layouts/app/layouts.ts";
import { isChildHole, isHole, isMacroHole, MACROS, type Sidecar, type Template } from "../template.ts";
import type { DesignDefinitions } from "../../src/components/designProperties.ts";
import { WIDGET_DEFINITIONS } from "../../src/components/composites/definitions.ts";
import type { PropertyDefinition } from "../../src/components/composites/definition-types.ts";
import { getAt, indexWidgets } from "./tree.ts";

const POPUP_SIZE_WHY = "pop-up size/resizable is not in pg_read_page output; the compiler writes it into every opener's openPage config";

/** The pop-up layout components: Atlas's own, and every app layout flagged `popup: true` (src/layouts/app/layouts.ts). */
const POPUP_COMPONENTS: readonly string[] = [
  ...new Set([
    "PopupLayout",
    ...Object.values(APP_LAYOUTS)
      .filter((l) => (l as { popup?: boolean }).popup === true) // read loosely: older app files declare no `popup` field
      .map((l) => l.component),
  ]),
];

/** Props the mirror needs that are not model data — dropped before emit, with the DIVERGENCES.md entry. */
export const MIRROR_ONLY_PROPS: ReadonlyArray<{ component: string; prop: string; divergence: string; why: string }> = POPUP_COMPONENTS.flatMap((component) =>
  (["popupResizable", "popupWidth", "popupHeight"] as const).map((prop) => ({ component, prop, divergence: "C14", why: POPUP_SIZE_WHY })),
);

export interface Refusal {
  /** The widget it concerns ("$page", or a name). */
  widget: string;
  reason: string;
  /** What to do about it. */
  fix?: string;
}

export interface NewWidget {
  name: string;
  component: string;
  /** The existing widget whose sidecar entry was the template — `Module.Page:widget` when it came from a donor page. */
  templateFrom: string;
}

/**
 * A DONOR page (`npm run port -- <Page> --donor <Other.Page>`): another page's live `pg_read_page`,
 * consulted ONLY for the first widget of a type the page being edited does not carry yet. Its widgets
 * are pg_read_page shapes exactly as a sibling's are, so every guard a sibling template passes —
 * canonicalization, the copied-literals refusal, the missing-keys refusal — applies to a donor's
 * template unchanged. What it removes is the one limit that had nothing to do with safety: that the
 * proven shape had to live on the SAME page (DIVERGENCES H1).
 */
export interface DonorPage {
  page: string;
  baseline: JsonValue;
}

export interface EditedPage {
  page: string;
  /** Things that are allowed but deserve a second look (an auto-generated name). */
  warnings: string[];
  seeded: SeedResult;
  /** The emitted page, renames applied — what the model should become. */
  edited?: JsonValue;
  /** The emitted page with renamed widgets still under their old names (the diff runs on this). */
  editedForDiff?: JsonValue;
  renames: Array<{ from: string; to: string }>;
  newWidgets: NewWidget[];
  stripped: Array<{ component: string; prop: string; divergence: string }>;
  /** Sidecar entries no element used: widgets the TSX removed. */
  unused: string[];
  refusals: Refusal[];
}

export interface EditOptions {
  page: string;
  baseline: JsonValue;
  tsx: string;
  tsxFile: string;
  renames?: ReadonlyArray<{ from: string; to: string }>;
  designDefinitions?: DesignDefinitions;
  /**
   * **Port mode** (M5 P2): let `emit` accept a REORDER of a pluggable widget's list items (a Data
   * Grid 2 column), which only a whole-page root replace can carry (translator/emit.ts →
   * `allowListReorder`, plan §3a / U1). `patch` never sets it; `translator/port/` does.
   */
  allowListReorder?: boolean;
  /** Other pages to take a first-of-its-type template from, in order of preference. See `DonorPage`. */
  donors?: readonly DonorPage[];
}

const LAYOUT_COMPONENTS = new Set(Object.values(LAYOUTS).map((l) => l.component));

/** A widget element: a named element that is not the runtime root or a layout. */
function isWidgetElement(el: JsxElement): boolean {
  if (el.name === "MirrorRuntime" || LAYOUT_COMPONENTS.has(el.name)) return false;
  if (el.name === "Unmodelled" && el.prop("type") === "Layout") return false;
  return typeof el.prop("name") === "string";
}

function flattenElements(nodes: readonly unknown[]): JsxElement[] {
  const out: JsxElement[] = [];
  for (const n of nodes) {
    if (n instanceof JsxElement) out.push(n);
    else if (n instanceof JsxFragment) out.push(...flattenElements(n.children));
  }
  return out;
}

/** A Mendix widget name: letters, digits and underscores, not starting with a digit. */
/**
 * The refusal a page gets when the TSX asks for the FIRST widget of its type: there is no sibling
 * of that type on the page to take a proven `pg_read_page` shape from, and `fixtures/schema/` holds
 * `$constructor` shapes only, which CLAUDE.md says not to copy.
 *
 * Exported because `reconcile` classifies it separately (./reconcile.ts): a page refused for THIS
 * reason and no other is a Gate 2 stub page (DIVERGENCES H1) — the expected in-progress state, not
 * a fault. `npm run port`'s pre-flight still refuses it at use time, which is where that guard
 * belongs. Any other refusal stays an error.
 */
export const NO_PROVEN_SHAPE = "to take a proven pg_read_page shape from";

export const WIDGET_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Studio Pro's default name prefixes (the fixtures' `text7`, `textBox12`, `dataGrid2_1`, …). */
const DEFAULT_PREFIXES = [
  "text", "container", "layoutGrid", "image", "actionButton", "textBox", "textArea", "dataView", "listView", "badge", "label", "gallery",
  "radioButtons", "tabPage", "tabContainer", "textFilter", "numberFilter", "dateFilter", "dropdownFilter", "progressBar", "fileUploader",
  "checkBox", "snippetCall", "dataGrid", "datePicker", "comboBox", "combobox", "tooltip", "referenceSelector", "scrollContainer", "groupBox",
];
const AUTO_NAME = new RegExp("^(" + DEFAULT_PREFIXES.join("|") + ")[0-9]+(_[0-9]+)?$");

/** True for a name in Studio Pro's auto-generated form — e2e selects on `.mx-name-*`, so those are brittle. */
export function isAutoGeneratedName(name: string): boolean {
  return AUTO_NAME.test(name);
}

/** The JSX groups inside a prop value: an element or fragment, or any nested inside an array / object (a Data Grid 2 column). */
function jsxGroups(v: unknown): JsxElement[][] {
  if (v instanceof JsxElement || v instanceof JsxFragment) return [flattenElements([v])];
  if (Array.isArray(v)) return v.flatMap(jsxGroups);
  if (isPlainObject(v)) return Object.values(v).flatMap(jsxGroups);
  return [];
}

/** Each group of sibling elements under `el`: its children, then each JSX-valued prop (a slot) — also inside array / object props. */
function childGroups(el: JsxElement): JsxElement[][] {
  const groups = [flattenElements(el.children)];
  for (const [, v] of el.props) groups.push(...jsxGroups(v));
  return groups.filter((g) => g.length > 0);
}

interface Located {
  el: JsxElement;
  siblings: JsxElement[];
}

/** Every widget element in document order, with its sibling group. */
function widgetElements(root: JsxElement): Located[] {
  const out: Located[] = [];
  const visit = (el: JsxElement, siblings: JsxElement[]) => {
    if (isWidgetElement(el)) out.push({ el, siblings });
    for (const g of childGroups(el)) for (const c of g) visit(c, g);
  };
  visit(root, [root]);
  return out;
}

function allElements(root: JsxElement): JsxElement[] {
  const out: JsxElement[] = [];
  const visit = (el: JsxElement) => {
    out.push(el);
    for (const g of childGroups(el)) g.forEach(visit);
  };
  visit(root);
  return out;
}

function setProp(el: JsxElement, name: string, value: PropValue): void {
  const i = el.props.findIndex(([n]) => n === name);
  if (i >= 0) el.props[i] = [name, value];
  else el.props.push([name, value]);
}

// ---------------------------------------------------------------------------- templates for new widgets

/** Nothing: null, "", false, [], {} — or an object made only of `$Type` and nothing. */
export function isInert(v: JsonValue | undefined): boolean {
  if (v === null || v === "" || v === false || v === undefined) return true;
  if (Array.isArray(v)) return v.length === 0;
  if (isPlainObject(v)) return Object.entries(v).every(([k, x]) => k === "$Type" || isInert(x as JsonValue));
  return false;
}

/** A copy of a template with every hole made canonical: no pin, no residue (other-language translations). */
function canonicalTemplate(t: Template): Template {
  if (isHole(t)) {
    const h: Record<string, JsonValue> = { $tsx: t.$tsx };
    if (t.as !== undefined) h.as = t.as;
    if (t.empty !== undefined) h.empty = clone(t.empty);
    if (t.omitEmpty) h.omitEmpty = true;
    return h;
  }
  if (Array.isArray(t)) return t.map(canonicalTemplate);
  if (isPlainObject(t)) {
    const out: Record<string, JsonValue> = {};
    for (const [k, x] of Object.entries(t)) out[k] = canonicalTemplate(x as Template);
    return out;
  }
  return t;
}

/** Literal (non-hole) values of a template the TSX does not say and that are not inert. */
function copiedLiterals(t: Template, path = ""): string[] {
  if (isHole(t) || isMacroHole(t)) return [];
  if (isChildHole(t)) return [`${path || "/"} (a nested widget of an Unmodelled widget)`];
  if (Array.isArray(t)) return t.flatMap((x, i) => copiedLiterals(x, `${path}/${i}`));
  if (isPlainObject(t)) {
    return Object.entries(t).flatMap(([k, x]) => {
      if (k === "$Type" || k === "widgetId") return [];
      if (!isHole(x) && !isMacroHole(x) && isInert(x as JsonValue)) return [];
      return copiedLiterals(x as Template, `${path}/${k}`);
    });
  }
  return isInert(t) ? [] : [`${path} = ${JSON.stringify(t)}`];
}

/** Every `$tsx` hole in a template (macros expanded), by the prop it reads → its key path. */
function holePaths(t: Template, path: string[] = [], out = new Map<string, string[]>()): Map<string, string[]> {
  if (isHole(t)) {
    const prop = t.$tsx.split(".")[0]!;
    if (!out.has(prop)) out.set(prop, path);
    return out;
  }
  if (isMacroHole(t)) {
    // A hole inside a macro is recorded at the MACRO's key: that is the unit a graft can move.
    const m = MACROS[t.$macro];
    if (m !== undefined) for (const prop of holePaths(m).keys()) if (!out.has(prop)) out.set(prop, path);
    return out;
  }
  if (Array.isArray(t)) t.forEach((x, i) => holePaths(x as Template, [...path, String(i)], out));
  else if (isPlainObject(t)) for (const [k, x] of Object.entries(t)) holePaths(x as Template, [...path, k], out);
  return out;
}

function objectAt(t: Template, path: readonly string[]): Record<string, JsonValue> | undefined {
  let cur: unknown = t;
  for (const k of path) {
    if (!isPlainObject(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return isPlainObject(cur) ? (cur as Record<string, JsonValue>) : undefined;
}

/**
 * HOLE GRAFTING, for a NEW widget only. `pg_read_page` leaves a property out of a widget's JSON when
 * it has no value (a combo box with no *On change* action has no `onChangeEvent` key at all), so a
 * template can be a proven shape of the right type and still have nowhere to put a prop the TSX
 * gives. When ANOTHER proven template of the same type (a sibling or a donor) has that key as a
 * hole under the same parent object, the hole alone is copied across — placed after the key that
 * precedes it there — and nothing else: a hole is filled from the TSX, so no model value moves.
 * Returns the props grafted, `{prop, from}`.
 */
function graftHoles(template: Template, props: readonly string[], pool: ReadonlyArray<{ ref: string; template: Template }>): Array<{ prop: string; from: string }> {
  const have = holePaths(template);
  const done: Array<{ prop: string; from: string }> = [];
  for (const prop of props) {
    if (have.has(prop)) continue;
    for (const other of pool) {
      const p = holePaths(other.template).get(prop);
      if (!p || p.length === 0) continue;
      const key = p[p.length - 1]!;
      const parentPath = p.slice(0, -1);
      const target = objectAt(template, parentPath);
      const source = objectAt(other.template, parentPath);
      if (!target || !source) continue;
      const present = Object.prototype.hasOwnProperty.call(target, key);
      // An existing key may only be replaced when it holds nothing (null: "no visibility condition").
      if (present && !(target[key] === null || target[key] === undefined)) continue;
      const hole = source[key]!;
      // Only a plain hole or a standard macro (the translator's own proven shape, MACROS): any
      // other structure would bring the other widget's values along.
      if (!isHole(hole) && !isMacroHole(hole)) continue;
      if (present) {
        target[key] = canonicalTemplate(hole);
      } else {
        const sKeys = Object.keys(source);
        const before = sKeys.slice(0, sKeys.indexOf(key)).reverse().find((k) => Object.prototype.hasOwnProperty.call(target, k));
        const entries = Object.entries(target);
        const at = before === undefined ? 0 : entries.findIndex(([k]) => k === before) + 1;
        entries.splice(at, 0, [key, canonicalTemplate(hole)]);
        for (const k of Object.keys(target)) delete target[k];
        for (const [k, v] of entries) target[k] = v;
      }
      have.set(prop, p);
      done.push({ prop, from: other.ref });
      break;
    }
  }
  return done;
}

/** The hole a pluggable-widget property is read through — the same rule `compositeKeys` (../specs.ts) seeds. */
function definitionHole(d: PropertyDefinition, path: string): { key: string; hole: Template } {
  if (d.type === "textTemplate") return { key: `ct:${d.key}`, hole: { $tsx: path, as: "caption" } };
  if (d.type === "attribute") return { key: d.key, hole: { $tsx: path, as: "attrRef" } };
  if (d.type === "widgets") return { key: d.key, hole: { $tsx: path, as: "widgets" } };
  return { key: d.key, hole: { $tsx: path } };
}

/**
 * DEFINITION HOLES, for a pluggable widget. `pg_read_page` leaves a property out when it holds
 * nothing (no action, an empty string, an empty list), so a template — even the widget's own — can
 * have no key for a prop the TSX now gives. The widget's own definition (its `.mpk` XML,
 * ../../src/components/composites/definitions.ts) names the key and its kind, so a HOLE for it is
 * inserted in definition order, the order Studio Pro stores. A list with no items at all gets one
 * item per TSX item, each a `CustomWidgets$WidgetObject` of holes. Only holes are added — every
 * value comes from the TSX — and post-write verification decides the rest. Returns what it added.
 */
function definitionHoles(template: Template, el: JsxElement): string[] {
  if (!isPlainObject(template)) return [];
  const tw = template as Record<string, JsonValue>;
  const def = typeof tw.widgetId === "string" ? WIDGET_DEFINITIONS[tw.widgetId] : undefined;
  const obj = tw.object;
  if (!def || !isPlainObject(obj)) return [];
  const added: string[] = [];
  const valueAt = (path: string): unknown => {
    let v: unknown = el.prop(path.split(".")[0]!);
    for (const k of path.split(".").slice(1)) v = Array.isArray(v) ? v[Number(k)] : isPlainObject(v) ? (v as Record<string, unknown>)[k] : undefined;
    return v;
  };
  const fill = (target: Record<string, JsonValue>, defs: readonly PropertyDefinition[], prefix: string): void => {
    const order = defs.map((d) => definitionHole(d, "").key);
    for (const d of defs) {
      const path = `${prefix}${d.key}`;
      const v = valueAt(path);
      const { key, hole } = definitionHole(d, path);
      if (d.type === "object" && d.isList) {
        const items = target[key];
        if (Array.isArray(v) && v.length > 0 && Array.isArray(items) && items.length === 0) {
          v.forEach((_, i) => {
            const item: Record<string, JsonValue> = { $Type: "CustomWidgets$WidgetObject" };
            fill(item, d.properties ?? [], `${path}.${i}.`);
            items.push(item);
          });
          added.push(`${path} (${v.length} item(s), from the widget definition)`);
        } else if (Array.isArray(v) && Array.isArray(items) && items.length === v.length) {
          items.forEach((it, i) => {
            if (isPlainObject(it)) fill(it as Record<string, JsonValue>, d.properties ?? [], `${path}.${i}.`);
          });
        }
        continue;
      }
      if (v === undefined || v === null || Object.prototype.hasOwnProperty.call(target, key)) continue;
      // insert after the nearest key that precedes it in definition order
      const at = order.indexOf(key);
      const before = order.slice(0, at).reverse().find((k) => Object.prototype.hasOwnProperty.call(target, k));
      const entries = Object.entries(target);
      const pos = before === undefined ? (entries[0]?.[0] === "$Type" ? 1 : 0) : entries.findIndex(([k]) => k === before) + 1;
      entries.splice(pos, 0, [key, hole as JsonValue]);
      for (const k of Object.keys(target)) delete target[k];
      for (const [k, x] of entries) target[k] = x;
      added.push(path);
    }
  };
  fill(obj as Record<string, JsonValue>, def.properties, "");
  return added;
}

/**
 * SPEC HOLES, for a library widget (an action button, a container…). `pg_read_page` leaves a
 * property out of a widget's JSON when it holds nothing — an action button with no action has no
 * `action` key, one with no icon no `icon`, a container with no on-click action no `onClickAction`
 * (fixtures/model/*) — so a Gate 2 edit that GIVES an existing widget one (a sortable
 * heading, a blocked-action button, a checkmark) had no hole to land in, and emit
 * refused it as "no sidecar hole reads it". The widget's spec (../specs.ts) names the key and how its
 * prop is read, so a hole is built exactly as seed would build it (../seed.ts `rule` → `hole`, the
 * same as emit's `addedItemKeys` for a Data grid 2 column): every value comes from the TSX, and it is
 * what a re-seed reads back. Only plain `prop` rules qualify — widget slots, nested objects and
 * attribute references have a shape that is not a single value.
 *
 * WHERE the key goes: after the nearest key that precedes it in the spec's rule order and that the
 * template has, with `name` skipped — the spec lists it with the common keys, while the model stores
 * it after a widget's own properties (`$Type, appearance, …, t:tooltip, icon, action, name, tabIndex`
 * for every action button in the model). With no such key, right after `$Type`.
 *
 * Done here, on the edit's sidecar copy, and not in emit: emit stays strict, so a sidecar that has
 * LOST a key still fails the round trip (test/S6/controls.test.ts). Returns the keys it added.
 */
function specHoles(template: Template, el: JsxElement): string[] {
  if (!isPlainObject(template) || el.name === "Unmodelled") return [];
  const spec = specForComponent(el.name);
  if (!spec) return [];
  const tw = template as Record<string, JsonValue>;
  const order = Object.keys(spec.keys).filter((k) => k !== "name");
  const added: string[] = [];
  for (const [key, rule] of Object.entries(spec.keys)) {
    if (rule.t !== "prop" || key === "name" || key in tw || !el.has(rule.prop)) continue;
    if (holeReads(template).has(rule.prop)) continue;
    const hole: Record<string, JsonValue> = { $tsx: rule.prop };
    if (rule.as) hole.as = rule.as;
    if (rule.empty !== undefined) hole.empty = clone(rule.empty);
    if (rule.omitEmpty) hole.omitEmpty = true;
    const entries = Object.entries(tw);
    const before = order.slice(0, order.indexOf(key)).reverse().find((k) => k in tw);
    const at = before === undefined ? (entries[0]?.[0] === "$Type" ? 1 : 0) : entries.findIndex(([k]) => k === before) + 1;
    entries.splice(at, 0, [key, hole]);
    for (const k of Object.keys(tw)) delete tw[k];
    for (const [k, x] of entries) tw[k] = x;
    added.push(key);
  }
  return added;
}

/**
 * Raw keys an EXISTING library widget may be given although its model shape has none — the `raw`
 * counterpart of `specHoles`. Spec holes cover only the props a spec names; a key the spec does not
 * name is seeded into `raw` verbatim, so when the model's widget stores nothing for it there is no
 * hole either, and emit refused the edit as "raw has a key no sidecar hole reads" (seen 2026-10-15: an On change
 * nanoflow for two date pickers that had none).
 *
 * Each entry names the widget types, the key, the keys it is stored right after (the first one the
 * template has wins), and a widget in fixtures/model/ that stores it there. A raw value is the model
 * JSON itself, so the hole is the one seed builds for it (`{ $tsx: "raw.<key>" }`) and the value is
 * taken verbatim; it must at least be an element (a `$Type`). Post-write verification still decides
 * every port.
 */
export const PROVEN_RAW_KEYS: ReadonlyArray<{ $Types: readonly string[]; key: string; after: readonly string[]; seen: string } | { $Types: readonly string[]; key: string; after: readonly string[]; unproven: string }> = [
  {
    // Both are Pages$InputWidget subtypes, whose On change sits between `validation` and the type's
    // own keys. Every text box in the model that has one stores it there; no date picker had one yet.
    $Types: ["Pages$TextBox", "Pages$DatePicker"],
    key: "onChangeAction",
    after: ["validation", "attributeRef"],
    seen: "a text box with an On change, measured on 11.12.2 (…, attributeRef, validation, onChangeAction, ct:placeholderTemplate, …)",
  },
  {
    // On enter on a text box (2026-10). No widget in the model stored one yet, so its
    // place is the metamodel's (InputWidget declares On change, On enter, On leave in that order),
    // not an observed one: `unproven` until a pulled fixture stores it, when it becomes `seen`. The
    // port's byte-exact post-write check is what proves it, and reverts the page if it is wrong.
    $Types: ["Pages$TextBox"],
    key: "onEnterAction",
    after: ["onChangeAction", "validation", "attributeRef"],
    unproven: "first written by the port to two pages' quantity text boxes (2026-10, 11.12.2)",
  },
];

function rawHoles(template: Template, el: JsxElement): string[] {
  if (!isPlainObject(template) || el.name === "Unmodelled") return [];
  const tw = template as Record<string, JsonValue>;
  const raw = el.prop("raw");
  if (!isPlainObject(raw)) return [];
  const added: string[] = [];
  for (const k of PROVEN_RAW_KEYS) {
    if (typeof tw.$Type !== "string" || !k.$Types.includes(tw.$Type) || k.key in tw) continue;
    const v = (raw as Record<string, unknown>)[k.key];
    if (!isPlainObject(v) || typeof (v as Record<string, unknown>).$Type !== "string") continue;
    const path = `raw.${k.key}`;
    if (holeReads(template).has(path)) continue;
    const before = k.after.find((a) => a in tw);
    if (before === undefined) continue;
    const entries = Object.entries(tw);
    entries.splice(entries.findIndex(([x]) => x === before) + 1, 0, [k.key, { $tsx: path }]);
    for (const x of Object.keys(tw)) delete tw[x];
    for (const [x, y] of entries) tw[x] = y;
    added.push(path);
  }
  return added;
}

/** A proven top-level hole reading `prop`, from any widget template on the page or a donor. */
function findHole(sidecar: Sidecar, donors: ReadonlyArray<{ sidecar: Sidecar }>, prop: string): JsonValue | undefined {
  for (const sc of [sidecar, ...donors.map((d) => d.sidecar)]) {
    for (const [k, t] of Object.entries(sc)) {
      if (k.startsWith("$") || !isPlainObject(t)) continue;
      for (const v of Object.values(t as Record<string, unknown>)) if (isHole(v) && v.$tsx === prop) return canonicalTemplate(v as Template) as JsonValue;
    }
  }
  return undefined;
}

/** Every `$tsx` a template reads, verbatim (macros expanded). */
function holeReads(t: Template, out = new Set<string>()): Set<string> {
  if (isHole(t)) out.add(t.$tsx);
  else if (isMacroHole(t)) {
    const m = MACROS[t.$macro];
    if (m !== undefined) holeReads(m, out);
  } else if (Array.isArray(t)) t.forEach((x) => holeReads(x as Template, out));
  else if (isPlainObject(t)) Object.values(t).forEach((x) => holeReads(x as Template, out));
  return out;
}

/**
 * LIST ITEMS OF A NEW WIDGET (a Data Grid 2's columns). `emit` fills a pluggable widget's list
 * items POSITIONALLY from the template's items, and refuses a count that differs — right for an
 * EXISTING widget, whose items are its own. A NEW widget's template is somebody else's (a sibling's
 * or a donor's), so its items say nothing about how many this one has. Here each TSX item takes the
 * template item whose holes read the most of its keys (and the fewest it does not give), retargeted
 * to its own index; a key no chosen item reads gets its hole from another item that does. Only
 * holes move, as in `graftHoles`. Returns a line per list for the warnings.
 */
function fitListItems(template: Template, el: JsxElement): string[] {
  const notes: string[] = [];
  const visit = (t: unknown): void => {
    if (isHole(t) || isMacroHole(t) || isChildHole(t)) return;
    if (Array.isArray(t)) {
      const first = t[0];
      const m = first === undefined ? undefined : /^([A-Za-z_][A-Za-z0-9_]*)\.0\./.exec([...holeReads(first as Template)][0] ?? "");
      const prop = m?.[1];
      const tsxItems = prop ? el.prop(prop) : undefined;
      if (prop && Array.isArray(tsxItems) && t.every((x, j) => [...holeReads(x as Template)].every((h) => h.startsWith(`${prop}.${j}.`)))) {
        const pool = t.map((x) => x as Template);
        const fitted = tsxItems.map((item, i) => {
          const keys = isPlainObject(item) ? Object.entries(item as Record<string, unknown>).filter(([, x]) => x !== null && x !== undefined).map(([k]) => k) : [];
          let best = 0;
          let bestScore = -Infinity;
          pool.forEach((c, j) => {
            const reads = [...holeReads(c)].map((h) => h.slice(`${prop}.${j}.`.length).split(".")[0]!);
            const covered = keys.filter((k) => reads.includes(k)).length;
            const extra = new Set(reads.filter((r) => !keys.includes(r))).size;
            const score = covered * 2 - extra;
            if (score > bestScore) {
              best = j;
              bestScore = score;
            }
          });
          const out = canonicalTemplate(retargetHoles(pool[best]!, `${prop}.${best}.`, `${prop}.${i}.`));
          // graft, per key, a top-level hole another item has and the chosen one lacks
          if (isPlainObject(out)) {
            const have = new Set([...holeReads(out)].map((h) => h.slice(`${prop}.${i}.`.length).split(".")[0]!));
            for (const k of keys) {
              if (have.has(k)) continue;
              for (let j = 0; j < pool.length; j++) {
                const other = pool[j];
                if (!isPlainObject(other)) continue;
                const entry = Object.entries(other).find(([, v]) => isHole(v) && (v as { $tsx: string }).$tsx === `${prop}.${j}.${k}`);
                if (!entry || Object.prototype.hasOwnProperty.call(out, entry[0])) continue;
                (out as Record<string, JsonValue>)[entry[0]] = retargetHoles(canonicalTemplate(entry[1] as Template), `${prop}.${j}.`, `${prop}.${i}.`) as JsonValue;
                have.add(k);
                break;
              }
            }
          }
          return { out, best };
        });
        t.splice(0, t.length, ...fitted.map((f) => f.out as JsonValue));
        notes.push(`${prop}: ${fitted.length} item(s) from a template of ${pool.length} — item shapes ${fitted.map((f, i) => `${i}←${f.best}`).join(", ")}`);
        return;
      }
      t.forEach(visit);
      return;
    }
    if (isPlainObject(t)) Object.values(t).forEach(visit);
  };
  visit(template);
  return notes;
}

/**
 * Keys Studio Pro DROPS on write in a configuration no widget in the model has yet, so no proven
 * widget can show the key is optional. Each entry is an observed write, not a reading of the
 * widget's editorConfig — and the post-write verification still checks every port, so an entry that
 * is wrong costs a revert, not data.
 */
const KNOWN_OMITTED: ReadonlyArray<{ widgetId: string; key: string; when: (json: JsonValue) => boolean; seen: string }> = [
  {
    widgetId: "com.mendix.widget.web.combobox.Combobox",
    key: "/object/ct:noOptionsText",
    when: (j) => getAt(j, "/object/filterType") === "none",
    seen: "an earlier port, 2026-09-23, 11.12.2: three filterType=none combo boxes sent with it, read back without it; every combo box in the model filters and has it",
  },
];

/**
 * Keys a widget of the type demonstrably goes WITHOUT somewhere in the model, when no widget on the
 * page (or a donor) shows it. A new widget's shape comes from its nearest sibling of the type, so a
 * new link button beside an action button with a microflow inherited the sibling's `action` key and
 * was refused for lacking it — though "Do nothing" is stored as no `action` key at all. Each entry
 * names a real widget that lacks the key in that configuration — a stock module's page where one
 * shows it, so the witness can be re-checked in any app — or says where the entry came from when no
 * stock page can show it. `when` narrows it to the configuration the evidence covers.
 */
export const PROVEN_OPTIONAL: ReadonlyArray<{ $Type: string; widgetId?: string; key: string; when: (json: JsonValue) => boolean; seen: string }> = [
  {
    $Type: "Pages$ActionButton",
    key: "/action",
    when: () => true,
    seen: "engine origin (not re-provable from a stock page: every stock button has an action)", // a button whose On click is "Do nothing" has no `action` key
  },
  {
    $Type: "Pages$ActionButton",
    key: "/icon",
    when: () => true,
    seen: "Administration.Account_Edit:saveButton1",
  },
  {
    $Type: "CustomWidgets$CustomWidget",
    widgetId: "com.mendix.widget.web.combobox.Combobox",
    key: "/object/attributeEnumeration",
    when: (j) => getAt(j, "/object/optionsSourceType") !== "enumeration",
    seen: "Administration.Account_New:comboBox1", // every association-mode combo box in the model lacks it
  },
];

/** Value maps whose CONTENTS are the widget's own values, not its type's shape: checked for presence only. */
const OWN_VALUE_MAPS = new Set(["designProperties", "conditionalVisibilitySettings", "conditionalEditabilitySettings"]);

/** The model keys (object paths) `src` has and `out` lacks. Arrays, and OWN_VALUE_MAPS, are not descended into. */
function missingKeys(src: JsonValue, out: JsonValue | undefined, path = ""): string[] {
  if (!isPlainObject(src)) return [];
  if (!isPlainObject(out)) return [path || "/"];
  // A different element type here means the TSX gave a whole different element (a microflow data
  // source where the template had a page-parameter one): the template's keys say nothing about it.
  const st = (src as Record<string, JsonValue>).$Type;
  const ot = (out as Record<string, JsonValue>).$Type;
  if (path !== "" && typeof st === "string" && typeof ot === "string" && st !== ot) return [];
  const missing: string[] = [];
  for (const [k, v] of Object.entries(src)) {
    if (!Object.prototype.hasOwnProperty.call(out, k)) missing.push(`${path}/${k}`);
    else if (!OWN_VALUE_MAPS.has(k)) missing.push(...missingKeys(v as JsonValue, (out as Record<string, JsonValue>)[k], `${path}/${k}`));
  }
  return missing;
}

/** The TSX prop a template key is read from, for a readable "add this prop" hint. */
function propFor(template: Template, keyPath: string): string | undefined {
  let t: unknown = template;
  for (const k of keyPath.split("/").filter(Boolean)) {
    if (!isPlainObject(t)) return undefined;
    t = (t as Record<string, unknown>)[k];
  }
  return isHole(t) ? t.$tsx : undefined;
}

function short(v: unknown, max = 120): string {
  const s = JSON.stringify(v);
  return s === undefined ? "undefined" : s.length > max ? `${s.slice(0, max)}…` : s;
}

// ---------------------------------------------------------------------------- the edit

export function prepareEdit(o: EditOptions): EditedPage {
  const seeded = seed(o.baseline, { page: o.page, ...(o.designDefinitions ? { designDefinitions: o.designDefinitions } : {}) });
  const result: EditedPage = { page: o.page, seeded, warnings: [], renames: [], newWidgets: [], stripped: [], unused: [], refusals: [] };
  if (seeded.kind !== "page") {
    result.refusals.push({ widget: "$page", reason: "the baseline is a widget subtree, not a page: pg_patch_page patches pages" });
    return result;
  }
  let root: JsxElement;
  try {
    root = parseModule(o.tsx, o.tsxFile).root;
  } catch (e) {
    // TsxParseError: not a page (a call, a spread…); SyntaxError: @babel/parser on broken TSX.
    if (!(e instanceof TsxParseError || e instanceof SyntaxError)) throw e;
    result.refusals.push({ widget: "$page", reason: `the TSX does not parse as a page: ${e.message}` });
    return result;
  }
  if (root.name === "MirrorRuntime" && root.prop("page") !== o.page) {
    result.refusals.push({
      widget: "$page",
      reason: `the TSX is <MirrorRuntime page=${JSON.stringify(root.prop("page") ?? null)}>, not the page being patched (${o.page}): its edits would be diffed against another page's model`,
      fix: "pass the TSX of this page (--tsx), or name the page it renders",
    });
    return result;
  }

  // 1. mirror-only props
  for (const el of allElements(root)) {
    for (const m of MIRROR_ONLY_PROPS) {
      if (el.name === m.component && el.has(m.prop)) {
        el.props = el.props.filter(([n]) => n !== m.prop);
        result.stripped.push({ component: m.component, prop: m.prop, divergence: m.divergence });
      }
    }
  }

  const sidecar = JSON.parse(JSON.stringify(seeded.sidecar)) as Sidecar;
  const known = (name: string) => !name.startsWith("$") && sidecar[name] !== undefined && sidecar[name] !== null;
  const located = widgetElements(root);
  const byName = new Map<string, Located[]>();
  for (const l of located) {
    const n = l.el.prop("name") as string;
    byName.set(n, [...(byName.get(n) ?? []), l]);
  }

  // 2. renames
  for (const r of o.renames ?? []) {
    if (!WIDGET_NAME.test(r.to)) {
      result.refusals.push({ widget: r.to, reason: `--rename ${r.from}=${r.to}: "${r.to}" is not a widget name (letters, digits and underscores, not starting with a digit)` });
      continue;
    }
    const els = byName.get(r.to) ?? [];
    if (els.length !== 1) {
      result.refusals.push({ widget: r.to, reason: `--rename ${r.from}=${r.to}: the TSX has ${els.length} elements named "${r.to}"` });
      continue;
    }
    if (!known(r.from)) {
      result.refusals.push({ widget: r.from, reason: `--rename ${r.from}=${r.to}: the baseline has no widget "${r.from}"` });
      continue;
    }
    if ((byName.get(r.from) ?? []).length > 0) {
      result.refusals.push({ widget: r.from, reason: `--rename ${r.from}=${r.to}: the TSX still has an element named "${r.from}"` });
      continue;
    }
    if (known(r.to)) {
      result.refusals.push({ widget: r.to, reason: `--rename ${r.from}=${r.to}: "${r.to}" is already a widget of the baseline (names are unique per page)` });
      continue;
    }
    setProp(els[0]!.el, "name", r.from);
    result.renames.push({ from: r.from, to: r.to });
    if (isAutoGeneratedName(r.to)) result.warnings.push(`--rename ${r.from}=${r.to}: "${r.to}" is in Studio Pro's auto-generated form — e2e selects on .mx-name-*, so give it a name that says what it is`);
  }
  if (result.refusals.length) return result;

  // 3. templates for new widgets
  const baseIndex = indexWidgets(o.baseline);
  const existingOfType = (component: string): string[] => {
    const spec = specForComponent(component);
    if (!spec) return [];
    return [...baseIndex.values()].filter((w) => w.$Type === spec.$Type && (spec.widgetId === undefined || w.widgetId === spec.widgetId)).map((w) => w.name);
  };
  // Donor pages, seeded once each (the same seed a baseline gets, so their sidecar entries are the
  // same kind of pg_read_page template a sibling's is).
  const donors: Array<{ page: string; sidecar: Sidecar; index: ReturnType<typeof indexWidgets> }> = [];
  for (const d of o.donors ?? []) {
    if (d.page === o.page) continue;
    try {
      const s = seed(d.baseline, { page: d.page, ...(o.designDefinitions ? { designDefinitions: o.designDefinitions } : {}) });
      if (s.kind !== "page") {
        result.warnings.push(`donor ${d.page} is not a page read: ignored`);
        continue;
      }
      donors.push({ page: d.page, sidecar: s.sidecar, index: indexWidgets(d.baseline) });
    } catch (e) {
      result.warnings.push(`donor ${d.page} could not be seeded (${(e as Error).message}): ignored`);
    }
  }
  const donorSources = new Map<string, { json: JsonValue; template: Template }>();
  for (const { el, siblings } of widgetElements(root)) {
    const name = el.prop("name") as string;
    if (known(name)) continue;
    if (name.startsWith("$")) continue; // emit reports it
    if (!WIDGET_NAME.test(name)) {
      result.refusals.push({ widget: name, reason: `new <${el.name}>: "${name}" is not a widget name (letters, digits and underscores, not starting with a digit)`, fix: "rename it in the TSX" });
      continue;
    }
    if (isAutoGeneratedName(name)) result.warnings.push(`new widget "${name}" has a name in Studio Pro's auto-generated form — e2e selects on .mx-name-*, so give it a name that says what it is`);
    if (el.name === "Unmodelled") {
      result.refusals.push({
        widget: name,
        reason: `a new <Unmodelled> widget has no template of its own: its whole JSON would be copied from another widget`,
        fix: "add it in Studio Pro, or use a library component",
      });
      continue;
    }
    const spec = specForComponent(el.name);
    if (!spec) {
      result.refusals.push({ widget: name, reason: `<${el.name}> is not a component the translator knows` });
      continue;
    }
    const candidates = existingOfType(el.name);
    const nearby = siblings
      .map((s, i) => ({ n: s.prop("name"), d: Math.abs(i - siblings.indexOf(el)) }))
      .filter((x): x is { n: string; d: number } => typeof x.n === "string" && candidates.includes(x.n) && x.n !== name)
      .sort((a, b) => a.d - b.d)
      .map((x) => x.n);
    const from = nearby[0] ?? candidates[0];
    if (!from) {
      // The first widget of its type on this page: take the shape from a donor page, if one was
      // given. A donor candidate whose template would copy a literal the TSX does not say is
      // skipped for the next — the same refusal a sibling gets, applied per candidate so one
      // role-restricted button on a donor does not block a clean one beside it.
      const tried: string[] = [];
      // Of the clean candidates, the one whose holes already read the most of this element's props
      // wins (a combo box in enumeration mode over one in association mode); earlier donors and
      // document order break ties. The rest are the graft pool.
      const props = el.props.map(([n]) => n).filter((n) => n !== "name");
      const clean: Array<{ ref: string; template: Template; src: JsonValue; covers: number }> = [];
      for (const d of donors) {
        for (const w of d.index.values()) {
          if (w.$Type !== spec.$Type || (spec.widgetId !== undefined && w.widgetId !== spec.widgetId)) continue;
          const entry = d.sidecar[w.name];
          if (entry === undefined || entry === null) continue;
          const t = canonicalTemplate(entry as Template);
          const lits = copiedLiterals(t);
          const ref = `${d.page}:${w.name}`;
          if (lits.length) {
            tried.push(`${ref} (${lits.join("; ")})`);
            continue;
          }
          const holes = holePaths(t);
          clean.push({ ref, template: t, src: w.json, covers: props.filter((p) => holes.has(p)).length });
        }
      }
      let picked: (typeof clean)[number] | undefined;
      for (const c of clean) if (!picked || c.covers > picked.covers) picked = c;
      if (picked) {
        const grafted = graftHoles(picked.template, props, clean.filter((c) => c !== picked));
        for (const g of grafted) result.warnings.push(`new widget "${name}": prop "${g.prop}" had no key in ${picked.ref}'s shape (pg_read_page omits an empty property), so its hole was grafted from ${g.from}`);
      }
      if (!picked) {
        const donorNote = donors.length === 0
          ? " (fixtures/schema/ has $constructor shapes only, which CLAUDE.md says not to copy)"
          : tried.length
            ? `, and every donor candidate carries model values the TSX does not say: ${tried.join(" | ")}`
            : `, and no donor page (${donors.map((d) => d.page).join(", ")}) has one either`;
        result.refusals.push({
          widget: name,
          reason: `new <${el.name}>: the page has no ${spec.widgetId ?? spec.$Type} ${NO_PROVEN_SHAPE}${donorNote}`,
          fix: donors.length === 0 ? "name a page that has one with --donor <Module.Page>, or add the first widget of this type in Studio Pro" : "name another donor page with --donor, or give the TSX those values",
        });
        continue;
      }
      for (const n of fitListItems(picked.template, el)) result.warnings.push(`new widget "${name}": ${n}`);
      sidecar[name] = picked.template;
      donorSources.set(name, { json: picked.src, template: picked.template });
      result.newWidgets.push({ name, component: el.name, templateFrom: picked.ref });
      result.warnings.push(`new widget "${name}" (<${el.name}>) takes its model shape from DONOR page ${picked.ref}: re-read the page after writing and confirm it`);
      continue;
    }
    const template = canonicalTemplate(sidecar[from] as Template);
    const literals = copiedLiterals(template);
    if (literals.length) {
      result.refusals.push({
        widget: name,
        reason: `new <${el.name}>: its template (${from}) carries model values the TSX does not say, which would be copied: ${literals.join("; ")}`,
        fix: "add the widget in Studio Pro, or pick a sibling without them",
      });
      continue;
    }
    {
      const props = el.props.map(([n]) => n).filter((n) => n !== "name");
      const pool = candidates.filter((c) => c !== from).map((c) => ({ ref: c, template: canonicalTemplate(sidecar[c] as Template) }));
      for (const d of donors) for (const w of d.index.values()) {
        if (w.$Type !== spec.$Type || (spec.widgetId !== undefined && w.widgetId !== spec.widgetId)) continue;
        const entry = d.sidecar[w.name];
        if (entry !== undefined && entry !== null) pool.push({ ref: `${d.page}:${w.name}`, template: canonicalTemplate(entry as Template) });
      }
      for (const g of graftHoles(template, props, pool)) result.warnings.push(`new widget "${name}": prop "${g.prop}" had no key in ${from}'s shape (pg_read_page omits an empty property), so its hole was grafted from ${g.from}`);
    }
    for (const n of fitListItems(template, el)) result.warnings.push(`new widget "${name}": ${n}`);
    sidecar[name] = template;
    result.newWidgets.push({ name, component: el.name, templateFrom: from });
  }
  if (result.refusals.length) return result;

  // pluggable widgets: a hole for each prop the TSX gives whose key pg_read_page left out (see definitionHoles)
  const swapped = new Set<string>();
  for (const { el } of widgetElements(root)) {
    const name = el.prop("name");
    if (typeof name !== "string") continue;
    const t = sidecar[name];
    if (t === undefined || t === null) continue;
    // A visibility condition on a widget whose shape has none: the standard `visibility` macro,
    // placed right after `appearance` — where every widget in the model that has one keeps it
    // (Pages$DivContainer and CustomWidgets$CustomWidget alike, fixtures/model/*, 2026-09-23).
    if (el.has("visible") && isPlainObject(t) && !holePaths(t as Template).has("visible")) {
      const tw = t as Record<string, JsonValue>;
      const cur = tw.conditionalVisibilitySettings;
      if (cur === null || cur === undefined) {
        const entries = Object.entries(tw).filter(([k]) => k !== "conditionalVisibilitySettings");
        const at = entries.findIndex(([k]) => k === "appearance");
        if (at >= 0) {
          entries.splice(at + 1, 0, ["conditionalVisibilitySettings", { $macro: "visibility" }]);
          for (const k of Object.keys(tw)) delete tw[k];
          for (const [k, x] of entries) tw[k] = x;
          result.warnings.push(`widget "${name}": a visibility condition was added to a shape that had none (the standard visibility macro, after appearance)`);
        }
      }
    }
    // An editability condition on an input whose shape has none (2026-10-15, 11.12.2): every input in
    // the model stores `conditionalEditabilitySettings` even when Editable is Always, as the empty
    // `{ $Type, conditions: [] }`; a Conditional one adds `expression` to that same object
    // (seen on a date picker, measured on 11.12.2). So the empty object is swapped in place for the
    // standard editability macro — the key keeps its position, and only that exact empty shape
    // qualifies, so no model value is ever overwritten.
    if (el.has("editabilityCondition") && isPlainObject(t) && !holePaths(t as Template).has("editabilityCondition")) {
      const tw = t as Record<string, JsonValue>;
      const cur = tw.conditionalEditabilitySettings;
      if (
        isPlainObject(cur) &&
        Object.keys(cur).join() === "$Type,conditions" &&
        (cur as Record<string, JsonValue>).$Type === "Pages$ConditionalEditabilitySettings" &&
        Array.isArray((cur as Record<string, JsonValue>).conditions) &&
        ((cur as Record<string, JsonValue>).conditions as JsonValue[]).length === 0
      ) {
        tw.conditionalEditabilitySettings = { $macro: "editability" };
        result.warnings.push(`widget "${name}": an editability condition was added to a shape that had none (the empty settings object swapped in place for the standard editability macro)`);
      }
    }
    // An input's LABEL and its SCREEN-READER LABEL are alternatives for one slot: every input in the
    // model holds exactly one of `ct:labelTemplate` / `ct:screenReaderLabel`, in the same position
    // (fixtures/model/*, 2026-09-23 — TextBox, DatePicker, CheckBox). A TSX that gives the second
    // where the template holds the first swaps the key in place; the hole is a proven one from
    // another widget's template.
    // (`label=""` beside a screen-reader label is the same statement — "no visible label" — and is
    // dropped with the swap, since the slot can hold only one of the two.)
    if (isPlainObject(t) && el.prop("label") === "" && el.has("screenReaderLabel") && "ct:screenReaderLabel" in (t as Record<string, JsonValue>) && !("ct:labelTemplate" in (t as Record<string, JsonValue>))) {
      el.props = el.props.filter(([n]) => n !== "label"); // the slot already holds the screen-reader label
    }
    if (isPlainObject(t) && el.has("screenReaderLabel") && (!el.has("label") || el.prop("label") === "")) {
      const tw = t as Record<string, JsonValue>;
      const cur = tw["ct:labelTemplate"];
      const srHole = findHole(sidecar, donors, "screenReaderLabel");
      if (isHole(cur) && cur.$tsx === "label" && !("ct:screenReaderLabel" in tw) && srHole) {
        el.props = el.props.filter(([n]) => n !== "label");
        const entries = Object.entries(tw).map(([k, x]): [string, JsonValue] => (k === "ct:labelTemplate" ? ["ct:screenReaderLabel", srHole] : [k, x]));
        for (const k of Object.keys(tw)) delete tw[k];
        for (const [k, x] of entries) tw[k] = x;
        swapped.add(`${name}:/ct:labelTemplate`);
        result.warnings.push(`widget "${name}": its label slot holds a screen-reader label instead of a visible one (ct:labelTemplate → ct:screenReaderLabel, in place)`);
      }
    }
    for (const k of specHoles(t as Template, el)) result.warnings.push(`widget "${name}": prop "${k}" had no key in its model shape (pg_read_page omits an empty property) — a hole for it was added from the ${el.name} spec`);
    for (const k of rawHoles(t as Template, el)) result.warnings.push(`widget "${name}": prop "${k}" had no key in its model shape (pg_read_page omits an empty property) — a hole for it was added from PROVEN_RAW_KEYS, not the ${el.name} spec`);
    for (const a of definitionHoles(t as Template, el)) result.warnings.push(`widget "${name}": ${a} had no key in its model shape (pg_read_page omits an empty property) — a hole for it was added from the widget's definition`);
  }

  // emit
  let emitted: { json: JsonValue; unused: string[] };
  try {
    emitted = emitFromRoot(root, sidecar, { seedRoot: parseModule(seeded.tsx, "(seeded)").root, ...(o.allowListReorder ? { allowListReorder: true } : {}) });
  } catch (e) {
    if (!(e instanceof EmitError || e instanceof TsxParseError)) throw e;
    result.refusals.push({ widget: "$page", reason: `emit refused the TSX: ${e.message}` });
    return result;
  }
  result.unused = emitted.unused;

  // new widgets must have every key their template's source has
  const outIndex = indexWidgets(emitted.json);
  for (const nw of result.newWidgets) {
    const out = outIndex.get(nw.name);
    const donor = donorSources.get(nw.name);
    const srcJson = donor ? donor.json : baseIndex.get(nw.templateFrom)!.json;
    const srcTemplate = donor ? donor.template : (sidecar[nw.templateFrom] as Template);
    // A key is OPTIONAL for its type when another proven widget of the same type — on this page or
    // a donor — has the parent object but not the key (pg_read_page omits an empty property: a combo
    // box with no label has no `ct:labelTemplate`). Missing such a key is excused, and said.
    const spec = specForComponent(nw.component);
    const sameType = spec
      ? [...baseIndex.values(), ...donors.flatMap((d) => [...d.index.values()])].filter(
          (w) => w.$Type === spec.$Type && (spec.widgetId === undefined || w.widgetId === spec.widgetId) && w.json !== srcJson,
        )
      : [];
    const parentOf = (m: string) => m.slice(0, m.lastIndexOf("/"));
    const knownDrop = (m: string) => KNOWN_OMITTED.find((k) => k.widgetId === out?.widgetId && k.key === m && out !== undefined && k.when(out.json));
    // ...or when the key's PARENT is an element whose type (`Pages$WidgetValidation`) appears
    // anywhere in the model without that key: an element's shape is its $Type's, not its owner's.
    const elementOptional = (m: string) => {
      const parent = parentOf(m) === "" ? srcJson : getAt(srcJson, parentOf(m));
      const pt = isPlainObject(parent) ? (parent as Record<string, JsonValue>).$Type : undefined;
      if (typeof pt !== "string") return false;
      const key = m.slice(m.lastIndexOf("/") + 1);
      let found = false;
      const walk = (n: JsonValue): void => {
        if (found) return;
        if (Array.isArray(n)) n.forEach(walk);
        else if (isPlainObject(n)) {
          const o = n as Record<string, JsonValue>;
          if (o.$Type === pt && !(key in o)) found = true;
          else Object.values(o).forEach(walk);
        }
      };
      walk(o.baseline);
      for (const d of o.donors ?? []) walk(d.baseline);
      return found;
    };
    const provenOptional = (m: string) =>
      out === undefined ? undefined : PROVEN_OPTIONAL.find((k) => k.$Type === out.$Type && (k.widgetId === undefined || k.widgetId === out.widgetId) && k.key === m && k.when(out.json));
    const optional = (m: string) =>
      knownDrop(m) !== undefined ||
      provenOptional(m) !== undefined ||
      swapped.has(`${nw.name}:${m}`) ||
      elementOptional(m) ||
      sameType.some((w) => {
        const parent = parentOf(m) === "" ? w.json : getAt(w.json, parentOf(m));
        return isPlainObject(parent) && getAt(w.json, m) === undefined;
      });
    const all = missingKeys(srcJson, out?.json);
    for (const m of all.filter(optional)) {
      const k = knownDrop(m);
      const p = provenOptional(m);
      result.warnings.push(
        k
          ? `new widget "${nw.name}": left out ${m}, which ${nw.templateFrom} has — Studio Pro drops it in this configuration (KNOWN_OMITTED: ${k.seen})`
          : p
            ? `new widget "${nw.name}": left out ${m}, which ${nw.templateFrom} has — optional for its type in this configuration (PROVEN_OPTIONAL: ${p.seen} has no such key)`
            : `new widget "${nw.name}": left out ${m}, which ${nw.templateFrom} has — another widget of this type in the model has no such key either, so it is optional (pg_read_page omits an empty property)`,
      );
    }
    const missing = all.filter((m) => !optional(m));
    if (missing.length) {
      const hints = missing.map((m) => {
        const prop = propFor(srcTemplate, m);
        return `${m}${prop ? ` (prop ${prop})` : ""} — ${nw.templateFrom} has ${short(getAt(srcJson, m))}`;
      });
      result.refusals.push({
        widget: nw.name,
        reason: `new <${nw.component}> lacks model properties its type has (shape from ${nw.templateFrom}): ${hints.join("; ")}`,
        fix: "give each as a prop — a patch file does not guess model values",
      });
    }
  }
  if (result.refusals.length) return result;

  result.editedForDiff = emitted.json;
  let edited = clone(emitted.json);
  for (const r of result.renames) {
    const w = indexWidgets(edited).get(r.from)!;
    const target = getAt(edited, w.pointer) as Record<string, JsonValue>;
    target.name = r.to;
    edited = clone(edited);
  }
  result.edited = edited;
  return result;
}
