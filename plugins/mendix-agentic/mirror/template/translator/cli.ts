/**
 * The translator's three commands (scripts/seed.mjs, scripts/roundtrip.mjs, scripts/seed-check.mjs
 * are thin wrappers).
 *
 *   npm run seed                              every page fixture (fixtures/model/*.json) → out/seed/<Page>.tsx + .raw.json
 *   npm run seed -- <file.json>… [--page Module.Page] [--out <dir>]
 *   npm run seed -- --corpus                  every round-trip corpus file → out/seed/corpus/
 *
 *   npm run roundtrip                         emit(seed(json)) === json for the whole corpus (key order counts),
 *                                             plus one negative control per file (a dropped sidecar entry must
 *                                             fail); exit 0 only when every file round-trips and every control fails
 *
 *   npm run seed:check [-- <Page>… | --all]   is a page still BYTE-identical to seed output? The M3
 *                                             pilots by default, any registry page on request, every
 *                                             with --all. NON-GATING (M5 P2 step 8, §3e): `verify`
 *                                             does not run it — but `npm run sync` reports it
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, relative, resolve, sep } from "node:path";
import { assertNotRealCheckout, loadConfig } from "../src/config.ts";
import { corpusPageName, readCorpus, type CorpusFile } from "./corpus.ts";
import { check, roundtrip } from "./index.ts";
import { stringifyCompact } from "./json.ts";
import { MIRROR_ONLY_PROPS } from "./patch/edit.ts";
import {
  HAND_BUILT_PAGES,
  MIRRORED_PAGES,
  pageTsxFile,
  readJson,
  readPageTsxIndex,
  registryPage,
  SEEDED_PAGES,
  unparseableMessage,
  unparseablePageFile,
  UsageError,
  type PageTsxIndex,
} from "./patch/pages.ts";
import { loadDesignDefinitions } from "./design-defs.ts";
import { jsonKind, seed, type SeedReport } from "./seed.ts";
import type { DesignDefinitions } from "../src/components/designProperties.ts";
import type { Sidecar } from "./template.ts";

const posix = (p: string) => p.split(sep).join("/");

function summary(r: SeedReport): string {
  const parts = [`${r.widgets} widgets`];
  const unmodelled = Object.entries(r.unmodelled);
  if (unmodelled.length) parts.push(`unmodelled ${unmodelled.map(([k, v]) => `${k}×${v}`).join(", ")}`);
  if (r.refused.length) parts.push(`refused ${r.refused.map((x) => `${x.widget} (${x.reason})`).join("; ")}`);
  if (r.pins.length) parts.push(`${r.pins.length} pinned`);
  if (r.designErrors.length) parts.push(`DESIGN-PROPERTY ERRORS: ${r.designErrors.map((x) => `${x.widget}: ${x.message}`).join("; ")}`);
  return parts.join(" · ");
}

export async function runSeed(argv: readonly string[], log: (s: string) => void = console.log): Promise<number> {
  const cfg = loadConfig();
  const args = [...argv];
  const take = (flag: string) => {
    const i = args.indexOf(flag);
    if (i < 0) return undefined;
    const v = args[i + 1];
    if (v === undefined || v.startsWith("--")) throw new Error(`${flag} needs a value`);
    args.splice(i, 2);
    return v;
  };
  const corpus = args.includes("--corpus");
  if (corpus) args.splice(args.indexOf("--corpus"), 1);
  const page = take("--page");
  const outDir = resolve(cfg.uiRoot, take("--out") ?? (corpus ? "out/seed/corpus" : "out/seed"));
  const unknown = args.find((a) => a.startsWith("--"));
  if (unknown) throw new Error(`unknown option ${unknown}`);
  // never write seed output inside the model checkout (or any folder under a *.mpr), before anything is read or written
  assertNotRealCheckout(outDir, cfg);
  const defs = loadDesignDefinitions(cfg.checkout);

  let jobs: Array<{ json: unknown; page?: string; source: string; stem: string }>;
  if (corpus) {
    jobs = readCorpus(cfg.uiRoot, cfg.corpusFolders).files.map((f: CorpusFile) => ({
      json: f.json,
      page: corpusPageName(f),
      source: f.path,
      stem: f.path.replace(/^fixtures\//, "").replace(/\.json$/, "").replace(/[\\/]/g, "__"),
    }));
  } else {
    // no file named: every fixtures/model/*.json, sorted
    const modelDir = resolve(cfg.uiRoot, "fixtures", "model");
    const files = args.length
      ? args.map((a) => resolve(a))
      : readdirSync(modelDir).filter((f) => f.endsWith(".json")).sort().map((f) => resolve(modelDir, f));
    if (page && files.length !== 1) throw new Error("--page names ONE page; give one file");
    jobs = files.map((f) => {
      const json = JSON.parse(readFileSync(f, "utf8")) as unknown;
      const fromName = /([A-Za-z0-9_]+\.[A-Za-z0-9_]+)\.json$/.exec(basename(f))?.[1];
      const kind = jsonKind(json);
      const p = kind === "page" ? (page ?? fromName ?? `Unknown.${basename(f, ".json").replace(/[^A-Za-z0-9]+/g, "_")}`) : undefined;
      return { json, ...(p ? { page: p } : {}), source: posix(relative(cfg.uiRoot, f)), stem: p ?? basename(f, ".json") };
    });
  }

  mkdirSync(outDir, { recursive: true });
  const importBase = posix(relative(outDir, resolve(cfg.uiRoot, "src"))) || ".";
  let failed = 0;
  for (const job of jobs) {
    try {
      const r = seed(job.json, { ...(job.page ? { page: job.page } : {}), importBase, source: job.source, designDefinitions: defs });
      const tsxPath = resolve(outDir, `${job.stem}.tsx`);
      mkdirSync(dirname(tsxPath), { recursive: true });
      writeFileSync(tsxPath, r.tsx);
      writeFileSync(resolve(outDir, `${job.stem}.raw.json`), stringifyCompact(r.sidecar));
      log(`seeded ${job.source} → ${posix(relative(cfg.uiRoot, tsxPath))} (+ .raw.json): ${summary(r.report)}`);
    } catch (e) {
      failed++;
      log(`FAILED ${job.source}: ${(e as Error).message}`);
    }
  }
  return failed ? 1 : 0;
}

/**
 * A page's TSX with its mirror-only props dropped — the same adjustment `patch`, `port` and
 * `reconcile` make before `emit` (translator/patch/edit.ts step 1). The printer writes one prop per
 * line, so a line filter is exact.
 */
export function withoutMirrorOnlyProps(tsx: string): string {
  const props = MIRROR_ONLY_PROPS.map((m) => m.prop);
  return tsx
    .split("\n")
    .filter((line) => !props.some((prop) => new RegExp(`^\\s+${prop}(=\\{[^}]*\\})?$`).test(line)))
    .join("\n");
}

export interface SeedCheckPage {
  page: string;
  file: string;
  /** True when the TSX, mirror-only props stripped, IS `seed(fixtures/model/<Page>.json)`. */
  verbatim: boolean;
  /**
   * The TSX carries a mirror-only prop (translator/patch/edit.ts → MIRROR_ONLY_PROPS). That is a
   * REGISTERED divergence, not a hand edit, so it does not make the page non-verbatim — `patch`,
   * `port` and `reconcile` all strip these props for the same reason. It is reported because
   * anything that rewrites the file would drop it: `seed:all` never writes the pages that carry
   * one (translator/patch/pages.ts → HAND_BUILT_PAGES) and its guard refuses if that ever changes.
   */
  mirrorOnly?: true;
  /** The first line that differs (1-based), when one does. */
  line?: number;
  seeded?: string;
  actual?: string;
  /**
   * The page has no `src/pages/*.tsx` at all: it is INTERPRETED (src/pages/render.tsx renders it
   * from `fixtures/model/<Page>.json`). There is nothing to compare, and nothing that could have
   * drifted — `seed(the fixture)` is not what the file holds, it is what the page IS.
   *
   * NEVER set for a page whose file exists but will not parse. That is `error` (CANNOT CHECK):
   * the file is on disk, the loader is pointed at it, and calling it interpreted turns an unported
   * edit into a clean bill of health — translator/patch/pages.ts → `readPageTsxIndex`.
   */
  interpreted?: true;
  /** Why the page could not be compared at all (no fixture, no TSX, a TSX that will not parse). */
  error?: string;
}

/** The one classification every caller reports, so `seed:check`, `seed:all` and `sync` cannot disagree. */
export type SeedCheckClass = "verbatim" | "mirror-only" | "edited" | "cannot-check" | "interpreted";

export function seedCheckClass(r: SeedCheckPage): SeedCheckClass {
  if (r.error) return "cannot-check";
  if (r.interpreted) return "interpreted";
  if (!r.verbatim) return "edited";
  return r.mirrorOnly ? "mirror-only" : "verbatim";
}

/** The label for that class — the same words in every command's output. */
export const SEED_CHECK_LABEL: Readonly<Record<SeedCheckClass, string>> = {
  verbatim: "VERBATIM",
  "mirror-only": "VERBATIM+PROP",
  edited: "EDITED",
  "cannot-check": "CANNOT CHECK",
  interpreted: "INTERPRETED",
};

/**
 * Is ONE page's `src/pages/*.tsx` still `seed(fixtures/model/<Page>.json)` **verbatim**, or has it
 * been hand-edited? Mirror-only props are stripped first, exactly as `patch`, `port` and
 * `reconcile` do, and reported separately (`mirrorOnly`) rather than counted as an edit.
 *
 * The comparison is against the fixture ON DISK, never against the live model: that is what
 * separates "somebody edited this file" from "the model moved and the fixture with it".
 * Reads only, and works for ANY registry page — not just the M3 pilots.
 */
export function seedCheckPage(uiRoot: string, page: string, defs: DesignDefinitions, index?: PageTsxIndex): SeedCheckPage {
  const idx = index ?? readPageTsxIndex(uiRoot);
  // No file: the page is INTERPRETED, so `seed(its fixture)` is not something it could have drifted
  // from — it is what `src/pages/render.tsx` renders. Nothing to read, nothing to compare.
  //
  // Only for a page the registry HAS, though. "No file" is also what a misspelling looks like, and
  // answering that with "interpreted, nothing to check" would turn a typo into a clean bill of
  // health for a page that does not exist.
  if (!idx.files.has(page) && !idx.duplicates.has(page)) {
    if (!MIRRORED_PAGES.some((p) => p.name === page)) {
      return { page, file: `src/pages/ (${page})`, verbatim: false, error: `"${page}" is not a mirrored page: it is not in src/pages/registry.ts, and no file in src/pages/ renders it` };
    }
    // ... and it is not in the index because its FILE WILL NOT PARSE, which is a third thing
    // entirely (2026-09-19). The file is on disk, the loader points at it, and it may hold the
    // Gate 2 edit nobody has ported; answering "interpreted, nothing to check" is a clean bill of
    // health for exactly the state that most needs reporting. CANNOT CHECK, with the parse error.
    const broken = unparseablePageFile(uiRoot, page, idx);
    if (broken) return { page, file: posix(relative(uiRoot, broken.file)), verbatim: false, error: unparseableMessage(uiRoot, broken) };
    return { page, file: `fixtures/model/${page}.json (interpreted)`, verbatim: true, interpreted: true };
  }
  let file: string;
  try {
    file = pageTsxFile(uiRoot, page, idx);
  } catch (e) {
    return { page, file: `src/pages/ (${page})`, verbatim: false, error: (e as Error).message };
  }
  const rel = posix(relative(uiRoot, file));
  let expected: string;
  try {
    const json = readJson(resolve(uiRoot, "fixtures", "model", `${page}.json`));
    expected = seed(json, { page, importBase: "..", source: `fixtures/model/${page}.json`, designDefinitions: defs }).tsx;
  } catch (e) {
    return { page, file: rel, verbatim: false, error: (e as Error).message };
  }
  const raw = readFileSync(file, "utf8");
  const actual = withoutMirrorOnlyProps(raw);
  const out: SeedCheckPage = { page, file: rel, verbatim: actual === expected };
  if (actual !== raw) out.mirrorOnly = true;
  if (actual !== expected) {
    const a = actual.split("\n");
    const b = expected.split("\n");
    const i = a.findIndex((l, n) => l !== b[n]);
    out.line = i < 0 ? Math.min(a.length, b.length) + 1 : i + 1;
    out.seeded = b[out.line - 1] ?? "(end of file)";
    out.actual = a[out.line - 1] ?? "(end of file)";
  }
  return out;
}

/**
 * `seedCheckPage` over a list of pages — the M3 pilots by default (SEEDED_PAGES), any registry page
 * on request, the whole registry for `npm run sync`. The src/pages/ index is built ONCE.
 */
export function seedCheck(uiRoot: string, checkout: string, pages: readonly string[] = SEEDED_PAGES): SeedCheckPage[] {
  const defs = loadDesignDefinitions(checkout);
  const index = readPageTsxIndex(uiRoot);
  return pages.map((page) => seedCheckPage(uiRoot, page, defs, index));
}

export async function runSeedCheck(argv: readonly string[], log: (s: string) => void = console.log): Promise<number> {
  const cfg = loadConfig();
  let pages: readonly string[];
  try {
    const args = argv.filter((a) => a !== "--all");
    const unknown = args.find((a) => a.startsWith("--"));
    if (unknown) throw new UsageError(`unknown option ${unknown}`);
    if (argv.includes("--all") && args.length) throw new UsageError("--all takes no page arguments");
    // The check is general (M5 Gate 2): any registry page, not only the four M3 pilots. The
    // default list is still SEEDED_PAGES, so `npm run seed:check` with no argument is unchanged.
    pages = argv.includes("--all") ? MIRRORED_PAGES.map((p) => p.name) : args.length ? args.map((a) => registryPage(a).name) : SEEDED_PAGES;
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    log(e.message);
    log("usage: npm run seed:check [-- <Page>… | --all]");
    return 2;
  }
  const results = seedCheck(cfg.uiRoot, cfg.checkout, pages);
  const width = Math.max(...results.map((r) => r.page.length));
  for (const r of results) {
    const cls = seedCheckClass(r);
    log(`${r.page.padEnd(width)}  ${SEED_CHECK_LABEL[cls].padEnd(13)}  ${r.file}${HAND_BUILT_PAGES[r.page] ? "  [hand-built by design]" : ""}`);
    if (cls === "interpreted") log(`  it has no file: src/pages/render.tsx renders it from the model JSON, so it cannot differ from seed. \`npm run materialize -- ${r.page}\` gives it one`);
    if (cls === "mirror-only") log(`  it is seed output plus a mirror-only prop (MIRROR_ONLY_PROPS, DIVERGENCES C14/E2) — a registered divergence, not an edit`);
    if (r.error) log(`  cannot check: ${r.error}`);
    else if (r.line !== undefined) {
      log(`  first difference at line ${r.line}:`);
      log(`    seed  ${r.seeded}`);
      log(`    file  ${r.actual}`);
    }
    if (cls === "edited" && HAND_BUILT_PAGES[r.page]) log(`  expected: ${HAND_BUILT_PAGES[r.page]}`);
  }
  const edited = results.filter((r) => !["verbatim", "mirror-only", "interpreted"].includes(seedCheckClass(r)));
  const interpreted = results.filter((r) => seedCheckClass(r) === "interpreted").length;
  const byDesign = edited.filter((r) => HAND_BUILT_PAGES[r.page]).length;
  log(
    edited.length
      ? `seed:check: ${edited.length} of ${results.length} page(s) EDITED${byDesign ? ` (${byDesign} hand-built by design)` : ""} — expected during a Gate 3 iteration, and NOT a gate (M5 P2 step 8): re-seed the page after the port lands, or after a fixture pull.`
      : `seed:check: all ${results.length} page(s) are verbatim seed output${interpreted ? ` (${interpreted} of them interpreted, with no file to check)` : ""}.`,
  );
  return edited.length ? 1 : 0;
}

export async function runRoundtrip(argv: readonly string[], log: (s: string) => void = console.log): Promise<number> {
  if (argv.length) throw new Error(`roundtrip takes no arguments (got ${argv.join(" ")})`);
  const cfg = loadConfig();
  const defs = loadDesignDefinitions(cfg.checkout);
  const { files, excluded } = readCorpus(cfg.uiRoot, cfg.corpusFolders);
  const counts = { page: 0, subtree: 0 };
  let failures = 0;
  let vacuous = 0;
  for (const f of files) {
    const outcome = roundtrip(f.json, { page: corpusPageName(f), designDefinitions: defs });
    counts[f.kind]++;
    // Negative control: drop the first widget entry from the sidecar — the round-trip must fail.
    const sidecar = JSON.parse(JSON.stringify(outcome.seeded.sidecar)) as Sidecar;
    const victim = Object.keys(sidecar).find((k) => !k.startsWith("$"));
    let control = "no widget entry to drop";
    if (victim) {
      delete sidecar[victim];
      const c = check(f.json, outcome.seeded, outcome.seeded.tsx, sidecar);
      control = c.ok ? `DID NOT FAIL without "${victim}"` : `fails without "${victim}"`;
      if (c.ok) vacuous++;
    }
    if (outcome.ok) {
      log(`PASS ${f.kind.padEnd(7)} ${f.path} — ${summary(outcome.seeded.report)} · control ${control}`);
    } else {
      failures++;
      const d = outcome.difference;
      log(`FAIL ${f.kind.padEnd(7)} ${f.path} — ${outcome.error ?? `first difference at ${d!.path}: emitted ${JSON.stringify(d!.a)?.slice(0, 300)} ≠ input ${JSON.stringify(d!.b)?.slice(0, 300)}`}`);
    }
  }
  log("");
  for (const e of excluded) log(`EXCLUDED ${e.path} — ${e.reason}`);
  log("");
  log(`round-trip: ${files.length - failures}/${files.length} files deep-equal (${counts.page} pages, ${counts.subtree} widget subtrees); ${excluded.length} excluded fragments; ${failures} failed; ${vacuous} vacuous controls`);
  const ok = failures === 0 && vacuous === 0;
  log(ok ? "ROUNDTRIP PASS" : "ROUNDTRIP FAIL");
  return ok ? 0 : 1;
}
