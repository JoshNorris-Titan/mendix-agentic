// @vitest-environment node
/**
 * P2 step 8 — the authoring test relaxed, and what took its place.
 *
 * Byte identity against `seed` output is the non-gating `npm run seed:check`; the gates (`reconcile`,
 * `check`) judge emit identity, so a Gate 2 edit does not turn the whole path red while it is in flight.
 *
 * What did NOT change, and this file holds it: the `src/pages/` ESLint rules (eslint.config.js)
 * — they are what keeps `emit` total.
 *
 * The page these cases use is one of this app's mirrored pages that is INTERPRETED (no src/pages/*.tsx) and has a
 * classed widget to edit; the cases that need a page FILE point the check at a scratch file, or at a scratch uiRoot,
 * built from that page's own seed. An app with no such page reports them NOT RUN.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seedCheck, seedCheckClass, seedCheckPage, runSeedCheck, SEED_CHECK_LABEL, withoutMirrorOnlyProps } from "../../../translator/cli.ts";
import { runReconcile } from "../../../translator/patch/cli.ts";
import {
  HAND_BUILT_PAGES,
  MATERIALIZED_PAGES,
  MIRRORED_PAGES,
  pageTsxFile,
  pageTsxSource,
  readPageTsxIndex,
  SEEDED_PAGES,
  unparseablePageFile,
  interpretedPageFile,
  type PageTsxIndex,
} from "../../../translator/patch/pages.ts";
import { loadDesignDefinitions, pageNames } from "../../../translator/index.ts";
import { classifyDiffTouched, PATH_BLURB, runVerify, STEPS } from "../../../scripts/verify.mjs";
import { notHere } from "../support/not-here.ts";
import { cfg, classWriteOn, fixture, mirroredClassWrite, PAGES, tsxOf } from "./helpers.ts";

const packageJson = JSON.parse(readFileSync(resolve(cfg.uiRoot, "package.json"), "utf8")) as { scripts: Record<string, string> };
/** An interpreted mirrored page (no src/pages/*.tsx) with a classed widget to edit, or undefined. */
const HOME = (() => {
  const files = readPageTsxIndex(cfg.uiRoot).files;
  return PAGES.find((p) => !files.has(p) && classWriteOn(p) !== undefined);
})();
const NO_HOME = "this app has no interpreted mirrored page (no src/pages/*.tsx) with a classed widget to edit";

describe("seed:check — byte identity, kept but not a gate", () => {
  it("the page lists are subsets of the registry: a seeded, hand-built or materialized page is a mirrored page", () => {
    const mirrored = MIRRORED_PAGES.map((p) => p.name);
    for (const p of [...SEEDED_PAGES, ...Object.keys(HAND_BUILT_PAGES), ...MATERIALIZED_PAGES.map((m) => m.name)]) expect(mirrored, p).toContain(p);
  });

  it("checks exactly the app's default list (SEEDED_PAGES), each with a verdict and no error", () => {
    const results = seedCheck(cfg.uiRoot, cfg.checkout);
    expect(results.map((r) => r.page)).toEqual([...SEEDED_PAGES]);
    for (const r of results) expect([r.page, typeof r.verbatim, r.error], r.page).toEqual([r.page, "boolean", undefined]);
  });

  it("an interpreted page is checked against its own fixture and reports no line", (ctx) => {
    if (!HOME) return notHere(ctx, NO_HOME);
    const [only] = seedCheck(cfg.uiRoot, cfg.checkout, [HOME]);
    expect([only!.page, only!.verbatim, only!.interpreted]).toEqual([HOME, true, true]);
    expect([only!.line, only!.seeded, only!.actual]).toEqual([undefined, undefined, undefined]);
  });

  it("is a script, and `verify` does not run it", () => {
    expect(packageJson.scripts["seed:check"]).toBe("node --import tsx scripts/seed-check.mjs");
    expect(STEPS.map((s) => s.name)).not.toContain("seed:check");
  });

  it("exits 0 while the default list is verbatim (1 when a page there is edited); a bad flag or a mixed --all is a usage error (2)", async (ctx) => {
    const quiet = () => {};
    const allVerbatim = seedCheck(cfg.uiRoot, cfg.checkout).every((r) => r.verbatim);
    expect(await runSeedCheck([], quiet)).toBe(allVerbatim ? 0 : 1);
    expect(await runSeedCheck(["--all"], quiet)).not.toBe(2);
    expect(await runSeedCheck(["--nonsense"], quiet)).toBe(2);
    expect(await runSeedCheck(["--all", "Sample.Home"], quiet)).toBe(2);
    if (!HOME) return notHere(ctx, NO_HOME);
    expect(await runSeedCheck([HOME], quiet)).toBe(0);
  });

  it("strips mirror-only props before comparing, exactly as patch / port / reconcile do", () => {
    const tsx = ["<PopupLayout", "  title=\"x\"", "  popupWidth={1200}", "  popupResizable", ">"].join("\n");
    expect(withoutMirrorOnlyProps(tsx).split("\n")).toEqual(["<PopupLayout", '  title="x"', ">"]);
  });
});

describe("what P2 step 8 changed in the gate", () => {
  it("`npm run reconcile` tolerates pending Gate 2 work by default, and --strict takes it back", () => {
    // The tolerance used to be --allow-ahead, which ONLY `verify` ever passed — so a human running
    // `npm run reconcile` mid-ticket got FAIL for the normal in-progress state and learned to ignore
    // the verdict. It is the DEFAULT of the npm command; the library (runReconcile) still needs the flag.
    const src = readFileSync(resolve(cfg.uiRoot, "scripts", "reconcile.mjs"), "utf8");
    expect(src).toMatch(/includes\("--strict"\)/);
    expect(src).toContain('argv.push("--allow-ahead")');
    expect(packageJson.scripts.reconcile).toBe("node --import tsx scripts/reconcile.mjs");
    // MIRROR_VERIFY is gone: a variable no code reads must not be set.
    const verifySrc = readFileSync(resolve(cfg.uiRoot, "scripts", "verify.mjs"), "utf8");
    expect(verifySrc, "a variable no code reads must not be set").not.toContain('MIRROR_VERIFY: "1"');
    expect(src, "and reconcile must not start reading it again").not.toContain("MIRROR_VERIFY");
  });

  it("a PENDING TSX EDIT fails a plain reconcile and PENDS one with --allow-ahead", async (ctx) => {
    // A page's TSX ahead of its fixture is what a Gate 2 iteration looks like from the inside, and
    // `gate` must not be red for its whole duration.
    const edit = mirroredClassWrite();
    if (!edit) return notHere(ctx, "no portable mirrored page has a classed widget to edit");
    const { page, tsx } = edit;
    const dir = mkdtempSync(resolve(tmpdir(), "mirror-p2-ahead-"));
    try {
      const edited = resolve(dir, "page.ahead.tsx");
      writeFileSync(edited, tsx);
      const lines: string[] = [];
      const log = (s: string) => lines.push(s);

      expect(await runReconcile([page, "--tsx", edited], log)).toBe(1);
      expect(lines.filter((l) => l.includes("AHEAD")).length).toBeGreaterThan(0);
      expect(lines.at(-1)).toBe("reconcile: FAIL");

      lines.length = 0;
      expect(await runReconcile([page, "--tsx", edited, "--allow-ahead"], log)).toBe(0);
      expect(lines.at(-1)).toContain("reconcile: PENDING");
      expect(lines.at(-1)).toContain("makes it a failure");
      // The machine verdict line scripts/verify.mjs reads, one line above the human one.
      expect(lines.at(-2)).toBe("reconcile: VERDICT in-sync=0 ahead=1 stale=0 unexplained=0 stub=0 error=0");
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    }
  });

  it("the src/pages/ ESLint rules are NOT relaxed — they keep emit total", () => {
    const config = readFileSync(resolve(cfg.uiRoot, "eslint.config.js"), "utf8");
    for (const rule of ["mirror/page-imports", "mirror/library-components", "mirror/no-raw-html", "mirror/literal-props"]) expect(config).toContain(rule);
    expect(config).toContain("src/pages/");
  });
});

/**
 * The verbatim check generalised: it tells "the model moved" from "somebody edited this page", so `seed:all`
 * does not rewrite a hand-edited page unconditionally.
 */
describe("the general verbatim check", () => {
  const defs = loadDesignDefinitions(cfg.checkout);
  const index = readPageTsxIndex(cfg.uiRoot);
  /** An index that answers with a file of our own, so a test never edits src/pages/. */
  const pointingAt = (page: string, file: string): PageTsxIndex => ({ files: new Map([[page, file]]), duplicates: new Map(), unparseable: new Map() });
  let scratchDir: string;
  beforeEach(() => {
    scratchDir = mkdtempSync(resolve(tmpdir(), "mirror-p2-seedcheck-"));
  });
  afterEach(() => rmSync(scratchDir, { recursive: true, force: true, maxRetries: 5 }));
  const scratch = (name: string, text: string): string => {
    const file = resolve(scratchDir, name);
    writeFileSync(file, text);
    return file;
  };

  it("resolves every MATERIALIZED page in ONE pass, with no duplicate claim, and claims no other", () => {
    // Most pages have no file at all: they are interpreted from their fixture (src/pages/render.tsx).
    // The index is about FILES, so it holds exactly the materialized ones (none yet), and
    // test/P7/materialized.test.ts ties that set to src/pages/materialized.ts.
    expect(index.duplicates.size).toBe(0);
    for (const p of MATERIALIZED_PAGES) expect(index.files.get(p.name), p.name).toBeTruthy();
    expect([...index.files.keys()].sort()).toEqual(MATERIALIZED_PAGES.map((p) => p.name).sort());
  });

  it("a page with no file is INTERPRETED, not unchecked — and a page that does not exist is still an error", (ctx) => {
    const interpreted = MIRRORED_PAGES.map((p) => p.name).find((n) => !index.files.has(n));
    if (!interpreted) return notHere(ctx, "every mirrored page has a src/pages/*.tsx file (or there are none): no interpreted page to check");
    const r = seedCheckPage(cfg.uiRoot, interpreted, defs, index);
    expect([r.error, r.verbatim, r.interpreted]).toEqual([undefined, true, true]);
    expect(seedCheckClass(r)).toBe("interpreted");
    // The dangerous confusion: "no file" is also what a typo looks like.
    expect(seedCheckPage(cfg.uiRoot, "Sample.NotAPage", defs, index).error).toContain("not a mirrored page");
  });

  it("calls a hand edit EDITED and names the line — the guard's whole decision", (ctx) => {
    if (!HOME) return notHere(ctx, NO_HOME);
    const before = tsxOf(HOME, fixture(HOME));
    const verbatim = scratch("page.verbatim.tsx", before);
    expect(seedCheckPage(cfg.uiRoot, HOME, defs, pointingAt(HOME, verbatim)).verbatim).toBe(true);

    const editedTsx = classWriteOn(HOME)!.tsx;
    const edited = scratch("page.edited.tsx", editedTsx);
    const r = seedCheckPage(cfg.uiRoot, HOME, defs, pointingAt(HOME, edited));
    expect(r.verbatim).toBe(false);
    // The line it names is the FIRST that differs: everything above it is the seed's, it is the edited
    // file's own line, and the edit is at or below it.
    const was = before.split("\n");
    const now = editedTsx.split("\n");
    expect(was[r.line! - 1]).not.toBe(undefined);
    expect(now.slice(0, r.line! - 1)).toEqual(was.slice(0, r.line! - 1));
    expect(r.actual).toBe(now[r.line! - 1]);
    expect(now.slice(r.line! - 1).join("\n")).toContain("suite-p2-probe");
    expect(seedCheckClass(r)).toBe("edited");
  });

  it("a mirror-only prop is a registered divergence, NOT an edit", (ctx) => {
    if (!HOME) return notHere(ctx, NO_HOME);
    // `patch`, `port` and `reconcile` all strip MIRROR_ONLY_PROPS for exactly this reason, so the
    // page stays VERBATIM — but it is flagged, because anything that rewrites the file drops it.
    const before = tsxOf(HOME, fixture(HOME)).split("\n");
    const at = before.findIndex((l) => /^\s*<\w+/.test(l) && l.includes("<MirrorRuntime") === false && l.endsWith(">") === false);
    expect(at, "a multi-line opening tag to put the prop in").toBeGreaterThanOrEqual(0);
    const withProp = scratch("page.mirroronly.tsx", [...before.slice(0, at + 1), "  popupWidth={1200}", ...before.slice(at + 1)].join("\n"));
    const r = seedCheckPage(cfg.uiRoot, HOME, defs, pointingAt(HOME, withProp));
    expect(r.verbatim).toBe(true);
    expect(r.mirrorOnly).toBe(true);
    expect(r.line).toBeUndefined(); // nothing differs once the prop is stripped
    expect(seedCheckClass(r)).toBe("mirror-only");
  });

  it("gives every command ONE classification, so they cannot label a page differently", () => {
    // `sync` and `seed:check` once disagreed about the same page. Both read seedCheckClass now.
    const all = seedCheck(cfg.uiRoot, cfg.checkout, MIRRORED_PAGES.map((p) => p.name));
    for (const r of all) expect(seedCheckClass(r), r.page).toBe(index.files.has(r.page) ? seedCheckClass(seedCheckPage(cfg.uiRoot, r.page, defs, index)) : "interpreted");
    expect(all.map(seedCheckClass)).not.toContain("cannot-check");
    for (const cls of ["verbatim", "mirror-only", "edited", "cannot-check", "interpreted"] as const) expect(SEED_CHECK_LABEL[cls]).toBeTruthy();
  });

  it("reports a page it cannot compare instead of throwing", (ctx) => {
    // Two files claiming the same page: neither can be the one to compare, and it must say so
    // rather than pick one. (A page with no file at all is INTERPRETED, which is above.)
    const page = MIRRORED_PAGES[0]?.name;
    if (!page) return notHere(ctx, "this app has no mirrored page");
    const r = seedCheckPage(cfg.uiRoot, page, defs, { files: new Map(), duplicates: new Map([[page, ["a.tsx", "b.tsx"]]]), unparseable: new Map() });
    expect(r.verbatim).toBe(false);
    expect(r.error).toContain(page);
  });

  /*
   * A THIRD STATE, which used to be reported as the SECOND. `readPageTsxIndex` once swallowed a parse
   * error, so a src/pages/*.tsx that exists and does not parse left the index exactly as a page with no
   * file does — and `seedCheckPage` then answered INTERPRETED, exit 0, with an unported edit sitting on
   * disk. These run against a TEMPORARY uiRoot with a src/pages/ of its own: nothing here writes a broken
   * file into the real src/pages/.
   */
  describe("a file that will not parse is not a page that has no file", () => {
    /** Any mirrored page: the file below is written for it into a scratch uiRoot. */
    const PAGE = MIRRORED_PAGES[0]?.name ?? "Sample.Home";
    const FILE = basename(interpretedPageFile(cfg.uiRoot, PAGE));
    const { constant, component } = pageNames(PAGE);
    let root: string;
    const write = (name: string, text: string): string => {
      const file = resolve(root, "src", "pages", name);
      writeFileSync(file, text, "utf8");
      return file;
    };

    beforeEach(() => {
      root = mkdtempSync(resolve(tmpdir(), "mirror-p2-pages-"));
      mkdirSync(resolve(root, "src", "pages"), { recursive: true });
    });
    afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

    /** What a hand edit that went wrong looks like: the page root is intact, the body is not. */
    const BROKEN = [
      'import { MirrorRuntime } from "../data/index.ts";',
      "",
      `export const ${constant} = ${JSON.stringify(PAGE)};`,
      "",
      `export function ${component}() {`,
      "  return (",
      `    <MirrorRuntime page={${constant}}>`,
      "      <Container class={computeTheClass()} />", // a call: the translator refuses it
      "    </MirrorRuntime>",
      "  );",
      "}",
      "",
    ].join("\n");

    it("readPageTsxIndex records it, and still skips a module that is simply not a page", () => {
      const file = write(FILE, BROKEN);
      // A real module that does not parse as a page and is not one: src/pages/render.tsx is this.
      write("render.tsx", 'export const NOT_A_PAGE = 1;\nexport function two(): number { return 2; }\n');
      const idx = readPageTsxIndex(root);
      expect(idx.files.size, "nothing claims a page").toBe(0);
      expect([...idx.unparseable.keys()]).toEqual([file]);
      expect(idx.unparseable.get(file)!.error).toContain(FILE);
      expect(unparseablePageFile(root, PAGE, idx)!.file).toBe(file);
    });

    it("seedCheckPage says CANNOT CHECK with the parse error, never INTERPRETED", (ctx) => {
      if (!MIRRORED_PAGES[0]) return notHere(ctx, "this app has no mirrored page to write a broken file for");
      write(FILE, BROKEN);
      const idx = readPageTsxIndex(root);
      const r = seedCheckPage(root, PAGE, defs, idx);
      expect(seedCheckClass(r), "the page's file is on disk: it is not interpreted").toBe("cannot-check");
      expect(r.interpreted).toBeUndefined();
      expect(r.verbatim).toBe(false);
      expect(r.error).toMatch(/EXISTS and does not parse/);
      expect(r.error).toMatch(/unported Gate 2 edit/);
      expect(r.file).toBe(`src/pages/${FILE}`);
    });

    it("pageTsxSource and pageTsxFile refuse it instead of seeding the fixture behind it", () => {
      write(FILE, BROKEN);
      const idx = readPageTsxIndex(root);
      expect(() => pageTsxSource(root, PAGE, { index: idx, designDefinitions: defs })).toThrow(/EXISTS and does not parse/);
      expect(() => pageTsxFile(root, PAGE, idx)).toThrow(/EXISTS and does not parse/);
    });

    it("a page that really has no file is still INTERPRETED, and the real src/pages/ has nothing broken in it", (ctx) => {
      // The repo as it stands: render.tsx does not parse as a page and must NOT be reported.
      expect([...readPageTsxIndex(cfg.uiRoot).unparseable.keys()]).toEqual([]);
      if (!MIRRORED_PAGES[0]) return notHere(ctx, "this app has no mirrored page to check as interpreted");
      const idx = readPageTsxIndex(root); // an empty src/pages/
      expect(seedCheckClass(seedCheckPage(root, PAGE, defs, idx))).toBe("interpreted");
      // The repo as it stands: render.tsx does not parse as a page and must NOT be reported.
      expect([...readPageTsxIndex(cfg.uiRoot).unparseable.keys()]).toEqual([]);
    });
  });

  it("covers every page in one call", () => {
    const all = seedCheck(cfg.uiRoot, cfg.checkout, MIRRORED_PAGES.map((p) => p.name));
    expect(all).toHaveLength(MIRRORED_PAGES.length);
    expect(all.filter((r) => r.error)).toEqual([]);
    for (const page of Object.keys(HAND_BUILT_PAGES)) expect(seedCheckClass(all.find((r) => r.page === page)!), page).not.toBe("verbatim");
  });
});

/*
 * `check`'s DIFF STEP, and the 185 seconds it used to spend proving nothing (2026-09-19).
 *
 * `diff:touched` is `npm run diff -- --reference` with the pages from the command line appended.
 * With none appended, `npm run diff -- --reference` defaults to EVERY mirrored page (src/app/cli.ts
 * — correct for `diff:reference`, which is `gate`'s full sweep), so a bare `npm run check` shot all
 * 62 reference pages, printed `VERDICT same=62 differs=0 theme-changed=0`, and was then classified
 * from the EMPTY ARGUMENT LIST without that line being read: 185 s of the 308 s a bare `check`
 * costs, spent on an answer that was discarded and then described as "nothing was compared".
 *
 * These drive `runVerify` with a stub runner, so they are about the orchestration and cost nothing.
 */
describe("check's diff step: not run when no page is named, and never judged by its arguments", () => {
  const uiRoot = cfg.uiRoot;
  const allFiles = () => true;
  const VERDICT = (same: number, differs: number, theme = 0) => `diff --reference: VERDICT same=${same} differs=${differs} theme-changed=${theme}\n`;
  type StubStep = { id: string; args?: string[]; extraArgs?: string[] };

  /** Runs the `check` path; `run` answers for diff:touched, every other step passes. */
  const check = (pages: string[], run: (step: StubStep, onOutput?: (t: string) => void) => number) =>
    runVerify({
      through: "M5",
      uiRoot,
      path: "check",
      pages,
      exists: allFiles,
      record: false,
      referenceSet: () => true,
      sizes: { quick: ["test/a.test.ts"], background: [], nightly: [], problems: [], unlisted: [] },
      readReport: () => ({ numPassedTests: 1, numFailedTests: 0, testResults: [{ name: resolve(uiRoot, "test/a.test.ts"), status: "passed", assertionResults: [] }] }),
      run: (s: StubStep, onOutput?: (t: string) => void) => (s.id === "diff:touched" ? run(s, onOutput) : 0),
      log: () => {},
    }) as { verdict: string; ok: boolean; results: Array<{ step: string; status: string; detail: string; clears?: string }> };

  it("with NO page named the step is NOT RUN — nothing is shot, and the pending line is then true", () => {
    const ran: string[][] = [];
    const out = check([], (s, onOutput) => {
      ran.push([...(s.args ?? []), ...(s.extraArgs ?? [])]);
      onOutput?.(VERDICT(62, 0));
      return 0;
    });
    expect(ran, "the 62-page sweep must not be started at all").toEqual([]);
    const step = out.results.find((r) => r.step === "diff:touched")!;
    expect(step.status).toBe("PENDING");
    expect(out.verdict).toBe("PENDING");
    expect(out.ok).toBe(true);
    expect(step.detail).toMatch(/NOT ONE PAGE WAS SHOT/);
    expect(step.detail, "it must say it was skipped, not that it ran and found nothing").toMatch(/this step was skipped/);
    expect(step.clears).toMatch(/npm run check -- <Page>/);
  });

  it("with pages named it runs them, and a DIFFERS in the verdict line is FAIL", () => {
    const out = check(["Sample.Home"], (s, onOutput) => {
      expect([...(s.args ?? []), ...(s.extraArgs ?? [])]).toEqual(["--reference", "Sample.Home"]);
      onOutput?.(VERDICT(0, 1));
      return 1;
    });
    const step = out.results.find((r) => r.step === "diff:touched")!;
    expect(step.status).toBe("FAIL");
    expect(step.detail).toMatch(/DIFFER/);
    expect(out.verdict).toBe("FAIL");
    expect(out.ok).toBe(false);
  });

  it("a VERDICT LINE outranks the argument list — a step that did compare pages is judged on what it found", () => {
    // The defect itself, in one case. If anything ever reaches this classifier with no page named
    // but real output — a custom runner, a future path, a re-enabled sweep — "NOT ONE PAGE WAS
    // SHOT" over a verdict line saying 62 were compared and one DIFFERS is how a real regression
    // gets reported as an expected pending state.
    const noPages = { id: "diff:touched", args: ["--reference"], extraArgs: [] };
    expect(classifyDiffTouched(0, "", noPages).status, "no output: nothing ran").toBe("PENDING");

    const differs = classifyDiffTouched(1, VERDICT(61, 1), noPages);
    expect(differs.status).toBe("FAIL");
    expect(differs.detail).toMatch(/DIFFER/);
    expect(differs.detail).not.toMatch(/NOT ONE PAGE WAS SHOT/);

    const same = classifyDiffTouched(0, VERDICT(62, 0), noPages);
    expect(same.status).toBe("PASS");
    expect(same.detail).not.toMatch(/NOT ONE PAGE WAS SHOT/);
  });
});

/*
 * THE FIRST LINE OF EVERY RUN. `PATH_BLURB[path]` is printed before anything else happens, so it is
 * the most-read string in scripts/verify.mjs — and `nightly`'s said "~12 min" against a measured
 * 196 s, wrong by a factor of four, for long enough that README.md and CLAUDE.md both carried a
 * note telling readers to ignore it.
 *
 * A test cannot measure a path; what it can do is keep the retired figures retired and require each
 * blurb to say where its number came from, so the next one to go stale is visible as a claim rather
 * than a fact.
 */
describe("the path blurbs are measured, not guessed", () => {
  it("none of the four still prints a figure that was measured wrong", () => {
    expect(PATH_BLURB.nightly, "the engine origin measured 196 s, not ~12 min").not.toMatch(/~12 min/);
    expect(PATH_BLURB.gate, "441 s = 7\u00bd min, and that figure is itself a floor").not.toMatch(/~6 min/);
    expect(PATH_BLURB.verify, "a number, not 'tens of minutes'").not.toMatch(/tens of minutes/);
  });
});

/** M5 Gate 2 — the clobber guard on `seed:all` (scripts/seed-all.mjs). */
describe("seed:all's clobber guard", () => {
  const src = readFileSync(resolve(cfg.uiRoot, "scripts", "seed-all.mjs"), "utf8");

  it("uses the general check, not the pilot list", () => {
    expect(src).toContain("seedCheckPage");
    expect(src).not.toContain("SEEDED_PAGES");
  });

  it("tells the truth about a page whose file exists and will not parse", () => {
    // The refusal used to say "has no file (npm run materialize -- <Page>)" for a file that is on
    // disk — wrong advice about the wrong problem. It consults the index's unparseable map first.
    const start = src.indexOf("const onlyList =");
    const branch = src.slice(start, src.indexOf("process.exit(2)", start));
    expect(branch).toContain("unparseablePageFile(UI, p, tsxIndex)");
    expect(branch).toContain("unparseableMessage(UI, broken)");
    expect(branch.indexOf("unparseablePageFile"), "checked BEFORE the materialize advice").toBeLessThan(branch.indexOf("npm run materialize"));
  });

  it("plans every file before writing any of them", () => {
    // A mid-loop process.exit(2) left half the fixtures rewritten and half not.
    const loop = src.slice(src.indexOf("for (const qualified of pages) {"), src.indexOf("\nif (seedFailures.length > 0)"));
    expect(loop).toContain("seedFailures.push");
    expect(loop).not.toContain("process.exit");
    expect(loop).not.toContain("writeFileSync");
    expect(src).toContain("nothing was written");
  });

  it("refuses with a non-zero exit, names --force and points at reconcile", () => {
    expect(src).toContain("process.exit(3)");
    expect(src).toContain("npm run seed:all -- --force");
    expect(src).toContain("npm run reconcile -- ");
  });

  it("distinguishes a page whose fixture also changed from one that is merely edited", () => {
    expect(src).toContain("AND the model moved");
    expect(src).toContain("its fixture is unchanged");
  });

  it("--check never writes and never refuses", () => {
    const check = src.slice(src.indexOf("if (check) {"), src.indexOf("// ---------------------------------------------------------------- the clobber guard"));
    expect(check).not.toContain("writeFileSync");
    expect(check).not.toContain("exit(3)");
  });
});
