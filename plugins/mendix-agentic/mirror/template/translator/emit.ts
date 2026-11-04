/**
 * emit — TSX (parsed, never imported: ./parse.ts) + its raw sidecar → model JSON in exactly the
 * pg_read_page shape, which is what pg_patch_page accepts.
 *
 * For each element: the sidecar entry named by its `name` prop is the widget's template
 * (./template.ts); every hole in it is filled from the element's props (./holes.ts), every
 * `widgets` hole from its children / slot prop, every `$child` hole from the child element of that
 * name. Strict both ways:
 * - an element whose name has no sidecar entry, or whose component does not match the entry's
 *   `$Type`, is an error (`MissingSidecarEntry`, `EmitError`);
 * - a prop (or `raw` key) that no hole reads is an error — the TSX may not say something the model
 *   JSON would silently lose. An empty `[]` / `{}` counts as said: it is covered only when a hole
 *   (or the list rule below) actually read it.
 * A sidecar entry no element uses is reported (`unused`), not an error: the TSX removed that widget.
 *
 * Two things are matched by POSITION or NAME rather than by value, so emit refuses an edit that
 * would silently land in the wrong place:
 * - a pluggable widget's LIST property (`objects` rule, ./specs.ts — a Data Grid 2's `columns`):
 *   TSX item i fills sidecar template i. Adding or removing an item would shift every later item into
 *   its neighbour's template (and pg_patch_page has no proven op for such items), so the TSX must
 *   have exactly the model's item count. A REORDER keeps the count; the sidecar cannot see it, so
 *   when emit is given the seed-time TSX (`seedRoot`, as `patch` and `reconcile` give it) an item
 *   that now matches another position's seed-time item better than its own is refused too;
 * - an <Unmodelled> widget's nested widgets (`$child` holes): each sits at a fixed place in its
 *   parent's JSON and is found by name, so their order in the TSX must be the model's.
 */
import { parseModule } from "./parse.ts";
import { DROP, holeValue } from "./holes.ts";
import { deepEqual, isPlainObject, JsxElement, JsxExpression, JsxFragment, JsxText, type JsonValue, type JsxChild, type PropValue } from "./ir.ts";
import { typeLabel } from "./seed.ts";
import { LAYOUTS, specForComponent, type Rule } from "./specs.ts";
import { isChildHole, isHole, isMacroHole, MACROS, SIDECAR_FORMAT, type Hole, type Sidecar, type Template } from "./template.ts";

export class EmitError extends Error {}
export class MissingSidecarEntry extends EmitError {}

export interface EmitResult {
  json: JsonValue;
  /** Sidecar entries no element used (widgets the TSX no longer has). */
  unused: string[];
}

export interface EmitOptions {
  /**
   * The TSX root the sidecar was seeded with (parsed from `seed(...).tsx`). With it, emit also
   * refuses a REORDER of a pluggable widget's list items, which the sidecar alone cannot see.
   */
  seedRoot?: JsxElement;
  /**
   * **Port mode** (M5 P2, translator/port/). Lifts that reorder refusal — and only it: the item
   * COUNT must still match, because each item still fills its template by position.
   *
   * The refusal exists because `pg_patch_page` has no move and no proven remove/add for a Data
   * Grid 2 column, so an op-by-op patch could not express the edit. A whole-page root replace can:
   * plan §3a measured exactly this on `Project_Overview` (swap two columns; remove one; add a clone
   * of an attribute column; add a clone of a custom-content column holding 8 widgets) and the model
   * took every one, with `ped_check_errors` clean and a byte-exact restore. `patch` never passes
   * this; the port does, behind P2's pre-flight.
   */
  allowListReorder?: boolean;
}

/** The value at a prop path of an element: `name`, `raw.a.b`, or an `objects` item's `columns.0.header`. */
function valueAt(el: JsxElement, path: string): PropValue | undefined {
  const [head, ...rest] = path.split(".");
  let v: PropValue | undefined = el.prop(head!);
  for (const k of rest) {
    if (isPlainObject(v)) v = (v as Record<string, PropValue>)[k];
    else if (Array.isArray(v) && /^(0|[1-9][0-9]*)$/.test(k)) v = v[Number(k)];
    else v = undefined;
  }
  return v;
}

/** Reads one element's props for its template, remembering what was read. */
class PropReader {
  private readonly read = new Set<string>();
  private childrenRead = false;
  private readonly childNames = new Set<string>();
  /** `$child` names in the order the template asked for them — the model's order. */
  private readonly childOrder: string[] = [];
  readonly el: JsxElement;

  constructor(el: JsxElement) {
    this.el = el;
  }

  get(path: string): JsonValue | undefined {
    this.read.add(path);
    if (path === "children") {
      this.childrenRead = true;
      const kids = this.el.children;
      if (kids.length === 0) return undefined;
      if (kids.length > 1) throw new EmitError(`${this.where()}: its children must be one caption, found ${kids.length} children`);
      const c = kids[0]!;
      if (c instanceof JsxText) return c.value;
      if (c instanceof JsxExpression) return json(c.value, this.where());
      throw new EmitError(`${this.where()}: its children must be a caption, not an element`);
    }
    const v = valueAt(this.el, path);
    return v === undefined ? undefined : json(v, `${this.where()} prop ${path}`);
  }

  /** The raw value at a prop path (JSX kept), without marking it read. */
  peek(path: string): PropValue | undefined {
    return valueAt(this.el, path);
  }

  /** The widget elements in the children (`children`) or a slot prop (a path, inside an `objects` item too), fragments flattened. */
  widgets(path: string): JsxElement[] {
    this.read.add(path);
    if (path === "children") {
      this.childrenRead = true;
      return flatten(this.el.children, this.where());
    }
    const v = valueAt(this.el, path);
    if (v === undefined) return [];
    if (v instanceof JsxElement) return [v];
    if (v instanceof JsxFragment) return flatten(v.children, this.where());
    throw new EmitError(`${this.where()}: prop ${path} must be JSX (widgets), got ${JSON.stringify(v)}`);
  }

  /** The child element named `name` (an Unmodelled widget's nested widget). */
  child(name: string): JsxElement {
    const found = flatten(this.el.children, this.where()).filter((c) => c.prop("name") === name);
    if (found.length !== 1) throw new EmitError(`${this.where()}: expected one child named "${name}", found ${found.length}`);
    this.childNames.add(name);
    this.childOrder.push(name);
    return found[0]!;
  }

  markRead(prop: string): void {
    this.read.add(prop);
  }

  /** Throws when a prop, a raw key or a child was not read by any hole, or `$child` children were reordered. */
  assertAllRead(): void {
    for (const [name, v] of this.el.props) {
      if (name === "raw") {
        if (!this.covered(v, "raw")) throw new EmitError(`${this.where()}: raw has a key no sidecar hole reads (${uncovered(v, "raw", this.read).join(", ")})`);
      } else if (Array.isArray(v) && !this.read.has(name)) {
        // An `objects` prop (a Datagrid's `columns`): every item's every key must be read.
        if (!this.covered(v, name)) throw new EmitError(`${this.where()}: prop ${name} has a value no sidecar hole reads (${uncovered(v, name, this.read).join(", ")})`);
      } else if (!this.read.has(name)) {
        throw new EmitError(`${this.where()}: prop "${name}" has no place in the model JSON (no sidecar hole reads it)`);
      }
    }
    if (!this.childrenRead) {
      const kids = flatten(this.el.children, this.where(), true);
      for (const c of kids) {
        const n = c instanceof JsxElement ? c.prop("name") : undefined;
        if (typeof n !== "string" || !this.childNames.has(n)) throw new EmitError(`${this.where()}: a child ${describe(c)} has no place in the model JSON`);
      }
      const tsxOrder = kids.map((c) => c.prop("name") as string);
      if (tsxOrder.length !== this.childOrder.length || tsxOrder.some((n, i) => n !== this.childOrder[i])) {
        throw new EmitError(
          `${this.where()}: its children are in another order (TSX: ${tsxOrder.join(", ")}; model: ${this.childOrder.join(", ")}) — an <Unmodelled> widget's nested widgets sit at fixed places in its model JSON, so they cannot be reordered in the TSX (and pg_patch_page has no move)`,
        );
      }
    }
  }

  /** True when every leaf of `v` was read by a hole; an empty array / object is covered only when read itself. */
  private covered(v: PropValue, path: string): boolean {
    if (this.read.has(path)) return true;
    if (Array.isArray(v)) return v.length > 0 && v.every((x, i) => this.covered(x, `${path}.${i}`));
    if (!isPlainObject(v)) return false;
    const entries = Object.entries(v as Record<string, PropValue>);
    return entries.length > 0 && entries.every(([k, x]) => this.covered(x, `${path}.${k}`));
  }

  where(): string {
    const n = this.el.prop("name");
    return `<${this.el.name}${typeof n === "string" ? ` name="${n}"` : ""}>`;
  }
}

function uncovered(v: PropValue, path: string, read: ReadonlySet<string>): string[] {
  if (read.has(path)) return [];
  if (Array.isArray(v)) return v.length === 0 ? [path] : v.flatMap((x, i) => uncovered(x, `${path}.${i}`, read));
  if (!isPlainObject(v)) return [path];
  const keys = Object.entries(v as Record<string, PropValue>);
  if (keys.length === 0) return [path];
  return keys.flatMap(([k, x]) => uncovered(x, `${path}.${k}`, read));
}

function describe(c: JsxChild): string {
  if (c instanceof JsxElement) return `<${c.name}>`;
  if (c instanceof JsxText) return JSON.stringify(c.value);
  return "{…}";
}

function flatten(children: readonly JsxChild[], where: string, lenient = false): JsxElement[] {
  const out: JsxElement[] = [];
  for (const c of children) {
    if (c instanceof JsxElement) out.push(c);
    else if (c instanceof JsxFragment) out.push(...flatten(c.children, where, lenient));
    else if (!lenient) throw new EmitError(`${where}: expected widget elements, found ${describe(c)}`);
    else out.push(new JsxElement("(text)", [], [c]));
  }
  return out;
}

/** A prop value as JSON (JSX is not allowed where a literal is expected). */
function json(v: PropValue, where: string): JsonValue {
  if (v instanceof JsxElement || v instanceof JsxFragment) throw new EmitError(`${where}: expected a literal value, got JSX`);
  if (Array.isArray(v)) return v.map((x) => json(x, where));
  if (isPlainObject(v)) {
    const out: Record<string, JsonValue> = {};
    for (const [k, x] of Object.entries(v as Record<string, PropValue>)) out[k] = json(x, where);
    return out;
  }
  return v as JsonValue;
}

/** Every named element of a TSX tree, JSX inside prop values (a column's `content`) included. */
function namedElements(root: JsxElement): Map<string, JsxElement> {
  const out = new Map<string, JsxElement>();
  const value = (v: unknown): void => {
    if (v instanceof JsxElement) node(v);
    else if (v instanceof JsxFragment) v.children.forEach(value);
    else if (v instanceof JsxExpression) value(v.value);
    else if (Array.isArray(v)) v.forEach(value);
    else if (isPlainObject(v)) Object.values(v).forEach(value);
  };
  const node = (el: JsxElement): void => {
    const n = el.prop("name");
    if (typeof n === "string" && !out.has(n)) out.set(n, el);
    for (const [, v] of el.props) value(v);
    el.children.forEach(value);
  };
  node(root);
  return out;
}

/** How alike two list items are: the number of keys with equal values (1 / 0 for non-objects). */
/**
 * A copy of a template whose holes read another `objects` position: every `$tsx` starting with
 * `from` reads `to` + the rest instead. Port mode only (see `Emitter.reorderedTemplates`) — a hole
 * carries the ABSOLUTE prop path (`columns.1.exportValue`), so a template moved to another index
 * would otherwise keep reading the index it was seeded at.
 */
export function retargetHoles(t: Template, from: string, to: string): Template {
  if (from === to) return t;
  if (isHole(t)) {
    if (!t.$tsx.startsWith(from)) return t;
    // Every key is carried, in order — a hole also holds `pin` and any residue the sidecar kept.
    const out: Record<string, JsonValue> = {};
    for (const [k, x] of Object.entries(t)) if (x !== undefined) out[k] = x;
    out.$tsx = `${to}${t.$tsx.slice(from.length)}`;
    return out;
  }
  if (isMacroHole(t) || isChildHole(t)) return t;
  if (Array.isArray(t)) return t.map((x) => retargetHoles(x, from, to));
  if (isPlainObject(t)) {
    const out: Record<string, JsonValue> = {};
    for (const [k, x] of Object.entries(t)) out[k] = retargetHoles(x as Template, from, to) as JsonValue;
    return out;
  }
  return t;
}

function likeness(a: PropValue | undefined, b: PropValue | undefined): number {
  if (!isPlainObject(a) || !isPlainObject(b)) return deepEqual(a, b) ? 1 : 0;
  const ao = a as Record<string, PropValue>;
  const bo = b as Record<string, PropValue>;
  return Object.keys(ao).filter((k) => Object.prototype.hasOwnProperty.call(bo, k) && deepEqual(ao[k], bo[k])).length;
}

class Emitter {
  readonly used = new Set<string>();
  readonly sidecar: Sidecar;
  private readonly seeded: Map<string, JsxElement> | undefined;
  private readonly allowListReorder: boolean;

  constructor(sidecar: Sidecar, options: EmitOptions) {
    this.sidecar = sidecar;
    this.seeded = options.seedRoot ? namedElements(options.seedRoot) : undefined;
    this.allowListReorder = options.allowListReorder === true;
  }

  widget(el: JsxElement): JsonValue {
    const name = el.prop("name");
    if (typeof name !== "string") throw new EmitError(`<${el.name}> has no literal name prop`);
    if (name.startsWith("$")) throw new EmitError(`<${el.name} name="${name}">: widget names cannot start with "$"`);
    const template = this.sidecar[name] as Template | undefined;
    if (template === undefined || template === null) throw new MissingSidecarEntry(`<${el.name} name="${name}">: the sidecar has no entry "${name}"`);
    if (this.used.has(name)) throw new EmitError(`two elements are named "${name}"`);
    this.used.add(name);
    if (!isPlainObject(template)) throw new EmitError(`sidecar entry "${name}" is not an object`);
    const reader = new PropReader(el);
    let rules: Readonly<Record<string, Rule>> | undefined;
    if (el.name === "Unmodelled") {
      reader.markRead("type");
      const type = el.prop("type");
      if (type !== typeLabel(template as Record<string, unknown>)) {
        throw new EmitError(`<Unmodelled name="${name}">: type "${String(type)}" does not match the sidecar's ${typeLabel(template as Record<string, unknown>)}`);
      }
    } else {
      const spec = specForComponent(el.name);
      if (!spec) throw new EmitError(`<${el.name} name="${name}">: ${el.name} is not a component the translator knows`);
      const t = template as Record<string, unknown>;
      if (t.$Type !== spec.$Type || (spec.widgetId !== undefined && t.widgetId !== spec.widgetId)) {
        throw new EmitError(`<${el.name} name="${name}">: the sidecar entry is a ${typeLabel(t)}, not a ${spec.widgetId ?? spec.$Type}`);
      }
      rules = spec.keys; // seed built the template from exactly these rules (./seed.ts `object`)
    }
    const out = this.fill(template, reader, rules, "");
    reader.assertAllRead();
    return out === DROP ? null : out;
  }

  /**
   * Fills a template. `rules` / `prefix`: the spec rules the template was seeded with and the prop
   * path of the enclosing `objects` item ("columns.0.") — they are how emit knows a list is an
   * `objects` list, whose item count and order it guards (see the header).
   */
  fill(t: Template, r: PropReader, rules?: Readonly<Record<string, Rule>>, prefix = ""): JsonValue | typeof DROP {
    if (isMacroHole(t)) {
      const m = MACROS[t.$macro];
      if (m === undefined) throw new EmitError(`unknown sidecar macro "${t.$macro}"`);
      return this.fill(m, r);
    }
    if (isChildHole(t)) return this.widget(r.child(t.$child));
    if (isHole(t)) {
      if (t.as === "widgets") return r.widgets(t.$tsx).map((c) => this.widget(c));
      const v = r.get(t.$tsx);
      try {
        return holeValue(t, v);
      } catch (e) {
        if (e instanceof EmitError) throw e;
        throw new EmitError(`${r.where()} prop ${t.$tsx}: ${(e as Error).message}`);
      }
    }
    if (Array.isArray(t)) {
      const out: JsonValue[] = [];
      for (const x of t) {
        const v = this.fill(x, r);
        if (v !== DROP) out.push(v);
      }
      return out;
    }
    if (isPlainObject(t)) {
      const out: Record<string, JsonValue> = {};
      const added = prefix !== "" && rules ? this.addedItemKeys(t as Record<string, Template>, r, rules, prefix) : new Map<string, JsonValue>();
      const pending = [...added.keys()];
      const flushBefore = (k: string | undefined) => {
        // A key the TSX added goes where the model would have stored it: the rules are in the widget
        // definition's order, which is the order the model stores an item's properties in.
        const order = Object.keys(rules ?? {});
        while (pending.length > 0 && (k === undefined || order.indexOf(pending[0]!) < order.indexOf(k))) {
          const a = pending.shift()!;
          out[a] = added.get(a)!;
        }
      };
      for (const [k, x] of Object.entries(t)) {
        flushBefore(k);
        const rule = rules?.[k];
        let v: JsonValue | typeof DROP;
        if (rule?.t === "object" && isPlainObject(x) && !isHole(x) && !isMacroHole(x)) v = this.fill(x as Template, r, rule.keys, prefix);
        else if (rule?.t === "objects" && Array.isArray(x)) v = this.objects(x, r, rule, prefix);
        else v = this.fill(x as Template, r);
        if (v !== DROP) out[k] = v;
      }
      flushBefore(undefined);
      return out;
    }
    return t;
  }

  /**
   * The keys of an `objects` item (a Data grid 2 column) that the TSX SETS but the model item does
   * not have yet, each already converted to its model value, in rule (= definition) order.
   *
   * The model stores an optional pluggable-widget property only once it has a value — a column with
   * no Dynamic cell class has no `columnClass` key at all (src/model/light.ts `widgetObject`: an
   * empty value is omitted). So its sidecar template has no hole for it, and until this
   * method (2026-09-23) giving a column one was refused as "a value no sidecar hole reads". Only plain
   * `prop` rules qualify — a literal-valued property the definitions name (an expression, a string,
   * an enumeration); widget slots, nested objects and attribute references still have to exist in
   * the model first, because their shape is not a single value. The hole is built exactly as seed
   * would have built it (./seed.ts `rule` → `hole`), so the value is what a re-seed would read back.
   */
  private addedItemKeys(t: Record<string, Template>, r: PropReader, rules: Readonly<Record<string, Rule>>, prefix: string): Map<string, JsonValue> {
    const out = new Map<string, JsonValue>();
    for (const [key, rule] of Object.entries(rules)) {
      if (rule.t !== "prop" || key in t) continue;
      const path = prefix + rule.prop;
      if (r.peek(path) === undefined) continue;
      const hole: Hole = { $tsx: path };
      if (rule.as) hole.as = rule.as;
      if (rule.empty !== undefined) hole.empty = rule.empty;
      if (rule.omitEmpty) hole.omitEmpty = true;
      const v = holeValue(hole, r.get(path));
      if (v !== DROP) out.set(key, v);
    }
    return out;
  }

  /** An `objects` list: exactly the model's item count, in the seed-time order; item i fills template i. */
  private objects(items: Template[], r: PropReader, rule: Extract<Rule, { t: "objects" }>, prefix: string): JsonValue[] {
    const path = `${prefix}${rule.prop}`;
    const v = r.peek(path);
    if (v !== undefined && !Array.isArray(v)) throw new EmitError(`${r.where()}: prop ${path} must be a list of items, got ${JSON.stringify(v)}`);
    const n = v === undefined ? 0 : v.length;
    const unsupported = "adding, removing or reordering the items of a pluggable widget's list property (a Data Grid 2 column) is not supported: each item is matched to its model template by position, and no proven pg_patch_page remove / add op exists for such items — do it in Studio Pro, then re-pull the fixture";
    if (n !== items.length) throw new EmitError(`${r.where()}: ${path} has ${n} item(s), the model has ${items.length} — ${unsupported}`);
    let templates = items;
    if (v !== undefined) {
      this.assertSameOrder(r, path, v, unsupported);
      const moved = this.reorderedTemplates(r, path, v, items);
      if (moved) templates = moved;
      // The list rule reads these itself (finding 15: an unread [] / {} is not covered).
      if (v.length === 0) r.markRead(path);
      v.forEach((x, i) => {
        if (isPlainObject(x) && Object.keys(x).length === 0) r.markRead(`${path}.${i}`);
      });
    }
    return templates.map((item, i) => {
      const out = this.fill(item, r, rule.keys, `${path}.${i}.`);
      if (out === DROP) throw new EmitError(`${r.where()}: ${path}.${i} emitted nothing`);
      return out;
    });
  }

  /**
   * **Port mode only.** The templates permuted to follow a REORDER of the TSX's list items, or
   * undefined when nothing moved (or when the move cannot be read unambiguously).
   *
   * `objects` items are matched to their sidecar template by POSITION, which is why a reorder is
   * refused outside port mode: item 1's props would be poured into item 0's template. A Data Grid 2
   * column's shape really does differ from its neighbour's (Project_Overview's columns 0 and 1 carry
   * `exportValue` and `tooltip` respectively), so a positional emit of a swapped TSX fails loudly
   * rather than silently — good, but it also means the port must do the matching properly.
   *
   * With the seed-time TSX (`seedRoot`) the permutation is readable: TSX item i is the seed-time
   * item it shares the most prop values with (`likeness`). When that is a bijection, each TSX item
   * fills the template of the seed-time item it IS, and the emitted list comes out in TSX order —
   * which is exactly the reorder a whole-page root replace carries (§3a / U1). When it is not a
   * bijection the move is ambiguous and nothing is permuted: the positional emit then reports what
   * does not fit.
   */
  private reorderedTemplates(r: PropReader, path: string, v: readonly PropValue[], items: Template[]): Template[] | undefined {
    if (!this.allowListReorder) return undefined;
    const name = r.el.prop("name");
    const seedEl = typeof name === "string" ? this.seeded?.get(name) : undefined;
    const before = seedEl ? valueAt(seedEl, path) : undefined;
    if (!Array.isArray(before) || before.length !== v.length || before.length !== items.length) return undefined;
    const from: number[] = new Array<number>(v.length).fill(-1);
    const taken = new Set<number>();
    const claim = (i: number, j: number) => {
      from[i] = j;
      taken.add(j);
    };
    // 1. exact matches, the item that stayed put first — a pure reorder is settled here.
    v.forEach((item, i) => {
      if (!taken.has(i) && deepEqual(item, before[i])) claim(i, i);
    });
    v.forEach((item, i) => {
      if (from[i] >= 0) return;
      const j = before.findIndex((b, k) => !taken.has(k) && deepEqual(item, b));
      if (j >= 0) claim(i, j);
    });
    // 2. an item that also CHANGED: the free seed-time item it resembles most. Greedy, and only on
    //    a real resemblance (score 0 is no evidence at all).
    const pairs: Array<{ i: number; j: number; s: number }> = [];
    from.forEach((j, i) => {
      if (j >= 0) return;
      before.forEach((b, k) => {
        if (!taken.has(k)) pairs.push({ i, j: k, s: likeness(v[i], b) });
      });
    });
    pairs.sort((x, y) => y.s - x.s || Math.abs(x.i - x.j) - Math.abs(y.i - y.j) || x.i - y.i);
    for (const p of pairs) {
      if (from[p.i] >= 0 || taken.has(p.j) || p.s === 0) continue;
      claim(p.i, p.j);
    }
    if (from.some((j) => j < 0)) return undefined; // ambiguous: leave it positional and let the coverage check speak
    if (from.every((j, i) => j === i)) return undefined; // nothing moved
    // A hole carries the ABSOLUTE prop path it reads ("columns.1.exportValue"), so moving a template
    // is not enough: its holes must read the position it now sits at.
    return from.map((j, i) => retargetHoles(items[j]!, `${path}.${j}.`, `${path}.${i}.`));
  }

  /** With the seed-time TSX: an item that matches another position's seed-time item better than its own is a reorder. */
  private assertSameOrder(r: PropReader, path: string, v: readonly PropValue[], unsupported: string): void {
    if (this.allowListReorder) return; // port mode: a root replace can express a reorder (§3a, U1)
    const name = r.el.prop("name");
    const seedEl = typeof name === "string" ? this.seeded?.get(name) : undefined;
    const before = seedEl ? valueAt(seedEl, path) : undefined;
    if (!Array.isArray(before) || before.length !== v.length) return;
    v.forEach((item, i) => {
      if (deepEqual(item, before[i])) return;
      const own = likeness(item, before[i]);
      let best = -1;
      let bestScore = own;
      before.forEach((b, j) => {
        if (j === i) return;
        const s = likeness(item, b);
        if (s > bestScore) {
          best = j;
          bestScore = s;
        }
      });
      if (best >= 0) {
        throw new EmitError(`${r.where()}: ${path}.${i} now matches the seed-time ${path}.${best} (${bestScore} equal keys) better than its own seed-time value (${own}) — a reorder? ${unsupported}`);
      }
    });
  }

  page(root: JsxElement): JsonValue {
    if (root.name !== "MirrorRuntime") throw new EmitError(`a page's root must be <MirrorRuntime>, found <${root.name}>`);
    const kids = flatten(root.children, "<MirrorRuntime>");
    if (kids.length !== 1) throw new EmitError(`<MirrorRuntime> must hold exactly one layout element, found ${kids.length}`);
    const layoutEl = kids[0]!;
    const template = this.sidecar.$page;
    if (!isPlainObject(template)) throw new EmitError("the sidecar has no $page template");
    const layout = (template as Record<string, unknown>).layout;
    if (typeof layout === "string") {
      const known = LAYOUTS[layout];
      if (!known || known.component !== layoutEl.name) throw new EmitError(`layout ${layout} is <${known?.component ?? "?"}>, the TSX has <${layoutEl.name}>`);
    } else if (layoutEl.name !== "Unmodelled" || layoutEl.prop("type") !== "Layout") {
      throw new EmitError(`the sidecar's layout is unmodelled; the TSX must use <Unmodelled type="Layout">, found <${layoutEl.name}>`);
    }
    const reader = new PropReader(layoutEl);
    if (layoutEl.name === "Unmodelled") reader.markRead("type");
    const out = this.fill(template as Template, reader);
    reader.assertAllRead();
    return out === DROP ? null : out;
  }
}

/** Emits model JSON from a parsed root element and its sidecar. */
export function emitFromRoot(root: JsxElement, sidecar: Sidecar, options: EmitOptions = {}): EmitResult {
  const meta = sidecar.$sidecar;
  if (!meta || meta.format !== SIDECAR_FORMAT) throw new EmitError(`not a ${SIDECAR_FORMAT} sidecar`);
  const e = new Emitter(sidecar, options);
  const json = meta.kind === "page" ? e.page(root) : e.widget(root);
  const unused = Object.keys(sidecar).filter((k) => !k.startsWith("$") && !e.used.has(k));
  return { json, unused };
}

/** Emits model JSON from TSX source text and its sidecar. */
export function emit(tsx: string, sidecar: Sidecar, file = "<tsx>", options: EmitOptions = {}): EmitResult {
  return emitFromRoot(parseModule(tsx, file).root, sidecar, options);
}
