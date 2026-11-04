/**
 * `npm run seed:all` — mirror every `Main` page (M5 P3 step 3).
 *
 * Reads the model from DISK (src/model/, no Studio Pro), writes one fixture per page into
 * `fixtures/model/`, seeds each one into `src/pages/<Component>.tsx` — S6's `seed` output,
 * verbatim, exactly as the M3 pilots are — and regenerates the two registry files:
 *   src/pages/registry.ts   plain data: name, title, layout, kind, documents, menu
 *   src/pages/pages.ts      the LAZY registry: qualified name → () => import("./<file>.tsx")
 *
 * A page with no sample data still renders: its microflow and nanoflow data sources show
 * unresolved markers, which is loud and allowed (M5 P3). Sample data is added when a page enters
 * Gate 3, not for all of them up front.
 *
 * SINCE 2026-09-19 IT WRITES A PAGE FILE ONLY FOR A PAGE THAT ALREADY HAS ONE. Every other page is
 * INTERPRETED from its fixture at render time (src/pages/render.tsx), so there is no file to
 * generate and none to keep in sync. `npm run materialize -- <Page>` is what gives a page a file;
 * `npm run dematerialize -- <Page>` takes it away again.
 *
 *   node --import tsx scripts/seed-all.mjs            rewrite fixtures, pages and both registries
 *   node --import tsx scripts/seed-all.mjs --check    exit 1 when anything differs; the list splits
 *                                                    STALE (re-seed) from PENDING (a hand-edited
 *                                                    page — Gate 2 work), and the run ends on a
 *                                                    `seed:all: VERDICT stale=N pending=N` line
 *                                                    that `npm run sync` reads
 *   node --import tsx scripts/seed-all.mjs --force    write even over a hand-edited page (see below)
 *
 * THE CLOBBER GUARD. `src/pages/*.tsx` is where Gate 2 design work lives, and this script rewrites
 * those very files. Before writing, every page whose TSX would change is compared with
 * `seed(fixtures/model/<Page>.json)` — the fixture ON DISK, not the model — by the same general
 * check `npm run seed:check` runs (translator/cli.ts → `seedCheckPage`), mirror-only props stripped
 * exactly as `patch`, `port` and `reconcile` strip them. A page that is still verbatim seed output
 * is rewritten as before: that is a model change arriving, and re-seeding after a port has landed
 * is meant to be frictionless. A page that has been HAND-EDITED is a refusal (exit 3) naming it,
 * because writing would silently delete the edit. `--force` writes anyway — today's behaviour
 * exactly — and `--check` is unaffected: it reports, it never writes.
 *
 * Exit: 0 written / up to date · 1 --check found a difference · 2 a page would not seed cleanly
 *       · 3 refused: writing would overwrite a hand-edited page (`--force` overwrites).
 *
 * NOTHING IS WRITTEN until the whole run has been planned: every page seeded, the guard passed.
 * A page that will not seed can no longer leave half the fixture set rewritten.
 */
import { readFileSync, writeFileSync, readdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const UI = resolve(fileURLToPath(import.meta.url), "..", "..");
const { loadConfig } = await import(pathToFileURL(join(UI, "src", "config.ts")).href);
const { listPages, readPage, readLayoutInfo, listAppModules } = await import(pathToFileURL(join(UI, "src", "model", "read.ts")).href);
const { seed, loadDesignDefinitions, pageNames } = await import(pathToFileURL(join(UI, "translator", "index.ts")).href);
const { LAYOUTS } = await import(pathToFileURL(join(UI, "translator", "specs.ts")).href);
const { APP_LAYOUTS } = await import(pathToFileURL(join(UI, "src", "layouts", "app", "layouts.ts")).href);
const { ATLAS_LAYOUTS } = await import(pathToFileURL(join(UI, "src", "layouts", "layoutTable.ts")).href);
// The stock Atlas layouts every app may use, then the app's own (an app entry under the same name wins).
const ALL_LAYOUTS = { ...ATLAS_LAYOUTS, ...APP_LAYOUTS };
const { seedCheckPage } = await import(pathToFileURL(join(UI, "translator", "cli.ts")).href);
const { readPageTsxIndex, unparseableMessage, unparseablePageFile, HAND_BUILT_PAGES } = await import(pathToFileURL(join(UI, "translator", "patch", "pages.ts")).href);
const { MATERIALIZED_PAGES } = await import(pathToFileURL(join(UI, "src", "pages", "materialized.ts")).href);

const cfg = loadConfig();
const argv = process.argv.slice(2);
/**
 * Write ONLY src/pages/registry.ts and src/pages/pages.ts — no fixture, no page TSX, no clobber
 * guard, because nothing that guard protects is being written.
 *
 * `npm run materialize` and `npm run dematerialize` need this. They add or remove one page FILE and
 * then have to re-point the loader at it, and the loader lives in a generated file. A full run
 * cannot do that job while any page is mid-edit: the clobber guard refuses the WHOLE run, by
 * design, and "a page is mid-edit" is the normal state of a ticket — it is the state of this tree
 * whenever one page has a hand edit in flight. Blocking the loader on an unrelated page's
 * pending work would make materializing impossible exactly when it is needed.
 */
const registriesOnly = argv.includes("--registries-only");
const check = argv.includes("--check");
const force = argv.includes("--force");
const strict = argv.includes("--strict");
const unknown = argv.filter((a) => a !== "--check" && a !== "--force" && a !== "--registries-only" && a !== "--strict");
if (unknown.length > 0) {
  console.error(`usage: seed:all [--check] [--force] [--registries-only] [--strict]\n  unknown argument(s): ${unknown.join(", ")}`);
  process.exit(2);
}
if (registriesOnly && (check || force)) {
  console.error("seed:all: --registries-only takes neither --check nor --force");
  process.exit(2);
}
const defs = loadDesignDefinitions(cfg.checkout);
/**
 * WHICH PAGES (starter): every page of the app's own modules — `.claude/mendix-project.json` →
 * `mirror.modules`, or, when that is absent, every module not installed from the Marketplace —
 * plus `mirror.extraPages` by name (a Marketplace page the app's navigation opens, say).
 */
const MODULES = cfg.modules.length ? [...cfg.modules] : listAppModules(cfg.checkout);
const MODULE = MODULES.join(", ");
const EXTRA_PAGES = [...cfg.extraPages];

/** The snippets each layout places, so the role matrix reads their gates too (registry.ts header). From src/layouts/app/layouts.ts. */
const LAYOUT_DOCUMENTS = Object.fromEntries(Object.entries(ALL_LAYOUTS).map(([k, v]) => [k, v.snippets ?? []]));

/** The layouts whose menu is the Responsive navigation (its items are role-filtered). From src/layouts/app/layouts.ts. */
const LAYOUTS_WITH_MENU = new Set(Object.entries(ALL_LAYOUTS).filter(([, v]) => v.menu).map(([k]) => k));

/**
 * Pages whose `src/pages/*.tsx` this script does NOT write, and why. They have a file and it is
 * not seed output, so writing would destroy it. The list lives in translator/patch/pages.ts so
 * `npm run sync` can label them too.
 */
const KEPT_BY_HAND = HAND_BUILT_PAGES;

/**
 * THIS SCRIPT NO LONGER CREATES PAGE FILES (2026-09-19).
 *
 * A mirrored page with no `src/pages/*.tsx` is INTERPRETED: `src/pages/render.tsx` renders it from
 * `fixtures/model/<Page>.json` through the same `seed` walk this script would have printed a file
 * from, and `test/P7/interpreter.test.tsx` holds the two to identical DOM. So there is nothing to
 * generate for it and nothing that can go stale.
 *
 * What this script still does for a page that IS materialized is exactly what it did: re-seed it
 * when the model moves, behind the clobber guard. A page becomes materialized through
 * `npm run materialize -- <Page>` and stops being one through `npm run dematerialize -- <Page>`;
 * both write `src/pages/materialized.ts` and then re-run this script.
 *
 * The files on disk are the authority and `src/pages/materialized.ts` is the explanation, so the
 * two are required to agree before anything is written — a file with no entry is a page somebody
 * created by hand and did not say why, and an entry with no file is a page the loader would send
 * to the interpreter while the list claims otherwise.
 */
const tsxIndex = readPageTsxIndex(UI);
const materialized = new Set(tsxIndex.files.keys());
{
  const declared = new Set(MATERIALIZED_PAGES.map((p) => p.name));
  const onlyFile = [...materialized].filter((p) => !declared.has(p)).sort();
  const onlyList = [...declared].filter((p) => !materialized.has(p)).sort();
  if (onlyFile.length || onlyList.length) {
    console.error("seed:all: src/pages/materialized.ts and the files in src/pages/ disagree — NOTHING was written.");
    for (const p of onlyFile) console.error(`  ${p}  has a file, but no entry in src/pages/materialized.ts (add one, or: npm run dematerialize -- ${p})`);
    for (const p of onlyList) {
      // "No file" and "a file that will not parse" are not the same page, and telling somebody to
      // materialize a file that is already on disk is wrong advice about the wrong problem
      // (2026-09-19; translator/patch/pages.ts -> readPageTsxIndex).
      const broken = unparseablePageFile(UI, p, tsxIndex);
      if (broken) console.error(`  ${p}  ${unparseableMessage(UI, broken)}`);
      else console.error(`  ${p}  is listed in src/pages/materialized.ts, but has no file (npm run materialize -- ${p})`);
    }
    process.exit(2);
  }
}

const relative = (file) => file.slice(UI.length + 1).replace(/\\/g, "/");
const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
};

/**
 * Every file the run would produce, in the order it would produce it — planned, never written. Each
 * entry carries what is on disk now, so the differences, the writes and the guard all read the file
 * exactly once. `kind: "page"` is the only one the clobber guard looks at.
 */
const planned = [];
const plan = (kind, file, text, page) => planned.push({ kind, file, rel: relative(file), text, now: read(file), page });

const modulePages = MODULES.flatMap((m) => listPages(cfg.checkout, m));
if (modulePages.length === 0) console.warn(`seed:all: no pages yet in ${MODULE} (${cfg.checkout}) — the mirror starts empty`);
const allPages = listPages(cfg.checkout);
for (const extra of EXTRA_PAGES) {
  if (!allPages.includes(extra)) throw new Error(`${cfg.checkout}: EXTRA_PAGES names ${extra}, which is not a page in mprcontents`);
}
const pages = [...modulePages, ...EXTRA_PAGES].sort();

const entries = [];
const seedFailures = [];
/** Layouts a mirrored page uses that have no component yet (src/layouts/app/): the page renders inside <Unmodelled type="Layout">. */
const noLayout = new Set();
let widgets = 0;
for (const qualified of pages) {
  const json = readPage(cfg.checkout, qualified);
  plan("fixture", join(UI, "fixtures", "model", `${qualified}.json`), `${JSON.stringify(json, null, 2)}\n`);

  const { component } = pageNames(qualified);
  const file = component.replace(/Page$/, "");
  const out = seed(json, { page: qualified, importBase: "..", source: `fixtures/model/${qualified}.json`, designDefinitions: defs });
  widgets += out.report.widgets;
  const unmodelled = Object.entries(out.report.unmodelled);
  // Collected, not fatal here: exiting inside the loop left the fixtures half rewritten.
  if (unmodelled.length || out.report.refused.length || out.report.designErrors.length) {
    seedFailures.push(`${qualified} does not seed cleanly — unmodelled ${JSON.stringify(out.report.unmodelled)}, refused ${out.report.refused.length}, design errors ${out.report.designErrors.length}`);
  }
  if (materialized.has(qualified) && !KEPT_BY_HAND[qualified]) plan("page", join(UI, "src", "pages", `${file}.tsx`), out.tsx, qualified);

  const layout = json.layout;
  const info = readLayoutInfo(cfg.checkout, layout);
  if (!LAYOUTS[layout]) noLayout.add(layout);
  entries.push({
    name: qualified,
    title: json.title,
    layout,
    kind: info.layoutType === "ModalPopup" ? "popup" : "content",
    documents: [layout, ...(LAYOUT_DOCUMENTS[layout] ?? [])],
    menu: LAYOUTS_WITH_MENU.has(layout),
    component,
    file,
  });
}

// Starter: a page that does not seed cleanly is REPORTED, not fatal — it renders with <Unmodelled>
// boxes where the library has no widget, and that list is exactly "what the mirror cannot show"
// for Gate 3. `--strict` makes it fatal instead (nothing written, exit 2).
if (noLayout.size > 0) {
  console.warn(`seed:all: ${noLayout.size} layout(s) have no mirror component yet (src/layouts/app/): ${[...noLayout].sort().join(", ")} — their pages render without layout chrome`);
}
if (seedFailures.length > 0) {
  console.warn(`seed:all: ${seedFailures.length} page(s) do not seed cleanly — they render with Unmodelled markers:`);
  for (const f of seedFailures) console.warn(`  ${f}`);
  if (strict) {
    console.error("seed:all: --strict — nothing was written.");
    process.exit(2);
  }
}

// ---------------------------------------------------------------- src/pages/registry.ts

const KEPT_LINES = Object.entries(KEPT_BY_HAND)
  .map(([name, why]) => ` *   ${name} — ${why}`)
  .join("\n");

const REGISTRY_HEADER = `/**
 * The mirrored pages, as plain data — no React, no JSON imports, no \`@checkout\` alias — so the
 * Node side (\`shot\`, \`diff\`, the dev-server plugin) can read it. The components are loaded lazily
 * by ./pages.ts (browser side), so the shell never loads all ${entries.length} pages.
 *
 * GENERATED by \`npm run seed:all\` from the model on disk (M5 P3 step 3) — every \`${MODULE}\` page,
 * plus the extra pages named in .claude/mendix-project.json → mirror.extraPages (${EXTRA_PAGES.join(", ") || "none"}).
 * Re-run it after a model change; \`npm run seed:all -- --check\` fails when it is out of date.
 *
 * \`documents\` lists every document whose widgets render with the page: the layout and the
 * snippets placed in it. The role matrix (\`shot --all\`, src/app/matrix.ts) reads the role gates
 * of exactly these documents plus the page's own (\`p.{page}.*\`), because a gate in the layout
 * changes what the page looks like as much as one on the page.
 *
 * A page seeded here has NO sample data unless \`fixtures/data/sample.json\` names it: it renders,
 * and its microflow and nanoflow data sources show unresolved markers. That is loud and allowed
 * (M5 P3); sample data is added when a page enters Gate 3.
 *
 * Most pages have no \`src/pages/*.tsx\` at all: they are INTERPRETED from their fixture
 * (src/pages/render.tsx). The ones that do have a file, and why, are in src/pages/materialized.ts.
 * Of those, these are the ones \`seed:all\` must not overwrite even so:
${KEPT_LINES}
 */

import { PROPOSED_PAGES } from "./proposed.ts";

export type PageKind = "content" | "popup";

export interface MirroredPage {
  /** Qualified name, e.g. "Shop.Order_Overview". */
  name: string;
  /** The model's page title. */
  title: string;
  /** The model's layout. */
  layout: string;
  /** "content": a page in the content area (\`.mx-page\`); "popup": shown standalone in the runtime's popup window. */
  kind: PageKind;
  /** Layout + the snippets placed in it — see the header. */
  documents: readonly string[];
  /** True when the layout shows the Responsive navigation menu (its items are role-filtered). */
  menu: boolean;
}

export const MIRRORED_PAGES: readonly MirroredPage[] = [
`;
// PROPOSED pages (2026-09-28): a Gate 2 page the model does not have yet. Kept OUT of
// MIRRORED_PAGES, so nothing that walks the model's pages (fixtures, reconcile, shot --all, the
// tests) meets a page with no fixture; only findPage/loadPage — how the app opens a page — see them.

const REGISTRY_FOOTER = `];

/**
 * A page by qualified name ("Shop.Order_Overview") or bare name ("Order_Overview", "order_edit"). Also finds
 * a PROPOSED page (./proposed.ts) — a Gate 2 page the model does not have yet — so the app can open it.
 */
export function findPage(arg: string): MirroredPage | undefined {
  const a = arg.trim().toLowerCase();
  const hit = (p: MirroredPage) => p.name.toLowerCase() === a || p.name.slice(p.name.indexOf(".") + 1).toLowerCase() === a;
  return MIRRORED_PAGES.find(hit) ?? PROPOSED_PAGES.find(hit);
}

/**
 * The page's URL in the mirror's dev server: the page alone, as the Mendix client shows it
 * (src/app/routes.ts). \`pageCase\`: one of the page's cases (src/data/cases.ts), e.g. "new".
 */
export function pageDocumentPath(name: string, role?: string, pageCase?: string): string {
  const q = new URLSearchParams({ render: name });
  if (role) q.set("role", role);
  if (pageCase) q.set("case", pageCase);
  return \`/?\${q.toString()}\`;
}
`;

const s = (v) => JSON.stringify(v);
const registry =
  REGISTRY_HEADER +
  entries
    .map(
      (e) =>
        `  {\n    name: ${s(e.name)},\n    title: ${s(e.title)},\n    layout: ${s(e.layout)},\n    kind: ${s(e.kind)},\n    documents: [${e.documents.map(s).join(", ")}],\n    menu: ${e.menu},\n  },\n`,
    )
    .join("") +
  REGISTRY_FOOTER;
plan("registry", join(UI, "src", "pages", "registry.ts"), registry);

// ---------------------------------------------------------------- src/pages/pages.ts

const MATERIALIZED_COUNT = entries.filter((e) => materialized.has(e.name)).length;
const lazy = `/**
 * The LAZY page registry: qualified name → the page's component, loaded on first use.
 *
 * GENERATED by \`npm run seed:all\`. The shell and the page document load ONE page, not all
 * ${entries.length}: \`import()\` is what makes the bundler split them, so this file must keep
 * literal specifiers — a computed one would defeat it.
 *
 * TWO ARMS (2026-09-19). ${MATERIALIZED_COUNT} page(s) are MATERIALIZED — they have a
 * \`src/pages/*.tsx\`, because something reads it as a file or because it deliberately says
 * something the model does not (src/pages/materialized.ts has the reason for each) — and those
 * import their module. Every other page is INTERPRETED: it imports its model JSON and
 * \`pageFromModel\` (./render.tsx) renders it through the same \`translator/specs.ts\` walk that
 * printed the modules. The JSON import splits per page exactly as a module import does.
 *
 * \`loadPage\` caches, so a re-render after the first load is synchronous.
 */
import type { ReactNode } from "react";
import { pageFromModel } from "./render.tsx";
import { PROPOSED_LOADERS } from "./proposed/index.ts";

export type PageComponent = () => ReactNode;

export const PAGE_LOADERS: Readonly<Record<string, () => Promise<PageComponent>>> = {
${entries
  .map((e) =>
    materialized.has(e.name)
      ? `  ${s(e.name)}: async () => (await import("./${e.file}.tsx")).${e.component},`
      : `  ${s(e.name)}: async () => pageFromModel(${s(e.name)}, (await import("../../fixtures/model/${e.name}.json")).default),`,
  )
  .join("\n")}
};

const loaded = new Map<string, PageComponent>();

/** The component of a mirrored page, loaded on first use. Throws for a page that is not mirrored. */
export async function loadPage(name: string): Promise<PageComponent> {
  const hit = loaded.get(name);
  if (hit) return hit;
  const loader = PAGE_LOADERS[name] ?? PROPOSED_LOADERS[name];
  if (!loader) throw new Error(\`"\${name}" is not a mirrored page\`);
  const component = await loader();
  loaded.set(name, component);
  return component;
}

/** The component of a page already loaded (\`loadPage\`), or undefined — for a synchronous re-render. */
export function loadedPage(name: string): PageComponent | undefined {
  return loaded.get(name);
}
`;
plan("registry", join(UI, "src", "pages", "pages.ts"), lazy);

// ---------------------------------------------------------------- stale page files

// Only a MATERIALIZED page has a file to keep; `render.tsx` and `materialized.ts` are not pages.
const keep = new Set([
  ...entries.filter((e) => materialized.has(e.name)).map((e) => `${e.file}.tsx`),
  "registry.ts",
  "pages.ts",
  "index.ts",
  "eager.ts",
  "render.tsx",
  "materialized.ts",
]);
// Only page files (.tsx) are candidates: `proposed/` and `proposed.ts` (Gate 3 proposals) stay.
const removals = readdirSync(join(UI, "src", "pages")).filter((f) => f.endsWith(".tsx") && !keep.has(f));

if (registriesOnly) {
  let wrote = 0;
  for (const q of planned) {
    if (q.kind !== "registry" || q.now === q.text) continue;
    writeFileSync(q.file, q.text);
    console.log(`seed:all: wrote ${q.rel}`);
    wrote++;
  }
  console.log(`seed:all: --registries-only — ${wrote} registry file(s) written, ${entries.length} pages (${materialized.size} materialized). No fixture and no page TSX was touched.`);
  process.exit(0);
}

// ---------------------------------------------------------------- --check

const differences = [...planned.filter((p) => p.now !== p.text).map((p) => p.rel), ...removals.map((f) => `src/pages/${f} (no longer a mirrored page)`)];

if (check) {
  if (differences.length > 0) {
    // CLASSIFY, do not just count. A `src/pages/*.tsx` that differs from `seed(the model)` is
    // either the model having moved (STALE — re-seed) or somebody's HAND EDIT, which is exactly
    // what a Gate 2 change is and what the clobber guard below refuses to overwrite. Counting the
    // second as "out of date" is what made `npm run sync` exit 1 on the normal in-progress state
    // (docs/mirror-simplification.md, live red #3): sync's own PENDING block, four lines further
    // down its screen, already named the same three files as pending work.
    //
    // The SAME function the clobber guard and `npm run seed:check` use decides it
    // (translator/cli.ts → seedCheckPage), so the three commands cannot label a page differently.
    // A page is only pending when its FIXTURE is up to date: if the fixture moved too, the file is
    // stale as well as edited, and stale wins — that is the "AND the model moved" case below.
    const index = tsxIndex;
    const fixtureChanged = new Set(planned.filter((p) => p.kind === "fixture" && p.now !== p.text).map((p) => p.rel));
    const classified = [];
    for (const d of differences) {
      const page = planned.find((p) => p.kind === "page" && p.rel === d && p.now !== undefined);
      if (!page || fixtureChanged.has(`fixtures/model/${page.page}.json`)) {
        classified.push({ file: d, kind: "stale", why: "the model on disk no longer produces this file" });
        continue;
      }
      const r = seedCheckPage(UI, page.page, defs, index);
      if (r.verbatim && !r.mirrorOnly) classified.push({ file: d, kind: "stale", why: "the model on disk no longer produces this file" });
      else if (r.error) classified.push({ file: d, kind: "stale", why: `cannot be compared with seed(its fixture): ${r.error}` });
      else classified.push({ file: d, kind: "pending", why: `hand-edited Gate 2 work${r.line === undefined ? " (it carries a mirror-only prop)" : `, first difference at line ${r.line}`}` });
    }
    const stale = classified.filter((c) => c.kind === "stale");
    const pending = classified.filter((c) => c.kind === "pending");
    console.error(`seed:all: ${differences.length} file(s) differ — ${stale.length} out of date, ${pending.length} hand-edited (pending Gate 2 work)`);
    for (const c of classified.slice(0, 20)) console.error(`  ${c.kind === "stale" ? "STALE  " : "PENDING"} ${c.file}  ${c.why}`);
    if (stale.length > 0) console.error("  rebuild with: npm run seed:all");
    // The machine verdict line, read by `npm run sync`. It is printed whether or not the list above
    // was truncated, so a run with more than 20 differences is still classified exactly.
    console.error(`seed:all: VERDICT stale=${stale.length} pending=${pending.length}`);
    process.exit(1);
  }
  console.log(`seed:all: ${entries.length} pages (${MODULE} + ${EXTRA_PAGES.length} named), ${widgets} widgets, ${seedFailures.length} page(s) with unmodelled widgets, ${noLayout.size} layout(s) without a component — up to date`);
  console.log("seed:all: VERDICT stale=0 pending=0");
  process.exit(0);
}

// ---------------------------------------------------------------- the clobber guard

/**
 * The pages this run would actually rewrite, split by what the file on disk IS: verbatim seed
 * output of the fixture on disk (so the only difference is the model change now arriving — write
 * it), or a hand edit (writing would delete it — refuse). A page whose file does not exist yet is
 * new and has nothing to lose, so it is not here at all.
 */
const rewrites = planned.filter((p) => p.kind === "page" && p.now !== undefined && p.now !== p.text);
const edited = [];
const following = [];
if (rewrites.length > 0 && !force) {
  const index = tsxIndex;
  const fixtureChanged = new Set(planned.filter((p) => p.kind === "fixture" && p.now !== p.text).map((p) => p.rel));
  for (const p of rewrites) {
    const r = seedCheckPage(UI, p.page, defs, index);
    const moved = fixtureChanged.has(`fixtures/model/${p.page}.json`);
    // A mirror-only prop is not an edit, but writing would still drop it. Today only HAND_BUILT
    // pages carry one and this script never writes those, so this arm is a guard against that
    // changing — not a state the build is in.
    if (r.verbatim && !r.mirrorOnly) following.push({ ...p, moved });
    else edited.push({ ...p, moved, result: r });
  }
}

if (edited.length > 0) {
  const width = Math.max(...edited.map((e) => e.page.length));
  console.error(`seed:all: REFUSED — ${edited.length} page(s) in src/pages/ have been hand-edited, and seeding would overwrite them. NOTHING was written.`);
  for (const e of edited) {
    const where = e.result.error
      ? `cannot be compared with seed(its fixture): ${e.result.error}`
      : e.result.line === undefined
        ? "it carries a mirror-only prop (DIVERGENCES C14/E2), which seeding would drop"
        : `first difference at line ${e.result.line}${e.result.mirrorOnly ? ", and it carries a mirror-only prop" : ""}`;
    console.error(`  ${e.page.padEnd(width)}  ${e.rel}`);
    console.error(`  ${" ".repeat(width)}  edited — ${where}`);
    console.error(
      `  ${" ".repeat(width)}  ${
        e.moved
          ? "AND the model moved: its fixture changed in this run too, so seeding would BOTH discard your edit and bring the model change in. Port or reconcile the edit first."
          : "its fixture is unchanged, so seeding would only discard your edit."
      }`,
    );
    console.error(`  ${" ".repeat(width)}  see the difference: npm run reconcile -- ${e.page}`);
  }
  if (following.length > 0) {
    console.error(`  ${following.length} other page(s) are still verbatim seed output and would simply follow the model: ${following.map((f) => f.page).join(", ")}`);
  }
  console.error("  npm run seed:all -- --force  overwrites every one of them. THE EDIT IS LOST — it is only recoverable from git, if it was committed.");
  process.exit(3);
}

// ---------------------------------------------------------------- write

for (const p of planned) {
  if (p.now === p.text) continue;
  writeFileSync(p.file, p.text);
}
for (const f of removals) {
  unlinkSync(join(UI, "src", "pages", f));
  console.log(`seed:all: removed src/pages/${f} (no longer a mirrored page)`);
}

if (force && rewrites.length > 0) console.log(`seed:all: --force rewrote ${rewrites.length} page file(s) without the hand-edit check`);
console.log(`seed:all: ${entries.length} pages (${MODULE} + ${EXTRA_PAGES.length} named), ${widgets} widgets, ${seedFailures.length} page(s) with unmodelled widgets, ${noLayout.size} layout(s) without a component`);
