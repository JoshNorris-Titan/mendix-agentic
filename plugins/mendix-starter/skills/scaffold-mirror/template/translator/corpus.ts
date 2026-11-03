/**
 * The round-trip corpus (plan §6 S6 acceptance): the two M1 pages (fixtures/model/), the
 * expression fixture Main.ConsultantDashboard (fixtures/expr/), and every
 * fixtures/roundtrip/**\/*-before.json — main2's `.edits/` working files, older model states
 * (fixtures/SOURCE.md). Node only.
 *
 * EXCLUDED — by name, with the reason; never silently. These four `-before.json` files are not
 * widget JSON: they are the before-values of scalar or property-level edits, so there is no page
 * or widget to translate.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { jsonKind } from "./seed.ts";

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
 * Files under fixtures/roundtrip/ that are not widget JSON, by path, with the reason. Starts empty:
 * Titan Time's four entries named its own files and were left behind (starter). Add one here when a
 * Gate 3 edit's before-value is a scalar rather than a widget.
 */
export const EXCLUDED: Readonly<Record<string, string>> = {};

function walk(dir: string): string[] {
  // A folder that does not exist yet (a new app has no fixtures/expr or fixtures/roundtrip) is empty.
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .sort()
    .flatMap((e) => (statSync(join(dir, e)).isDirectory() ? walk(join(dir, e)) : [join(dir, e)]));
}

const toPosix = (p: string) => p.split(sep).join("/");

/** Every corpus file, plus the excluded ones. Throws on a -before.json that is neither translatable nor excluded. */
export function readCorpus(uiRoot: string): { files: CorpusFile[]; excluded: ExcludedFile[] } {
  const files: CorpusFile[] = [];
  const excluded: ExcludedFile[] = [];
  const named = (dir: string) =>
    walk(join(uiRoot, "fixtures", dir))
      .filter((f) => f.endsWith(".json"))
      .map((f) => ({ f, page: /([A-Za-z0-9_]+\.[A-Za-z0-9_]+)\.json$/.exec(f)?.[1] }));
  const candidates = [
    ...named("model"),
    ...named("expr"),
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
    if (!kind) throw new Error(`${path} is neither a page nor a widget, and is not in the EXCLUDED list (translator/corpus.ts)`);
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
