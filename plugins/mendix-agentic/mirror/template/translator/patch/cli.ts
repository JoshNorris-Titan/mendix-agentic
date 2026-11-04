/**
 * S7's three commands (scripts/{patch,reconcile,stale}.mjs are thin wrappers). NONE calls the
 * model: `patch` writes files, `reconcile` and `stale` read files.
 *
 *   npm run patch -- <Page> [--tsx <file>] [--baseline <json>] [--out <file>] [--rename old=new]…
 *       → out/patches/<Module.Page>.json (+ out/patches/<Module.Page>.ledger/op-NN.{before,after}.json,
 *         one pair per replace; the ledger file it records into is per run: .edits/mirror-<Page>-<run id>.json)
 *       exit 0 with ops, 0 with an empty op list when nothing changed (it says so), 1 refused, 2 usage
 *
 *   npm run reconcile -- [<Page>…] [--fresh <dir-or-file>] [--tsx <file>] [--allow-ahead] [--json]
 *       fresh model JSON vs the TSX, the fixture as ancestor → stale / ahead / unexplained (./reconcile.ts)
 *       exit 0 PASS in sync — or PENDING, with --allow-ahead, when the only outstanding things are
 *       `ahead` differences and stub-shape pages; 1 stale/unexplained; 2 cannot reconcile / usage
 *
 *   npm run stale -- [<Page>…] [--json]
 *       compiled pages vs fixtures, per widget NAME and CLASS only, and which side is older (./stale.ts)
 *       exit 0 in sync, 1 a difference, 2 cannot check (a page, or a widget whose design properties
 *       do not resolve) / usage
 *
 * <Page> is "Shop.Order_Overview" or "Order_Overview" (src/pages/registry.ts). `patch` on a page
 * outside the registry needs --baseline and --tsx (e.g. fixtures/expr/Shop.Order_Edit.json).
 * `patch` refuses an --out inside the model checkout (or any folder holding a .mpr).
 * `reconcile` and `stale` take registry pages only: reconcile has no --baseline (its ancestor is
 * always fixtures/model/<Page>.json).
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { assertNotRealCheckout, loadConfig } from "../../src/config.ts";
import type { JsonValue } from "../ir.ts";
import { loadDesignDefinitions } from "../design-defs.ts";
import { baselineFile, isMaterialized, MIRRORED_PAGES, pageTsxFile, pageTsxSource, readJson, readPageTsxIndex, registryPage, UsageError, type PageTsxIndex } from "./pages.ts";
import { buildPatch } from "./patch.ts";
import { reconcilePage, reconcileVerdict, type PageReconcile } from "./reconcile.ts";
import { checkStale, formatStale, staleExit } from "./stale.ts";
import { WIDGET_NAME } from "./edit.ts";

type Log = (s: string) => void;

interface Parsed {
  positional: string[];
  values: Map<string, string[]>;
  flags: Set<string>;
}

function parseArgs(argv: readonly string[], valued: readonly string[], flags: readonly string[]): Parsed {
  const out: Parsed = { positional: [], values: new Map(), flags: new Set() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (valued.includes(a)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) throw new UsageError(`${a} needs a value`);
      out.values.set(a, [...(out.values.get(a) ?? []), v]);
      i++;
    } else if (flags.includes(a)) out.flags.add(a);
    else if (a.startsWith("--")) throw new UsageError(`unknown option ${a}`);
    else out.positional.push(a);
  }
  return out;
}

const one = (p: Parsed, flag: string): string | undefined => {
  const v = p.values.get(flag);
  if (v && v.length > 1) throw new UsageError(`${flag} is given twice`);
  return v?.[0];
};

/** A page argument: a registry page, or any "Module.Page" when files are given explicitly. */
function pageName(arg: string, explicitFiles: boolean): string {
  try {
    return registryPage(arg).name;
  } catch (e) {
    if (explicitFiles && /^[A-Za-z0-9_]+\.[A-Za-z0-9_]+$/.test(arg)) return arg;
    throw e;
  }
}

function usage(log: Log, e: unknown, text: string): 2 {
  log(`${(e as Error).message}`);
  log(text);
  return 2;
}

// ------------------------------------------------------------------------------------ patch

const PATCH_USAGE = "usage: npm run patch -- <Page> [--tsx <file>] [--baseline <json>] [--out <file>] [--rename old=new]…";

export async function runPatch(argv: readonly string[], log: Log = console.log): Promise<number> {
  const cfg = loadConfig();
  let page: string;
  let tsxFile: string;
  let baseFile: string;
  let outFile: string;
  let renames: Array<{ from: string; to: string }>;
  try {
    const p = parseArgs(argv, ["--tsx", "--baseline", "--out", "--rename"], []);
    if (p.positional.length !== 1) throw new UsageError(`patch takes ONE page (got ${p.positional.length})`);
    const tsxArg = one(p, "--tsx");
    const baseArg = one(p, "--baseline");
    page = pageName(p.positional[0]!, tsxArg !== undefined && baseArg !== undefined);
    // `patch` turns an EDIT of a page file into model ops. An interpreted page has no file and so
    // no edit: seeding one and diffing it against the model would produce either nothing or, if
    // the model has moved since the fixture, a patch that pushes the OLD model back at it.
    if (!tsxArg && !isMaterialized(page)) {
      throw new UsageError(`${page} is interpreted: it has no src/pages/*.tsx, so there is no edit to patch. \`npm run materialize -- ${page} --why "<reason>"\` gives it one.`);
    }
    tsxFile = tsxArg ? resolve(tsxArg) : pageTsxFile(cfg.uiRoot, page);
    baseFile = baseArg ? resolve(baseArg) : baselineFile(cfg.uiRoot, page);
    outFile = resolve(one(p, "--out") ?? resolve(cfg.uiRoot, "out", "patches", `${page}.json`));
    // never write a patch inside the model checkout
    try {
      assertNotRealCheckout(outFile, cfg);
    } catch (e) {
      throw new UsageError(`--out: ${(e as Error).message}`);
    }
    renames = (p.values.get("--rename") ?? []).map((r) => {
      const m = /^([^=\s]+)=([^=\s]+)$/.exec(r);
      if (!m) throw new UsageError(`--rename needs old=new, got "${r}"`);
      if (!WIDGET_NAME.test(m[2]!)) throw new UsageError(`--rename ${r}: "${m[2]}" is not a widget name (letters, digits and underscores, not starting with a digit)`);
      return { from: m[1]!, to: m[2]! };
    });
    if (!existsSync(tsxFile)) throw new UsageError(`no such file: ${tsxFile}`);
  } catch (e) {
    if (e instanceof UsageError) return usage(log, e, PATCH_USAGE);
    throw e;
  }
  let baseline: JsonValue;
  try {
    baseline = readJson(baseFile) as JsonValue;
  } catch (e) {
    if (e instanceof UsageError) return usage(log, e, PATCH_USAGE);
    throw e;
  }
  const ledgerDir = resolve(dirname(outFile), `${basename(outFile, ".json")}.ledger`);
  const result = buildPatch({
    page,
    baseline,
    baselineFile: baseFile,
    tsx: readFileSync(tsxFile, "utf8"),
    tsxFile,
    renames,
    uiRoot: cfg.uiRoot,
    checkout: cfg.checkout,
    ledgerDir,
    designDefinitions: loadDesignDefinitions(cfg.checkout),
  });
  mkdirSync(dirname(outFile), { recursive: true });
  if (existsSync(ledgerDir) && statSync(ledgerDir).isDirectory()) rmSync(ledgerDir, { recursive: true, force: true });
  if (result.ledgerValues.length) mkdirSync(ledgerDir, { recursive: true });
  for (const v of result.ledgerValues) writeFileSync(v.path, `${JSON.stringify(v.value, null, 2)}\n`);
  writeFileSync(outFile, `${JSON.stringify(result.file, null, 2)}\n`);
  const f = result.file;
  log(`patch ${page}: ${f.status.toUpperCase()} → ${outFile}`);
  for (const s of f.summary) log(`  ${s}`);
  for (const r of f.refusals) log(`  REFUSED ${r.widget}: ${r.reason}${r.fix ? `\n          fix: ${r.fix}` : ""}`);
  for (const n of f.notes) log(`  note: ${n}`);
  for (const w of f.warnings) log(`  WARNING: ${w}`);
  if (f.status === "ops") {
    log(`  ledger: ${f.ledger.commands.length} record command(s) into ${f.ledger.file}, run in ${f.ledger.cwd} BEFORE applying (see the file) — replaces only`);
    log(`  revert: ${f.revert.ops.length} op(s) in the file undo the whole patch (removes, adds and key order included — which the ledger cannot)`);
  }
  log("  nothing was applied: this is a dry-run file for pg_patch_page (see its header)");
  return result.exitCode;
}

// ------------------------------------------------------------------------------------ reconcile

const RECONCILE_USAGE = "usage: npm run reconcile -- [<Page>…] [--fresh <dir-or-file>] [--tsx <file>] [--allow-ahead] [--json]";

export async function runReconcile(argv: readonly string[], log: Log = console.log): Promise<number> {
  const cfg = loadConfig();
  let jobs: Array<{ page: string; fresh: string; ancestor: string; tsx: string | undefined; index?: PageTsxIndex; from?: string }>;
  let allowAhead: boolean;
  let json: boolean;
  try {
    const p = parseArgs(argv, ["--fresh", "--tsx"], ["--allow-ahead", "--json"]);
    allowAhead = p.flags.has("--allow-ahead");
    json = p.flags.has("--json");
    const pages = p.positional.length ? p.positional.map((a) => registryPage(a).name) : MIRRORED_PAGES.map((x) => x.name);
    const fresh = one(p, "--fresh");
    const tsx = one(p, "--tsx");
    if (tsx && pages.length !== 1) throw new UsageError("--tsx names the TSX of ONE page");
    const freshIsFile = fresh !== undefined && existsSync(fresh) && statSync(fresh).isFile();
    if (fresh !== undefined && !existsSync(fresh)) throw new UsageError(`--fresh: no such file or folder: ${fresh}`);
    if (freshIsFile && pages.length !== 1) throw new UsageError("--fresh <file> is ONE page's pull: name that page");
    // An INTERPRETED page has no file, and its TSX is `seed(its own fixture)` — that is literally
    // what src/pages/render.tsx renders. So reconcile still answers the question it always
    // answered for it: the TSX side equals the ancestor, and any difference is the MODEL moving.
    const index = readPageTsxIndex(cfg.uiRoot);
    jobs = pages.map((page) => ({
      page,
      ancestor: baselineFile(cfg.uiRoot, page),
      fresh: fresh === undefined ? baselineFile(cfg.uiRoot, page) : freshIsFile ? resolve(fresh) : resolve(fresh, `${page}.json`),
      tsx: tsx ? resolve(tsx) : undefined,
      index,
    }));
  } catch (e) {
    if (e instanceof UsageError) return usage(log, e, RECONCILE_USAGE);
    throw e;
  }
  const defs = loadDesignDefinitions(cfg.checkout);
  const results: PageReconcile[] = [];
  for (const j of jobs) {
    let r: PageReconcile;
    try {
      const src = j.tsx !== undefined ? { text: readFileSync(j.tsx, "utf8"), file: j.tsx, materialized: true } : pageTsxSource(cfg.uiRoot, j.page, { ...(j.index ? { index: j.index } : {}), designDefinitions: defs });
      j.from = src.materialized ? src.file : `seed(fixtures/model/${j.page}.json) — the page is interpreted, it has no file`;
      r = reconcilePage({ page: j.page, ancestor: readJson(j.ancestor) as JsonValue, fresh: readJson(j.fresh) as JsonValue, tsx: src.text, tsxFile: src.file, designDefinitions: defs });
    } catch (e) {
      if (!(e instanceof UsageError)) throw e;
      r = { page: j.page, status: "error", differences: [], counts: { stale: 0, ahead: 0, unexplained: 0 }, error: e.message };
    }
    results.push(r);
  }
  const { verdict, code, counts } = reconcileVerdict(results, allowAhead);
  if (json) {
    log(JSON.stringify({ allowAhead, verdict, exitCode: code, counts, jobs, results }, null, 2));
    return code;
  }
  const width = Math.max(...results.map((r) => r.page.length));
  for (const [i, r] of results.entries()) {
    const j = jobs[i]!;
    const counts = `stale ${r.counts.stale} · ahead ${r.counts.ahead} · unexplained ${r.counts.unexplained}`;
    log(`${r.page.padEnd(width)}  ${r.status.toUpperCase().padEnd(11)} ${r.status === "error" ? r.error : counts}`);
    log(`  fresh ${j.fresh === j.ancestor ? "= the fixture (no --fresh)" : j.fresh} · TSX ${j.from ?? j.tsx ?? "(not resolved)"}`);
    for (const d of r.differences) log(`  ${d.class.toUpperCase().padEnd(11)} ${d.widget}  ${d.what}`);
  }
  // The machine verdict line. `scripts/verify.mjs` reads THIS, not the exit code: exit 2 is both
  // "a Gate 2 stub page" and "a page that genuinely cannot be reconciled", and a gate that cannot
  // tell them apart must call both FAIL. Its absence means reconcile did not finish, which is FAIL.
  log(`reconcile: VERDICT in-sync=${counts["in-sync"]} ahead=${counts.ahead} stale=${counts.stale} unexplained=${counts.unexplained} stub=${counts.stub} error=${counts.error}`);
  log(
    `reconcile: ${verdict}${
      verdict === "PENDING"
        ? " — pending Gate 2 work only (a TSX edit the model does not have yet, or a page whose new widgets are the first of their type). `--strict` makes it a failure; `npm run port -- <Page>` clears it"
        : allowAhead
          ? " (--allow-ahead: pending patches allowed)"
          : ""
    }`,
  );
  return code;
}

// ------------------------------------------------------------------------------------ stale

const STALE_USAGE = "usage: npm run stale -- [<Page>…] [--json]";

export async function runStale(argv: readonly string[], log: Log = console.log): Promise<number> {
  const cfg = loadConfig();
  let pages: string[] | undefined;
  let json: boolean;
  try {
    const p = parseArgs(argv, [], ["--json"]);
    json = p.flags.has("--json");
    pages = p.positional.length ? p.positional.map((a) => registryPage(a).name) : undefined;
  } catch (e) {
    if (e instanceof UsageError) return usage(log, e, STALE_USAGE);
    throw e;
  }
  const r = checkStale(cfg, pages ? { pages } : {});
  const code = staleExit(r);
  if (json) {
    log(JSON.stringify({ exitCode: code, ...r }, null, 2));
    return code;
  }
  log(`stale: fixtures (fixtures/model/) vs compiled pages (${resolve(cfg.deploymentWeb, "pages")}${cfg.checkoutOverridden ? `, ${cfg.checkoutOverrideEnv}` : ""})`);
  for (const l of formatStale(r)) log(l);
  log(`stale: ${code === 0 ? "IN SYNC" : code === 1 ? "DIFFERS" : "CANNOT CHECK"} (${r.pages.length} page(s))`);
  return code;
}
