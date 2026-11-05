/**
 * S6 acceptance: emit(seed(json)) deep-equals json — object key order included — for every page the
 * suite ships (./shipped.ts) and every file of this app's corpus (translator/corpus.ts: fixtures/model,
 * fixtures/expr, fixtures/roundtrip/**\/*-before.json and `mirror.corpusFolders`), whatever it holds.
 * What the corpus holds, how many pages and which refusals it has today, is this app's fact and stays
 * in its own tests.
 */
import { existsSync, readdirSync } from "node:fs";
import { relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { EXCLUDED, roundtrip, type RoundtripOutcome } from "../../../translator/index.ts";
import { notHere } from "../support/not-here.ts";
import { ACCOUNT_EDIT, ACCOUNT_NEW, ACCOUNT_OVERVIEW, cfg, corpus, corpusFile, corpusPageName, defs, findIn, POPUP_SUCCESS, SHIPPED_FILES, unmodelledWithChildren } from "./helpers.ts";

const outcomes = new Map<string, RoundtripOutcome>();
function outcome(path: string): RoundtripOutcome {
  if (!outcomes.has(path)) {
    const f = corpusFile(path);
    outcomes.set(path, roundtrip(f.json, { page: corpusPageName(f), designDefinitions: defs }));
  }
  return outcomes.get(path)!;
}

const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Every `.json` directly in a folder, as a path from the mirror's root ("" folders are empty). */
const jsonIn = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => relative(cfg.uiRoot, resolve(dir, f)).split("\\").join("/"))
    : [];

describe("the corpus", () => {
  it("holds every fixtures/model page and every page of the corpus folders; the exclusions are exactly EXCLUDED, each with its reason", () => {
    const pages = corpus.files.filter((f) => f.kind === "page").map((f) => f.path);
    const expected = [...jsonIn(resolve(cfg.uiRoot, "fixtures", "model")), ...cfg.corpusFolders.flatMap(jsonIn)].filter((p) => EXCLUDED[p] === undefined);
    expect(pages).toEqual(expect.arrayContaining(expected));
    expect(corpus.excluded.map((e) => e.path).sort()).toEqual(Object.keys(EXCLUDED).sort());
    for (const e of corpus.excluded) expect(e.reason.length, e.path).toBeGreaterThan(20);
  });
});

describe("emit(seed(json)) deep-equals json", () => {
  it("this app's corpus has files to check", (ctx) => {
    if (corpus.files.length === 0) return notHere(ctx, "this app's corpus is empty (no fixtures/model page yet); the shipped pages are still checked");
    expect(corpus.files.length).toBeGreaterThan(0);
  });

  for (const f of [...SHIPPED_FILES, ...corpus.files]) {
    it(`${f.kind} ${f.path}`, () => {
      const o = outcome(f.path);
      expect(o.error).toBeUndefined();
      expect(o.difference).toBeUndefined();
      expect(o.ok).toBe(true);
      expect(o.emitted!.unused).toEqual([]);
      expect(o.seeded.report.designErrors).toEqual([]);
    });
  }

  it("a widget subtree (not a whole page) round-trips too", () => {
    const grid = findIn(corpusFile(ACCOUNT_OVERVIEW.fixture).json, (o) => o.name === "container1")!;
    const o = roundtrip(grid, { page: "Corpus.subtree", designDefinitions: defs });
    expect(o.seeded.kind).toBe("subtree");
    expect(o.ok).toBe(true);
  });
});

/** The honest refusals: the engine saying "I cannot reproduce this widget faithfully", never a silent drop. */
const HONEST_REFUSAL = /^(visibility on attribute .+: the attribute is not in the domain model|icon .+ is not an icon-collection icon)/;

describe("the TSX expresses what it can, the sidecar the rest", () => {
  it("the only refusals in this app's corpus are honest ones: an attribute the domain fixtures lack, a glyph icon", (ctx) => {
    if (corpus.files.length === 0) return notHere(ctx, "this app's corpus is empty");
    const refused = corpus.files.flatMap((f) => outcome(f.path).seeded.report.refused.map((r) => `${f.path} ${r.widget}: ${r.reason}`));
    expect(refused.filter((r) => !HONEST_REFUSAL.test(r.replace(/^\S+ [^:]+: /, "")))).toEqual([]);
  });

  it("an honest refusal, made on a copy of a shipped page, still round-trips (the widget keeps its JSON in the sidecar)", () => {
    const page = copy(corpusFile(ACCOUNT_EDIT.fixture).json);
    // an attribute-based visibility condition on an attribute no domain model has
    const label = findIn(page, (o) => o.name === "label4")!;
    label.conditionalVisibilitySettings = {
      $Type: "Pages$ConditionalVisibilitySettings",
      conditions: [
        { $Type: "Enumerations$Condition", attributeValue: "true", editableVisible: false },
        { $Type: "Enumerations$Condition", attributeValue: "false", editableVisible: true },
      ],
      attribute: "Sample.Order.IsClosed",
      moduleRoles: [],
      ignoreSecurity: false,
    };
    const o = roundtrip(page, { page: ACCOUNT_EDIT.page, designDefinitions: defs });
    expect(o.ok).toBe(true);
    const refused = o.seeded.report.refused;
    expect(refused.map((r) => r.widget)).toEqual(["label4"]);
    for (const r of refused) expect(r.reason).toMatch(HONEST_REFUSAL);
    expect(o.seeded.report.unmodelled).toEqual({ "Pages$Label": 1 });
  });

  it("pins only where the model's text is not canonical: non-canonical style strings and attribute-based visibility / editability", () => {
    const pinned = (files: readonly { path: string }[]) => new Set(files.flatMap((f) => outcome(f.path).seeded.report.pins.map((p) => p.prop.replace(/^rows\.\d+\.(?:columns\.\d+\.)?/, ""))));
    // the shipped pages: label4's non-canonical style, Account_Overview's two System.User.Active badges
    expect([...pinned(SHIPPED_FILES)].sort()).toEqual(["style", "visible"]);
    expect(outcome(ACCOUNT_EDIT.fixture).seeded.report.pins).toEqual([{ widget: "label4", prop: "style" }]);
    // Which props this app's corpus pins is its own fact (Ameristar's pins a caption, `children`): its own tests hold it.
  });

  it("a page of library widgets only seeds with no Unmodelled, no pins and no refusals (the shipped Account_New and PopupSuccess)", () => {
    for (const p of [ACCOUNT_NEW, POPUP_SUCCESS]) {
      const r = outcome(p.fixture).seeded.report;
      expect(r.unmodelled, p.page).toEqual({});
      expect(r.pins, p.page).toEqual([]);
      expect(r.refused, p.page).toEqual([]);
    }
  });

  it("Pages$SnippetCallWidget seeds to <SnippetCall> with its snippetCall, never inlined", () => {
    // Synthetic: a snippet call added to a shipped page's content.
    const page = copy(corpusFile(POPUP_SUCCESS.fixture).json) as { widgets: Array<{ widgets: unknown[] }> };
    page.widgets[0]!.widgets.push({
      $Type: "Pages$SnippetCallWidget",
      appearance: { $Type: "Pages$Appearance", class: "", style: "", dynamicClasses: "", designProperties: {} },
      snippetCall: { $Type: "Pages$SnippetCall", parameterMappings: [], snippet: "Sample.Snip_Example" },
      name: "snippetCall1",
      tabIndex: 0,
    });
    const o = roundtrip(page, { page: "Corpus.snippet", designDefinitions: defs });
    expect(o.ok).toBe(true);
    expect(o.seeded.report.unmodelled["Pages$SnippetCallWidget"]).toBeUndefined();
    expect(o.seeded.tsx).toMatch(/<SnippetCall\s+name="snippetCall1"/);
    expect(o.seeded.tsx).toContain('snippet: "Sample.Snip_Example"');
    const entry = Object.values(o.seeded.sidecar).find((t) => (t as { $Type?: string })?.$Type === "Pages$SnippetCallWidget") as Record<string, unknown>;
    expect(entry.snippetCall).toEqual({ $tsx: "snippetCall" }); // the TSX prop carries it; the sidecar points at it
  });

  it("widgets nested in layout-grid columns and in a data view's footer are seeded as elements; an unmodelled widget's children take the $child path", () => {
    // A layout grid is a library component: its rows and columns are not widgets (no name), so they
    // are one structured `rows` prop and the columns' widgets are JSX inside it.
    const lg = outcome(ACCOUNT_EDIT.fixture);
    expect(lg.seeded.tsx).toMatch(/<LayoutGrid\s+name="[^"]+"/);
    expect(lg.seeded.tsx).toMatch(/children: \(\s+</);
    expect(JSON.stringify(lg.seeded.sidecar)).toContain('{"$tsx":"rows.0.columns.0.children","as":"widgets"}');
    // A data view's footer widgets are a slot prop (JSX), read back through a `widgets` hole.
    expect(lg.seeded.tsx).toMatch(/<DataView\s+name="dataView1"/);
    expect(lg.seeded.tsx).toMatch(/footer=\{/);
    expect(JSON.stringify(lg.seeded.sidecar.dataView1)).toContain('"as":"widgets"');
    // An <Unmodelled> widget's nested widgets still take the `$child` path (the SYNTHETIC marker, ./helpers.ts).
    const um = roundtrip(unmodelledWithChildren(), { page: "Corpus.unmodelled", designDefinitions: defs });
    expect(JSON.stringify(um.seeded.sidecar)).toContain('"$child"');
  });

  it("every translation survives: translations without text, and non-default languages, come back unchanged", () => {
    // Account_Edit's text boxes carry an en_US translation with no text at all; the round-trip
    // (asserted for every page above) must keep it, and the sidecar is where it lives.
    const o = outcome(ACCOUNT_EDIT.fixture);
    expect(JSON.stringify(o.seeded.sidecar.textBox6)).toContain('"languageCode":"en_US"');
    expect(o.ok).toBe(true);
    // Synthetic: an nl_NL translation added to the Save button's caption.
    const page = copy(corpusFile(ACCOUNT_EDIT.fixture).json);
    const caption = findIn(findIn(page, (x) => x.name === "saveButton1"), (x) => x.$Type === "Texts$Text") as { translations: Array<Record<string, unknown>> };
    expect(caption.translations.length).toBeGreaterThan(0);
    caption.translations.push({ ...caption.translations[0]!, languageCode: "nl_NL", text: "Opslaan" });
    const nl = roundtrip(page, { page: ACCOUNT_EDIT.page, designDefinitions: defs });
    expect(nl.ok).toBe(true);
    expect(JSON.stringify(nl.seeded.sidecar)).toContain('"languageCode":"nl_NL","text":"Opslaan"');
  });
});
