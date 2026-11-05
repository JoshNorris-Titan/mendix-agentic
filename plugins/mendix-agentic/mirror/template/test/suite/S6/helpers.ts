/**
 * Shared set-up for the suite's S6 translator tests: the config, this app's corpus (its pages plus
 * `mirror.corpusFolders`), the checkout's design-property definitions, and the pages the suite ships
 * (./shipped.ts), which every app's mirror has whatever its own corpus holds.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "../../../src/config.ts";
import { corpusPageName, readCorpus, type CorpusFile } from "../../../translator/corpus.ts";
import { loadDesignDefinitions } from "../../../translator/design-defs.ts";
import { ACCOUNT_EDIT, SHIPPED, type ShippedPage } from "./shipped.ts";

export * from "./shipped.ts";

export const cfg = loadConfig();
/** This app's corpus (translator/corpus.ts): it may be empty (a new app). */
export const corpus = readCorpus(cfg.uiRoot, cfg.corpusFolders);
export const defs = loadDesignDefinitions(cfg.checkout);

export function fixtureJson(rel: string): unknown {
  return JSON.parse(readFileSync(resolve(cfg.uiRoot, rel), "utf8"));
}

/** A shipped page as a corpus file. */
export function shippedFile(p: ShippedPage): CorpusFile {
  return { path: p.fixture, kind: "page", page: p.page, json: fixtureJson(p.fixture) };
}

/** The shipped pages, as corpus files: what the per-file tests run on in every app. */
export const SHIPPED_FILES: readonly CorpusFile[] = SHIPPED.map(shippedFile);

/** A file of this app's corpus or of the shipped pages, by path. */
export function corpusFile(path: string): CorpusFile {
  const f = corpus.files.find((x) => x.path === path) ?? SHIPPED_FILES.find((x) => x.path === path);
  if (!f) throw new Error(`${path} is neither in the corpus nor a shipped page`);
  return f;
}

export { corpusPageName };

/** The first object in a model tree that matches, depth first (a widget by name, say). */
export function findIn(root: unknown, match: (o: Record<string, unknown>) => boolean): Record<string, unknown> | undefined {
  const stack: unknown[] = [root];
  while (stack.length) {
    const v = stack.shift();
    if (Array.isArray(v)) {
      stack.unshift(...v);
      continue;
    }
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (match(o)) return o;
      stack.unshift(...Object.values(o));
    }
  }
  return undefined;
}

/**
 * A widget the library will never model that nests widgets: a SYNTHETIC custom widget (widget id
 * `test.only.NeverModelled`) whose `content` holds two real text boxes of the shipped Account_Edit
 * (textBox6, textBox9), so the marker is the seeded root and the nested widgets are its JSX children.
 * Nothing can model it out from under the test.
 */
export function unmodelledWithChildren(): Record<string, unknown> {
  const f = corpusFile(ACCOUNT_EDIT.fixture);
  const inner = ["textBox6", "textBox9"].map((n) => findIn(f.json, (o) => o.name === n));
  if (inner.some((x) => !x)) throw new Error("the shipped Account_Edit no longer holds textBox6 / textBox9");
  return {
    $Type: "CustomWidgets$CustomWidget",
    widgetId: "test.only.NeverModelled",
    object: { content: JSON.parse(JSON.stringify(inner)), attributesList: [] },
    appearance: { $Type: "Pages$Appearance", class: "", style: "", dynamicClasses: "", designProperties: {} },
    name: "neverModelled1",
    tabIndex: 0,
    editable: "Always",
  };
}

/** The same marker as the only widget of a minimal page, for the tests that need a PAGE baseline. */
export function unmodelledWithChildrenPage(): Record<string, unknown> {
  return {
    title: "Synthetic",
    layout: "Atlas_Core.PopupLayout",
    parameters: [],
    variables: [],
    widgets: [{ $Type: "Pages$Content", slot: "Main", widgets: [unmodelledWithChildren()] }],
  };
}
