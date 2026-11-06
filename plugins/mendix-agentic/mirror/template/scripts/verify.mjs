/**
 * The mirror's three sizes of check (SPB-164) — `npm run check`, `npm run gate`, `npm run nightly`, and the
 * whole sweep `npm run verify`. Merged from Titan Time's and WebCoQuote's own copies, which this replaces.
 *
 * THREE OUTCOMES, NOT TWO. "Did I break something" and "is the mirror identical to the model" are different
 * questions, and during a mirror change the second is SUPPOSED to be false:
 *
 *   PASS      exit 0   nothing is wrong and nothing is outstanding
 *   PENDING   exit 0   the expected in-progress state of a mirror change. Every PENDING line says WHAT is pending
 *                      and WHAT WOULD CLEAR IT (Josh's Ctrl+S / F5, or a re-shoot). The run's verdict is PENDING,
 *                      never PASS: visibly not finished, just not broken
 *   FAIL      exit 1   a regression, a failing test, a lint or type error, a step that could not run
 *
 * A step is PENDING only when its own `classify` proves the pending case FROM THE STEP'S OUTPUT. Where an exit
 * code is ambiguous the step prints a machine verdict line and this file reads it. NO LINE MEANS FAIL.
 *
 * THE SIZES.
 *
 *   npm run check [-- <Page>…]   after every mirror change, must be green, ~2 min. Types, the stylesheet
 *                                pipeline, the generated flows, the quick tests, and the pages you name against
 *                                their reference pictures. NAME THE PAGES: with none named, no page is shot.
 *   npm run gate                 the background check, started when Josh approves the mirror (Gate 4 starts it,
 *                                Gate 6 reads it). `check` plus lint, reconcile, the background tests and the
 *                                full reference sweep.
 *   npm run nightly              unattended, allowed to be PENDING. The nightly tests, the translator round trip
 *                                and the Studio Pro oracle. Started by a scheduled job on this machine when the
 *                                project turns it on (`mirror.nightly`, off by default; mirror/nightly.mjs).
 *   npm run verify               every step of the three, one verdict.
 *
 * WHICH TESTS RUN AT WHICH SIZE. Two lists, the same shape — { "quick": [...], "background": [...],
 * "nightly": [...] }, each entry a test file or a folder ending in "/":
 *
 *   test/suite/sizes.json   the suite's own tests (test/suite/, test/S2/, test/flows/). Engine.
 *   test/sizes.json         the project's own tests. The project's file; an upgrade never touches it.
 *
 * A browser test (`*.browser.test.*`) can't run at the quick size. A test file under test/ that no list names
 * is a FAIL of the `sizes` step: a test nobody runs is a hole, so it is named, never silently skipped. A test
 * that finds nothing to check in this app (no suitable page, role or rule) skips itself with the reason; the
 * step reports those as NOT RUN, never as passed, and a step where every test was NOT RUN is PENDING (it proved
 * nothing). Each listed file runs in whichever test group includes it; one no group runs, or one two groups run,
 * is a FAIL naming it.
 *
 * THE RESULT. Every run writes `out/verify/<path>.json` — RUNNING when it starts, the verdict and every step's
 * line when it ends — with a fingerprint of the mirror's files at the start. `--status <path>` reads it back:
 *
 *   VERIFY-STATUS <path> NONE | RUNNING | PASS | PENDING | FAIL [STALE]
 *
 * STALE: a mirror file changed after the run started, so the result is about an earlier mirror.
 *
 * MILESTONES. A step above `mirror.verifyThrough` (the project's setting, default M5) is listed as "not yet in
 * scope (Mx)", never silently skipped. `--through Mx` overrides it for one run.
 *
 * Options:
 *   --path check|gate|nightly|verify   which path (default verify; the npm scripts set it)
 *   --through M2                       enforce through another milestone for this run
 *   --list                             print the plan without running anything
 *   --status <path>                    print the last result of that path and exit (0, or 1 when FAIL or NONE)
 *   <Page>…                            pages for `check`'s diff step (ignored by the other paths)
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const MILESTONES = ["M1", "M2", "M3", "M4", "M5"];
export const DEFAULT_THROUGH = "M5";
export const SIZES = ["quick", "background", "nightly"];
export const STATUSES = ["PASS", "PENDING", "FAIL", "NOT YET"];
export const SUITE_SIZES = "test/suite/sizes.json";
export const PROJECT_SIZES = "test/sizes.json";

// ------------------------------------------------------------------ classifiers

/** `css:verify`: 0 PASS, 1 FAIL, 2 CHANGED (pending), 3 ERROR (theme/verify.ts → CSS_VERIFY_EXIT). */
function classifyCssVerify(code) {
  if (code === 0) return { status: "PASS", detail: "exit 0 — the compile reproduces Studio Pro's stylesheet byte for byte" };
  if (code === 2) {
    return {
      status: "PENDING",
      detail: "exit 2 — CHANGED: an SCSS edit in the checkout is not yet compiled by Studio Pro (its list above names the files)",
      clears: "Josh's F5 in Studio Pro, or reverting the edit",
    };
  }
  if (code === 1) return { status: "FAIL", detail: "exit 1 — no input is newer but the output differs: the Sass pipeline no longer reproduces Studio Pro's stylesheet" };
  return { status: "FAIL", detail: `exit ${code} — ERROR: css:verify could not run (compiled stylesheet or Mendix Sass missing, bad config)` };
}

/**
 * `diff --reference` prints `diff --reference: VERDICT same=N differs=N theme-changed=N` last (src/app/cli.ts).
 * Exit 2 is both "theme changed" and "no reference / failed shot / usage", so the line is read; no line is FAIL.
 */
export function classifyDiffReference(code, output) {
  const m = /^diff --reference: VERDICT same=(\d+) differs=(\d+) theme-changed=(\d+)$/m.exec(output ?? "");
  if (!m) {
    return { status: "FAIL", detail: `exit ${code} — no verdict line: the run did not finish, so nothing was proved (a page with no reference, a failed shot, truncated output, or a usage error — read its lines above)` };
  }
  const [same, differs, themeChanged] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // SPB-165: pages the reference set leaves out (baselines/left-out.json) were skipped, never compared.
  const lo = /^diff --reference: VERDICT-LEFT-OUT pages=(\d+)$/m.exec(output ?? "");
  const leftOut = lo ? Number(lo[1]) : 0;
  const leftOutNote = leftOut > 0 ? `; ${leftOut} page(s) the reference set leaves out were not compared (baselines/left-out.json says why)` : "";
  const leftOutClears = "make the left-out pages shoot cleanly (baselines/left-out.json), then npm run diff -- --update-reference";
  if (same + differs + themeChanged === 0) {
    return {
      status: "PENDING",
      detail: `exit ${code} — nothing was compared: ${leftOut > 0 ? "every selected page is left out of the reference set" : "no page was selected"}, so this run proved nothing about pixels${leftOutNote}`,
      clears: leftOut > 0 ? leftOutClears : "naming the pages, or a --reached-by that reaches one",
    };
  }
  if (differs > 0) {
    return { status: "FAIL", detail: `exit ${code} — ${differs} page(s) DIFFER from baselines/ under the same theme: a regression, or an intended change to re-shoot in the same commit${leftOutNote}` };
  }
  if (themeChanged > 0) {
    const t = /^diff --reference: VERDICT-THEME moved=(\d+) pixels=(\d+)$/m.exec(output ?? "");
    const movement = t
      ? `${Number(t[1])} of them moved pixels (${Number(t[2])} px in total)`
      : "how many of them moved pixels was not reported (an older diff --reference: re-run it)";
    return {
      status: "PENDING",
      detail: `exit ${code} — ${themeChanged} page(s) THEME CHANGED and ${same} SAME: the served stylesheets moved since the references, so those pages carry no verdict — ${movement}. Look at the moved ones before re-shooting${leftOutNote}`,
      clears: "npm run diff -- --update-reference, committed with the change that moved it — after looking at the pages that moved",
    };
  }
  // Exit 3 is `diff --reference`'s "everything compared is SAME, but pages were left out" (SPB-165): it is
  // only that with the left-out line; 0 with a left-out line is an older diff, read the same way.
  if (leftOut > 0 && (code === 3 || code === 0)) {
    return { status: "PENDING", detail: `exit ${code} — ${same} page(s) pixel-identical to baselines/${leftOutNote}`, clears: leftOutClears };
  }
  if (code !== 0) return { status: "FAIL", detail: `exit ${code} — every page compared SAME, but the step exited non-zero: read its lines above` };
  return { status: "PASS", detail: `exit 0 — ${same} page(s) pixel-identical to baselines/` };
}

/**
 * `reconcile` prints `reconcile: VERDICT in-sync=N ahead=N stale=N unexplained=N stub=N error=N`. `ahead` (a TSX
 * edit the model does not have yet) and `stub` (a page holding the first widget of its type) are what a mirror
 * change in flight looks like, so they pend; everything else wrong fails.
 */
export function classifyReconcile(code, output) {
  const m = /^reconcile: VERDICT in-sync=(\d+) ahead=(\d+) stale=(\d+) unexplained=(\d+) stub=(\d+) error=(\d+)$/m.exec(output ?? "");
  if (!m) {
    return { status: "FAIL", detail: `exit ${code} — no verdict line: reconcile did not finish, so nothing was proved (usage, an unreadable fixture, truncated output — read its lines above)` };
  }
  const [inSync, ahead, stale, unexplained, stub, error] = m.slice(1, 7).map(Number);
  if (stale + unexplained + error > 0) {
    const parts = [stale && `${stale} stale`, unexplained && `${unexplained} unexplained`, error && `${error} error`].filter(Boolean);
    return { status: "FAIL", detail: `exit ${code} — ${parts.join(", ")} (the model moved on, or a widget one side removed and the other changed)` };
  }
  if (ahead + stub > 0) {
    const parts = [ahead && `${ahead} ahead`, stub && `${stub} stub page(s)`].filter(Boolean);
    return {
      status: "PENDING",
      detail: `exit ${code} — ${parts.join(", ")}, ${inSync} in sync: a TSX edit the model does not have yet, which is what a mirror change looks like from the inside`,
      clears: "the build gate — npm run port -- <Page>, then Josh's Ctrl+S and npm run seed:all",
    };
  }
  if (code !== 0) return { status: "FAIL", detail: `exit ${code} — every page is in sync, but reconcile exited non-zero: read its lines above` };
  return { status: "PASS", detail: `exit 0 — ${inSync} page(s) in sync with their fixture` };
}

/** `oracle` under MIRROR_ORACLE=required: only "nothing is answering on the MCP port" pends. */
export function classifyOracle(code, output) {
  if (code === 0) return { status: "PASS", detail: "exit 0 — the disk reader and pg_read_page agree, key order included" };
  if (code === 2 && /^oracle: VERDICT unreachable/m.test(output ?? "")) {
    return {
      status: "PENDING",
      detail: "exit 2 — no Studio Pro answering on the MCP port, so conformance was not proved either way",
      clears: "open the model checkout in Studio Pro and re-run: npm run nightly",
    };
  }
  if (code === 1) return { status: "FAIL", detail: "exit 1 — a page reads differently through the disk reader and through pg_read_page: the on-disk format has moved" };
  return { status: "FAIL", detail: `exit ${code} — the oracle could not run (a failed pull, or a Studio Pro serving another instance)` };
}

/** A mirror with no reference set (baselines/ missing or empty) carries on without the comparison (SPB-104, SPB-165). */
const NO_REFERENCE_SET = {
  status: "PENDING",
  detail: "this mirror has no reference set (baselines/ is missing or empty), so no page was compared with a reference picture",
  clears: "npm run diff -- --update-reference (a page that can't be shot cleanly is left out and listed, the rest are written)",
};

export function hasReferenceSet(uiRoot, env = process.env) {
  const root = env.MIRROR_REFERENCE_DIR ? resolve(env.MIRROR_REFERENCE_DIR) : resolve(uiRoot, "baselines");
  try { return readdirSync(root, { withFileTypes: true }).some((d) => d.isDirectory() && !d.name.startsWith(".")); } catch { return false; }
}

const DIFF_TOUCHED_NOT_RUN = {
  status: "PENDING",
  detail:
    "NOT ONE PAGE WAS SHOT — no page was named, so this step was skipped (naming none would sweep every reference page, which is the background check's job). This check looked at ZERO pixels: its green says nothing about what the app looks like",
  clears: "npm run check -- <Page>… , naming the pages your change can move (npm run blast -- <scss> says which); npm run gate sweeps all of them",
};

/** `check`'s diff step over the pages named on the command line. The verdict line outranks the argument list. */
export function classifyDiffTouched(code, output, step) {
  const compared = /^diff --reference: VERDICT same=\d+ differs=\d+ theme-changed=\d+$/m.test(output ?? "");
  if (!compared && (step.extraArgs ?? []).length === 0) return { ...DIFF_TOUCHED_NOT_RUN };
  return classifyDiffReference(code, output);
}

/**
 * A test step: Vitest's JSON report (one per run, next to the result) is read, not its exit code alone. Skipped
 * tests are NOT RUN, named in the detail, never counted as passed; all of them NOT RUN is PENDING. A run with no
 * report, a listed file no group ran or one that ran twice is FAIL.
 */
export function classifyTests(code, output, step, report) {
  if (step.files?.length === 0) return { status: "PASS", detail: "no test is listed at this size" };
  if (!report) return { status: "FAIL", detail: `exit ${code} — no test report was written: the run did not finish, so nothing was proved (read its lines above)` };
  const passed = report.numPassedTests ?? 0;
  const failed = report.numFailedTests ?? 0;
  const notRun = (report.numPendingTests ?? 0) + (report.numTodoTests ?? 0);
  const brokenFiles = (report.testResults ?? []).filter((f) => f.status === "failed" && (f.assertionResults ?? []).every((a) => a.status !== "failed"));
  // A listed file Vitest never ran (no test group includes it) would vanish from the count, and one two groups
  // include runs twice (counts doubled, two copies racing on out/). Paths compared canonically (a junction, subst).
  const root = step.uiRoot ? canonical(step.uiRoot) : "";
  const runs = new Map();
  for (const f of report.testResults ?? []) { const k = posix(relative(root, canonical(f.name))); runs.set(k, (runs.get(k) ?? 0) + 1); }
  const unrun = step.uiRoot ? step.files.filter((f) => !runs.has(f.toLowerCase())) : [];
  const twice = step.uiRoot ? step.files.filter((f) => (runs.get(f.toLowerCase()) ?? 0) > 1) : [];
  // Vitest's file arguments are substring filters: a listed `a.test.ts` also runs `a.test.tsx` or `x/a.test.ts`.
  const listed = new Set(step.files.map((f) => f.toLowerCase()));
  const extra = step.uiRoot ? [...runs.keys()].filter((k) => !listed.has(k)) : [];
  const reasons = notRun ? `; ${notRun} NOT RUN (a test that found nothing to check in this app skips itself — its reason is in the lines above)` : "";
  if (failed > 0 || brokenFiles.length > 0 || unrun.length > 0 || twice.length > 0 || extra.length > 0 || code !== 0) {
    const files = brokenFiles.length ? `; ${brokenFiles.length} file(s) could not load: ${brokenFiles.map((f) => relative(step.uiRoot ?? "", f.name)).join(", ")}` : "";
    const missed = unrun.length ? `; ${unrun.length} listed file(s) no test group ran (check vitest.config.ts and test/app-projects.ts include them): ${unrun.join(", ")}` : "";
    const doubled = twice.length ? `; ${twice.length} listed file(s) ran in more than one test group (an app group in test/app-projects.ts overlaps the suite's): ${twice.join(", ")}` : "";
    const strays = extra.length ? `; ${extra.length} file(s) ran at this size that no list puts here (a listed name is part of theirs: rename one): ${extra.join(", ")}` : "";
    return { status: "FAIL", detail: `exit ${code} — ${failed} failed, ${passed} passed${files}${missed}${doubled}${strays}${reasons}` };
  }
  if (passed === 0 && notRun > 0) {
    return {
      status: "PENDING",
      detail: `0 passed: all ${notRun} test(s) at this size found nothing to check in this app (NOT RUN), so this step proved nothing`,
      clears: "an app with something for these tests to check (a mirrored page, a build); nothing to fix in the change",
    };
  }
  return { status: "PASS", detail: `${passed} passed in ${step.files.length} file(s)${reasons}` };
}

function classifyByExitCode(code, output, step) {
  if (code === 0) return { status: "PASS", detail: "exit 0" };
  const why = step.explain?.[code];
  return { status: "FAIL", detail: `exit ${code}${why ? ` — ${why}` : ""}` };
}

// ------------------------------------------------------------------ which tests run at which size

const TEST_FILE = /\.test\.(ts|tsx|mts|js|mjs)$/;
/** A path's canonical form (junctions, subst drives, case), for comparing Vitest's paths with the mirror's. */
function canonical(p) {
  try { return realpathSync.native(resolve(p)).toLowerCase(); } catch { return resolve(p).toLowerCase(); }
}
const BROWSER_FILE = /\.browser\.test\.(ts|tsx|mts|js|mjs)$/;
const posix = (p) => p.split(sep).join("/");

function listTests(dir, uiRoot, out = []) {
  let names;
  try { names = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const d of names) {
    if (d.name === "node_modules" || d.name.startsWith(".")) continue;
    const full = join(dir, d.name);
    if (d.isDirectory()) listTests(full, uiRoot, out);
    else if (TEST_FILE.test(d.name)) out.push(posix(relative(uiRoot, full)));
  }
  return out;
}

function readSizes(uiRoot, rel, problems) {
  const file = resolve(uiRoot, rel);
  if (!existsSync(file)) return null;
  let raw;
  try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (e) { problems.push(`${rel}: not valid JSON (${e.message})`); return null; }
  const out = {};
  for (const size of SIZES) {
    const v = raw[size] ?? [];
    if (!Array.isArray(v) || !v.every((x) => typeof x === "string" && x.length)) { problems.push(`${rel}: "${size}" must be a list of test files or folders`); out[size] = []; }
    else out[size] = v;
  }
  for (const k of Object.keys(raw)) if (!SIZES.includes(k) && !k.startsWith("$")) problems.push(`${rel}: unknown size "${k}" (expected ${SIZES.join(", ")})`);
  return out;
}

/**
 * Resolves both lists to test files: { quick, background, nightly, problems, unlisted }. An entry that matches
 * no test file, a file in two sizes, a browser test at the quick size and a test file no list names are problems.
 */
export function resolveSizes(uiRoot, { suite = SUITE_SIZES, project = PROJECT_SIZES } = {}) {
  const problems = [];
  const all = listTests(resolve(uiRoot, "test"), uiRoot).sort();
  const lists = [readSizes(uiRoot, suite, problems), readSizes(uiRoot, project, problems)];
  const where = new Map();
  /** @type {{ quick: string[], background: string[], nightly: string[] }} */
  const out = { quick: [], background: [], nightly: [] };
  // Files named one by one are placed first and win over a folder holding them (a folder of nightly tests can
  // hold one listed at background); two folders, or two file entries, at different sizes are a problem.
  const explicit = new Set();
  for (const folders of [false, true]) {
    lists.forEach((sizes, i) => {
      if (!sizes) return;
      const owner = i === 0 ? suite : project;
      for (const size of SIZES) for (const entry of sizes[size]) {
        const e = posix(entry).replace(/^\.\//, "");
        if (e.endsWith("/") !== folders) continue;
        // A folder at the quick size takes only its non-browser tests; its browser tests must be listed elsewhere.
        const hits = folders ? all.filter((f) => f.startsWith(e) && !(size === "quick" && BROWSER_FILE.test(f))) : all.filter((f) => f === e);
        if (!hits.length) { problems.push(`${owner}: "${e}" (${size}) matches no test file`); continue; }
        for (const f of hits) {
          if (folders && explicit.has(f)) continue;
          const prev = where.get(f);
          if (prev && prev !== size) { problems.push(`${f} is listed at two sizes (${prev} and ${size})`); continue; }
          if (prev) continue;
          if (size === "quick" && BROWSER_FILE.test(f)) { problems.push(`${f} is a browser test, which can't run at the quick size: list it at background or nightly`); continue; }
          where.set(f, size);
          if (!folders) explicit.add(f);
          out[size].push(f);
        }
      }
    });
  }
  /** @type {string[]} */
  const unlisted = all.filter((f) => !where.has(f));
  for (const f of unlisted) problems.push(`${f} is not listed at any size, so no check runs it: add it to ${project}`);
  return { ...out, problems, unlisted };
}

function classifySizes(code, output, step) {
  const r = step.sizes;
  if (r.problems.length) return { status: "FAIL", detail: `${r.problems.length} problem(s) in the test lists: ${r.problems.join("; ")}` };
  return { status: "PASS", detail: `${r.quick.length} quick, ${r.background.length} background, ${r.nightly.length} nightly test file(s)` };
}

// ------------------------------------------------------------------ the steps

/**
 * Every step, by id. `name` is the npm script (or `tests` for a Vitest run of one size, `sizes` for the list
 * check); `args` are appended after `--`; `capture` buffers the output for `classify`; `env` is merged in.
 */
const LIBRARY = {
  sizes: { name: "sizes", milestone: "M1", requires: [], owner: "test lists", classify: classifySizes, internal: true },
  typecheck: { name: "typecheck", milestone: "M1", requires: ["tsconfig.json"], owner: "types" },
  "css:verify": { name: "css:verify", milestone: "M1", requires: ["scripts/css-verify.mjs"], owner: "stylesheet", classify: classifyCssVerify },
  "flows:check": {
    name: "flows:check",
    milestone: "M5",
    requires: ["scripts/flows.mjs"],
    owner: "flows",
    explain: { 1: "a generated flow differs from the model — `npm run flows:generate`; a generated flow is never edited by hand (write an override in src/flows/overrides/)" },
  },
  "tests:quick": { name: "tests", size: "quick", milestone: "M1", requires: ["vitest.config.ts"], owner: "quick tests", classify: classifyTests },
  "diff:touched": { name: "diff", milestone: "M5", requires: ["scripts/diff.mjs", "src/app/reference.ts"], owner: "reference pictures", args: ["--reference"], capture: true, classify: classifyDiffTouched },
  lint: { name: "lint", milestone: "M2", requires: ["eslint.config.js"], owner: "lint" },
  reconcile: { name: "reconcile", milestone: "M2", requires: ["scripts/reconcile.mjs"], owner: "reconcile", capture: true, classify: classifyReconcile },
  "tests:background": { name: "tests", size: "background", milestone: "M1", requires: ["vitest.config.ts"], owner: "background tests", classify: classifyTests },
  "diff:reference": { name: "diff:reference", milestone: "M5", requires: ["scripts/diff.mjs", "src/app/reference.ts"], owner: "reference pictures", capture: true, classify: classifyDiffReference },
  roundtrip: { name: "roundtrip", milestone: "M2", requires: ["scripts/roundtrip.mjs"], owner: "translator" },
  "tests:nightly": { name: "tests", size: "nightly", milestone: "M1", requires: ["vitest.config.ts"], owner: "nightly tests", classify: classifyTests },
  // MIRROR_ORACLE=required makes a Studio Pro that isn't answering a printed verdict instead of a SKIPPED line.
  oracle: { name: "oracle", milestone: "M5", requires: ["scripts/oracle.mjs"], owner: "oracle", env: { MIRROR_ORACLE: "required" }, capture: true, classify: classifyOracle },
};

const pick = (...entries) =>
  entries.map((e) => {
    const [id, override] = Array.isArray(e) ? e : [e, {}];
    if (!LIBRARY[id]) throw new Error(`unknown step "${id}"`);
    return { id, ...LIBRARY[id], ...override };
  });

/** The three paths, cheapest steps first. `check` narrows P6's role sweep (a project test reads MIRROR_P6_ROLES). */
export const PATHS = {
  check: pick("sizes", "typecheck", "css:verify", "flows:check", ["tests:quick", { env: { MIRROR_P6_ROLES: "default" } }], "diff:touched"),
  gate: pick("sizes", "typecheck", "css:verify", "flows:check", "tests:quick", "lint", "reconcile", "tests:background", "diff:reference"),
  nightly: pick("sizes", "roundtrip", "tests:nightly", "oracle"),
};

/** `npm run verify`: every step of the three paths except the page-named diff and the oracle. */
export const STEPS = pick("sizes", "typecheck", "css:verify", "flows:check", "tests:quick", "lint", "reconcile", "roundtrip", "tests:background", "tests:nightly", "diff:reference");

export const PATH_NAMES = ["check", "gate", "nightly", "verify"];

export const PATH_BLURB = {
  check: "after every mirror change, must be green — types, the stylesheet pipeline, the generated flows, the quick tests, and the pages you name against their reference pictures",
  gate: "the background check, started when Josh approves the mirror and read at the verify gate — check + lint + reconcile + the background tests + the full reference sweep",
  nightly: "unattended — the nightly tests, the translator round trip, and the Studio Pro oracle",
  verify: "the whole sweep — every step of check, gate and nightly except the page-named diff and the oracle",
};

export function stepsFor(path) {
  if (path === "verify") return STEPS;
  const s = PATHS[path];
  if (!s) throw new Error(`unknown path "${path}" (expected one of ${PATH_NAMES.join(", ")})`);
  return s;
}

export function milestoneRank(m) {
  const i = MILESTONES.indexOf(m);
  if (i < 0) throw new Error(`unknown milestone "${m}" (expected one of ${MILESTONES.join(", ")})`);
  return i;
}

export function planVerify(through, steps = STEPS) {
  const rank = milestoneRank(through);
  return steps.map((s) => ({ ...s, inScope: milestoneRank(s.milestone) <= rank }));
}

// ------------------------------------------------------------------ running

/** One report per run of a test step, so two runs at once (a check while the background gate runs) never read each other's. */
const reportFile = (uiRoot, step) => resolve(uiRoot, "out", "verify", `tests-${step.size}-${process.pid}.json`);

/** Vitest arguments for one size: the reporters and the files. */
export function vitestArgs(step, uiRoot) {
  // No --project filter: each listed file runs in whichever group includes it (the suite's unit and browser groups, or
  // one the app adds in test/app-projects.ts). A listed file no group includes is caught by classifyTests.
  return ["run", "--reporter=default", "--reporter=json", `--outputFile.json=${posix(relative(uiRoot, reportFile(uiRoot, step)))}`, ...step.files];
}

function defaultRunner(uiRoot) {
  return (step, onOutput) => {
    const env = { ...process.env, ...(step.env ?? {}) };
    const capture = step.capture === true;
    const stdio = capture ? ["inherit", "pipe", "pipe"] : "inherit";
    // spawnSync's default maxBuffer (1 MiB) truncates the TAIL, where every verdict line is.
    const opts = { cwd: uiRoot, stdio, env, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 };
    let res;
    if (step.name === "tests") {
      rmSync(reportFile(uiRoot, step), { force: true });
      const vitest = resolve(uiRoot, "node_modules", "vitest", "vitest.mjs");
      res = spawnSync(process.execPath, [vitest, ...vitestArgs(step, uiRoot)], opts);
    } else {
      const npmCli = process.env.npm_execpath;
      const args = [...(step.args ?? []), ...(step.extraArgs ?? [])];
      const npmArgs = ["run", step.name, ...(args.length ? ["--", ...args] : [])];
      res = npmCli && /\.c?js$/.test(npmCli) ? spawnSync(process.execPath, [npmCli, ...npmArgs], opts) : spawnSync("npm", npmArgs, { ...opts, shell: true });
    }
    if (res.error) throw res.error;
    if (capture) {
      process.stdout.write(res.stdout ?? "");
      process.stderr.write(res.stderr ?? "");
      onOutput?.(`${res.stdout ?? ""}${res.stderr ?? ""}`);
    }
    return res.status ?? 1;
  };
}

const FINGERPRINT_DIRS = ["src", "theme", "test", "scripts", "fixtures", "translator"];
const FINGERPRINT_FILES = ["package.json", "tsconfig.json", "vite.config.ts", "vitest.config.ts", "eslint.config.js"];

/** A hash of the mirror's own files (path, size, modified time): changes when any of them changes. */
export function mirrorFingerprint(uiRoot) {
  const h = createHash("sha256");
  const add = (full) => {
    let st;
    try { st = statSync(full); } catch { return; }
    h.update(`${posix(relative(uiRoot, full))}|${st.size}|${Math.floor(st.mtimeMs)}\n`);
  };
  const walk = (dir) => {
    let names;
    try { names = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of names.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (d.name === "node_modules" || d.name.startsWith(".")) continue;
      const full = join(dir, d.name);
      if (d.isDirectory()) walk(full);
      else add(full);
    }
  };
  for (const d of FINGERPRINT_DIRS) walk(resolve(uiRoot, d));
  for (const f of FINGERPRINT_FILES) add(resolve(uiRoot, f));
  return h.digest("hex").slice(0, 16);
}

/** Test reports a killed run left behind (its process gone): removed before a run, so they don't pile up. */
export function sweepLeftovers(uiRoot, alive = pidAlive) {
  const dir = resolve(uiRoot, "out", "verify");
  let names = [];
  try { names = readdirSync(dir); } catch { return; }
  for (const n of names) {
    const m = /^tests-[a-z]+-(\d+)\.json$/.exec(n);
    if (m && !alive(Number(m[1]))) rmSync(join(dir, n), { force: true });
  }
}

export const resultFile = (uiRoot, path) => resolve(uiRoot, "out", "verify", `${path}.json`);

function writeResult(uiRoot, path, body) {
  try {
    mkdirSync(resolve(uiRoot, "out", "verify"), { recursive: true });
    writeFileSync(resultFile(uiRoot, path), JSON.stringify(body, null, 2) + "\n");
  } catch { /* the result file is a convenience: a run never fails on it */ }
}

/**
 * Runs a path. `run(step, onOutput)` returns an exit code (injectable for tests); `exists(path)` checks a required
 * file; `log(line)` prints; `readReport(step)` returns a test step's Vitest JSON report or null; `record` false
 * writes no result file. Returns { ok, verdict, results }; `ok` is true for PASS and PENDING.
 */
export function runVerify({
  through,
  uiRoot,
  path = "verify",
  pages = /** @type {string[]} */ ([]),
  steps = stepsFor(path),
  run = defaultRunner(uiRoot),
  exists = (p) => existsSync(p),
  log = (line) => console.log(line),
  sizes = resolveSizes(uiRoot),
  readReport = (step) => {
    const file = reportFile(uiRoot, step);
    try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; } finally { rmSync(file, { force: true }); }
  },
  referenceSet = () => hasReferenceSet(uiRoot),
  record = true,
  now = () => new Date().toISOString(),
}) {
  const startedAt = now();
  if (record) sweepLeftovers(uiRoot);
  const fingerprint = record ? mirrorFingerprint(uiRoot) : null;
  if (record) writeResult(uiRoot, path, { path, status: "RUNNING", startedAt, pid: process.pid, through, fingerprint, pages });
  const results = [];
  for (const raw of planVerify(through, steps)) {
    let step = raw;
    if (raw.id === "diff:touched") step = { ...raw, extraArgs: pages };
    if (raw.name === "tests") step = { ...raw, files: sizes[raw.size], uiRoot };
    if (raw.id === "sizes") step = { ...raw, sizes };
    if (!step.inScope) {
      results.push({ step: step.id, status: "NOT YET", detail: `not yet in scope (${step.milestone})` });
      continue;
    }
    const missing = step.requires.filter((rel) => !exists(resolve(uiRoot, rel)));
    if (missing.length > 0) {
      results.push({ step: step.id, status: "FAIL", detail: `missing ${missing.join(", ")} (${step.owner})` });
      continue;
    }
    if ((step.id === "diff:touched" || step.id === "diff:reference") && !referenceSet()) {
      log(`--- ${step.id} (${step.milestone}) --- not run: no reference set`);
      results.push({ step: step.id, ...NO_REFERENCE_SET });
      continue;
    }
    if (step.id === "diff:touched" && (step.extraArgs ?? []).length === 0) {
      log(`--- ${step.id} (${step.milestone}) --- not run: no page was named`);
      results.push({ step: step.id, ...DIFF_TOUCHED_NOT_RUN });
      continue;
    }
    if (step.internal || (step.name === "tests" && step.files.length === 0)) {
      const { status, detail, clears } = (step.classify ?? classifyByExitCode)(0, "", step, null);
      log(`--- ${step.id} (${step.milestone}) --- ${status}`);
      results.push({ step: step.id, status, detail, clears });
      continue;
    }
    log(`--- ${step.id} (${step.milestone}) ---`);
    let code;
    let output = "";
    try {
      code = run(step, (text) => (output += text));
    } catch (err) {
      results.push({ step: step.id, status: "FAIL", detail: `could not start: ${err.message}` });
      continue;
    }
    const report = step.name === "tests" ? readReport(step) : null;
    const { status, detail, clears } = (step.classify ?? classifyByExitCode)(code, output, step, report);
    results.push({ step: step.id, status, detail, clears });
  }

  const failed = results.filter((r) => r.status === "FAIL");
  const pending = results.filter((r) => r.status === "PENDING");
  const verdict = failed.length > 0 ? "FAIL" : pending.length > 0 ? "PENDING" : "PASS";

  log("");
  log(`${path} through ${through}:`);
  const w = Math.max(...results.map((r) => r.step.length), 14);
  for (const r of results) log(`${r.status.padEnd(7)} ${r.step.padEnd(w)} ${r.detail}`);
  log("");
  if (pending.length > 0) {
    log(`PENDING — ${pending.length} step(s) are in the expected in-progress state, and nothing is broken:`);
    for (const r of pending) log(`  ${r.step.padEnd(w)} ${r.detail}`);
    log("  what would clear them:");
    for (const r of pending) log(`  ${r.step.padEnd(w)} ${r.clears ?? "—"}`);
    log("");
  }
  if (failed.length > 0) {
    log(`FAIL — ${failed.length} step(s) are broken:`);
    for (const r of failed) log(`  ${r.step.padEnd(w)} ${r.detail}`);
    log("");
  }
  const counts = `${results.filter((r) => r.status === "PASS").length} pass · ${pending.length} pending · ${failed.length} fail`;
  log(`${path.toUpperCase()} ${verdict} (through ${through}) — ${counts}`);
  if (record) writeResult(uiRoot, path, { path, status: verdict, startedAt, finishedAt: now(), through, fingerprint, pages, results });
  return { ok: verdict !== "FAIL", verdict, results };
}

/**
 * The last result of a path: { line, code, result }. `line` starts `VERIFY-STATUS <path> <state>`; STALE is added
 * when the mirror's files changed since the run started. A RUNNING result whose process is gone is FAIL.
 */
export function readStatus(uiRoot, path, { fingerprint = () => mirrorFingerprint(uiRoot), alive = pidAlive } = {}) {
  let result = null;
  try { result = JSON.parse(readFileSync(resultFile(uiRoot, path), "utf8")); } catch { /* no result yet: NONE below */ }
  if (!result) return { line: `VERIFY-STATUS ${path} NONE — no ${path} run has written a result here (npm run ${path})`, code: 1, result: null };
  const stale = result.fingerprint && result.fingerprint !== fingerprint() ? " STALE" : "";
  const staleWhy = stale ? " — a mirror file changed after this run started, so it is about an earlier mirror: run it again" : "";
  if (result.status === "RUNNING") {
    if (result.pid && !alive(result.pid)) return { line: `VERIFY-STATUS ${path} FAIL${stale} — the run started ${result.startedAt} stopped before writing a verdict (its process is gone)`, code: 1, result };
    return { line: `VERIFY-STATUS ${path} RUNNING${stale} — started ${result.startedAt}${staleWhy}`, code: 0, result };
  }
  const bad = (result.results ?? []).filter((r) => r.status === "FAIL" || r.status === "PENDING" || /NOT RUN/.test(r.detail ?? ""));
  const lines = bad.map((r) => `  ${r.status.padEnd(7)} ${r.step}: ${r.detail}${r.clears ? ` (clears: ${r.clears})` : ""}`);
  return {
    line: [`VERIFY-STATUS ${path} ${result.status}${stale} — finished ${result.finishedAt}${staleWhy}`, ...lines].join("\n"),
    code: result.status === "FAIL" ? 1 : 0,
    result,
  };
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

async function main(argv) {
  const s = argv.indexOf("--status");
  const uiRootGuess = resolve(fileURLToPath(import.meta.url), "..", "..");
  if (s >= 0) {
    const path = argv[s + 1];
    if (!PATH_NAMES.includes(path)) {
      console.error(`--status needs a path (one of ${PATH_NAMES.join(", ")})`);
      return 2;
    }
    const { line, code } = readStatus(uiRootGuess, path);
    console.log(line);
    return code;
  }
  const { loadConfig } = await import(pathToFileURL(resolve(uiRootGuess, "src", "config.ts")).href);
  const cfg = loadConfig();
  const t = argv.indexOf("--through");
  const through = t >= 0 ? argv[t + 1] : (cfg.project?.mirror?.verifyThrough ?? DEFAULT_THROUGH);
  milestoneRank(through);
  const p = argv.indexOf("--path");
  const path = p >= 0 ? argv[p + 1] : "verify";
  if (!PATH_NAMES.includes(path)) {
    console.error(`unknown path "${path}" (expected one of ${PATH_NAMES.join(", ")})`);
    return 1;
  }
  const skip = new Set([t, t + 1, p, p + 1].filter((i) => i >= 0));
  const pages = argv.filter((a, i) => !skip.has(i) && !a.startsWith("--"));
  console.log(`${path}: ${PATH_BLURB[path]}`);
  if (argv.includes("--list")) {
    const sizes = resolveSizes(cfg.uiRoot);
    for (const st of planVerify(through, stepsFor(path))) {
      const files = st.name === "tests" ? ` — ${sizes[st.size].length} test file(s)` : "";
      console.log(`${st.inScope ? "RUN    " : "NOT YET"} ${st.id.padEnd(20)} ${st.milestone} (${st.owner})${files}`);
    }
    for (const pr of sizes.problems) console.log(`PROBLEM ${pr}`);
    return 0;
  }
  const { ok } = runVerify({ through, uiRoot: cfg.uiRoot, path, pages });
  return ok ? 0 : 1;
}

const real = (p) => { try { return realpathSync(resolve(p)).toLowerCase(); } catch { return resolve(p).toLowerCase(); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error(err);
      process.exit(1);
    },
  );
}
