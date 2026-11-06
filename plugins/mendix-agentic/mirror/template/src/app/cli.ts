/**
 * The `shot` and `diff` commands (scripts/shot.mjs, scripts/diff.mjs are thin wrappers). NODE ONLY.
 * Each returns its exit code; output goes through `io.log` / `io.error`.
 *
 *   shot <page> [--role R] [--width W] [--case C] [--all] [--baseline]
 *     One PNG + one computed-style dump by default: width 1280, the page's default role, the default case.
 *     --case      one of the page's cases (src/data/cases.ts — e.g. Shop.Order_NewEdit "new":
 *                 opened for a new object); --all shoots the default case and every case
 *     --all       the matrix: every width (1280, 768, 390) × every role group (roles whose visible
 *                 widgets differ, from the gate table — src/app/matrix.ts); --role / --width pin one axis
 *     --baseline  write the baseline set instead of the current one
 *     Exit 0 written · 1 a shot failed (unresolved marker, stylesheets not ready, page error, off-host
 *     fetch, a missing asset — HTTP ≥ 400, a failed request, a font face that did not load —, a theme
 *     that did not compile or did not settle, a Mendix version mismatch) — nothing is written · 2 usage.
 *
 *   diff [<page>…] [--no-shoot] [--update-baseline] [--verbose]
 *     For each page with a baseline (default: every page that has one): shoots the baseline's shot
 *     set again into "current", then compares shot by shot — changed pixels (exact) and computed-style
 *     changes by widget name. One line per page at the end.
 *     --no-shoot         compare the existing current set instead of shooting it
 *     --update-baseline  shoot the baseline set (the existing baseline's plan, else the default shot) and stop
 *     --verbose          every style change (default: the first 40 per shot)
 *     Exit 0 no differences · 1 a difference · 2 usage, missing baseline, or a shot failed (any `shot`
 *     failure above, the theme's state included: a Sass error or an unsettled theme is never "a
 *     difference").
 *
 *   diff [<page>…] --reference [--reached-by <scss file>] | --update-reference
 *     The COMMITTED reference screenshots, ui/baselines/<page>/ (./reference.ts; default: every
 *     mirrored page). --reference shoots each page's reference shot again and compares pixel for
 *     pixel; the current PNG, the pixelmatch image and report.json go to out/shots/<page>/reference/.
 *     --reached-by <scss file> asks `blast` which pages that file's change can move, and shoots
 *     only those — the whole set when blast cannot attribute a changed selector to pages, and
 *     nothing at all when it names none. It cannot be combined with pages of your own, and
 *     --update-reference never takes it (a partial reference set is a rotting one).
 *     --update-reference shoots each page's default shot twice and writes the pages whose pair is
 *     byte-identical. A page whose shot fails for a reason of its own (an unresolved marker, a page
 *     error, an off-host fetch, a missing asset) or whose two shots differ is LEFT OUT (SPB-165): no
 *     picture, any old one deleted, listed with why in ui/baselines/left-out.json. A failure that is
 *     not the page's own (theme, stylesheets, version, build) writes nothing. Every picture written
 *     must have seen the same served stylesheets; naming pages only adds to a set of that same theme.
 *     It ends on `diff --update-reference: VERDICT written=N left-out=N`. --reference skips a
 *     left-out page with a LEFT OUT line and prints `diff --reference: VERDICT-LEFT-OUT pages=N`
 *     before VERDICT-THEME when it skipped any.
 *     Exit (--reference) 0 every selected page SAME · 1 a page DIFFERS · 2 the served theme changed since the
 *     reference ("re-shoot"), a page has no reference, usage, or a shot failed · 3 every page it compared
 *     is SAME, but some selected pages are left out of the set and were not compared (so 0 always means
 *     every selected page was compared). DIFFERS and a theme change outrank 3. Because that 2 is
 *     ambiguous — and because `referenceExit` ranks a theme change ABOVE a page that genuinely
 *     DIFFERS — a completed run ends on a machine line, `diff --reference: VERDICT same=N
 *     differs=N theme-changed=N`, which is what `scripts/verify.mjs` classifies from. No line
 *     means the run did not finish, which the gate reads as FAIL — unconditionally, exit code
 *     included. The line before it, `diff --reference: VERDICT-THEME moved=N pixels=N`, says how
 *     many of the theme-changed pages actually moved pixels: theme-changed no longer means "not
 *     looked at".
 *     Exit (--update-reference) 0 the set written whole · 1 written, with pages left out · 2 usage, a
 *     shot failed for a reason that is not the page's own, no page shot cleanly, or the run would
 *     leave the set with two themes (nothing written). A shot that fails under load (never ready in
 *     time, the main thread not held for the capture, a local request with no answer) is retried once;
 *     failing so twice writes nothing (reference.ts → failureOwner).
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { loadConfig, type MirrorConfig } from "../config.ts";
import { MIRRORED_PAGES, findPage, type MirroredPage } from "../pages/registry.ts";
import { parseArgs, UsageError } from "./args.ts";
import { blastFile, blastSelector, formatBlast, resolveScssArg, type BlastReport, type Via } from "./blast.ts";
import { diffPixels, diffStyles, formatStyleChange, type StyleChange } from "./diff-core.ts";
import { casesFor, WIDTHS } from "./matrix.ts";
import {
  compareWithReference,
  leftOutPath,
  leftOutVerdict,
  failureOwner,
  readLeftOut,
  readReference,
  referenceDir,
  referenceExit,
  referenceMoved,
  referenceSummaryLine,
  sameRender,
  themeChangedMovement,
  writeReferenceSet,
  type LeftOutPage,
  type Reference,
  type ReferenceComparison,
  type ReferenceOutcome,
} from "./reference.ts";
import { assertShotsDirUsable, reapStaleRecord, serve, shootViaDaemon } from "./shot-daemon.ts";
import {
  openMirror,
  planShots,
  readGateTable,
  readManifest,
  readRoleDefaults,
  setDir,
  shotBaseName,
  ShotFailure,
  shotRoot,
  writeShotSet,
  type Manifest,
  type MirrorSession,
  type PlanOptions,
  type Shot,
  type ShotRequest,
  type ShotSet,
  type StyleDump,
} from "./shot-core.ts";

export interface Io {
  log(line: string): void;
  error(line: string): void;
}

export const consoleIo: Io = { log: (l) => console.log(l), error: (l) => console.error(l) };

const pageList = () => MIRRORED_PAGES.map((p) => p.name).join(", ");

function requirePage(arg: string): MirroredPage {
  const p = findPage(arg);
  if (!p) throw new UsageError(`"${arg}" is not a mirrored page (${pageList()})`);
  return p;
}

/** A path for output: relative to ui/ when inside it, else absolute. */
function rel(cfg: MirrorConfig, abs: string): string {
  const r = relative(cfg.uiRoot, abs);
  return r.startsWith("..") ? abs : r.split("\\").join("/");
}

/** Shoots every request; the first failure aborts (nothing is written). */
async function shootAll(session: MirrorSession, requests: ShotRequest[], io: Io): Promise<Shot[]> {
  const shots: Shot[] = [];
  for (const r of requests) {
    try {
      shots.push(await session.shoot(r));
    } catch (err) {
      if (err instanceof ShotFailure) {
        throw new ShotFailure(err.kind, `${r.page.name} @${r.width} as ${r.role}: ${err.message}`);
      }
      throw err;
    }
  }
  for (const s of shots) for (const c of s.consoleErrors) io.error(`  warning: console.error in ${s.request.page.name} @${s.request.width} ${s.request.role}: ${c}`);
  return shots;
}

/**
 * `jobs` at a time over `items`, RESULTS IN INPUT ORDER. The first rejection wins and the rest are
 * left to settle (their contexts still close, because MirrorSession.shoot closes its own).
 *
 * Concurrency here is CONTEXTS INSIDE ONE BROWSER on ONE dev server — not more processes. That is
 * why it is safe on a 16 GB host while running browser TEST FILES 3-wide is marginal: a context is
 * tens of MB, a Vite server plus a Chromium is closer to a gigabyte.
 */
async function mapWithJobs<T, R>(items: readonly T[], jobs: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, items.length)) }, worker));
  return out;
}

function describeShot(cfg: MirrorConfig, page: string, set: ShotSet, s: Shot): string {
  const also = s.request.roles.filter((r) => r !== s.request.role);
  const file = rel(cfg, resolve(setDir(cfg, page, set), `${shotBaseName(page, s.request.width, s.request.role, s.request.case)}.png`));
  return `  ${String(s.request.width).padStart(4)}×${s.request.height}  ${s.request.role}${also.length ? ` (same view: ${also.join(", ")})` : ""}${s.request.case ? `  case ${s.request.case}` : ""}  → ${file}  (+ .styles.json, ${s.styles.count} elements)`;
}

// ------------------------------------------------------------------------------ shot

/**
 * `shot`. Three shapes:
 *   --serve       hold one dev server and one Chromium open for other invocations (./shot-daemon.ts)
 *   <page>…       shoot, through a running daemon when there is a usable one
 *   --no-daemon   shoot in this process even if a daemon is running
 *
 * A daemon that is running but NOT usable (different checkout, different code, not answering) is
 * refused rather than bypassed: silently shooting inline would leave you unable to tell which
 * session produced the screenshot. ./shot-daemon.ts → "THE STALENESS CONTRACT".
 */
export async function runShot(argv: readonly string[], io: Io = consoleIo): Promise<number> {
  if (argv.includes("--serve")) return runShotServe(argv, io);
  if (!argv.includes("--no-daemon")) {
    try {
      const cfg = loadConfig();
      reapStaleRecord(cfg);
      const viaDaemon = await shootViaDaemon(argv, io, cfg);
      if (viaDaemon !== undefined) return viaDaemon;
    } catch (err) {
      io.error(`shot: ${(err as Error).message}`);
      return 2;
    }
  }
  return runShotOn(argv.filter((a) => a !== "--no-daemon"), io);
}

/** The shot itself. `existing` is the daemon's session, which this must NOT close. */
export async function runShotOn(argv: readonly string[], io: Io = consoleIo, existing?: MirrorSession): Promise<number> {
  let args;
  try {
    args = parseArgs(argv, ["role", "width", "case"], ["all", "baseline"]);
    if (args.positionals.length < 1) throw new UsageError(`shot takes one or more pages (${pageList()})`);
  } catch (err) {
    io.error(`shot: ${(err as Error).message}`);
    io.error("usage: shot <page>… [--role R] [--width W] [--case C] [--all] [--baseline] [--no-daemon]   |   shot --serve [--port N]");
    return 2;
  }
  const cfg = loadConfig();
  let pages: MirroredPage[];
  const plan: PlanOptions = { all: args.flags.has("all") };
  try {
    // More than one page shares ONE dev server and ONE Chromium. That is the whole point: ~19 s of
    // a 23 s single-page shot is startup (a Vite server with a fresh optimizer cache, a full Atlas
    // Sass compile, a Chromium launch), against ~4 s of marginal work per page after it.
    // --role / --width / --case apply to EVERY page named, which is why --case is checked per page.
    pages = args.positionals.map(requirePage);
    const w = args.values.get("width");
    if (w !== undefined) {
      if (!/^\d+$/.test(w) || Number(w) < 200) throw new UsageError(`--width must be a whole number of CSS pixels ≥ 200 (e.g. ${WIDTHS.map((x) => x.width).join(", ")})`);
      plan.width = Number(w);
    }
    const r = args.values.get("role");
    if (r !== undefined) plan.role = r;
    const c = args.values.get("case");
    if (c !== undefined) {
      for (const page of pages) {
        const known = casesFor(page.name, readRoleDefaults(cfg));
        if (!known.includes(c)) throw new UsageError(`--case ${c}: ${page.name} ${known.length ? `has the cases ${known.join(", ")}` : "has no cases (it is opened one way)"}`);
      }
      plan.case = c;
    }
  } catch (err) {
    io.error(`shot: ${(err as Error).message}`);
    return 2;
  }
  const set: ShotSet = args.flags.has("baseline") ? "baseline" : "current";
  const table = readGateTable(cfg);
  const defaults = readRoleDefaults(cfg);
  const planned = pages.map((page) => ({ page, requests: planShots(page, plan, table, defaults) }));
  if (plan.all) {
    for (const { page, requests } of planned) {
      const roles = [...new Map(requests.map((r) => [r.role, r.roles])).entries()].map(([role, rs]) => `[${rs.join(", ")}] as ${role}`);
      const cases = [...new Set(requests.map((r) => r.case ?? "(default)"))];
      io.log(`shot ${page.name}: matrix ${[...new Set(requests.map((r) => r.width))].join(", ")} × ${roles.length} role group(s): ${roles.join("; ")}${cases.length > 1 ? ` × ${cases.length} cases: ${cases.join(", ")}` : ""}`);
    }
  }
  let session: MirrorSession | undefined;
  try {
    session = existing ?? (await openMirror({ log: (l) => io.log(`shot: ${l}`) }));
    for (const { page, requests } of planned) {
      const shots = await shootAll(session, requests, io);
      writeShotSet(session, page.name, set, plan, shots);
      io.log(`shot ${page.name} → ${set} (${shots.length} shot${shots.length === 1 ? "" : "s"})`);
      for (const s of shots) io.log(describeShot(cfg, page.name, set, s));
    }
    return 0;
  } catch (err) {
    if (err instanceof ShotFailure) {
      io.error(`shot FAILED (${err.kind}): ${err.message}`);
      return 1;
    }
    io.error(`shot: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
    return 1;
  } finally {
    if (!existing) await session?.close();
  }
}

/** `shot --serve [--port N]`: run until Ctrl-C, answering other invocations. */
async function runShotServe(argv: readonly string[], io: Io): Promise<number> {
  let port: number | undefined;
  try {
    const args = parseArgs(argv, ["port"], ["serve", "no-daemon"]);
    if (args.positionals.length > 0) throw new UsageError(`--serve takes no pages (got ${args.positionals.join(", ")})`);
    const p = args.values.get("port");
    if (p !== undefined) {
      if (!/^\d+$/.test(p) || Number(p) < 1 || Number(p) > 65535) throw new UsageError(`--port ${p}: a TCP port between 1 and 65535`);
      port = Number(p);
    }
    assertShotsDirUsable(loadConfig());
  } catch (err) {
    io.error(`shot --serve: ${(err as Error).message}`);
    return 2;
  }
  let stop: (() => Promise<void>) | undefined;
  try {
    ({ stop } = await serve(io, {
      port,
      open: async (o) => openMirror({ log: (l) => o.log(`shot: ${l}`) }),
      run: (a, o, session) => runShotOn(a, o, session),
    }));
  } catch (err) {
    io.error(`shot --serve: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
    return 1;
  }
  await new Promise<void>((done) => {
    const bye = (): void => {
      io.log("");
      io.log("shot --serve: stopping…");
      void stop!().then(done, done);
    };
    process.once("SIGINT", bye);
    process.once("SIGTERM", bye);
  });
  return 0;
}

// ------------------------------------------------------------------------------ diff

export interface ShotComparison {
  file: string;
  width: number;
  role: string;
  case?: string;
  pixels: { changed: number; total: number; sizeChanged: boolean; before: [number, number]; after: [number, number] } | null;
  styles: StyleChange[];
  /** The shot is missing on one side. */
  missing?: "baseline" | "current";
}

export interface PageComparison {
  page: string;
  shots: ShotComparison[];
  pixelsChanged: number;
  styleChanges: number;
  differs: boolean;
  notes: string[];
}

function readShotFiles(cfg: MirrorConfig, page: string, set: ShotSet, m: Manifest["shots"][number]): { png: Buffer; styles: StyleDump } {
  const dir = setDir(cfg, page, set);
  return { png: readFileSync(resolve(dir, m.png)), styles: JSON.parse(readFileSync(resolve(dir, m.styles), "utf8")) as StyleDump };
}

/** Compares the current set of `page` with its baseline (both on disk). Writes out/shots/<page>/diff/. */
export function comparePage(cfg: MirrorConfig, page: string): PageComparison {
  const base = readManifest(cfg, page, "baseline");
  const cur = readManifest(cfg, page, "current");
  if (!base) throw new UsageError(`${page} has no baseline — run: shot ${page} --baseline`);
  if (!cur) throw new UsageError(`${page} has no current set — run: shot ${page}, or diff without --no-shoot`);
  const notes: string[] = [];
  if (base.checkout !== cur.checkout) notes.push(`baseline and current were shot from different checkouts: ${base.checkout} vs ${cur.checkout}`);
  if ((base.head.sha ?? "") !== (cur.head.sha ?? "")) notes.push(`HEAD differs: ${base.head.sha ?? "none"} vs ${cur.head.sha ?? "none"}`);
  const diffDir = resolve(shotRoot(cfg), page, "diff");
  rmSync(diffDir, { recursive: true, force: true });
  mkdirSync(diffDir, { recursive: true });
  const shots: ShotComparison[] = [];
  const curByFile = new Map(cur.shots.map((s) => [s.png, s]));
  for (const b of base.shots) {
    const c = curByFile.get(b.png);
    curByFile.delete(b.png);
    if (!c) {
      shots.push({ file: b.png, width: b.width, role: b.role, pixels: null, styles: [], missing: "current" });
      continue;
    }
    const before = readShotFiles(cfg, page, "baseline", b);
    const after = readShotFiles(cfg, page, "current", c);
    const px = diffPixels(before.png, after.png);
    if (px.diffPng) writeFileSync(resolve(diffDir, b.png.replace(/\.png$/, ".diff.png")), px.diffPng);
    shots.push({
      file: b.png,
      width: b.width,
      role: b.role,
      ...(b.case !== undefined ? { case: b.case } : {}),
      pixels: { changed: px.changed, total: px.total, sizeChanged: px.sizeChanged, before: px.before, after: px.after },
      styles: diffStyles(before.styles, after.styles),
    });
  }
  for (const c of curByFile.values()) shots.push({ file: c.png, width: c.width, role: c.role, pixels: null, styles: [], missing: "baseline" });
  const pixelsChanged = shots.reduce((n, s) => n + (s.pixels?.changed ?? 0), 0);
  const styleChanges = shots.reduce((n, s) => n + s.styles.length, 0);
  const differs = pixelsChanged > 0 || styleChanges > 0 || shots.some((s) => s.missing);
  const result: PageComparison = { page, shots, pixelsChanged, styleChanges, differs, notes };
  writeFileSync(resolve(diffDir, "report.json"), `${JSON.stringify(result, null, 2)}\n`);
  return result;
}

function pagesWithBaseline(cfg: MirrorConfig): string[] {
  return MIRRORED_PAGES.map((p) => p.name).filter((n) => readManifest(cfg, n, "baseline") !== undefined);
}

// ------------------------------------------------------------------------------ blast

/**
 *   blast <scss file | selector> [--against <file>] [--json] [--verbose]
 *     A path to an existing file under the checkout (absolute, checkout-relative or cwd-relative) is
 *     FILE mode; anything else is a SELECTOR. See src/app/blast.ts.
 *     Exit 0 report printed · 2 usage / Sass or git failure.
 */
export async function runBlast(argv: readonly string[], io: Io = consoleIo): Promise<number> {
  let args;
  try {
    args = parseArgs(argv, ["against"], ["json", "verbose"]);
    if (args.positionals.length !== 1) throw new UsageError("blast takes exactly one SCSS file or one selector");
  } catch (err) {
    io.error(`blast: ${(err as Error).message}`);
    io.error('usage: blast <scss file | selector> [--against <file>] [--json] [--verbose]   e.g. blast themesource/<module>/web/main.scss, blast ".my-class"');
    return 2;
  }
  const cfg = loadConfig();
  const target = args.positionals[0]!;
  try {
    const file = resolveScssArg(cfg, target);
    if (!file && /\.s?css$/i.test(target)) throw new UsageError(`${target}: no such file under the checkout ${cfg.checkout}`);
    const report = file ? await blastFile(cfg, file, { against: args.values.get("against") }) : await blastSelector(cfg, target);
    if (args.flags.has("json")) io.log(JSON.stringify(report, null, 2));
    else for (const line of formatBlast(report, args.flags.has("verbose"))) io.log(line);
    return 0;
  } catch (err) {
    io.error(`blast: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
}

export function summaryLine(r: PageComparison): string {
  const elements = new Set(r.shots.flatMap((s) => s.styles.map((c) => c.key))).size;
  const missing = r.shots.filter((s) => s.missing).length;
  return (
    `${r.page.padEnd(24)} ${r.differs ? "DIFFERS" : "SAME   "}  ${r.shots.length} shot(s)  ` +
    `pixels ${r.pixelsChanged}  style changes ${r.styleChanges}${r.styleChanges ? ` on ${elements} element(s)` : ""}` +
    `${missing ? `  ${missing} shot(s) on one side only` : ""}`
  );
}

/**
 * How many pages `--reference` shoots at once. Four, because the win is almost all in the first few
 * (the fixed cost per shot is a context and a page load, not CPU) and because each concurrent shot
 * holds a decoded PNG. `--jobs 1` is the serial behaviour, and is what to use when a result looks
 * suspicious. Ignored by --update-reference, which must stay serial.
 */
const REFERENCE_JOBS = 4;

/** The machine verdict line `diff --reference` ends on — see where it is printed, below. */
const REFERENCE_VERDICT = (same: number, differs: number, themeChanged: number) =>
  `diff --reference: VERDICT same=${same} differs=${differs} theme-changed=${themeChanged}`;

/**
 * The second machine line, printed IMMEDIATELY BEFORE the verdict — how many of the theme-changed
 * pages actually moved pixels, and how many pixels in total.
 *
 * It is a separate line, not extra fields on the verdict, for two reasons: the verdict's regex in
 * `scripts/verify.mjs` is anchored (`…theme-changed=(\d+)$`) and `test/S0` holds it to that shape,
 * so widening the line would break both; and the verdict must stay the LAST thing a completed run
 * prints, which is how a truncated or aborted run is told from a finished one. `VERDICT-THEME`
 * cannot be mistaken for `VERDICT same=` by that regex.
 */
const REFERENCE_THEME_VERDICT = (movedPages: number, movedPixels: number) => `diff --reference: VERDICT-THEME moved=${movedPages} pixels=${movedPixels}`;

const DIFF_USAGE =
  "usage: diff [<page>…] [--no-shoot] [--update-baseline] [--verbose]   |   diff [<page>…] --reference [--jobs <n>] [--reached-by <scss file>] | --update-reference";

export async function runDiff(argv: readonly string[], io: Io = consoleIo): Promise<number> {
  let args;
  try {
    args = parseArgs(argv, ["jobs", "reached-by"], ["no-shoot", "update-baseline", "verbose", "reference", "update-reference"]);
    const ref = ["reference", "update-reference"].filter((f) => args!.flags.has(f));
    if (ref.length > 1) throw new UsageError("--reference and --update-reference are two different runs");
    if (ref.length === 1 && (args.flags.has("no-shoot") || args.flags.has("update-baseline"))) {
      throw new UsageError(`--${ref[0]} works on the committed reference set (ui/baselines/); --no-shoot and --update-baseline are for the session baseline`);
    }
    if (args.values.has("jobs")) {
      if (!args.flags.has("reference")) throw new UsageError("--jobs is for --reference; --update-reference shoots each page twice in a row and stays serial");
      const n = Number(args.values.get("jobs"));
      if (!Number.isInteger(n) || n < 1) throw new UsageError(`--jobs ${args.values.get("jobs")}: a whole number of pages to shoot at once, 1 or more`);
    }
    if (args.values.has("reached-by")) {
      // --update-reference must keep the WHOLE committed set in step: a reference shot with one
      // theme and the rest with another is a set that no longer means anything.
      if (args.flags.has("update-reference")) throw new UsageError("--reached-by narrows --reference; --update-reference always shoots every page, because a partial reference set is a rotting one");
      if (!args.flags.has("reference")) throw new UsageError("--reached-by is for --reference (the committed set in ui/baselines/)");
      if (args.positionals.length > 0) throw new UsageError(`--reached-by works out the pages itself; naming ${args.positionals.join(", ")} as well asks for two different page lists`);
    }
  } catch (err) {
    io.error(`diff: ${(err as Error).message}`);
    io.error(DIFF_USAGE);
    return 2;
  }
  if (args.flags.has("reference") || args.flags.has("update-reference")) {
    return runReference(args.positionals, args.flags.has("update-reference"), io, Number(args.values.get("jobs") ?? REFERENCE_JOBS), args.values.get("reached-by"));
  }
  const cfg = loadConfig();
  let pages: string[];
  try {
    pages = args.positionals.length > 0 ? args.positionals.map((a) => requirePage(a).name) : args.flags.has("update-baseline") ? MIRRORED_PAGES.map((p) => p.name) : pagesWithBaseline(cfg);
    if (pages.length === 0) throw new UsageError("no page has a baseline yet — run: shot <page> --baseline (or diff --update-baseline)");
    if (!args.flags.has("update-baseline")) {
      for (const p of pages) if (!readManifest(cfg, p, "baseline")) throw new UsageError(`${p} has no baseline — run: shot ${p} --baseline`);
    }
  } catch (err) {
    io.error(`diff: ${(err as Error).message}`);
    return 2;
  }

  // Shoot what is needed: the baseline (update) or the current set, with the baseline's shots.
  if (!args.flags.has("no-shoot")) {
    const table = readGateTable(cfg);
    const dataset = readRoleDefaults(cfg);
    let session: MirrorSession | undefined;
    try {
      session = await openMirror({ log: (l) => io.log(`diff: ${l}`) });
      for (const name of pages) {
        const page = findPage(name)!;
        const base = readManifest(cfg, name, "baseline");
        const plan: PlanOptions = base?.plan ?? {};
        const requests: ShotRequest[] = base
          ? base.shots.map((s) => ({ page, role: s.role, roles: s.roles, width: s.width, height: s.height, ...(s.case !== undefined ? { case: s.case } : {}) }))
          : planShots(page, plan, table, dataset);
        const shots = await shootAll(session, requests, io);
        const set: ShotSet = args.flags.has("update-baseline") ? "baseline" : "current";
        writeShotSet(session, name, set, plan, shots);
        io.log(`diff: shot ${name} → ${set} (${shots.length})`);
      }
    } catch (err) {
      io.error(err instanceof ShotFailure ? `diff: a shot FAILED (${err.kind}): ${err.message}` : `diff: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
      return 2;
    } finally {
      await session?.close();
    }
    if (args.flags.has("update-baseline")) {
      io.log(`diff: baseline updated for ${pages.join(", ")}`);
      return 0;
    }
  }

  const results: PageComparison[] = [];
  try {
    for (const p of pages) results.push(comparePage(cfg, p));
  } catch (err) {
    io.error(`diff: ${(err as Error).message}`);
    return 2;
  }
  const limit = args.flags.has("verbose") ? Infinity : 40;
  for (const r of results) {
    for (const n of r.notes) io.log(`note ${r.page}: ${n}`);
    for (const s of r.shots) {
      if (s.missing) {
        io.log(`${r.page} ${s.file}: only in ${s.missing === "current" ? "the baseline" : "the current set"}`);
        continue;
      }
      if (!s.pixels || (s.pixels.changed === 0 && s.styles.length === 0)) continue;
      const pct = ((100 * s.pixels.changed) / s.pixels.total).toFixed(3);
      io.log(
        `${r.page} @${s.width} ${s.role}${s.case ? ` case ${s.case}` : ""}: ${s.pixels.changed} changed pixel(s) (${pct}%)` +
          `${s.pixels.sizeChanged ? `, size ${s.pixels.before.join("×")} → ${s.pixels.after.join("×")}` : ""}` +
          `${s.pixels.changed ? ` — ${rel(cfg, resolve(shotRoot(cfg), r.page, "diff", s.file.replace(/\.png$/, ".diff.png")))}` : ""}; ${s.styles.length} style change(s)`,
      );
      for (const c of s.styles.slice(0, limit)) io.log(`    ${formatStyleChange(c)}`);
      if (s.styles.length > limit) io.log(`    … ${s.styles.length - limit} more (--verbose; ${rel(cfg, resolve(shotRoot(cfg), r.page, "diff", "report.json"))})`);
    }
  }
  io.log("");
  for (const r of results) io.log(`diff: ${summaryLine(r)}`);
  return results.some((r) => r.differs) ? 1 : 0;
}

// ------------------------------------------------------------------------------ diff --reference

/**
 * The vias that mean "this page's computed styles CAN move": a changed rule's own selector, or a
 * rule using a token whose effective value changed. `token` alone (a rule using a token the change
 * declares, at an unchanged value) cannot move a pixel, and is exactly the set `blast` prints
 * separately as "their reach, should a value change".
 */
const REACHING_VIAS: readonly Via[] = ["rule", "token-changed"];

export interface ReachedBySelection {
  /** The mirrored pages to shoot — `null` means "blast could not narrow it: shoot every page". */
  pages: MirroredPage[] | null;
  /** How many changed selectors blast attributed to pages. */
  reaching: number;
  /** The changed selectors it could NOT attribute (why `pages` is null). */
  unattributable: string[];
  /** Pages blast reached that the mirror does not carry, so they have no reference. */
  notMirrored: string[];
}

/**
 * Turns a `blast` file-mode report into the pages `--reached-by` shoots. Pure — the CLI half below
 * runs blast and prints this.
 *
 * `pages` is `null` — shoot everything — when blast could not attribute every changed selector to
 * pages. An unattributable part (element-only, or an unknown runtime class) reaches *any* page that
 * renders it, so narrowing on an incomplete answer would be the failure this repo cares about most:
 * a green run that never looked at the page that moved.
 */
export function pagesReachedBy(report: BlastReport): ReachedBySelection {
  const reaching = report.reach.filter((x) => REACHING_VIAS.includes(x.via)).length;
  const unattributable = report.unattributable.filter((x) => REACHING_VIAS.includes(x.via)).map((x) => x.part);
  if (unattributable.length > 0) return { pages: null, reaching, unattributable, notMirrored: [] };
  const reached = new Set(report.pages.filter((p) => p.via.some((v) => REACHING_VIAS.includes(v))).map((p) => p.page));
  const pages = MIRRORED_PAGES.filter((p) => reached.has(p.name));
  const mirrored = new Set(pages.map((p) => p.name));
  return { pages, reaching, unattributable, notMirrored: [...reached].filter((n) => !mirrored.has(n)).sort() };
}

/** `--reached-by <scss file>`: run `blast` on the file, print what it selected and why. */
async function selectReachedBy(cfg: MirrorConfig, arg: string, io: Io): Promise<MirroredPage[] | null> {
  const rel = resolveScssArg(cfg, arg);
  if (!rel) throw new UsageError(`--reached-by ${arg}: not a file under the checkout ${cfg.checkout} — it takes one of the theme's SCSS sources (themesource/**/*.scss, theme/web/*.scss, deployment/sass/*.scss)`);
  const report = await blastFile(cfg, rel);
  const sel = pagesReachedBy(report);
  io.log(
    `diff --reference: --reached-by ${rel} — blast: ${report.changed.length} changed rule(s) against ${report.baseline?.source ?? "its baseline"}; ` +
      `${sel.reaching} selector(s) attributed to pages${sel.unattributable.length ? `, ${sel.unattributable.length} NOT attributable` : ""}`,
  );
  if (sel.pages === null) {
    io.log(
      `  ${sel.unattributable.length} changed selector(s) name no page-level class (${sel.unattributable.slice(0, 3).join(" · ")}${sel.unattributable.length > 3 ? " …" : ""}) — ` +
        `blast cannot say which pages render them, so this run shoots EVERY page. See: npm run blast -- ${rel}`,
    );
    return null;
  }
  io.log(
    `diff --reference: --reached-by selected ${sel.pages.length} of ${MIRRORED_PAGES.length} mirrored page(s)` +
      `${sel.pages.length ? `: ${sel.pages.map((p) => p.name).join(", ")}` : ""}`,
  );
  if (sel.notMirrored.length > 0) {
    io.log(`  blast also reaches ${sel.notMirrored.length} compiled page(s) the mirror does not carry, which have no reference: ${sel.notMirrored.join(", ")}`);
  }
  return sel.pages;
}

/**
 * A DIFFERS taken under concurrency is RE-SHOT ALONE before it is believed. `results` is edited in
 * place; the page names that could NOT be confirmed are returned (and logged).
 *
 * Measured 2026-09-19: a full sweep at `--jobs 4` reported one overview page DIFFERS by
 * 1,477 px; the same page alone came back SAME three times running, and the whole sweep at
 * `--jobs 1` came back same=62. A separate run flagged a different page (15 px). So concurrent
 * contexts do occasionally settle differently — fonts, animations and the two-pass composite all
 * race the CPU — and the first `--jobs` implementation's determinism check passed only because a
 * single sample cannot see an intermittent fault.
 *
 * This matters more than the ~28% the parallelism buys: `scripts/verify.mjs` classifies
 * `differs > 0` as FAIL, so a false DIFFERS turns the gate spuriously red — the exact disease the
 * three-outcome gate was built to cure. Re-shooting only the differing pages serially costs one
 * extra shot each and they are rare, so the sweep keeps its speed and stops lying.
 *
 * A page that differs on BOTH passes is reported as the difference it is, with its second result.
 *
 * THREE RULES ABOUT THE RE-SHOOT, each closing a way this guard used to turn a real difference
 * green (all three shipped untested; they are `test/P0/reshoot-guard.test.ts` now):
 *
 *  * it is addressed BY INDEX, never by page name. `results[i]` is the i-th compared page, but a
 *    page named twice on the command line appears twice, and `findIndex(r => r.page === name)` gave
 *    index 0 on both passes — so one unverified parallel DIFFERS survived into the verdict.
 *  * its result is accepted ONLY when it re-measured pixels under the SAME theme, i.e. `same` or
 *    `differs`. A `theme-changed` re-shoot means the served stylesheets moved between the parallel
 *    pass and it (an SCSS save landing mid-sweep, an F5 rewriting deployment/web/dist/widgets.css):
 *    the original difference was never re-measured, so it is KEPT, not discarded. Discarding it
 *    printed "the parallel run's difference was not real", which was simply false.
 *  * it is WRAPPED. It is an extra shot that did not exist before this guard, and a ShotFailure
 *    from it propagated out of the whole run — `return 2` before any VERDICT line, 61 clean
 *    comparisons thrown away, and the gate reading "no verdict line". On failure the parallel
 *    DIFFERS is kept, marked unverified, and the run finishes and prints its verdict.
 */
export async function confirmDifferences({
  results,
  jobs,
  flag,
  io,
  reshoot,
}: {
  results: ReferenceComparison[];
  jobs: number;
  flag: string;
  io: Io;
  reshoot: (index: number) => Promise<ReferenceComparison>;
}): Promise<string[]> {
  const unverified: string[] = [];
  const suspect = results.map((r, i) => [i, r.page] as const).filter(([i]) => results[i]!.status === "differs");
  if (suspect.length === 0) return unverified;
  io.log(`diff ${flag}: re-shooting ${suspect.length} differing page(s) one at a time, because a shot taken under --jobs ${jobs} can settle differently: ${suspect.map(([, n]) => n).join(", ")}`);
  for (const [at, name] of suspect) {
    let again: ReferenceComparison;
    try {
      again = await reshoot(at);
    } catch (err) {
      unverified.push(name);
      io.error(
        `diff ${flag}: ${name}: the re-shoot FAILED (${err instanceof ShotFailure ? `${err.kind}: ${err.message}` : err instanceof Error ? err.message : String(err)}) — ` +
          `keeping the parallel run's DIFFERS, UNVERIFIED: it was measured once, under --jobs ${jobs}, and never confirmed alone. Re-run this page with --jobs 1.`,
      );
      continue;
    }
    if (again.status === "theme-changed") {
      unverified.push(name);
      io.error(
        `diff ${flag}: ${name}: the re-shoot is INCONCLUSIVE — the served stylesheets moved between the parallel pass and it (${again.themeChanges.join("; ")}), ` +
          `so its pixels were not re-measured against this reference. Keeping the parallel run's DIFFERS, UNVERIFIED.`,
      );
      continue;
    }
    if (again.status !== "differs") {
      io.log(`diff ${flag}: ${name} is ${again.status.toUpperCase()} when shot alone — the parallel run's difference was not real, and is discarded`);
    }
    results[at] = again;
  }
  if (unverified.length > 0) {
    io.log(`diff ${flag}: ${unverified.length} page(s) DIFFER on the parallel pass and could not be confirmed alone — reported as DIFFERS (UNVERIFIED): ${unverified.join(", ")}`);
  }
  return unverified;
}

/**
 * `--reference`: the selected pages the set leaves out, one line each, then the machine line
 * `VERDICT-LEFT-OUT pages=N` (only when N > 0, so a whole set's output is unchanged). It comes
 * before VERDICT-THEME and VERDICT, which stay the last two lines of a completed run.
 */
/** A left-out page's reason on one line: the failure and its first detail (the first marker, the first error). */
const briefReason = (l: LeftOutPage): string =>
  l.reason
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(" ")
    .replace(new RegExp(`^${l.page.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} `), "");

function reportLeftOut(leftOut: readonly LeftOutPage[], io: Io): void {
  if (leftOut.length === 0) return;
  for (const l of leftOut) io.log(`diff --reference: LEFT OUT ${l.page.padEnd(28)} not compared — the reference set leaves it out (${l.kind}: ${briefReason(l)})`);
  io.log(leftOutVerdict(leftOut.length));
}

/** `diff [<page>…] --reference | --update-reference` (the header; ./reference.ts). */
async function runReference(positionals: readonly string[], update: boolean, io: Io, jobs: number = REFERENCE_JOBS, reachedBy?: string): Promise<number> {
  const cfg = loadConfig();
  const flag = update ? "--update-reference" : "--reference";
  let pages: MirroredPage[];
  const refs = new Map<string, Reference>();
  /** --reference: the selected pages the set leaves out, skipped. */
  const leftOut: LeftOutPage[] = [];
  try {
    pages = positionals.length > 0 ? positionals.map(requirePage) : [...MIRRORED_PAGES];
    if (reachedBy !== undefined) {
      const selected = await selectReachedBy(cfg, reachedBy, io);
      if (selected !== null) {
        if (selected.length === 0) {
          io.log("");
          io.log(`diff ${flag}: nothing to shoot — no mirrored page can change from ${reachedBy}. Nothing was compared; this is not "every page is SAME".`);
          io.log(REFERENCE_THEME_VERDICT(0, 0));
          io.log(REFERENCE_VERDICT(0, 0, 0));
          return 0;
        }
        pages = selected;
      }
    }
    if (!update) {
      // A page the set leaves out (baselines/left-out.json, SPB-165) has no picture by design: it is
      // skipped and counted, never compared and never "has no reference".
      const listed = new Map(readLeftOut(cfg).pages.map((l) => [l.page, l]));
      const kept: MirroredPage[] = [];
      for (const p of pages) {
        const r = readReference(cfg, p.name);
        if (!r && listed.has(p.name)) {
          leftOut.push(listed.get(p.name)!);
          continue;
        }
        if (!r) throw new UsageError(`${p.name} has no reference (${rel(cfg, referenceDir(cfg, p.name))}) — run: diff --update-reference`);
        refs.set(p.name, r);
        kept.push(p);
      }
      pages = kept;
      if (pages.length === 0 && leftOut.length > 0) {
        io.log("");
        io.log(`diff ${flag}: nothing to shoot — every selected page is left out of the reference set. Nothing was compared; this is not "every page is SAME".`);
        reportLeftOut(leftOut, io);
        io.log(REFERENCE_THEME_VERDICT(0, 0));
        io.log(REFERENCE_VERDICT(0, 0, 0));
        return 3;
      }
    }
  } catch (err) {
    io.error(`diff ${flag}: ${(err as Error).message}`);
    return 2;
  }

  const table = readGateTable(cfg);
  const dataset = readRoleDefaults(cfg);
  const results: ReferenceComparison[] = [];
  /** --update-reference: each page's two clean shots, or why it is left out. */
  const outcomes: ReferenceOutcome[] = [];
  /** --reference: the pages whose shot is still to be taken, in report order. */
  const compare: MirroredPage[] = [];
  let session: MirrorSession | undefined;
  try {
    session = await openMirror({ log: (l) => io.log(`diff: ${l}`) });
    for (const p of pages) {
      const [planned] = planShots(p, {}, table, dataset);
      if (update) {
        // D5 f: two in a row, byte-identical, or the page gets no picture. A failure that is the
        // page's own leaves that page out (SPB-165); any other failure still writes nothing.
        // A load failure (the machine, not the page: failureOwner) is retried once; a second one writes
        // nothing, so a busy machine can never leave a good page out and delete its valid picture.
        let pair: Shot[] | undefined;
        let leftOutBy: ShotFailure | undefined;
        for (let attempt = 1; attempt <= 2 && !pair && !leftOutBy; attempt++) {
          try {
            pair = await shootAll(session, [planned!, planned!], io);
          } catch (err) {
            if (!(err instanceof ShotFailure)) throw err;
            const owner = failureOwner(err.kind, err.message);
            if (owner === "page") leftOutBy = err;
            else if (owner === "load" && attempt === 1) io.error(`diff ${flag}: ${p.name}: a shot FAILED under load (${err.kind}): ${err.message.split("\n")[0]} — not the page's own; shooting it once more`);
            else if (owner === "load") throw new ShotFailure(err.kind, `${err.message}\n(it failed the same way twice: the machine, not the page — nothing written; re-run when the machine is quieter)`);
            else throw err;
          }
        }
        if (leftOutBy) {
          io.error(`diff ${flag}: ${p.name}: LEFT OUT — a shot FAILED (${leftOutBy.kind}): ${leftOutBy.message}`);
          outcomes.push({ page: p.name, leftOut: { page: p.name, kind: leftOutBy.kind, reason: leftOutBy.message } });
          continue;
        }
        if (!pair) throw new Error(`${p.name}: no shot and no failure`); // unreachable
        const why = sameRender(pair[0]!, pair[1]!);
        if (why) {
          io.error(`diff ${flag}: ${p.name}: LEFT OUT — ${why}. The reference assumes a deterministic render; do not add a tolerance.`);
          outcomes.push({ page: p.name, leftOut: { page: p.name, kind: "not-deterministic", reason: why } });
          continue;
        }
        outcomes.push({ page: p.name, shot: pair[0]! });
        continue;
      }
      const m = refs.get(p.name)!.manifest;
      if (planned && (planned.role !== m.role || planned.width !== m.width || planned.height !== m.height)) {
        io.log(`note ${p.name}: its default shot is now ${planned.width}×${planned.height} as ${planned.role}; the reference shows ${m.width}×${m.height} as ${m.role} — re-shoot to follow it`);
      }
      compare.push(p);
    }
    // --reference only. Every shot is independent (its own context, its own comparison against a
    // committed PNG), so they run `jobs` at a time; --update-reference above stays strictly serial,
    // because it proves a render is deterministic by shooting the same page twice in a row.
    const shootOne = async (p: MirroredPage): Promise<Shot> => {
      const m = refs.get(p.name)!.manifest;
      const [one] = await shootAll(session!, [{ page: p, role: m.role, roles: [m.role], width: m.width, height: m.height }], io);
      return one!;
    };
    const shot = await mapWithJobs(compare, jobs, shootOne);
    compare.forEach((p, i) => results.push(compareWithReference(cfg, refs.get(p.name)!, shot[i]!)));

    if (jobs > 1) {
      await confirmDifferences({
        results,
        jobs,
        flag,
        io,
        reshoot: async (at) => compareWithReference(cfg, refs.get(compare[at]!.name)!, await shootOne(compare[at]!)),
      });
    }
  } catch (err) {
    io.error(err instanceof ShotFailure ? `diff ${flag}: a shot FAILED (${err.kind}): ${err.message}` : `diff ${flag}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
    return 2;
  } finally {
    await session?.close();
  }

  if (update) {
    let set;
    try {
      set = writeReferenceSet(cfg, outcomes, positionals.length === 0);
    } catch (err) {
      io.error(`diff ${flag}: ${(err as Error).message}`);
      return 2;
    }
    for (const { manifest, changed } of set.written) {
      io.log(`diff: reference ${manifest.page.padEnd(28)} ${changed ? "CHANGED  " : "unchanged"}  ${rel(cfg, resolve(referenceDir(cfg, manifest.page), manifest.png))}  (${manifest.width}×${manifest.height} as ${manifest.role}; two shots byte-identical)`);
    }
    for (const page of set.deleted) io.log(`diff: reference ${page.padEnd(28)} DELETED    its old picture — the page is left out now, and a picture of another theme would rot the set`);
    if (set.leftOut.length > 0) {
      io.log("");
      for (const l of set.leftOut) io.log(`diff ${flag}: LEFT OUT ${l.page.padEnd(28)} ${l.kind}: ${briefReason(l)}`);
      io.log(
        `diff ${flag}: the set leaves out ${set.leftOut.length} page(s), listed with why in ${rel(cfg, leftOutPath(cfg))}: they have no picture and are not compared until they shoot cleanly. ` +
          `Fix what each line says (not by changing the app just to get a picture), then re-shoot the whole set.`,
      );
    }
    io.log(`diff ${flag}: VERDICT written=${set.written.length} left-out=${set.leftOut.length}`);
    io.log("diff: commit ui/baselines/ with the change that moved it — or alone, after a theme change; never mixed with unrelated work");
    return set.leftOut.length > 0 ? 1 : 0;
  }
  for (const r of results) {
    if (r.status === "differs" && r.diffPng) io.log(`${r.page}: ${r.pixels.changed} changed pixel(s) — ${rel(cfg, r.diffPng)} (which property: README → Reference screenshots)`);
    else if (r.status === "differs") io.log(`${r.page}: the page's size changed ${r.pixels.before.join("×")} → ${r.pixels.after.join("×")}`);
    // A theme-changed page that MOVED is the thing this run exists to surface: the theme explains
    // why it is not a FAIL, it does not explain away the pixels.
    else if (r.status === "theme-changed" && referenceMoved(r)) {
      io.log(
        `${r.page}: ${r.pixels.changed} changed pixel(s) under the theme change${r.pixels.sizeChanged ? ` (size ${r.pixels.before.join("×")} → ${r.pixels.after.join("×")})` : ""}` +
          `${r.diffPng ? ` — ${rel(cfg, r.diffPng)}` : ""} — expected from the SCSS edit, or a regression the re-shoot would bake in? Look before --update-reference.`,
      );
    }
  }
  io.log("");
  for (const r of results) io.log(`diff --reference: ${referenceSummaryLine(r)}`);
  // The machine verdict line, and the LAST thing a completed --reference run prints.
  // `scripts/verify.mjs` reads THIS, not the exit code: exit 2 is "theme changed, re-shoot" AND
  // "a page has no reference / a shot failed / usage", and a theme-changed page outranks a page
  // that genuinely DIFFERS in `referenceExit` — so a real regression could hide behind a pending
  // re-shoot. Counted here, `differs` can never be hidden, and no line at all means the run did
  // not finish, which the gate reads as FAIL.
  const count = (s: ReferenceComparison["status"]) => results.filter((r) => r.status === s).length;
  const moved = themeChangedMovement(results);
  if (count("theme-changed") > 0) {
    io.log(
      `diff --reference: ${count("theme-changed")} page(s) THEME CHANGED; ${moved.pages} of them moved pixels (${moved.pixels} px in total). ` +
        `The theme moved, so none of those is a verdict — but "0 moved" and "${count("theme-changed")} moved" are very different runs.`,
    );
  }
  reportLeftOut(leftOut, io);
  io.log(REFERENCE_THEME_VERDICT(moved.pages, moved.pixels));
  io.log(REFERENCE_VERDICT(count("same"), count("differs"), count("theme-changed")));
  const exit = referenceExit(results);
  // 3: everything compared is SAME, but pages were left out — 0 must mean every selected page was compared.
  return exit === 0 && leftOut.length > 0 ? 3 : exit;
}
