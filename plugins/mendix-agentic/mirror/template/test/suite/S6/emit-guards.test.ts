// @vitest-environment node
/**
 * S6 — emit's guards against edits the model JSON would silently get wrong (Gate 3 findings 1, 2, 15):
 *
 *   objects lists   a pluggable widget's list property (a Data Grid 2's `columns`) is matched to its
 *                   sidecar templates BY POSITION, so an item added, removed or (given the seed-time
 *                   TSX) reordered in the TSX would put one column's values into another's template —
 *                   refused, until a proven remove / add op exists for such items;
 *   Unmodelled      an <Unmodelled> widget's nested widgets sit at fixed places in its model JSON and
 *                   are found by NAME, so reordering them in the TSX is refused, not ignored;
 *   coverage        an empty array or object in a prop, or in `raw`, counts as said only when a hole
 *                   read it — `colour={[]}` is an error, not silently dropped.
 * Each case has its control: the unedited pair round-trips, and an in-place edit still emits.
 */
import { describe, expect, it } from "vitest";
import { check, emit, emitFromRoot, EmitError, firstDifference, parseModule, seed, type JsonValue } from "../../../translator/index.ts";
import { ACCOUNT_OVERVIEW, corpusFile, defs, fixtureJson, unmodelledWithChildren } from "./helpers.ts";

const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const PO = ACCOUNT_OVERVIEW.page;
const PO_FIXTURE = ACCOUNT_OVERVIEW.fixture;
/** The shipped Account_Overview's Data grid 2 (./shipped.ts): 8 columns, the last (the action column) has no filter. */
const GRID = "dataGrid21";
const COLS = 8;

/** The index range [start, end) of the `n`-th (0-based) top-level item of the `columns={[` array. */
function columnSpan(tsx: string, n: number): [number, number] {
  const open = tsx.indexOf("columns={[");
  if (open < 0) throw new Error("no columns prop");
  let i = open + "columns={[".length;
  let item = -1;
  let depth = 0;
  let start = -1;
  for (; i < tsx.length; i++) {
    const ch = tsx[i]!;
    if (ch === "{" || ch === "(" || ch === "[") {
      if (depth === 0 && ch === "{") {
        item++;
        if (item === n) start = i;
      }
      depth++;
    } else if (ch === "}" || ch === ")" || ch === "]") {
      if (depth === 0) break; // the array's own "]"
      depth--;
      if (depth === 0 && item === n) {
        let end = i + 1;
        while (/[\s,]/.test(tsx[end]!)) end++;
        return [start, end];
      }
    }
  }
  throw new Error(`no column ${n}`);
}

const deleteColumn = (tsx: string, n: number) => {
  const [a, b] = columnSpan(tsx, n);
  return tsx.slice(0, a) + tsx.slice(b);
};

const swapColumns = (tsx: string, x: number, y: number) => {
  const [a1, b1] = columnSpan(tsx, x);
  const [a2, b2] = columnSpan(tsx, y);
  const one = tsx.slice(a1, b1);
  const two = tsx.slice(a2, b2);
  return tsx.slice(0, a1) + two + tsx.slice(b1, a2) + one + tsx.slice(b2);
};

/** Account_Overview with the grid's columns 5 and 6 made widget-free (no filter): VALUE-ONLY items. */
function valueOnlyColumns(): JsonValue {
  const json = copy(fixtureJson(PO_FIXTURE)) as JsonValue;
  const find = (v: unknown): Record<string, JsonValue> | undefined => {
    if (Array.isArray(v)) return v.map(find).find(Boolean);
    if (v && typeof v === "object") {
      const o = v as Record<string, JsonValue>;
      if (o.name === GRID) return o;
      return Object.values(o).map(find).find(Boolean);
    }
    return undefined;
  };
  const cols = (find(json)!.object as Record<string, JsonValue>).columns as Array<Record<string, JsonValue>>;
  cols[5]!.filter = [];
  cols[6]!.filter = [];
  return json;
}

describe("finding 1: a pluggable widget's list items (Data Grid 2 columns) cannot be added, removed or reordered in the TSX", () => {
  it("CONTROL: the seeded Account_Overview round-trips, and an in-place header edit emits exactly that change", () => {
    const json = fixtureJson(PO_FIXTURE);
    const s = seed(json, { page: PO, designDefinitions: defs });
    expect(check(json, s, s.tsx, copy(s.sidecar)).ok).toBe(true);
    const edited = s.tsx.replace('header: "Full name",', 'header: "Name",');
    const out = emit(edited, copy(s.sidecar), "x.tsx", { seedRoot: parseModule(s.tsx).root }).json;
    expect(firstDifference(out, json as JsonValue)?.path).toMatch(/\.object\.columns\[0\]\.ct:header\.t:template\.translations\[0\]\.text$/);
  });

  it("deleting the LAST column is refused (it used to emit a bare `{$Type, content: [], filter: []}` in its place)", () => {
    const json = fixtureJson(PO_FIXTURE);
    const s = seed(json, { page: PO, designDefinitions: defs });
    const edited = deleteColumn(s.tsx, COLS - 1);
    expect(edited).not.toBe(s.tsx);
    expect(() => emit(edited, copy(s.sidecar))).toThrow(EmitError);
    expect(() => emit(edited, copy(s.sidecar))).toThrow(/dataGrid21.*columns has 7 item\(s\), the model has 8/);
  });

  it("deleting a MIDDLE value-only column is refused (every later column would shift into its neighbour's template)", () => {
    const json = valueOnlyColumns();
    const s = seed(json, { page: PO, designDefinitions: defs });
    expect(check(json, s, s.tsx, copy(s.sidecar)).ok).toBe(true); // control
    expect(() => emit(deleteColumn(s.tsx, 5), copy(s.sidecar))).toThrow(/columns has 7 item\(s\), the model has 8/);
  });

  it("adding a column — even an empty `{}` — is refused", () => {
    const json = fixtureJson(PO_FIXTURE);
    const s = seed(json, { page: PO, designDefinitions: defs });
    const [, end] = columnSpan(s.tsx, COLS - 1);
    const edited = `${s.tsx.slice(0, end)}{},\n${s.tsx.slice(end)}`;
    expect(() => emit(edited, copy(s.sidecar))).toThrow(/columns has 9 item\(s\), the model has 8/);
  });

  it("SWAPPING two value-only columns is refused when emit is given the seed-time TSX (as patch and reconcile give it)", () => {
    const json = valueOnlyColumns();
    const s = seed(json, { page: PO, designDefinitions: defs });
    const edited = swapColumns(s.tsx, 5, 6);
    expect(edited).not.toBe(s.tsx);
    const seedRoot = parseModule(s.tsx).root;
    expect(() => emitFromRoot(parseModule(edited).root, copy(s.sidecar), { seedRoot })).toThrow(/columns\.5 now matches the seed-time columns\.6/);
    // control: an in-place edit of one of them (its header) is not a reorder
    const inPlace = s.tsx.replace('header: "Local",', 'header: "Is local",');
    expect(inPlace).not.toBe(s.tsx);
    expect(() => emitFromRoot(parseModule(inPlace).root, copy(s.sidecar), { seedRoot })).not.toThrow();
  });
});

describe("finding 2: reordering an <Unmodelled> widget's children is refused, not ignored", () => {
  // A SYNTHETIC marker with nested widgets (helpers.ts): a custom widget with a widget id no
  // library will ever have, around two real text boxes.
  const json = unmodelledWithChildren();
  const s = seed(json, { designDefinitions: defs });
  /** The whole `<Tag … />` or `<Tag …>…</Tag>` element of the child named `name`. */
  const block = (name: string) => {
    const at = s.tsx.indexOf(`name="${name}"`);
    const start = s.tsx.lastIndexOf("<", s.tsx.lastIndexOf("<", at));
    const tag = /^<([A-Za-z]+)/.exec(s.tsx.slice(start))![1]!;
    const close = s.tsx.indexOf(`</${tag}>`, at);
    const selfClose = s.tsx.indexOf("/>", at);
    const end = close >= 0 && (selfClose < 0 || close < selfClose) ? close + `</${tag}>`.length : selfClose + 2;
    return s.tsx.slice(start, end);
  };

  it("CONTROL: the subtree round-trips; textBox6 and textBox9 are the marker's children", () => {
    expect(check(json, s, s.tsx, copy(s.sidecar)).ok).toBe(true);
    const marker = s.tsx.indexOf('<Unmodelled type="test.only.NeverModelled" name="neverModelled1">');
    expect(marker).toBeGreaterThanOrEqual(0);
    expect(s.tsx.indexOf('name="textBox6"')).toBeGreaterThan(marker);
    expect(s.tsx.indexOf('name="textBox9"')).toBeGreaterThan(s.tsx.indexOf('name="textBox6"'));
  });

  it("swapping the marker's two children is an EmitError naming both orders", () => {
    const b1 = block("textBox6");
    const b2 = block("textBox9");
    const swapped = s.tsx.replace(b1, "@@B1@@").replace(b2, b1).replace("@@B1@@", b2);
    expect(swapped.indexOf('name="textBox9"')).toBeLessThan(swapped.indexOf('name="textBox6"'));
    const o = check(json, s, swapped, copy(s.sidecar));
    expect(o.ok).toBe(false);
    expect(o.error).toMatch(/<Unmodelled name="neverModelled1">: its children are in another order .*textBox9.*textBox6/);
  });
});


/** Replaces exactly one occurrence of `find` after the first occurrence of `anchor`. */
function editAfter(src: string, anchor: string, find: string, replace: string): string {
  const a = src.indexOf(anchor);
  if (a < 0) throw new Error(`anchor not found: ${anchor}`);
  const i = src.indexOf(find, a);
  if (i < 0) throw new Error(`"${find}" not found after ${anchor}`);
  return src.slice(0, i) + replace + src.slice(i + find.length);
}

describe("finding 15: an empty array or object counts as said only when a hole read it", () => {
  // The shipped Account_Overview's page title, a <Text name="label1"> with raw={{ tabIndex: 0, nativeTextStyle: "Text" }}.
  const f = corpusFile(ACCOUNT_OVERVIEW.fixture);
  const s = seed(f.json, { page: ACCOUNT_OVERVIEW.page, designDefinitions: defs });
  const RAW = 'raw={{ tabIndex: 0, nativeTextStyle: "Text" }}';

  it("an unknown prop holding [] is an error", () => {
    const o = check(f.json, s, s.tsx.replace('name="label1"', 'name="label1" colour={[]}'), copy(s.sidecar));
    expect(o.error).toMatch(/label1.*prop colour has a value no sidecar hole reads \(colour\)/);
  });

  it("CONTROL: an unknown prop holding {} was already an error", () => {
    const o = check(f.json, s, s.tsx.replace('name="label1"', 'name="label1" colour={{}}'), copy(s.sidecar));
    expect(o.error).toMatch(/label1.*prop "colour" has no place in the model JSON/);
  });

  it("a new raw key holding [] or {} is an error", () => {
    for (const v of ["[]", "{}"]) {
      const edited = editAfter(s.tsx, 'name="label1"', RAW, `raw={{ tabIndex: 0, nativeTextStyle: "Text", newKey: ${v} }}`);
      expect(edited).not.toBe(s.tsx);
      expect(check(f.json, s, edited, copy(s.sidecar)).error).toMatch(/raw has a key no sidecar hole reads \(raw\.newKey\)/);
    }
  });

  it("CONTROL: the unedited page still round-trips", () => {
    expect(check(f.json, s, s.tsx, copy(s.sidecar)).ok).toBe(true);
  });
});
