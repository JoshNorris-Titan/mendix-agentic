/**
 * The round-trip corpus (plan §6 S6 acceptance): the page fixtures (fixtures/model/), the
 * expression fixtures such as Shop.Order_Overview (fixtures/expr/), every
 * fixtures/roundtrip/**\/*-before.json — older model states kept from Gate 3 edits
 * (fixtures/SOURCE.md) — and every `.json` under the project's own extra corpus folders
 * (`mirror.corpusFolders` in .claude/mendix-project.json, e.g. engine-test pages of stock
 * modules kept in test/fixtures/model). Node only.
 *
 * EXCLUDED — by name, with the reason; never silently. A `-before.json` file listed there is not
 * widget JSON: it is the before-value of a scalar or property-level edit, so there is no page or
 * widget to translate.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { jsonKind } from "./seed.ts";
import { CORPUS_EXCLUDED } from "../src/pages/app-lists.ts";


export interface CorpusFile {
  /** Path relative to ui/, forward slashes. */
  path: string;
  kind: "page" | "subtree";
  /** Qualified page name when the file name gives one (fixtures/model, fixtures/expr). */
  page?: string;
  json: unknown;
}

export interface ExcludedFile {
  path: string;
  reason: string;
}

/**
 * Files under fixtures/roundtrip/ that are not widget JSON, by path, with the reason: the app's own
 * list, in src/pages/app-lists.ts → CORPUS_EXCLUDED (add one there when a Gate 3 edit's before-value
 * is a scalar rather than a widget).
 */
export const EXCLUDED: Readonly<Record<string, string>> = CORPUS_EXCLUDED;

function walk(dir: string): string[] {
  // A folder that does not exist yet (a new app has no fixtures/expr or fixtures/roundtrip) is empty.
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .sort()
    .flatMap((e) => (statSync(join(dir, e)).isDirectory() ? walk(join(dir, e)) : [join(dir, e)]));
}

const toPosix = (p: string) => p.split(sep).join("/");

/**
 * Every corpus file, plus the excluded ones. Throws on a -before.json that is neither translatable
 * nor excluded. `extraFolders` are absolute (`loadConfig().corpusFolders`); a missing one is empty.
 */
export function readCorpus(
  uiRoot: string,
  extraFolders: readonly string[] = [],
): { files: CorpusFile[]; excluded: ExcludedFile[] } {
  const files: CorpusFile[] = [];
  const excluded: ExcludedFile[] = [];
  const namedIn = (root: string) =>
    walk(root)
      .filter((f) => f.endsWith(".json"))
      .map((f) => ({ f, page: /([A-Za-z0-9_]+\.[A-Za-z0-9_]+)\.json$/.exec(f)?.[1] }));
  const named = (dir: string) => namedIn(join(uiRoot, "fixtures", dir));
  const candidates = [
    ...named("model"),
    ...named("expr"),
    ...extraFolders.flatMap(namedIn),
    ...walk(join(uiRoot, "fixtures", "roundtrip"))
      .filter((f) => f.endsWith("-before.json"))
      .map((f) => ({ f, page: undefined as string | undefined })),
  ];
  for (const { f, page } of candidates) {
    const path = toPosix(relative(uiRoot, f));
    if (EXCLUDED[path] !== undefined) {
      excluded.push({ path, reason: EXCLUDED[path]! });
      continue;
    }
    const json = JSON.parse(readFileSync(f, "utf8")) as unknown;
    const kind = jsonKind(json);
    if (!kind) throw new Error(`${path} is neither a page nor a widget, and is not in the EXCLUDED list (src/pages/app-lists.ts → CORPUS_EXCLUDED)`);
    files.push({ path, kind, ...(page ? { page } : {}), json });
  }
  for (const path of Object.keys(EXCLUDED)) {
    if (!excluded.some((e) => e.path === path)) throw new Error(`excluded file ${path} is missing from the corpus`);
  }
  return { files, excluded };
}

/** A page name for a corpus file whose name is not one: "Corpus.phase6_dash_PMD". */
export function corpusPageName(file: CorpusFile): string {
  if (file.page) return file.page;
  const stem = file.path.replace(/^fixtures\/roundtrip\//, "").replace(/-before\.json$/, "");
  return `Corpus.${stem.replace(/[^A-Za-z0-9]+/g, "_")}`;
}
