/**
 * Which files a mirrored page is: resolved through src/pages/registry.ts.
 *
 *   baseline  fixtures/model/<Module.Page>.json — the seed-time truth (fixtures/SOURCE.md)
 *   TSX       the file in src/pages/ whose root is `<MirrorRuntime page="<Module.Page>">` (read with
 *             translator/parse.ts, so a page file can be named anything); exactly one must match.
 * Node only.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { DesignDefinitions } from "../../src/components/designProperties.ts";
import { parseModule } from "../parse.ts";
import { seed } from "../seed.ts";
import { MATERIALIZED_PAGES, isMaterialized, materializedPage } from "../../src/pages/materialized.ts";
import { findPage, MIRRORED_PAGES, type MirroredPage } from "../../src/pages/registry.ts";

export { MIRRORED_PAGES, MATERIALIZED_PAGES, isMaterialized, materializedPage };

/**
 * The pages whose TSX in `src/pages/` is `seed(fixtures/model/<Page>.json)` placed **verbatim** —
 * the M3 pilots (S9), and `npm run seed:check`'s DEFAULT page list. The check itself is general
 * (translator/cli.ts → `seedCheck`) and runs on any registry page; this list only says which pages
 * it looks at when no page is named. `npm run seed:check` compares each byte for byte; `test/S9` compares them by
 * `emit` instead (M5 P2 step 8, §3e), and `test/P2/seed-check.test.ts` holds this list to
 * `test/S9/pilots.ts` so the two cannot drift. The other two mirrored pages (Main.Reports,
 * Main.Customer_NewEdit) are M1's hand-built ones and were never seed output.
 */
export const SEEDED_PAGES: readonly string[] = ["Main.Assignment_NewEdit", "Main.Project_Overview", "Main.ProjectManagerDashboard", "Main.ConsultantDashboard"];

/**
 * The pages whose `src/pages/*.tsx` `npm run seed:all` does NOT write, and why. They are hand-built
 * by design, so they are never "verbatim seed output" and a check that says so is not reporting an
 * edit of yours. `scripts/seed-all.mjs` skips them; `npm run sync` labels them.
 *
 * Since 2026-09-19 `seed:all` writes no page it would have to CREATE either: a page with no file
 * is interpreted (src/pages/render.tsx). This list stays because it is narrower — these three have
 * a file that `seed:all` must not touch even though it exists. Every one of them is in
 * `src/pages/materialized.ts`, and test/P7/materialized.test.ts holds that.
 */
export const HAND_BUILT_PAGES: Readonly<Record<string, string>> = {
  "Main.Reports": "hand-built (S5) — test/S5/pages.test.tsx holds it to the compiled page, not to seed",
  "Main.Customer_NewEdit": "hand-built (S5), and carries the mirror-only popupResizable",
  "Main.Assignment_NewEdit": "seed output plus the mirror-only popupWidth={1200} (DIVERGENCES E2)",
};

export class UsageError extends Error {}

export function registryPage(arg: string): MirroredPage {
  const p = findPage(arg);
  if (!p) throw new UsageError(`"${arg}" is not a mirrored page (src/pages/registry.ts has ${MIRRORED_PAGES.map((x) => x.name).join(", ")}); for any other page pass --baseline <json> --tsx <file>`);
  return p;
}

export function baselineFile(uiRoot: string, page: string): string {
  return resolve(uiRoot, "fixtures", "model", `${page}.json`);
}

export interface UnparseableFile {
  /** Absolute path of the file that would not parse. */
  file: string;
  /** What `parseModule` said, with its line and column. */
  error: string;
}

export interface PageTsxIndex {
  /** Qualified page name → the ONE src/pages/*.tsx that renders it. */
  files: ReadonlyMap<string, string>;
  /** Pages that more than one file claims — always an error, kept so the message can name them. */
  duplicates: ReadonlyMap<string, readonly string[]>;
  /**
   * The src/pages/*.tsx files that EXIST and do not parse, keyed by absolute path. They are not in
   * `files`, and the whole point of recording them is that "not in `files`" must never again be
   * read as "there is no file" — see the header of `readPageTsxIndex`.
   */
  unparseable: ReadonlyMap<string, UnparseableFile>;
}

/**
 * Every src/pages/*.tsx keyed by the page its `<MirrorRuntime page>` names, in ONE pass over the
 * folder. `pageTsxFile` is this for a single page; a caller that resolves MANY pages (the whole-
 * registry `seedCheck`, `npm run sync`) builds the index once instead of re-parsing all 60 files
 * per page, which is quadratic.
 */
export function readPageTsxIndex(uiRoot: string): PageTsxIndex {
  const dir = resolve(uiRoot, "src", "pages");
  const claims = new Map<string, string[]>();
  const unparseable = new Map<string, UnparseableFile>();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".tsx")).sort()) {
    const file = resolve(dir, f);
    const source = readFileSync(file, "utf8");
    try {
      const root = parseModule(source, file).root;
      if (root.name !== "MirrorRuntime") continue;
      const page = root.prop("page");
      if (typeof page !== "string") continue;
      claims.set(page, [...(claims.get(page) ?? []), file]);
    } catch (e) {
      // A FILE THAT WILL NOT PARSE IS NOT A FILE THAT IS NOT THERE (2026-09-19). This catch used
      // to drop both cases into the same silence, and since a page with no file is INTERPRETED, an
      // unparseable src/pages/*.tsx came out the far end as a clean bill of health: `seed:check`
      // printed INTERPRETED and exited 0, `sync` stopped naming the page as pending, and
      // `reconcile` re-seeded its fixture and called it in sync — over a file on disk holding an
      // unported Gate 2 edit. `parseModule` accepts a restricted subset of TSX (which is why the
      // src/pages/** ESLint rules exist), so a page file that will not parse is the LIKELIER of
      // the two cases, not the exotic one.
      //
      // Recorded only when the text renders a `<MirrorRuntime>`, so src/pages/render.tsx — a real
      // module that is deliberately not a page, and which parseModule rejects with "expected
      // exactly one exported function returning JSX" — is still skipped in silence, as is any
      // other non-page module. A file damaged so badly that its `<MirrorRuntime` line is gone
      // claims no page: nothing could attribute it to one, and naming the wrong page would be
      // worse than naming none.
      if (RENDERS_MIRROR_RUNTIME.test(source)) unparseable.set(file, { file, error: (e as Error).message });
    }
  }
  const files = new Map<string, string>();
  const duplicates = new Map<string, string[]>();
  for (const [page, hits] of claims) {
    if (hits.length === 1) files.set(page, hits[0]!);
    else duplicates.set(page, hits);
  }
  return { files, duplicates, unparseable };
}

/** A file that renders the page root, however broken the rest of it is. */
const RENDERS_MIRROR_RUNTIME = /<MirrorRuntime[\s/>]/;

/**
 * The unparseable `src/pages/*.tsx` that is this page's, when there is one — matched on the path
 * `npm run materialize` writes, which is the name every page file in this repo has. A broken file
 * under some other name cannot be attributed to a page and is not guessed at.
 */
export function unparseablePageFile(uiRoot: string, page: string, index: PageTsxIndex): UnparseableFile | undefined {
  return index.unparseable?.get(interpretedPageFile(uiRoot, page));
}

/** The one wording every caller reports for such a file. */
export function unparseableMessage(uiRoot: string, u: UnparseableFile): string {
  const rel = (u.file.startsWith(uiRoot) ? u.file.slice(uiRoot.length + 1) : u.file).split("\\").join("/");
  return (
    `${rel} EXISTS and does not parse, so nothing can read what it says about the page: ${u.error}. ` +
    `It is NOT an interpreted page — an unported Gate 2 edit may be sitting in it. Fix the file (the ` +
    `src/pages/** ESLint rules are the same restricted subset the translator parses), or delete it if the edit is not wanted.`
  );
}

/** The src/pages/*.tsx whose `<MirrorRuntime page>` is `page`. Pass `index` to reuse one pass. */
export function pageTsxFile(uiRoot: string, page: string, index?: PageTsxIndex): string {
  const idx = index ?? readPageTsxIndex(uiRoot);
  const hit = idx.files.get(page);
  if (hit !== undefined) return hit;
  const broken = unparseablePageFile(uiRoot, page, idx);
  if (broken) throw new UsageError(unparseableMessage(uiRoot, broken));
  const hits = idx.duplicates.get(page) ?? [];
  throw new UsageError(`expected one file in src/pages/ rendering <MirrorRuntime page="${page}">, found ${hits.length}${hits.length ? `: ${hits.join(", ")}` : ""}`);
}

/**
 * A page's TSX — from `src/pages/` when the page is MATERIALIZED, and from `seed` when it is
 * INTERPRETED (2026-09-19).
 *
 * An interpreted page has no file, and the honest value of its TSX is not "missing": it is exactly
 * `seed(fixtures/model/<Page>.json)`, because that is what `src/pages/render.tsx` renders. Every
 * tool that reads a page's TSX to compare it with something — `seed:check`, `reconcile`, the
 * clobber guard — gets the same answer it used to get, without a file to keep in sync.
 *
 * `patch` and `port` do NOT use this: they exist to carry an EDIT into the model, an interpreted
 * page has none by definition, and pushing its fixture at a model that may have moved since is a
 * regression waiting to happen. They refuse and say `npm run materialize` instead.
 */
export interface PageTsxSource {
  /** The page's TSX. */
  text: string;
  /** The file it came from, or the file it WOULD be written to by `npm run materialize`. */
  file: string;
  /** False when there is no file and `text` was seeded. */
  materialized: boolean;
}

export function pageTsxSource(uiRoot: string, page: string, options: { index?: PageTsxIndex; designDefinitions?: DesignDefinitions } = {}): PageTsxSource {
  const idx = options.index ?? readPageTsxIndex(uiRoot);
  const hit = idx.files.get(page);
  if (hit !== undefined) return { text: readFileSync(hit, "utf8"), file: hit, materialized: true };
  // A file that will not parse is NOT an interpreted page: seeding its fixture here would hand
  // every caller the model's version of a page whose file may hold an unported edit.
  const broken = unparseablePageFile(uiRoot, page, idx);
  if (broken) throw new UsageError(unparseableMessage(uiRoot, broken));
  if (idx.duplicates.has(page)) return pageTsxFile(uiRoot, page, idx) as never; // throws, naming them
  const json = readJson(baselineFile(uiRoot, page));
  const text = seed(json, { page, importBase: "..", source: `fixtures/model/${page}.json`, ...(options.designDefinitions ? { designDefinitions: options.designDefinitions } : {}) }).tsx;
  return { text, file: interpretedPageFile(uiRoot, page), materialized: false };
}

/** Where `npm run materialize -- <page>` would write this page's TSX. */
export function interpretedPageFile(uiRoot: string, page: string): string {
  const short = page.slice(page.indexOf(".") + 1);
  const file = short.split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
  return resolve(uiRoot, "src", "pages", `${file}.tsx`);
}

export function readJson(file: string): unknown {
  if (!existsSync(file)) throw new UsageError(`no such file: ${file}`);
  return JSON.parse(readFileSync(file, "utf8")) as unknown;
}
