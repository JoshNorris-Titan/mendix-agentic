// @vitest-environment node
/**
 * P0 — the committed reference screenshots (M5 plan D5; src/app/reference.ts, `diff --reference`).
 *
 * 1. What is committed: ui/baselines/<Module.Page>/ for every mirrored page — the default shot only
 *    (1280, the default role, the default case) as a PNG plus manifest.json, no styles.json, and a
 *    manifest whose hashes hold.
 * 2. The logic, on synthetic shots in temporary folders (MIRROR_REFERENCE_DIR, MIRROR_SHOTS_DIR —
 *    no test rewrites a tracked file): pixel-exact comparison with the pixelmatch image written to
 *    out/, the theme check (served CSS hash → THEME CHANGED, exit 2, no pixels compared), the
 *    determinism check `--update-reference` applies, and the refusals.
 * The real `diff --reference` over every mirrored page is verify's `diff:reference` step, not a test here:
 * it needs the dev server and Chromium, and it IS the gate.
 *
 * Suite test (SPB-164): it runs in every app's mirror. Part 1 checks this app's own ui/baselines/ (NOT RUN when
 * the app mirrors no page or has committed no reference yet). The logic runs on a synthetic page and synthetic
 * PNGs, so it runs everywhere. What needs a real page (`diff <page> --reference`, the --reached-by selection)
 * takes the registry's own pages; the --reached-by run picks an unedited theme SCSS file of the checkout.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { notHere } from "../support/not-here.ts";
import { pagesReachedBy, runDiff } from "../../../src/app/cli.ts";
import type { BlastReport } from "../../../src/app/blast.ts";
import { defaultRoleFor, DEFAULT_WIDTH, heightFor, type RoleDefaults } from "../../../src/app/matrix.ts";
import {
  compareWithReference,
  failureOwner,
  LEFT_OUT_FILE,
  leftOutPath,
  readLeftOut,
  readReference,
  REFERENCE_DIR_ENV,
  referenceDir,
  referenceExit,
  referenceMoved,
  referenceOutDir,
  referenceRoot,
  referenceSummaryLine,
  sameRender,
  THEME_CHANGED,
  themeChangedMovement,
  writeReference,
  writeReferenceSet,
  type LeftOutList,
  type ReferenceComparison,
} from "../../../src/app/reference.ts";
import { hasSampleData, SHOTS_DIR_ENV, type ServedCss, type Shot, type StyleDump, type ThemeState } from "../../../src/app/shot-core.ts";
import { loadConfig } from "../../../src/config.ts";
import { MIRRORED_PAGES, type MirroredPage } from "../../../src/pages/registry.ts";
import { isGitTopLevel, readAtHead } from "../../../src/app/provenance.ts";
import { listThemeScss } from "../../../theme/sources.ts";

const cfg = loadConfig();
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const DATASET = JSON.parse(readFileSync(resolve(cfg.uiRoot, "fixtures", "data", "sample.json"), "utf8")) as RoleDefaults;

/** Why part 1 has nothing to check in this app, or undefined when it has. */
const BASELINES = resolve(cfg.uiRoot, "baselines");
const noBaselines = (): string | undefined =>
  MIRRORED_PAGES.length === 0
    ? "the app mirrors no page yet (src/pages/registry.ts is empty)"
    : !existsSync(BASELINES)
      ? "the app has committed no reference screenshots yet (no ui/baselines/ folder; `npm run diff -- --update-reference` writes them)"
      : undefined;

/** The pages the committed set leaves out (ui/baselines/left-out.json, SPB-165), with the list itself. */
const committedLeftOut = (): { list: LeftOutList | null; pages: Set<string> } => {
  const file = resolve(BASELINES, LEFT_OUT_FILE);
  if (!existsSync(file)) return { list: null, pages: new Set() };
  const list = JSON.parse(readFileSync(file, "utf8")) as LeftOutList;
  return { list, pages: new Set((list.pages ?? []).map((p) => p.page)) };
};

describe("P0 — ui/baselines/ as committed", () => {
  const root = BASELINES;

  it("one folder per mirrored page the set does not leave out, and nothing else but left-out.json", (ctx) => {
    const why = noBaselines();
    if (why) return notHere(ctx, why);
    const { list, pages: left } = committedLeftOut();
    const want = MIRRORED_PAGES.map((p) => p.name).filter((n) => !left.has(n));
    expect(readdirSync(root).filter((n) => !n.startsWith(".")).sort()).toEqual([...want, ...(list ? [LEFT_OUT_FILE] : [])].sort());
  });

  it("left-out.json (when there is one) names mirrored pages, each once and with why, and the set's stylesheets", (ctx) => {
    const why = noBaselines();
    if (why) return notHere(ctx, why);
    const { list } = committedLeftOut();
    if (!list) return notHere(ctx, "the committed set leaves no page out (no ui/baselines/left-out.json)");
    expect(list.schema).toBe(1);
    expect(list.pages.length).toBeGreaterThan(0);
    const names = list.pages.map((p) => p.page);
    expect(new Set(names).size).toBe(names.length);
    for (const p of list.pages) {
      expect(MIRRORED_PAGES.map((m) => m.name)).toContain(p.page);
      expect(p.kind).toMatch(/^(page|unresolved|page-error|off-host|asset|not-deterministic)$/);
      expect(p.reason.length).toBeGreaterThan(0);
    }
    const kept = MIRRORED_PAGES.find((m) => !names.includes(m.name));
    if (kept) expect(list.css).toEqual((JSON.parse(readFileSync(resolve(root, kept.name, "manifest.json"), "utf8")) as { css: ServedCss }).css);
  });

  for (const p of MIRRORED_PAGES) {
    it(`${p.name}: the default shot's PNG + manifest.json only; hashes hold`, (ctx) => {
      const why = noBaselines();
      if (why) return notHere(ctx, why);
      if (committedLeftOut().pages.has(p.name)) {
        expect(existsSync(resolve(root, p.name)), "a left-out page keeps no picture").toBe(false);
        return;
      }
      const dir = resolve(root, p.name);
      const role = defaultRoleFor(p.name, DATASET);
      const png = `${p.name}@${DEFAULT_WIDTH}@${role}.png`;
      expect(readdirSync(dir).sort()).toEqual([png, "manifest.json"].sort());
      const m = JSON.parse(readFileSync(resolve(dir, "manifest.json"), "utf8")) as Record<string, unknown>;
      expect(m).toMatchObject({ schema: 1, page: p.name, png, width: DEFAULT_WIDTH, height: heightFor(DEFAULT_WIDTH), role, mendix: cfg.mendixVersion });
      // A page with sample data must show no unresolved marker; one seeded by M5 P3 without it
      // shows one per unbound data source, and the count is recorded so it cannot grow unnoticed.
      expect(typeof m.unresolved).toBe("number");
      if (hasSampleData(p.name)) expect(m.unresolved).toBe(0);
      expect(m.pngSha256).toBe(sha256(readFileSync(resolve(dir, png))));
      expect(m.css).toEqual({ theme: expect.stringMatching(/^[0-9a-f]{64}$/), widgets: expect.stringMatching(/^[0-9a-f]{64}$/) });
    });
  }

  it("every page was shot with the same served stylesheets (one theme for the whole set)", (ctx) => {
    const why = noBaselines();
    if (why) return notHere(ctx, why);
    const left = committedLeftOut().pages;
    const css = MIRRORED_PAGES.filter((p) => !left.has(p.name)).map((p) => JSON.stringify((JSON.parse(readFileSync(resolve(root, p.name, "manifest.json"), "utf8")) as { css: ServedCss }).css));
    expect(new Set(css).size).toBe(1);
  });
});

// ------------------------------------------------------------------------------ the logic

function png(width: number, height: number, paint: (x: number, y: number) => [number, number, number] = () => [255, 255, 255]): Buffer {
  const img = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      const i = (y * width + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  return PNG.sync.write(img);
}

const THEME: ThemeState = { version: 1, ok: true, compiledAt: null, error: null, settled: true };
const CSS: ServedCss = { theme: "a".repeat(64), widgets: "b".repeat(64) };
/** The logic's page is synthetic: the reference files go to a temporary folder, and nothing here reads the registry. */
const PAGE: MirroredPage = { name: "Sample.Reference_Page", title: "Sample", layout: "Atlas_Core.Atlas_Default", kind: "content", documents: ["Atlas_Core.Atlas_Default"], menu: false };

function shot(bytes: Buffer, css: ServedCss = CSS): Shot {
  return {
    request: { page: PAGE, role: "SampleRole", roles: ["SampleRole"], width: 8, height: 6 },
    png: bytes,
    styles: {} as StyleDump,
    consoleErrors: [],
    unresolved: [],
    theme: THEME,
    css,
  };
}

describe("P0 — reference logic", () => {
  let tmp: string;
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "mirror-p0-ref-"));
    for (const k of [REFERENCE_DIR_ENV, SHOTS_DIR_ENV]) saved[k] = process.env[k];
    process.env[REFERENCE_DIR_ENV] = join(tmp, "baselines");
    process.env[SHOTS_DIR_ENV] = join(tmp, "shots");
  });
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(tmp, { recursive: true, force: true });
  });

  it("MIRROR_REFERENCE_DIR moves ui/baselines/, and must be absolute", () => {
    expect(referenceRoot(cfg)).toBe(join(tmp, "baselines"));
    process.env[REFERENCE_DIR_ENV] = "relative/dir";
    expect(() => referenceRoot(cfg)).toThrow(/absolute/);
    delete process.env[REFERENCE_DIR_ENV];
    expect(referenceRoot(cfg)).toBe(resolve(cfg.uiRoot, "baselines"));
  });

  it("writes the PNG and a manifest carrying its sha256 and the served CSS hashes; reads them back", () => {
    const bytes = png(8, 6);
    const { manifest, changed } = writeReference(cfg, shot(bytes));
    expect(changed).toBe(true);
    expect(readdirSync(referenceDir(cfg, PAGE.name)).sort()).toEqual([`${PAGE.name}@8@SampleRole.png`, "manifest.json"]);
    expect(manifest).toMatchObject({ schema: 1, page: PAGE.name, pngSha256: sha256(bytes), css: CSS, width: 8, height: 6, role: "SampleRole", mendix: cfg.mendixVersion });
    expect(readReference(cfg, PAGE.name)?.png.equals(bytes)).toBe(true);
    expect(writeReference(cfg, shot(bytes)).changed).toBe(false);
  });

  it("a PNG edited by hand no longer matches its manifest, and is refused", () => {
    writeReference(cfg, shot(png(8, 6)));
    writeFileSync(resolve(referenceDir(cfg, PAGE.name), `${PAGE.name}@8@SampleRole.png`), png(8, 6, () => [0, 0, 0]));
    expect(() => readReference(cfg, PAGE.name)).toThrow(/sha256 is not the manifest's/);
  });

  it("the same pixels → SAME, exit 0, no diff image", () => {
    writeReference(cfg, shot(png(8, 6)));
    const r = compareWithReference(cfg, readReference(cfg, PAGE.name)!, shot(png(8, 6)));
    expect(r.status).toBe("same");
    expect(r.diffPng).toBeNull();
    expect(referenceExit([r])).toBe(0);
    expect(referenceSummaryLine(r)).toMatch(/SAME +pixels 0$/);
  });

  it("one changed pixel → DIFFERS, exit 1, and the pixelmatch image shows where (out/shots/<page>/reference/)", () => {
    writeReference(cfg, shot(png(8, 6)));
    const r = compareWithReference(cfg, readReference(cfg, PAGE.name)!, shot(png(8, 6, (x, y) => (x === 3 && y === 2 ? [250, 255, 255] : [255, 255, 255]))));
    expect(r.status).toBe("differs");
    expect(r.pixels?.changed).toBe(1);
    expect(r.diffPng).toBe(resolve(referenceOutDir(cfg, PAGE.name), `${PAGE.name}@8@SampleRole.diff.png`));
    expect(PNG.sync.read(readFileSync(r.diffPng!)).width).toBe(8);
    expect(readdirSync(referenceOutDir(cfg, PAGE.name)).sort()).toEqual([`${PAGE.name}@8@SampleRole.diff.png`, `${PAGE.name}@8@SampleRole.png`, "report.json"]);
    expect(referenceExit([r])).toBe(1);
  });

  it("a different page size DIFFERS even with no pixel of the overlap changed", () => {
    writeReference(cfg, shot(png(8, 6)));
    const r = compareWithReference(cfg, readReference(cfg, PAGE.name)!, shot(png(8, 7)));
    expect(r.status).toBe("differs");
    expect(r.pixels?.sizeChanged).toBe(true);
  });

  it("served CSS that moved → THEME CHANGED, exit 2, 're-shoot'", () => {
    writeReference(cfg, shot(png(8, 6)));
    const other = { ...CSS, theme: "c".repeat(64) };
    const r = compareWithReference(cfg, readReference(cfg, PAGE.name)!, shot(png(8, 6, () => [0, 0, 0]), other));
    expect(r.status).toBe("theme-changed");
    expect(r.themeChanges).toEqual([`/@mirror/theme.css ${"a".repeat(12)} → ${"c".repeat(12)}`]);
    expect(referenceSummaryLine(r)).toContain("theme changed since the reference — re-shoot");
    expect(THEME_CHANGED).toMatch(/^theme changed since the reference — re-shoot/);
    const widgets = compareWithReference(cfg, readReference(cfg, PAGE.name)!, shot(png(8, 6), { ...CSS, widgets: "d".repeat(64) }));
    expect(widgets.themeChanges[0]).toMatch(/^\/@mirror\/dist\/widgets\.css /);
    // A theme change outranks a difference elsewhere: the run is "re-shoot", not "regressed".
    expect(referenceExit([{ ...r, page: "A" }, { ...r, page: "B", status: "differs", pixels: { changed: 1, total: 48, sizeChanged: false, before: [8, 6], after: [8, 6] } }])).toBe(2);
  });

  /*
   * THE PIXELS ARE COMPARED UNDER A THEME CHANGE TOO (2026-09-19). `compareWithReference` used to
   * short-circuit on a changed theme hash — `pixels: null`, no pixelmatch image, nothing measured.
   * The theme hash covers the WHOLE stylesheet, so one pending SCSS edit made every mirrored page
   * theme-changed, and `scripts/verify.mjs` reads `differs=0 theme-changed=62` as PENDING: exit 0
   * having compared zero pixels. A structural regression on a shared component shipped green as
   * long as the same change also touched one SCSS file. The status stays `theme-changed` (a pending
   * SCSS edit must not be FAIL) — what it no longer means is "I did not look".
   */
  it("a theme-changed page still has its pixels measured, with the pixelmatch image", () => {
    writeReference(cfg, shot(png(8, 6)));
    const other = { ...CSS, theme: "c".repeat(64) };
    const r = compareWithReference(cfg, readReference(cfg, PAGE.name)!, shot(png(8, 6, () => [0, 0, 0]), other));
    expect(r.status).toBe("theme-changed");
    expect(r.pixels).toEqual({ changed: 48, total: 48, sizeChanged: false, before: [8, 6], after: [8, 6] });
    expect(referenceMoved(r)).toBe(true);
    expect(r.diffPng).toBe(resolve(referenceOutDir(cfg, PAGE.name), `${PAGE.name}@8@SampleRole.diff.png`));
    expect(PNG.sync.read(readFileSync(r.diffPng!)).width).toBe(8);
    expect(readdirSync(referenceOutDir(cfg, PAGE.name)).sort()).toEqual([`${PAGE.name}@8@SampleRole.diff.png`, `${PAGE.name}@8@SampleRole.png`, "report.json"]);
    // report.json carries the measurement too — the file is what a human opens after the run.
    expect((JSON.parse(readFileSync(resolve(referenceOutDir(cfg, PAGE.name), "report.json"), "utf8")) as ReferenceComparison).pixels.changed).toBe(48);
    // and the per-page line SAYS the number, instead of only "THEME CHANGED"
    expect(referenceSummaryLine(r)).toMatch(/THEME CHANGED\s+pixels 48 under the new theme/);
  });

  it("a theme-changed page that did NOT move reports 0, and is distinguishable from one that did", () => {
    writeReference(cfg, shot(png(8, 6)));
    const still = compareWithReference(cfg, readReference(cfg, PAGE.name)!, shot(png(8, 6), { ...CSS, theme: "c".repeat(64) }));
    expect(still.status).toBe("theme-changed");
    expect(still.pixels.changed).toBe(0);
    expect(referenceMoved(still)).toBe(false);
    expect(still.diffPng).toBeNull();
    expect(referenceSummaryLine(still)).toMatch(/THEME CHANGED\s+pixels 0 under the new theme/);
    const moved = compareWithReference(cfg, readReference(cfg, PAGE.name)!, shot(png(8, 6, (x, y) => (x === 1 && y === 1 ? [0, 0, 0] : [255, 255, 255])), { ...CSS, theme: "c".repeat(64) }));
    expect(moved.pixels.changed).toBe(1);
    // the counts the PENDING line is written from: pages that moved, and pixels in total
    expect(themeChangedMovement([still, moved])).toEqual({ pages: 1, pixels: 1 });
    // a SAME and a DIFFERS never count towards it — only the pages that carry no verdict do
    const same = compareWithReference(cfg, readReference(cfg, PAGE.name)!, shot(png(8, 6)));
    const differs = compareWithReference(cfg, readReference(cfg, PAGE.name)!, shot(png(8, 6, () => [0, 0, 0])));
    expect(differs.pixels.changed).toBe(48);
    expect(themeChangedMovement([same, differs])).toEqual({ pages: 0, pixels: 0 });
  });

  it("a theme-changed page whose SIZE moved is reported as moved, with the size on its line", () => {
    writeReference(cfg, shot(png(8, 6)));
    const r = compareWithReference(cfg, readReference(cfg, PAGE.name)!, shot(png(8, 7), { ...CSS, widgets: "d".repeat(64) }));
    expect(r.status).toBe("theme-changed");
    expect(r.pixels.sizeChanged).toBe(true);
    expect(referenceMoved(r)).toBe(true);
    expect(referenceSummaryLine(r)).toContain("size 8×6 → 8×7");
  });

  it("--update-reference's determinism check: identical bytes pass; a pixel or a sheet apart is refused", () => {
    expect(sameRender(shot(png(8, 6)), shot(png(8, 6)))).toBeNull();
    expect(sameRender(shot(png(8, 6)), shot(png(8, 6, (x) => (x === 0 ? [0, 0, 0] : [255, 255, 255]))))).toMatch(/two consecutive shots differ \(6 pixel\(s\)\) — rendering is not deterministic/);
    expect(sameRender(shot(png(8, 6)), shot(png(8, 6), { ...CSS, theme: "e".repeat(64) }))).toMatch(/stylesheets changed/);
  });

  it("never writes a reference into a checkout", () => {
    process.env[REFERENCE_DIR_ENV] = resolve(cfg.realCheckout, "baselines");
    expect(() => writeReference(cfg, shot(png(8, 6)))).toThrow(/refusing to write inside the real checkout/);
  });
});

// ------------------------------------------------------------------ a partial set (SPB-165)

describe("P0 — a reference set that leaves out the pages that can't be shot cleanly", () => {
  let tmp: string;
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "mirror-p0-ref-partial-"));
    for (const k of [REFERENCE_DIR_ENV, SHOTS_DIR_ENV]) saved[k] = process.env[k];
    process.env[REFERENCE_DIR_ENV] = join(tmp, "baselines");
    process.env[SHOTS_DIR_ENV] = join(tmp, "shots");
  });
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(tmp, { recursive: true, force: true });
  });

  const page = (name: string): MirroredPage => ({ ...PAGE, name });
  const shotOf = (name: string, css: ServedCss = CSS, bytes: Buffer = png(8, 6)): Shot => ({ ...shot(bytes, css), request: { ...shot(bytes).request, page: page(name) } });
  const ok = (name: string, css?: ServedCss) => ({ page: name, shot: shotOf(name, css) });
  const left = (name: string, kind = "unresolved") => ({ page: name, leftOut: { page: name, kind, reason: `${name} shows 2 unresolved marker(s)` } });
  const folders = () => readdirSync(join(tmp, "baselines")).sort();
  const OTHER: ServedCss = { theme: "c".repeat(64), widgets: "b".repeat(64) };

  it("writes the clean pages, leaves the failing one out and lists it with why — still one theme", () => {
    const r = writeReferenceSet(cfg, [ok("A.One"), left("A.Two"), ok("A.Three")], true);
    expect(r.written.map((w) => w.manifest.page)).toEqual(["A.One", "A.Three"]);
    expect(folders()).toEqual(["A.One", "A.Three", LEFT_OUT_FILE].sort());
    const list = readLeftOut(cfg);
    expect(list).toEqual({ schema: 1, css: CSS, pages: [{ page: "A.Two", kind: "unresolved", reason: "A.Two shows 2 unresolved marker(s)" }] });
  });

  it("a left-out page's old picture is deleted, so the set never mixes themes; a whole clean set removes the list", () => {
    writeReferenceSet(cfg, [ok("A.One", OTHER), ok("A.Two", OTHER)], true);
    expect(existsSync(leftOutPath(cfg))).toBe(false);
    const r = writeReferenceSet(cfg, [ok("A.One"), left("A.Two", "not-deterministic")], true);
    expect(r.deleted).toEqual(["A.Two"]);
    expect(folders()).toEqual(["A.One", LEFT_OUT_FILE].sort());
    writeReferenceSet(cfg, [ok("A.One"), ok("A.Two")], true);
    expect(folders()).toEqual(["A.One", "A.Two"]);
    expect(readLeftOut(cfg).pages).toEqual([]);
  });

  it("no clean page, or clean pages under two themes: nothing is written", () => {
    expect(() => writeReferenceSet(cfg, [left("A.One"), left("A.Two")], true)).toThrow(/no page was shot cleanly .* nothing was written/);
    expect(existsSync(join(tmp, "baselines"))).toBe(false);
    expect(() => writeReferenceSet(cfg, [ok("A.One"), ok("A.Two", OTHER)], true)).toThrow(/one theme — nothing was written/);
    expect(existsSync(join(tmp, "baselines"))).toBe(false);
  });

  it("naming pages adds to a set of the same theme, keeps the rest of the list, and takes a page off it once it is clean", () => {
    writeReferenceSet(cfg, [ok("A.One"), left("A.Two"), left("A.Three")], true);
    writeReferenceSet(cfg, [ok("A.Two")], false);
    expect(folders()).toEqual(["A.One", "A.Two", LEFT_OUT_FILE].sort());
    expect(readLeftOut(cfg).pages.map((p) => p.page)).toEqual(["A.Three"]);
  });

  it("naming pages under another theme than the rest of the set is refused — the whole set is re-shot instead", () => {
    writeReferenceSet(cfg, [ok("A.One"), left("A.Two")], true);
    expect(() => writeReferenceSet(cfg, [ok("A.Two", OTHER)], false)).toThrow(/two themes — nothing was written; re-shoot the whole set/);
    expect(folders()).toEqual(["A.One", LEFT_OUT_FILE].sort());
  });

  it("a load failure is not the page's own: retried, never a reason to leave a good page out", () => {
    // The page's own, reproducible: left out.
    expect(failureOwner("unresolved", "the page shows 2 unresolved marker(s):\n  (role) · role")).toBe("page");
    expect(failureOwner("page-error", "the page threw:\n  TypeError")).toBe("page");
    expect(failureOwner("off-host", "the page tried to fetch off-host (blocked):\n  https://x")).toBe("page");
    expect(failureOwner("page", "the page document failed: boom")).toBe("page");
    expect(failureOwner("page", "an editable element has focus (txt1): its blinking caret would make the shot depend on timing")).toBe("page");
    expect(failureOwner("asset", "the page is missing 1 asset(s) — it would be captured with a fallback or a hole:\n  HTTP 404 http://127.0.0.1:5173/img/x.png")).toBe("page");
    expect(failureOwner("asset", "the page is missing 2 asset(s) — …:\n  request failed (net::ERR_ABORTED) http://127.0.0.1/a.js\n  HTTP 404 http://127.0.0.1/b.png")).toBe("page");
    // The machine's, not the page's (shot-core.ts's own messages): retried once, then the run writes nothing.
    expect(failureOwner("page", 'the page never became ready within 30 s: stylesheets "ready", page "loading"')).toBe("load");
    expect(failureOwner("page", "the page's main thread could not be held for the capture within 10 s")).toBe("load");
    expect(failureOwner("asset", "the page is missing 1 asset(s) — it would be captured with a fallback or a hole:\n  request failed (net::ERR_CONNECTION_RESET) http://127.0.0.1:5173/a.js")).toBe("load");
    // Not one page's at all: the run writes nothing.
    for (const kind of ["theme", "stylesheets", "version", "build", "usage"]) expect(failureOwner(kind, "x"), kind).toBe("run");
  });

  it("a malformed left-out.json is refused, not read as an empty list", () => {
    writeReferenceSet(cfg, [ok("A.One")], true);
    writeFileSync(leftOutPath(cfg), JSON.stringify({ schema: 1, pages: [{ page: "A.Two" }] }));
    expect(() => readLeftOut(cfg)).toThrow(/not a left-out list/);
  });
});

describe("P0 — diff's reference flags", () => {
  const io = () => {
    const out: string[] = [];
    return { out, io: { log: (l: string) => out.push(l), error: (l: string) => out.push(l) } };
  };

  it("--reference with --update-reference, --no-shoot or --update-baseline is a usage error (exit 2)", async () => {
    for (const argv of [["--reference", "--update-reference"], ["--reference", "--no-shoot"], ["--update-reference", "--update-baseline"]]) {
      const { out, io: sink } = io();
      expect(await runDiff(argv, sink), argv.join(" ")).toBe(2);
      expect(out.join("\n")).toMatch(/usage: diff/);
    }
  });

  it("a page with no reference is exit 2, before anything is shot", async (ctx) => {
    if (MIRRORED_PAGES.length === 0) return notHere(ctx, "the app mirrors no page yet: `diff <page>` takes a mirrored page");
    const page = MIRRORED_PAGES[0]!.name;
    const tmp = mkdtempSync(join(tmpdir(), "mirror-p0-ref-none-"));
    const before = process.env[REFERENCE_DIR_ENV];
    process.env[REFERENCE_DIR_ENV] = tmp;
    try {
      const { out, io: sink } = io();
      expect(await runDiff([page, "--reference"], sink)).toBe(2);
      expect(out.join("\n")).toContain(`${page} has no reference`);
      expect(out.join("\n")).toMatch(/has no reference .* run: diff --update-reference/);
    } finally {
      if (before === undefined) delete process.env[REFERENCE_DIR_ENV];
      else process.env[REFERENCE_DIR_ENV] = before;
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("a page the set leaves out is skipped and counted, not 'no reference' (SPB-165) — before anything is shot", async (ctx) => {
    if (MIRRORED_PAGES.length === 0) return notHere(ctx, "the app mirrors no page yet: `diff <page>` takes a mirrored page");
    const page = MIRRORED_PAGES[0]!.name;
    const tmp = mkdtempSync(join(tmpdir(), "mirror-p0-ref-left-"));
    const before = process.env[REFERENCE_DIR_ENV];
    process.env[REFERENCE_DIR_ENV] = tmp;
    try {
      writeFileSync(join(tmp, LEFT_OUT_FILE), JSON.stringify({ schema: 1, css: null, pages: [{ page, kind: "unresolved", reason: "2 unresolved marker(s)" }] }));
      const { out, io: sink } = io();
      // Exit 3, never 0: 0 means every selected page was compared.
      expect(await runDiff([page, "--reference"], sink)).toBe(3);
      const text = out.join("\n");
      expect(text).toContain(`diff --reference: LEFT OUT ${page}`);
      expect(text).not.toContain("has no reference");
      // The machine lines, in order, VERDICT last: a partial run never reads as a whole one.
      expect(out.slice(-3)).toEqual(["diff --reference: VERDICT-LEFT-OUT pages=1", "diff --reference: VERDICT-THEME moved=0 pixels=0", "diff --reference: VERDICT same=0 differs=0 theme-changed=0"]);
    } finally {
      if (before === undefined) delete process.env[REFERENCE_DIR_ENV];
      else process.env[REFERENCE_DIR_ENV] = before;
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});


// ------------------------------------------------------- --reached-by (blast picks the pages)

/** A blast file-mode report with only the fields `pagesReachedBy` reads. */
function blastReport(over: Partial<BlastReport>): BlastReport {
  return {
    mode: "file",
    target: "theme/web/main.scss",
    checkout: cfg.checkout,
    baseline: { source: "HEAD:theme/web/main.scss" },
    compile: { currentMs: 0, sass: "dart.exe" },
    changed: [],
    matched: [],
    tokens: [],
    followed: { tokens: 0, rules: 0, changedTokens: 0, changedRules: 0 },
    reach: [],
    unattributable: [],
    pages: [],
    searched: { pages: 0, layouts: 0 },
    ...over,
  };
}

describe("P0 — --reached-by turns blast's reach into the pages to shoot", () => {
  // A is the registry's first page; B is a page name the registry does not hold (a compiled page the mirror does not
  // carry): it is reported, not shot. With a second mirrored page, C, the same selection shoots both.
  const A = MIRRORED_PAGES[0]?.name ?? "";
  const B = "Sample.NotMirrored_Page";
  const C = MIRRORED_PAGES[1]?.name ?? "";
  const NO_PAGE = "the app mirrors no page yet: the selection keeps mirrored pages only";

  it("selects the pages a changed rule or a token whose VALUE changed reaches — never 'token' alone", (ctx) => {
    if (!A) return notHere(ctx, NO_PAGE);
    expect(MIRRORED_PAGES.some((p) => p.name === B), `${B} must not be a mirrored page`).toBe(false);
    const sel = pagesReachedBy(
      blastReport({
        reach: [
          { part: ".a", via: "rule", classes: ["a"], runtime: [], pages: [A] },
          { part: ".b", via: "token-changed", classes: ["b"], runtime: [], pages: [B] },
          { part: ".c", via: "token", classes: ["c"], runtime: [], pages: [A, B, "Sample.NotMirroredAtAll"] },
        ],
        pages: [
          { page: A, classes: ["a"], via: ["rule", "token"] },
          { page: B, classes: ["b"], via: ["token-changed"] },
          { page: "Sample.OnlyTokenPage", classes: ["c"], via: ["token"] },
        ],
      }),
    );
    expect(sel.pages?.map((p) => p.name)).toEqual([A]);
    expect(sel.reaching).toBe(2);
    // B is reached by a token whose value changed, so it counts — and it is not mirrored, so it is reported.
    // "Sample.OnlyTokenPage" is reached by an unchanged token alone: that can move no pixel, so it is not even named.
    expect(sel.notMirrored).toEqual([B]);
  });

  it("two mirrored pages reached the same ways are both shot, and nothing is reported as not mirrored", (ctx) => {
    if (!C) return notHere(ctx, "the app mirrors fewer than two pages");
    const sel = pagesReachedBy(
      blastReport({
        reach: [
          { part: ".a", via: "rule", classes: ["a"], runtime: [], pages: [A] },
          { part: ".b", via: "token-changed", classes: ["b"], runtime: [], pages: [C] },
          { part: ".c", via: "token", classes: ["c"], runtime: [], pages: [A, C, "Sample.NotMirroredAtAll"] },
        ],
        pages: [
          { page: A, classes: ["a"], via: ["rule", "token"] },
          { page: C, classes: ["b"], via: ["token-changed"] },
          { page: "Sample.OnlyTokenPage", classes: ["c"], via: ["token"] },
        ],
      }),
    );
    expect(sel.pages?.map((p) => p.name)).toEqual([A, C]);
    expect(sel.reaching).toBe(2);
    expect(sel.notMirrored).toEqual([]);
  });

  it("a page blast reaches that the mirror does not carry is reported, not shot (it has no reference)", (ctx) => {
    if (!A) return notHere(ctx, NO_PAGE);
    const sel = pagesReachedBy(
      blastReport({
        reach: [{ part: ".a", via: "rule", classes: ["a"], runtime: [], pages: [A, "Sample.Account_Overview"] }],
        pages: [
          { page: A, classes: ["a"], via: ["rule"] },
          { page: "Sample.Account_Overview", classes: ["a"], via: ["rule"] },
        ],
      }),
    );
    expect(sel.pages?.map((p) => p.name)).toEqual([A]);
    expect(sel.notMirrored).toEqual(["Sample.Account_Overview"]);
  });

  it("a changed selector blast cannot attribute means EVERY page — a narrowed run would be a false green", (ctx) => {
    if (!A) return notHere(ctx, NO_PAGE);
    const lost = pagesReachedBy(
      blastReport({
        reach: [{ part: ".a", via: "rule", classes: ["a"], runtime: [], pages: [A] }],
        unattributable: [{ part: "body > div", via: "rule" }],
        pages: [{ page: A, classes: ["a"], via: ["rule"] }],
      }),
    );
    expect(lost.pages).toBeNull();
    expect(lost.unattributable).toEqual(["body > div"]);
    // …but an unattributable rule that only USES an unchanged token cannot move a pixel.
    const fine = pagesReachedBy(
      blastReport({
        reach: [{ part: ".a", via: "rule", classes: ["a"], runtime: [], pages: [A] }],
        unattributable: [{ part: "body > div", via: "token" }],
        pages: [{ page: A, classes: ["a"], via: ["rule"] }],
      }),
    );
    expect(fine.pages?.map((p) => p.name)).toEqual([A]);
  });

  it("no reach at all selects nothing (and the caller must not read that as 'every page is SAME')", () => {
    expect(pagesReachedBy(blastReport({})).pages).toEqual([]);
  });
});

describe("P0 — --reached-by on the command line", () => {
  const io = () => {
    const out: string[] = [];
    return { out, io: { log: (l: string) => out.push(l), error: (l: string) => out.push(l) } };
  };

  it("is a usage error with pages of your own, with --update-reference, and without --reference (exit 2)", async () => {
    const scss = "theme/web/main.scss";
    const cases: Array<[string[], RegExp]> = [
      [["--reference", "--reached-by", scss, "Sample.Any_Page"], /asks for two different page lists/],
      [["--update-reference", "--reached-by", scss], /--update-reference always shoots every page/],
      [["--reached-by", scss], /--reached-by is for --reference/],
    ];
    for (const [argv, why] of cases) {
      const { out, io: sink } = io();
      expect(await runDiff(argv, sink), argv.join(" ")).toBe(2);
      expect(out.join("\n"), argv.join(" ")).toMatch(why);
      expect(out.join("\n")).toMatch(/usage: diff/);
    }
  });

  it("a file that is not one of the theme's SCSS sources is exit 2, before anything is shot", async (ctx) => {
    // A file every checkout has that is not SCSS: the app's .mpr.
    const mpr = readdirSync(cfg.checkout).find((n) => n.toLowerCase().endsWith(".mpr"));
    if (!mpr) return notHere(ctx, `the checkout ${cfg.checkout} has no .mpr file to offer as a non-SCSS file`);
    const { out, io: sink } = io();
    expect(await runDiff(["--reference", "--reached-by", mpr], sink)).toBe(2);
    expect(out.join("\n")).toMatch(/not one of the theme's SCSS sources/);
    expect(out.join("\n")).not.toMatch(/dev server/);
  });

  it("blast naming zero pages exits 0 and shoots nothing — it never falls back to every page", async (ctx) => {
    // An unedited file: blast finds no changed rule, so no page can move. The run must stop here,
    // and must not be reported as "every page SAME" — nothing was compared.
    if (!existsSync(cfg.deploymentWeb)) return notHere(ctx, "the checkout has never been built by Studio Pro (no deployment/web/ folder): run the app once (F5); blast reads the compiled pages");
    const scss = uneditedThemeScss();
    if (typeof scss !== "string") return notHere(ctx, scss.why);
    const { out, io: sink } = io();
    expect(await runDiff(["--reference", "--reached-by", scss], sink)).toBe(0);
    const text = out.join("\n");
    expect(text).toMatch(/--reached-by selected 0 of \d+ mirrored page\(s\)/);
    expect(text).toMatch(/nothing to shoot/);
    expect(text).not.toMatch(/dev server/);
    // no per-page verdict line at all — not one page was compared
    expect(out.filter((l) => /^diff --reference: \S+ +(SAME|DIFFERS|THEME CHANGED)/.test(l))).toEqual([]);
  }, 120_000);
});

/**
 * A theme SCSS source of the checkout that is byte-identical to its HEAD version (blast's own baseline), so blast
 * finds no changed rule in it. The app-level theme folder (theme/web/) first, then the rest, in path order.
 */
function uneditedThemeScss(): string | { why: string } {
  const repo = isGitTopLevel(cfg.checkout) ? cfg.checkout : cfg.checkoutOverridden && isGitTopLevel(cfg.realCheckout) ? cfg.realCheckout : undefined;
  if (!repo) return { why: `the checkout ${cfg.checkout} is not a git work tree, so blast has no baseline to compare a file against` };
  const files = listThemeScss(cfg.checkout).sort((a, b) => Number(!a.rel.startsWith("theme/web/")) - Number(!b.rel.startsWith("theme/web/")) || a.rel.localeCompare(b.rel));
  if (files.length === 0) return { why: "the checkout has no theme SCSS source" };
  const clean = files.find((f) => readAtHead(repo, f.rel) === readFileSync(f.abs, "utf8"));
  return clean?.rel ?? { why: `every one of the checkout's ${files.length} theme SCSS source(s) differs from HEAD` };
}
