// @vitest-environment node
/**
 * S5 — DOES `blast`'s REACH MATCH WHAT ACTUALLY MOVES ON SCREEN?
 *
 * WHY THIS FILE EXISTS. `test/suite/S5/blast.test.ts` asserts what blast REPORTS — which rules changed,
 * which tokens they declare, which pages carry the classes — all of it computed from the compiled
 * stylesheet and the compiled pages, and none of it rendered. Nothing asserted that a page blast
 * did NOT name is a page that does NOT move.
 *
 * That correlation is LOAD-BEARING: `npm run diff -- --reference --reached-by <scss>` lets blast
 * decide WHICH PAGES the reference sweep shoots, and `diff --reference` is the styling fast lane's
 * only regression detector. So the failure this file exists to catch is: blast fails to attribute a
 * changed selector to the page it really moves, `--reached-by` shoots the other pages, they are all
 * SAME, the verdict is PASS, exit 0 — and the page that moved was never shot. Nothing else in the
 * suite can fail on that.
 *
 * WHAT IT ASSERTS, on a real render of ONE page, with the two polarities of the claim as two edits:
 *   1. a baseline of the page on an unedited copy of the checkout;
 *   2. a rule is added for a class the page carries (on a named widget), and `blast` attributes it to
 *      exactly the pages carrying that class — this one among them — and to no part it cannot name
 *      (an unattributable part makes `--reached-by` shoot everything, which is safe but is not this claim);
 *   3. the page blast NAMED moves pixels, with the outline identified by widget and property;
 *   4. then a rule for a class only OTHER pages carry is added instead: `blast` names those pages and
 *      not this one, and this page moves ZERO pixels and ZERO computed styles (the baseline is re-taken
 *      first).
 *
 * The suite's copy (SPB-164): the page, both classes, the widget and the SCSS file are picked from this
 * app (./picks.ts): a content page that renders from its sample data alone; the first page-level class
 * its own compiled source puts on a named widget; a class only other pages carry; a themesource/ file only the
 * entry imports (an added rule lands once, at the top level). Which pages carry a class is READ from the compiled pages, never written down.
 *
 * COST. Two `shot` sessions per polarity (the baseline, then `diff`'s current set), plus the blasts.
 * It joins the PARALLEL `browser` project and asserts no wall-clock bound, so it does not belong in
 * SERIAL_BROWSER.
 *
 * EVERYTHING IS IN A TEMPORARY COPY of the checkout (src/app/checkout-copy.ts): MIRROR_CHECKOUT
 * points at the copy and MIRROR_SHOTS_DIR at a temp folder, so neither the real checkout, nor ui/out,
 * nor ui/baselines/ is touched.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { blastFile, indexCompiledSources } from "../../../src/app/blast.ts";
import { runDiff, runShot, type Io, type PageComparison } from "../../../src/app/cli.ts";
import { copyCheckout, readInCopy, realConfig, removeCopy, writeInCopy } from "../../../src/app/checkout-copy.ts";
import { SHOTS_DIR_ENV } from "../../../src/app/shot-core.ts";
import { loadConfig, type MirrorConfig } from "../../../src/config.ts";
import { checkCompiledOutput } from "../../../src/expr/compiled-files.ts";
import { themePicks } from "../S1/theme-picks.ts";
import { notHere } from "../support/not-here.ts";
import { carries, carriers, compiledSources, copyBuildGap, pageLevelClasses, shootablePage, widgetsWithClass } from "./picks.ts";

const EDITED_COLOUR = "rgb(11, 22, 33)";
/** A probe that can only be one new rule: `:not()` of a class nothing carries leaves the reach `.cls`'s own. */
const ruleFor = (cls: string, outline: string) => `\n.${cls}:not(.mirror-s5-never) { outline: ${outline}; }\n`;

const saved = { checkout: process.env.MIRROR_CHECKOUT, shots: process.env[SHOTS_DIR_ENV] };
let copy: string;
let shots: string;
let cfg: MirrorConfig;
let against: string;

/** What the cases use; empty when this app has nothing suitable (`why` says what was missing). */
let PAGE = "";
let SCSS: string | undefined;
let original = "";
/** A class the page's own source puts on a named widget, and those widgets. */
let OWN: { cls: string; widgets: string[]; carrying: string[] } | undefined;
/** A class other pages carry and this page (and its layout) does not. */
let OTHER: { cls: string; carrying: string[] } | undefined;
let why = "";

function capture(): Io & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, log: (l) => out.push(l), error: (l) => err.push(l) };
}

const report = (page: string): PageComparison => JSON.parse(readFileSync(resolve(shots, page, "diff", "report.json"), "utf8")) as PageComparison;

/** The theme file as `edit` leaves it, with blast's baseline the file as it was (no git needed). */
async function blastOf(edit: string) {
  writeInCopy(copy, SCSS!, edit);
  writeFileSync(against, original);
  return blastFile(cfg, SCSS!, { against });
}

beforeAll(() => {
  copy = copyCheckout("blast-reach");
  shots = mkdtempSync(resolve(tmpdir(), "mirror-s5-blast-"));
  against = resolve(shots, "against.scss");
  process.env.MIRROR_CHECKOUT = copy;
  process.env[SHOTS_DIR_ENV] = shots;
  cfg = loadConfig();
  expect(cfg.checkout).toBe(copy);

  const missing = checkCompiledOutput(resolve(copy, "deployment", "web"));
  if (missing.length > 0) return void (why = `this app's checkout has no complete build output (${missing.join("; ")})`);
  const gap = copyBuildGap(copy, realConfig().realCheckout);
  if (gap) return void (why = gap);
  PAGE = shootablePage(cfg)?.name ?? "";
  if (!PAGE) return void (why = "this app has no mirrored content page with a sample-data entry that passes it no parameter");
  // a file only the entry imports: the added rule is emitted once, at the top level
  SCSS = themePicks(copy).topLevel;
  if (!SCSS) return void (why = "this app's theme has no themesource/ file that only the entry imports");
  original = readInCopy(copy, SCSS);

  const index = indexCompiledSources(copy);
  // the page's own source decides which class is picked; the widgets a rule on it styles are the
  // page's AND its layout's (Ameristar's Layout_Workspace puts .app-stack on cntNavSection0…3 too,
  // so the outline moved on them as well — found once this test first ran there, SPB-174)
  const { page: source, layout } = compiledSources(copy, PAGE);
  const classes = pageLevelClasses(index);
  for (const cls of classes) {
    if (!index.pages.get(PAGE)?.has(cls)) continue;
    const widgets = widgetsWithClass(source, cls);
    if (widgets.length > 0) {
      for (const w of widgetsWithClass(layout, cls)) if (!widgets.includes(w)) widgets.push(w);
      OWN = { cls, widgets, carrying: carriers(index, cls) };
      break;
    }
  }
  const other = classes.find((c) => !carries(index, PAGE, c));
  if (other) OTHER = { cls: other, carrying: carriers(index, other) };
}, 180_000);

afterAll(() => {
  if (saved.checkout === undefined) delete process.env.MIRROR_CHECKOUT;
  else process.env.MIRROR_CHECKOUT = saved.checkout;
  if (saved.shots === undefined) delete process.env[SHOTS_DIR_ENV];
  else process.env[SHOTS_DIR_ENV] = saved.shots;
  removeCopy(copy);
  rmSync(shots, { recursive: true, force: true, maxRetries: 5 });
});

describe("blast's reach against real pixels, in a temporary copy of the checkout", () => {
  it("1. records a baseline of the page on the unedited copy", async (ctx) => {
    if (!PAGE || !SCSS) return notHere(ctx, why);
    const io = capture();
    expect(await runShot([PAGE, "--baseline"], io), io.err.join("\n")).toBe(0);
  }, 240_000);

  it("2. a rule for a class the page carries is added, and blast attributes it to exactly the pages carrying it", async (ctx) => {
    if (!PAGE || !SCSS) return notHere(ctx, why);
    if (!OWN) return notHere(ctx, `${PAGE}'s compiled source puts no page-level class on a named widget`);
    const b = await blastOf(`${original}${ruleFor(OWN.cls, `7px solid ${EDITED_COLOUR}`)}`);
    expect(readInCopy(copy, SCSS)).toContain(EDITED_COLOUR);
    expect(b.changed.map((c) => c.kind)).toEqual(["added"]);
    expect(b.changed[0]!.selector, "the compiled selector of the rule that moved").toContain(`.${OWN.cls}`);
    // An unattributable part makes `--reached-by` fall back to shooting every page. That is the
    // safe branch, but it is not the claim under test: this run must have named its pages.
    expect(b.unattributable, "nothing unattributable, so the reach IS the claim").toEqual([]);
    expect(b.pages.map((p) => p.page)).toEqual(OWN.carrying);
    expect(b.pages.map((p) => p.page)).toContain(PAGE);
  }, 120_000);

  it("3. the page blast named moves pixels, on the widget carrying the class", async (ctx) => {
    if (!PAGE || !SCSS) return notHere(ctx, why);
    if (!OWN) return notHere(ctx, `${PAGE}'s compiled source puts no page-level class on a named widget`);
    const io = capture();
    const code = await runDiff([], io);
    expect(code, io.err.join("\n")).toBe(1); // something differs, which is the point

    const named = report(PAGE);
    expect(named.differs).toBe(true);
    expect(named.pixelsChanged).toBeGreaterThan(0);
    // The specific computed-style change, by widget and property — a pixel count alone would not
    // say the edit is what moved them.
    const changes = named.shots.flatMap((s) => s.styles);
    const outlined = changes.filter((c) => c.property === "outline-color" && c.after === EDITED_COLOUR);
    expect(outlined.length, `an outline-color change to ${EDITED_COLOUR}`).toBeGreaterThan(0);
    for (const c of outlined) expect(OWN.widgets, `${c.widget} carries .${OWN.cls}`).toContain(c.widget);
  }, 300_000);

  it("4. a rule only other pages carry: blast does not name this page, and the page moves nothing", async (ctx) => {
    if (!PAGE || !SCSS) return notHere(ctx, why);
    if (!OTHER) return notHere(ctx, `every page-level class of this app's compiled pages is carried by ${PAGE} or its layout`);
    // back to the unedited copy, and a fresh baseline of it
    writeInCopy(copy, SCSS, original);
    const io = capture();
    expect(await runShot([PAGE, "--baseline"], io), io.err.join("\n")).toBe(0);

    const b = await blastOf(`${original}${ruleFor(OTHER.cls, "3px solid rgb(1, 2, 3)")}`);
    expect(b.changed.map((c) => c.kind)).toEqual(["added"]);
    expect(b.changed[0]!.selector).toContain(`.${OTHER.cls}`);
    expect(b.unattributable).toEqual([]);
    expect(b.pages.map((p) => p.page), "the pages carrying the class").toEqual(OTHER.carrying);
    expect(b.pages.map((p) => p.page), "this page does not").not.toContain(PAGE);

    const diffIo = capture();
    expect(await runDiff([], diffIo), diffIo.err.join("\n")).toBe(0);
    const notNamed = report(PAGE);
    expect([notNamed.pixelsChanged, notNamed.styleChanges, notNamed.differs], "the page blast did not name must not have moved").toEqual([0, 0, false]);
  }, 400_000);
});
