/**
 * `npm run materialize -- <Page> --why "<reason>"` — give an interpreted page a real file to edit.
 * `npm run dematerialize -- <Page>` — take it away again once the edit has landed.
 *
 * Since 2026-09-19 a mirrored page normally has NO `src/pages/*.tsx`: it is interpreted from
 * `fixtures/model/<Page>.json` at render time (src/pages/render.tsx), through the same `seed` walk
 * that used to print a file. Gate 2 Lane A still needs a file — page structure goes into that
 * page's TSX, `npm run patch` and `npm run port` read it, and the ESLint page rules keep it
 * emittable — so this is how a page gets one, for exactly as long as it is being worked on.
 *
 * MATERIALIZE writes `seed(fixtures/model/<Page>.json)`, byte for byte what the generator used to
 * write, adds an entry to `src/pages/materialized.ts` with the reason you gave, and re-runs
 * `npm run seed:all` so the loader points at the module instead of the interpreter. The page
 * renders identically the moment before and the moment after — `test/P7/interpreter.test.tsx` is
 * what says so — so materializing is never itself a change.
 *
 * THEN YOU EDIT IT, AND THAT IS NOT A FAILURE. The moment the file stops being `seed(its own
 * fixture)` it classifies EDITED (`translator/cli.ts` → `seedCheckClass`, the same call
 * `npm run seed:check`, `seed:all`'s clobber guard and `npm run sync` all report), and every check
 * that reads the file follows: P7 stops requiring the interpreter and the module to render the
 * same DOM, `reconcile` says `ahead`, `seed:all` refuses to overwrite it. Nothing has to be
 * declared, and the entry written below carries no flag to keep in step. Until 2026-09-19 it
 * carried `interpreterMatches: true`, which this script hard-coded and nobody flipped, so the
 * first Lane A edit turned `npm run check` red with what looked like an interpreter bug.
 *
 * DEMATERIALIZE is the inverse, and it REFUSES while the file still says anything the model does
 * not: deleting it would delete the edit. `npm run seed:check -- <Page>` names the first
 * difference, `npm run reconcile -- <Page>` explains it, and `npm run port -- <Page>` is what
 * makes it go away by putting it in the model. There is no `--force`: an edit that has not been
 * ported is not one this script is allowed to throw away.
 *
 * Exit: 0 done · 2 usage, or a page that is already in the state asked for · 3 refused (the file
 *       carries an edit, or seeding it does not reproduce it).
 */
import { isFrozenDocument } from "../src/layouts/documentPageClasses.ts";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const UI = resolve(fileURLToPath(import.meta.url), "..", "..");
const { loadConfig } = await import(pathToFileURL(resolve(UI, "src", "config.ts")).href);
const { seed } = await import(pathToFileURL(resolve(UI, "translator", "index.ts")).href);
const { loadDesignDefinitions } = await import(pathToFileURL(resolve(UI, "translator", "design-defs.ts")).href);
const { seedCheckClass, seedCheckPage, SEED_CHECK_LABEL } = await import(pathToFileURL(resolve(UI, "translator", "cli.ts")).href);
const { interpretedPageFile, readJson, registryPage } = await import(pathToFileURL(resolve(UI, "translator", "patch", "pages.ts")).href);
const { MATERIALIZED_PAGES } = await import(pathToFileURL(resolve(UI, "src", "pages", "materialized.ts")).href);

const LIST_FILE = resolve(UI, "src", "pages", "materialized.ts");
const posix = (p) => p.split(sep).join("/");
const rel = (p) => posix(relative(UI, p));

export function usage(mode, message) {
  if (message) console.error(message);
  console.error(
    mode === "materialize"
      ? 'usage: npm run materialize -- <Page> --why "<one sentence: why this page needs a file>"'
      : "usage: npm run dematerialize -- <Page>",
  );
  return 2;
}

/**
 * `src/pages/materialized.ts` is edited as TEXT, not regenerated, because most of it is prose: the
 * header that says what the file is for, and a `why` per page that a human wrote. Regenerating it
 * would throw all of that away. Both edits keep the file's own newline style (this repo's working
 * copies are CRLF and git stores LF).
 */
const NL = (text) => (text.includes("\r\n") ? "\r\n" : "\n");

/** Inserts an entry at the end of MATERIALIZED_PAGES, keeping the file's prose and comments. */
function addEntry(name, why) {
  const text = readFileSync(LIST_FILE, "utf8");
  const nl = NL(text);
  const empty = "MATERIALIZED_PAGES: readonly MaterializedPage[] = [];";
  if (text.includes(empty)) {
    // The list as shipped is one line; open it up so the entry has a line of its own.
    const entry = [`[`, `  {`, `    name: ${JSON.stringify(name)},`, `    why: ${JSON.stringify(why)},`, `  },`, `];`].join(nl);
    writeFileSync(LIST_FILE, text.replace(empty, `MATERIALIZED_PAGES: readonly MaterializedPage[] = ${entry}`));
    return;
  }
  const marker = `${nl}];${nl}`;
  const at = text.lastIndexOf(marker);
  if (at < 0) throw new Error(`${rel(LIST_FILE)}: cannot find the end of MATERIALIZED_PAGES`);
  const entry = [``, `  {`, `    name: ${JSON.stringify(name)},`, `    why: ${JSON.stringify(why)},`, `  },`].join(nl);
  writeFileSync(LIST_FILE, text.slice(0, at) + entry + text.slice(at));
}

/** Removes one entry, leaving every other line of the file as it was. */
function removeEntry(name) {
  const text = readFileSync(LIST_FILE, "utf8");
  const nl = NL(text);
  const head = `${nl}  {${nl}    name: ${JSON.stringify(name)},`;
  const start = text.indexOf(head);
  if (start < 0) throw new Error(`${rel(LIST_FILE)}: no entry for ${name}`);
  const tail = `${nl}  },`;
  const end = text.indexOf(tail, start);
  if (end < 0) throw new Error(`${rel(LIST_FILE)}: the entry for ${name} is not shaped as expected`);
  writeFileSync(LIST_FILE, text.slice(0, start) + text.slice(end + tail.length));
}

/**
 * Rewrites src/pages/pages.ts (and registry.ts) from what is now on disk — the loader's two arms,
 * one per page. `--registries-only` because a full `seed:all` also rewrites every fixture and every
 * materialized page's TSX, and its clobber guard refuses the whole run while ANY page is mid-edit,
 * which is the normal state of a ticket and has nothing to do with the page being materialized.
 */
function regenerate(log) {
  const r = spawnSync(process.execPath, ["--import", "tsx", resolve(UI, "scripts", "seed-all.mjs"), "--registries-only"], { cwd: UI, encoding: "utf8" });
  for (const line of `${r.stdout ?? ""}${r.stderr ?? ""}`.split("\n")) if (line.trim()) log(`  seed:all: ${line}`);
  return r.status ?? 1;
}

export async function run(mode, argv, log = console.log) {
  const args = [...argv];
  let why;
  const i = args.indexOf("--why");
  if (i >= 0) {
    why = args[i + 1];
    args.splice(i, 2);
  }
  const unknown = args.find((a) => a.startsWith("--"));
  if (unknown) return usage(mode, `unknown option ${unknown}`);
  if (args.length !== 1) return usage(mode, `name exactly one page (got ${args.length})`);

  let page;
  try {
    page = registryPage(args[0]).name;
  } catch (e) {
    return usage(mode, e.message);
  }

  const cfg = loadConfig();
  const file = interpretedPageFile(UI, page);
  const listed = MATERIALIZED_PAGES.some((p) => p.name === page);

  if (mode === "materialize") {
    if (!why || !why.trim()) return usage(mode, "--why is required: src/pages/materialized.ts carries a reason per page, and an entry with no reason is how a keep-set rots");
    if (existsSync(file) || listed) {
      log(`${page} is already materialized (${rel(file)}${listed ? "" : ", but not listed in src/pages/materialized.ts"}).`);
      return 2;
    }
    const json = readJson(resolve(UI, "fixtures", "model", `${page}.json`));
    const out = seed(json, { page, importBase: "..", source: `fixtures/model/${page}.json`, designDefinitions: loadDesignDefinitions(cfg.checkout) });
    const bad = [...Object.keys(out.report.unmodelled), ...out.report.refused.map((r) => r.widget), ...out.report.designErrors.map((d) => d.widget)];
    if (bad.length) {
      console.error(`${page} does not seed cleanly (${bad.join(", ")}) — nothing was written.`);
      return 3;
    }
    // The list first: if its shape has moved and the edit throws, nothing has been written yet.
    addEntry(page, why.trim());
    writeFileSync(file, out.tsx);
    log(`materialize: wrote ${rel(file)} (${out.tsx.split("\n").length} lines) and listed it in ${rel(LIST_FILE)}`);
    if (isFrozenDocument(page)) {
      log(`materialize: ${page} is a frozen PDF document (ST-28): its look is pinned in core/_document-pdf.scss, and port refuses it without --frozen-ok "<why>".`);
    }
    const code = regenerate(log);
    if (code !== 0) {
      console.error("materialize: seed:all did not finish cleanly — see above. The file and the entry are written; fix what it named and re-run `npm run seed:all`.");
      return code;
    }
    log(`materialize: ${page} now loads from ${rel(file)}. Edit it, then \`npm run port -- ${page}\`, then \`npm run dematerialize -- ${page}\`.`);
    log(`  Once you edit it the file is EDITED, not verbatim seed output: \`npm run seed:check -- ${page}\` and \`npm run reconcile -- ${page}\``);
    log("  report that as work in flight, and no gate treats it as a failure. Nothing else needs saying anywhere.");
    return 0;
  }

  if (!existsSync(file) && !listed) {
    log(`${page} is already interpreted — it has no file in src/pages/.`);
    return 2;
  }
  if (existsSync(file)) {
    const r = seedCheckPage(UI, page, loadDesignDefinitions(cfg.checkout));
    const cls = seedCheckClass(r);
    if (cls !== "verbatim") {
      console.error(`dematerialize: REFUSED — ${rel(file)} is ${SEED_CHECK_LABEL[cls]}, so deleting it would delete what it says that the model does not.`);
      if (r.error) console.error(`  cannot be compared with seed(its fixture): ${r.error}`);
      else if (cls === "mirror-only") console.error("  it carries a mirror-only prop (MIRROR_ONLY_PROPS, DIVERGENCES C14/E2), which only this file holds.");
      else console.error(`  first difference at line ${r.line}:\n    seed  ${r.seeded}\n    file  ${r.actual}`);
      console.error(`  see it: npm run reconcile -- ${page}     put it in the model: npm run port -- ${page}`);
      console.error("  there is no --force: an edit that has not been ported is not this script's to throw away.");
      return 3;
    }
    unlinkSync(file);
    log(`dematerialize: removed ${rel(file)} — it was verbatim seed output, so the interpreter renders exactly what it did`);
  }
  if (listed) removeEntry(page);
  const code = regenerate(log);
  if (code !== 0) {
    console.error("dematerialize: seed:all did not finish cleanly — see above.");
    return code;
  }
  log(`dematerialize: ${page} is now rendered from fixtures/model/${page}.json`);
  return 0;
}

// ./dematerialize.mjs imports `run` and calls it with the other mode, so this only fires when
// this file is the entry point.
if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(await run("materialize", process.argv.slice(2)));
