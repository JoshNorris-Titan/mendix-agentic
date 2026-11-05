// @vitest-environment node
/**
 * P0 — `diff --reference`'s re-shoot guard (`confirmDifferences`, src/app/cli.ts).
 *
 * Under `--jobs > 1` a page that comes back DIFFERS is shot again ALONE before it is believed,
 * because concurrent contexts occasionally settle differently and a false DIFFERS turns the gate
 * spuriously red. That guard shipped with NO test at all, and three of its paths turned a REAL
 * difference green instead:
 *
 *   2. the re-shoot returning `theme-changed` (an SCSS save landing mid-sweep, or an F5 rewriting
 *      deployment/web/dist/widgets.css) replaced the difference anyway, and printed "the parallel
 *      run's difference was not real" — which was false, because nothing was re-measured;
 *   3. a ShotFailure from the re-shoot (a transient asset 404, a font that did not load) escaped
 *      the whole run: exit 2 before any VERDICT line, and 61 clean comparisons thrown away;
 *   5. the result was written back at `findIndex(r => r.page === name)`, which is index 0 for BOTH
 *      iterations when a page is named twice — so one unverified parallel DIFFERS survived.
 *
 * The guard is driven here with a fake re-shoot: no dev server, no Chromium. The real thing is
 * verify's `diff:reference` step.
 */
import { describe, expect, it } from "vitest";
import { confirmDifferences } from "../../../src/app/cli.ts";
import type { ReferenceComparison, ReferenceStatus } from "../../../src/app/reference.ts";
import { ShotFailure } from "../../../src/app/shot-core.ts";

function cmp(page: string, status: ReferenceStatus, changed = 0, themeChanges: string[] = []): ReferenceComparison {
  return {
    page,
    status,
    themeChanges,
    pixels: { changed, total: 48, sizeChanged: false, before: [8, 6], after: [8, 6] },
    diffPng: null,
  };
}

function sink(): { io: { log: (l: string) => void; error: (l: string) => void }; out: string[] } {
  const out: string[] = [];
  return { out, io: { log: (l: string) => out.push(l), error: (l: string) => out.push(l) } };
}

const THEME_MOVED = ["/@mirror/theme.css aaaaaaaaaaaa → cccccccccccc"];

describe("P0 — the re-shoot guard believes only a re-measurement", () => {
  it("does nothing at all when no page differs", async () => {
    const results = [cmp("A", "same"), cmp("B", "theme-changed", 12, THEME_MOVED)];
    const { io, out } = sink();
    const calls: number[] = [];
    const unverified = await confirmDifferences({ results, jobs: 4, flag: "--reference", io, reshoot: async (i) => (calls.push(i), cmp("x", "same")) });
    expect(calls).toEqual([]);
    expect(unverified).toEqual([]);
    expect(results.map((r) => r.status)).toEqual(["same", "theme-changed"]);
    expect(out).toEqual([]);
  });

  it("a re-shoot that comes back SAME discards the parallel difference (the guard's whole point)", async () => {
    const results = [cmp("A", "same"), cmp("B", "differs", 1477)];
    const { io, out } = sink();
    const unverified = await confirmDifferences({ results, jobs: 4, flag: "--reference", io, reshoot: async () => cmp("B", "same") });
    expect(results.map((r) => r.status)).toEqual(["same", "same"]);
    expect(unverified).toEqual([]);
    expect(out.join("\n")).toMatch(/B is SAME when shot alone — the parallel run's difference was not real, and is discarded/);
  });

  it("a re-shoot that DIFFERS again keeps the difference, with the second measurement", async () => {
    const results = [cmp("B", "differs", 1477)];
    const { io } = sink();
    const unverified = await confirmDifferences({ results, jobs: 4, flag: "--reference", io, reshoot: async () => cmp("B", "differs", 9) });
    expect(results[0]!.status).toBe("differs");
    expect(results[0]!.pixels.changed).toBe(9);
    expect(unverified).toEqual([]);
  });

  // FIX 2. Before: `results[at] = again` ran unconditionally, so a theme-changed re-shoot REPLACED
  // the real DIFFERS, the verdict became differs=0, and verify.mjs read that as PENDING → exit 0.
  it("a re-shoot that comes back THEME CHANGED keeps the original DIFFERS and says it is unverified", async () => {
    const results = [cmp("A", "same"), cmp("B", "differs", 1477)];
    const { io, out } = sink();
    const unverified = await confirmDifferences({
      results,
      jobs: 4,
      flag: "--reference",
      io,
      reshoot: async () => cmp("B", "theme-changed", 3, THEME_MOVED),
    });
    expect(results.map((r) => r.status)).toEqual(["same", "differs"]);
    expect(results[1]!.pixels.changed).toBe(1477);
    expect(unverified).toEqual(["B"]);
    const text = out.join("\n");
    expect(text).toMatch(/B: the re-shoot is INCONCLUSIVE/);
    expect(text).toContain("/@mirror/theme.css aaaaaaaaaaaa → cccccccccccc");
    expect(text).toMatch(/1 page\(s\) DIFFER on the parallel pass and could not be confirmed alone — reported as DIFFERS \(UNVERIFIED\): B/);
    // the sentence that was FALSE must not be printed for this page
    expect(text).not.toMatch(/difference was not real/);
  });

  // FIX 3. Before: the re-shoot was an ordinary `shootAll` inside the run's own `try`, so this
  // rejection reached the catch — `return 2` with no VERDICT line, and every other page's clean
  // comparison thrown away. `confirmDifferences` RESOLVING here is what lets the run finish.
  it("a re-shoot that FAILS keeps the parallel DIFFERS, marks it unverified, and does not throw", async () => {
    const results = [cmp("A", "same"), cmp("B", "differs", 1477), cmp("C", "same")];
    const { io, out } = sink();
    const unverified = await confirmDifferences({
      results,
      jobs: 4,
      flag: "--reference",
      io,
      reshoot: async () => {
        throw new ShotFailure("asset", "B @1280 as SampleRole: a font did not load");
      },
    });
    expect(results.map((r) => r.status)).toEqual(["same", "differs", "same"]);
    expect(unverified).toEqual(["B"]);
    const text = out.join("\n");
    expect(text).toMatch(/B: the re-shoot FAILED \(asset: B @1280 as SampleRole: a font did not load\)/);
    expect(text).toMatch(/UNVERIFIED/);
  });

  it("one failing re-shoot does not stop the next page being re-shot", async () => {
    const results = [cmp("A", "differs", 5), cmp("B", "differs", 7)];
    const { io } = sink();
    const unverified = await confirmDifferences({
      results,
      jobs: 4,
      flag: "--reference",
      io,
      reshoot: async (i) => {
        if (i === 0) throw new ShotFailure("page", "A: the page never settled");
        return cmp("B", "same");
      },
    });
    expect(results.map((r) => r.status)).toEqual(["differs", "same"]);
    expect(unverified).toEqual(["A"]);
  });

  // FIX 5. `diff --reference Sample.Reports Sample.Reports` compares the page twice, so `results` holds
  // it twice. `findIndex(r => r.page === name)` answered 0 on BOTH iterations: index 1 kept the
  // unverified parallel DIFFERS and went into the verdict as a real one. Pre-fix this case leaves
  // ["same", "differs"]; the guard must re-shoot each POSITION.
  it("a page named twice is re-shot at each of its positions, not twice at the first", async () => {
    const results = [cmp("Sample.Reports", "differs", 11), cmp("Sample.Reports", "differs", 11)];
    const { io } = sink();
    const seen: number[] = [];
    await confirmDifferences({
      results,
      jobs: 4,
      flag: "--reference",
      io,
      reshoot: async (i) => (seen.push(i), cmp("Sample.Reports", "same")),
    });
    expect(seen).toEqual([0, 1]);
    expect(results.map((r) => r.status)).toEqual(["same", "same"]);
  });

  it("the index it re-shoots is the position in `results`, so a mixed list cannot cross-assign", async () => {
    const results = [cmp("A", "same"), cmp("B", "differs", 1), cmp("C", "same"), cmp("D", "differs", 2)];
    const { io } = sink();
    const seen: number[] = [];
    await confirmDifferences({ results, jobs: 4, flag: "--reference", io, reshoot: async (i) => (seen.push(i), cmp(results[i]!.page, "same")) });
    expect(seen).toEqual([1, 3]);
    expect(results.map((r) => `${r.page}:${r.status}`)).toEqual(["A:same", "B:same", "C:same", "D:same"]);
  });
});
