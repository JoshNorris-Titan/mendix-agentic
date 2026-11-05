// @vitest-environment node
/**
 * S5 — WHAT `shot` REFUSES TO DO, in a TEMPORARY COPY of the checkout
 * (src/app/checkout-copy.ts; MIRROR_CHECKOUT points at it, MIRROR_SHOTS_DIR at a temp folder, so
 * neither the real checkout nor ui/out is touched). Every case runs the real command in-process —
 * runShot / runDiff, each starting the mirror's own dev server on 127.0.0.1 and Chromium.
 *
 * A shot that silently succeeds on a broken page is worse than no shot at all: it is a screenshot
 * an agent will trust. Each refusal below was a bug first and is a test second:
 *
 *   a. an unresolved marker on the page (L2);
 *   b. stylesheets that never reach "ready" (L2);
 *   c. a missing image — one the page shows from img/ (on most layouts the top bar's logo), HTTP 404 (L5, Gate 3 2026-09-13: responses were never
 *      checked, so a 404 still gave exit 0);
 *   d. a declared font face that does not load (L5, same: font failures were swallowed);
 *   e. a Sass error — and `diff` must then exit 2, "a shot failed", never 1, "a difference" (L6:
 *      the theme's state is checked before EVERY shot, not once per session);
 *   f. a Mendix version mismatch (R4: the version check ran only in the golden tests; shot and diff
 *      never checked), refused before any dev server starts;
 * The first case shoots the unedited copy clean — it asserts the manifest records the theme each
 * shot showed and all three Mendix versions, AND it leaves the baseline case e diffs against.
 *
 * The suite's copy (SPB-164): the page, the image, the font and the SCSS file are picked from this app.
 *
 * PROVENANCE: extracted verbatim from test/S5/m1-exit.browser.test.ts on 2026-09-18, when that
 * file was retired. Its other half re-proved the M1 exit — that a dead `:root` block in
 * `_legacy-rules.scss` moves 0 pixels — which was proved on 2026-09-11 and is now covered, over 62
 * pages instead of 2, by `npm run diff -- --reference`. That half cost 134 s of a 192 s file; these
 * refusals cost 46 s of it and nothing else asserts them. They stay real browser tests ON PURPOSE:
 * each is about what the browser does with a broken asset, which a stub cannot tell you.
 *
 * Extracting them did NOT make the suite faster, and the measurement is worth keeping: the four
 * deleted cases were also the warm-up, so these seven cost 58.6 s inside the old file and 210 s
 * standalone. Ordering the clean shot first recovers most of that. The real fix is a `shot` that
 * reuses one dev server and one Chromium across shots (docs/mirror-simplification.md, Tier 1 #7);
 * until that lands, ANY file calling runShot seven times costs minutes however it is arranged.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runDiff, runShot, type Io } from "../../../src/app/cli.ts";
import { copyCheckout, deleteInCopy, readInCopy, realConfig, removeCopy, writeInCopy } from "../../../src/app/checkout-copy.ts";
import { readManifest, SHOTS_DIR_ENV } from "../../../src/app/shot-core.ts";
import { loadConfig, type MirrorConfig } from "../../../src/config.ts";
import { localFontFaces, themePicks, type LocalFontFace } from "../S1/theme-picks.ts";
import { notHere } from "../support/not-here.ts";
import { copyBuildGap, escapeRe, pageImage, shootablePage } from "./picks.ts";

/**
 * What the cases use, picked from this app (./picks.ts, ../S1/theme-picks.ts), never named:
 *   PAGE   a content page whose sample data passes it no parameter (it renders on its own, and having
 *          sample data, an unresolved marker on it is a refusal);
 *   CUSTOM a theme input that emits CSS, the place for a deliberate Sass error;
 *   LOGO   an image the page shows from img/ (its layout's first, e.g. the top bar's logo);
 *   FONT   a font face the compiled theme declares from a checkout file.
 */
let PAGE = "";
let CUSTOM: string | undefined;
let LOGO: string | undefined;
let FONT: LocalFontFace | undefined;
let GAP: string | undefined;
const noPage = () => GAP ?? "this app has no mirrored content page with a sample-data entry that passes it no parameter";
const saved = { checkout: process.env.MIRROR_CHECKOUT, shots: process.env[SHOTS_DIR_ENV] };
let copy: string;
let shots: string;
let cfg: MirrorConfig;

/** Runs `fn` with `rel` deleted from the copy, and puts the file back afterwards. */
async function withoutFile(rel: string, fn: () => Promise<void>): Promise<void> {
  const bytes = readFileSync(resolve(copy, rel));
  expect(existsSync(resolve(copy, rel))).toBe(true);
  deleteInCopy(copy, rel);
  try {
    await fn();
  } finally {
    writeInCopy(copy, rel, bytes);
  }
}

function capture(): Io & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, log: (l) => out.push(l), error: (l) => err.push(l) };
}

beforeAll(() => {
  copy = copyCheckout("shot-refusals");
  shots = mkdtempSync(resolve(tmpdir(), "mirror-s5-refusals-"));
  process.env.MIRROR_CHECKOUT = copy;
  process.env[SHOTS_DIR_ENV] = shots;
  cfg = loadConfig();
  expect(cfg.checkout).toBe(copy);
  // a copy that cannot name its build's Mendix version refuses every shot (an engine gap): NOT RUN, with why
  GAP = copyBuildGap(copy, realConfig().realCheckout);
  PAGE = GAP ? "" : (shootablePage(cfg)?.name ?? "");
  CUSTOM = themePicks(copy).emitting;
  LOGO = PAGE ? pageImage(copy, PAGE) : undefined;
  const compiled = resolve(copy, "theme-cache", "web", "theme.compiled.css");
  FONT = existsSync(compiled) ? localFontFaces(readFileSync(compiled, "utf8")).find((f) => existsSync(resolve(copy, f.file))) : undefined;
}, 120_000);

afterAll(() => {
  if (saved.checkout === undefined) delete process.env.MIRROR_CHECKOUT;
  else process.env.MIRROR_CHECKOUT = saved.checkout;
  if (saved.shots === undefined) delete process.env[SHOTS_DIR_ENV];
  else process.env[SHOTS_DIR_ENV] = saved.shots;
  removeCopy(copy);
  rmSync(shots, { recursive: true, force: true, maxRetries: 5 });
});

describe("shot refuses, in a temporary copy of the checkout", () => {
  // FIRST on purpose, and it does two jobs beyond its own assertions: it leaves the BASELINE that
  // case e's `diff` needs, and it pays the cold cost (dev server, Chromium, the copy's page cache)
  // that every later case would otherwise pay again. Measured 2026-09-18: these seven cases cost
  // 210 s with the clean shot last. Do not move it.

  it("the unedited copy shoots clean, leaving the baseline the Sass case needs: the manifest records the theme each shot showed and the versions", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    const io = capture();
    expect(await runShot([PAGE, "--baseline"], io), io.err.join("\n")).toBe(0);
    const m = readManifest(cfg, PAGE, "baseline")!;
    expect(m.theme).toMatchObject({ ok: true, settled: true });
    expect(m.shots[0]!.theme.version).toBe(m.theme.version);
    expect(m.mendix?.pinned).toBe(cfg.mendixVersion);
    expect([m.mendix?.project.version, m.mendix?.install.version, m.mendix?.build.version]).toEqual([cfg.mendixVersion, cfg.mendixVersion, cfg.mendixVersion]);
  }, 180_000);

  it("a. an unresolved marker (an unknown ?role= puts one on the page): shot fails and writes nothing", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    const before = readManifest(cfg, PAGE, "current")?.takenAt;
    const io = capture();
    expect(await runShot([PAGE, "--role", "NotARole"], io)).toBe(1);
    expect(io.err.join("\n")).toMatch(/shot FAILED \(unresolved\).*NotARole is not a user role/s);
    expect(readManifest(cfg, PAGE, "current")?.takenAt).toBe(before);
  }, 120_000);

  it("b. the stylesheets never reach ready (widgets.css missing from the copy)", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    const rel = "deployment/web/dist/widgets.css";
    await withoutFile(rel, async () => {
      const io = capture();
      expect(await runShot([PAGE], io)).toBe(1);
      expect(io.err.join("\n")).toMatch(/shot FAILED \(stylesheets\)/);
    });
  }, 120_000);

  // L5 (Gate 3, 2026-09-13): a missing logo or font still gave exit 0 — responses were never checked
  // and font failures were swallowed.
  it("c. a missing image (one the page shows from img/, e.g. the top bar's logo: HTTP 404): shot fails and writes nothing", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    if (!LOGO) return notHere(ctx, `${PAGE} and its layout name no image under img/ that the build has`);
    const logo = LOGO;
    const before = readManifest(cfg, PAGE, "current")?.takenAt;
    await withoutFile(logo, async () => {
      const io = capture();
      expect(await runShot([PAGE], io)).toBe(1);
      // the failed request names the file; its tail after the last `/` and `$` is plain enough to find in it
      const tail = encodeURIComponent(logo.slice(Math.max(logo.lastIndexOf("/"), logo.lastIndexOf("$")) + 1));
      expect(io.err.join("\n")).toMatch(new RegExp(`shot FAILED \\(asset\\).*HTTP 404 \\S*${escapeRe(tail)}`, "s"));
    });
    expect(readManifest(cfg, PAGE, "current")?.takenAt).toBe(before);
  }, 120_000);

  it("d. a declared font face that does not load (its file missing)", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    if (!FONT) return notHere(ctx, "this app's compiled theme declares no font face from a file of the checkout");
    const font = FONT;
    await withoutFile(font.file, async () => {
      const io = capture();
      expect(await runShot([PAGE], io)).toBe(1);
      const err = io.err.join("\n");
      expect(err).toMatch(/shot FAILED \(asset\)/);
      expect(err).toMatch(new RegExp(`font face failed to load: "?${escapeRe(font.family)}"? ${escapeRe(font.weight)} ${escapeRe(font.style)}`));
    });
  }, 120_000);

  // L6: the theme's state is checked before every shot, not once per session; a Sass error is a
  // failed shot — `diff` exit 2, never 1 ("a difference").
  it("e. a Sass error in the copy: shot exit 1 (theme), diff exit 2", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    if (!CUSTOM) return notHere(ctx, "this app's theme has no input under themesource/ that emits CSS");
    const custom = CUSTOM;
    const good = readInCopy(copy, custom);
    writeInCopy(copy, custom, `${good}\n.mirror-s5-broken {\n`);
    try {
      const shotIo = capture();
      expect(await runShot([PAGE], shotIo)).toBe(1);
      expect(shotIo.err.join("\n")).toMatch(/shot FAILED \(theme\).*did not compile/s);
      const io = capture();
      expect(await runDiff([], io)).toBe(2);
      expect(io.err.join("\n")).toMatch(/a shot FAILED \(theme\)/);
    } finally {
      writeInCopy(copy, custom, good);
    }
  }, 180_000);

  // R4: the Mendix version check ran only in the golden tests; shot / diff never checked.
  it("f. a Mendix version mismatch (the copy's build names another install): shot exit 1 (version), nothing shot", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    const rel = "deployment/web/rollup.config.mjs";
    const text = readInCopy(copy, rel);
    const pinned = `Mendix/${cfg.mendixVersion}/modeler/`;
    expect(text).toContain(pinned);
    writeInCopy(copy, rel, text.split(pinned).join("Mendix/0.0.0/modeler/"));
    try {
      const io = capture();
      expect(await runShot([PAGE], io)).toBe(1);
      expect(io.err.join("\n")).toMatch(/shot FAILED \(version\).*MENDIX VERSION MISMATCH.*build .* 0\.0\.0/s);
      expect(io.out.join("\n")).not.toMatch(/dev server/); // refused before any server started
    } finally {
      writeInCopy(copy, rel, text);
    }
  }, 120_000);
});
