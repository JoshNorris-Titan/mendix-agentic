/**
 * S6 negative controls — the round-trip check is not vacuous:
 * - dropping ANY one sidecar entry (every widget entry and `$page`, in every shipped page and every
 *   file of this app's corpus) fails;
 * - dropping any one key of any widget template (the literal residue the TSX does not carry) fails;
 * - changing any one literal prop value in the TSX fails — every literal of the three shipped pages
 *   (a form page, a nested-data-view form, a tab-and-grid page) and of one page of this app's corpus,
 *   each mutated alone, plus edits made to the TSX source text itself;
 * - adding a prop the sidecar has no place for is refused, not silently dropped;
 * - key order counts: swapping two keys of a template fails.
 */
import { describe, expect, it } from "vitest";
import type { CorpusFile } from "../../../translator/corpus.ts";
import { check, emitFromRoot, firstDifference, JsxElement, JsxExpression, JsxFragment, JsxText, parseModule, seed, type JsonValue, type PropValue, type Sidecar } from "../../../translator/index.ts";
import { notHere } from "../support/not-here.ts";
import { ACCOUNT_EDIT, ACCOUNT_NEW, ACCOUNT_OVERVIEW, corpus, corpusFile, corpusPageName, defs, SHIPPED_FILES } from "./helpers.ts";

function fails(json: unknown, root: JsxElement, sidecar: Sidecar): boolean {
  try {
    const out = emitFromRoot(root, sidecar);
    return firstDifference(out.json, json as JsonValue) !== undefined;
  } catch {
    return true;
  }
}

const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * The exhaustive controls re-emit a page once per template key / per literal (thousands of emits,
 * CPU-bound): measured 2.0 s (keys) and 4.4–5+ s (literals) alone, more under the full suite. The work
 * is deterministic and bounded — a timeout sized for it, not a retry.
 */
const EXHAUSTIVE_TIMEOUT = 60_000;

/** Every literal leaf in the tree, as a function that returns a copy of the root with that one leaf mutated. */
function literalMutations(root: JsxElement): Array<{ where: string; mutate: () => JsxElement }> {
  const out: Array<{ where: string; mutate: () => JsxElement }> = [];
  const mutateValue = (v: string | number | boolean | null): string | number | boolean | null =>
    typeof v === "string" ? `${v}X` : typeof v === "number" ? v + 1 : typeof v === "boolean" ? !v : "X";

  // Build a path-addressed rewrite: walk and collect paths, then re-walk to rewrite one.
  type Path = Array<string | number>;
  const leaves: Array<{ path: Path; where: string }> = [];
  const visitValue = (v: PropValue, path: Path, where: string) => {
    if (v instanceof JsxElement || v instanceof JsxFragment) visitNode(v, path, where);
    else if (Array.isArray(v)) v.forEach((x, i) => visitValue(x, [...path, i], `${where}[${i}]`));
    else if (v !== null && typeof v === "object") Object.entries(v).forEach(([k, x]) => visitValue(x as PropValue, [...path, k], `${where}.${k}`));
    else leaves.push({ path, where });
  };
  const visitNode = (n: JsxElement | JsxFragment, path: Path, where: string) => {
    const here = n instanceof JsxElement ? `${where}<${n.name} ${String(n.prop("name") ?? "")}>` : `${where}<>`;
    if (n instanceof JsxElement) {
      n.props.forEach(([k, v], i) => {
        if (n.name === "MirrorRuntime") return; // the page name is not model data
        if (k === "name") return; // the sidecar key: a rename is covered by "dropping an entry"
        visitValue(v, [...path, "props", i, 1], `${here}.${k}`);
      });
    }
    n.children.forEach((c, i) => {
      if (c instanceof JsxText) leaves.push({ path: [...path, "children", i, "value"], where: `${here} text` });
      else if (c instanceof JsxExpression) visitValue(c.value, [...path, "children", i, "value"], `${here} {…}`);
      else visitNode(c, [...path, "children", i], here);
    });
  };
  visitNode(root, [], "");

  const cloneNode = (n: unknown): unknown => {
    if (n instanceof JsxElement) return new JsxElement(n.name, n.props.map(([k, v]) => [k, cloneNode(v)] as [string, PropValue]), n.children.map((c) => cloneNode(c) as never));
    if (n instanceof JsxFragment) return new JsxFragment(n.children.map((c) => cloneNode(c) as never));
    if (n instanceof JsxText) return new JsxText(n.value);
    if (n instanceof JsxExpression) return new JsxExpression(cloneNode(n.value) as PropValue);
    if (Array.isArray(n)) return n.map(cloneNode);
    if (n !== null && typeof n === "object") return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, cloneNode(v)]));
    return n;
  };
  for (const leaf of leaves) {
    out.push({
      where: leaf.where,
      mutate: () => {
        const r = cloneNode(root) as JsxElement;
        let target: Record<string | number, unknown> = r as unknown as Record<string | number, unknown>;
        for (const step of leaf.path.slice(0, -1)) target = target[step] as Record<string | number, unknown>;
        const last = leaf.path[leaf.path.length - 1]!;
        target[last] = mutateValue(target[last] as string | number | boolean | null);
        return r;
      },
    });
  }
  return out;
}

function templateKeyCount(sidecar: Sidecar): number {
  let n = 0;
  for (const [name, template] of Object.entries(sidecar)) {
    if (name === "$sidecar" || !template || typeof template !== "object" || Array.isArray(template)) continue;
    n += Object.keys(template).length;
  }
  return n;
}

/**
 * One page of this app's corpus for the exhaustive controls: the SMALLEST page (by its JSON) with
 * more than 20 template keys and more than 20 literals, so the run stays bounded on any app.
 */
const appPage: CorpusFile | undefined = [...corpus.files]
  .filter((f) => f.kind === "page")
  .sort((a, b) => JSON.stringify(a.json).length - JSON.stringify(b.json).length)
  .find((f) => {
    const s = seed(f.json, { page: corpusPageName(f), designDefinitions: defs });
    return templateKeyCount(s.sidecar) > 20 && literalMutations(parseModule(s.tsx).root).length > 20;
  });
const NO_APP_PAGE = "this app's corpus has no page with more than 20 template keys and 20 literals";

const EXHAUSTIVE: Array<{ label: string; file: () => CorpusFile | undefined }> = [
  ...[ACCOUNT_EDIT, ACCOUNT_NEW, ACCOUNT_OVERVIEW].map((p) => ({ label: p.fixture, file: () => corpusFile(p.fixture) })),
  { label: `this app's page ${appPage?.path ?? "(none)"}`, file: () => appPage },
];

describe("dropping one sidecar entry fails the round-trip", () => {
  it("this app's corpus has files to check", (ctx) => {
    if (corpus.files.length === 0) return notHere(ctx, "this app's corpus is empty (no fixtures/model page yet); the shipped pages are still checked");
    expect(corpus.files.length).toBeGreaterThan(0);
  });

  for (const f of [...SHIPPED_FILES, ...corpus.files]) {
    it(`${f.path}: each of its entries`, () => {
      const s = seed(f.json, { page: corpusPageName(f), designDefinitions: defs });
      const root = parseModule(s.tsx).root;
      const keys = Object.keys(s.sidecar).filter((k) => k !== "$sidecar");
      expect(keys.length).toBeGreaterThan(0);
      expect(fails(f.json, root, copy(s.sidecar))).toBe(false); // the intact pair round-trips
      const survivors = keys.filter((k) => {
        const sc = copy(s.sidecar);
        delete sc[k];
        return !fails(f.json, root, sc);
      });
      expect(survivors).toEqual([]);
    });
  }
});

describe("dropping one key of a widget template fails the round-trip", () => {
  for (const { label, file } of EXHAUSTIVE) {
    it(`${label}: every key of every template`, (ctx) => {
      const f = file();
      if (!f) return notHere(ctx, NO_APP_PAGE);
      const s = seed(f.json, { page: corpusPageName(f), designDefinitions: defs });
      const root = parseModule(s.tsx).root;
      let tried = 0;
      const survivors: string[] = [];
      for (const [name, template] of Object.entries(s.sidecar)) {
        if (name === "$sidecar" || !template || typeof template !== "object" || Array.isArray(template)) continue;
        for (const key of Object.keys(template)) {
          const sc = copy(s.sidecar);
          delete (sc[name] as Record<string, unknown>)[key];
          tried++;
          if (!fails(f.json, root, sc)) survivors.push(`${name}.${key}`);
        }
      }
      expect(tried).toBeGreaterThan(20);
      expect(survivors).toEqual([]);
    }, EXHAUSTIVE_TIMEOUT);
  }
});

describe("changing one TSX literal fails the round-trip", () => {
  for (const { label, file } of EXHAUSTIVE) {
    it(`${label}: every literal prop value and caption, one at a time`, (ctx) => {
      const f = file();
      if (!f) return notHere(ctx, NO_APP_PAGE);
      const s = seed(f.json, { page: corpusPageName(f), designDefinitions: defs });
      const root = parseModule(s.tsx).root;
      const mutations = literalMutations(root);
      expect(mutations.length).toBeGreaterThan(20);
      const survivors = mutations.filter((m) => !fails(f.json, m.mutate(), copy(s.sidecar))).map((m) => m.where);
      expect(survivors).toEqual([]);
    }, EXHAUSTIVE_TIMEOUT);
  }

  it("an edit to the TSX source text itself: buttonStyle Success → Danger on Account_Edit.saveButton1", () => {
    const f = corpusFile(ACCOUNT_EDIT.fixture);
    const s = seed(f.json, { page: ACCOUNT_EDIT.page, designDefinitions: defs });
    expect(check(f.json, s, s.tsx, copy(s.sidecar)).ok).toBe(true);
    const edited = s.tsx.replace('buttonStyle="Success"', 'buttonStyle="Danger"');
    expect(edited).not.toBe(s.tsx);
    const o = check(f.json, s, edited, copy(s.sidecar));
    expect(o.ok).toBe(false);
    expect(o.difference!.path).toMatch(/footerWidgets\[0\]\.buttonStyle$/);
    expect(o.emitted!.json).toBeDefined();
  });

  it("a class edit reaches exactly that widget's appearance.class", () => {
    const f = corpusFile(ACCOUNT_EDIT.fixture);
    const s = seed(f.json, { page: ACCOUNT_EDIT.page, designDefinitions: defs });
    const edited = s.tsx.replace('class="alert alert-warning"', 'class="alert"');
    expect(edited).not.toBe(s.tsx);
    const o = check(f.json, s, edited, copy(s.sidecar));
    expect(o.difference?.path).toBe(".widgets[0].widgets[0].rows[0].columns[0].widgets[0].widgets[0].appearance.class");
    expect(o.difference?.a).toBe("alert");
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

describe("the TSX cannot say what the model would lose", () => {
  /** Account_Overview's page title: `<Text name="label1" … raw={{ tabIndex: 0, nativeTextStyle: "Text" }}>Account Overview</Text>`. */
  const overview = () => {
    const f = corpusFile(ACCOUNT_OVERVIEW.fixture);
    return { f, s: seed(f.json, { page: ACCOUNT_OVERVIEW.page, designDefinitions: defs }) };
  };

  it("a prop with no sidecar hole is an error, not silently dropped", () => {
    const { f, s } = overview();
    const edited = s.tsx.replace('name="label1"', 'name="label1" visible="false"');
    expect(edited).not.toBe(s.tsx);
    const o = check(f.json, s, edited, copy(s.sidecar));
    expect(o.ok).toBe(false);
    expect(o.error).toMatch(/label1.*prop "visible" has no place in the model JSON/);
  });

  it("an extra raw key is an error", () => {
    const { f, s } = overview();
    const edited = editAfter(s.tsx, 'name="label1"', 'raw={{ tabIndex: 0, nativeTextStyle: "Text" }}', 'raw={{ tabIndex: 0, nativeTextStyle: "Text", extra: 1 }}');
    expect(edited).not.toBe(s.tsx);
    expect(check(f.json, s, edited, copy(s.sidecar)).error).toMatch(/raw has a key no sidecar hole reads \(raw\.extra\)/);
  });

  it("changing a widget's component is an error (the sidecar entry is for another type)", () => {
    const { f, s } = overview();
    const edited = s.tsx.replace(/<Text\s+name="label1"[^>]*>\s*Account Overview\s*<\/Text>/, '<Label name="label1">Account Overview</Label>');
    expect(edited).not.toBe(s.tsx);
    expect(check(f.json, s, edited, copy(s.sidecar)).error).toMatch(/Pages\$DynamicText, not a Pages\$Label/);
  });

  it("key order counts: swapping two keys of a template fails", () => {
    const f = corpusFile(ACCOUNT_EDIT.fixture);
    const s = seed(f.json, { page: ACCOUNT_EDIT.page, designDefinitions: defs });
    const sc = copy(s.sidecar);
    const t = sc.textBox6 as Record<string, unknown>;
    const { name, tabIndex, ...rest } = t;
    sc.textBox6 = { ...rest, tabIndex, name } as never;
    const o = check(f.json, s, s.tsx, sc);
    expect(o.ok).toBe(false);
    expect(o.difference!.path).toMatch(/key order/);
  });
});
