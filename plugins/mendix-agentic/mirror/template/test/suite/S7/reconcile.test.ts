// @vitest-environment node
/**
 * S7 acceptance 2 — `reconcile`: fresh model JSON vs the TSX, the fixture as the common ancestor.
 *
 *   the committed tree              → no page stale or unexplained (no --fresh: the fixture is the fresh
 *                                     model), and the exit code is the verdict's;
 *   a mutated fixture copy (--fresh) in which one widget's class differs → exactly ONE stale;
 *   a TSX edit the model lacks      → exactly ONE ahead (exit 1; exit 0 with --allow-ahead);
 *   both changed, differently       → exactly ONE unexplained;
 *   plus the structural cases (a widget gone from the model / from the TSX) and --fresh <dir>.
 * Every case runs the real CLI (runReconcile) on files in a temp folder; nothing in the mirror is edited.
 *
 * THE PAGE is one of this app's mirrored pages, picked by what it holds: the first (in registry order)
 * that reconciles in sync on its own and has two texts that are leaves in a list with a sibling — one
 * with no class (the class edits go on it), one with a literal caption (the caption edit). Its TSX is
 * what reconcile reads (its src/pages file, or the seed of its fixture when it is interpreted).
 * Whether every page of the app is in sync, and which are pending, is this app's fact: its own tests.
 */
import { copyFileSync, existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { clone, type JsonValue } from "../../../translator/ir.ts";
import { runReconcile } from "../../../translator/patch/cli.ts";
import { pageTsxSource, readPageTsxIndex } from "../../../translator/patch/pages.ts";
import { reconcilePage, reconcileVerdict, type PageReconcile } from "../../../translator/patch/reconcile.ts";
import { getAt, indexWidgets, type WidgetInfo } from "../../../translator/patch/tree.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { notHere } from "../support/not-here.ts";
import { cfg, defs, json, leafBlock, mirroredWithFixture, NO_MIRRORED_PAGE, tempDir } from "./helpers.ts";

interface Pick {
  page: string;
  fixture: JsonValue;
  tsx: string;
  /** A text with no class: the class edits go on it. */
  widget: string;
  /** Another text with a literal caption: the remove and caption cases. */
  text: string;
}

const count = (s: string, sub: string) => s.split(sub).length - 1;
const CAPTION = />\s*([^<>{}]+?)\s*<\/Text>$/;

function pickPage(): Pick | undefined {
  const index = readPageTsxIndex(cfg.uiRoot);
  for (const page of mirroredWithFixture()) {
    const fixture = json(`fixtures/model/${page}.json`);
    let tsx: string;
    try {
      tsx = pageTsxSource(cfg.uiRoot, page, { index, designDefinitions: defs }).text;
    } catch {
      continue;
    }
    const widgets = indexWidgets(fixture);
    const leafText = (w: WidgetInfo) => {
      if (w.$Type !== "Pages$DynamicText" || w.customSlot || count(tsx, `name="${w.name}"`) !== 1) return false;
      if (((getAt(fixture, w.arrayPointer) as JsonValue[] | undefined)?.length ?? 0) < 2) return false;
      try {
        return /^<Text\b/.test(leafBlock(tsx, w.name));
      } catch {
        return false;
      }
    };
    const texts = [...widgets.values()].filter(leafText);
    const widget = texts.find((w) => (w.json.appearance as { class?: unknown } | undefined)?.class === "" && !/\sclass=/.test(leafBlock(tsx, w.name)));
    const text = texts.find((w) => w !== widget && CAPTION.test(leafBlock(tsx, w.name)));
    if (!widget || !text) continue;
    const r = reconcilePage({ page, ancestor: fixture, fresh: fixture, tsx, tsxFile: `${page}.tsx`, designDefinitions: defs });
    if (r.status !== "in-sync") continue;
    return { page, fixture, tsx, widget: widget.name, text: text.name };
  }
  return undefined;
}

const picked = pickPage();
const NO_PAGE = picked === undefined && mirroredWithFixture().length > 0 ? "no mirrored page reconciles in sync and has two leaf texts with a sibling (one without a class, one with a literal caption)" : NO_MIRRORED_PAGE;

/** A copy of the fixture with the widget's class set to `cls`. */
function freshWithClass(p: Pick, cls: string): JsonValue {
  const f = clone(p.fixture);
  const w = getAt(f, indexWidgets(f).get(p.widget)!.pointer) as { appearance: { class: string } };
  w.appearance.class = cls;
  return f;
}

const tsxWithClass = (p: Pick, cls: string) => p.tsx.replace(`name="${p.widget}"`, `name="${p.widget}" class="${cls}"`);

async function reconcile(args: string[]): Promise<{ code: number; results: PageReconcile[] }> {
  const out: string[] = [];
  const code = await runReconcile([...args, "--json"], (s) => out.push(s));
  const parsed = JSON.parse(out.join("\n")) as { exitCode: number; results: PageReconcile[] };
  expect(parsed.exitCode).toBe(code);
  return { code, results: parsed.results };
}

function files(p: Pick, label: string, fresh?: JsonValue, tsx?: string): string[] {
  const dir = tempDir(label);
  const args: string[] = [p.page];
  if (fresh !== undefined) {
    writeFileSync(resolve(dir, "fresh.json"), JSON.stringify(fresh, null, 2));
    args.push("--fresh", resolve(dir, "fresh.json"));
  }
  if (tsx !== undefined) {
    writeFileSync(resolve(dir, "Page.tsx"), tsx);
    args.push("--tsx", resolve(dir, "Page.tsx"));
  }
  return args;
}

describe("reconcile", () => {
  it("the committed tree: no page stale or unexplained, and the exit code is the verdict's (the verify step)", async (ctx) => {
    if (MIRRORED_PAGES.length === 0) return notHere(ctx, NO_MIRRORED_PAGE);
    const { code, results } = await reconcile([]);
    expect(results.map((r) => r.page)).toEqual(MIRRORED_PAGES.map((p) => p.name));
    // With no --fresh the fixture IS the fresh model: the model cannot have moved, so nothing can be stale or unexplained.
    expect(results.flatMap((r) => r.differences.filter((d) => d.class !== "ahead").map((d) => [r.page, d.class, d.widget]))).toEqual([]);
    expect(code).toBe(reconcileVerdict(results, false).code);
    // --allow-ahead forgives exactly the ahead pages and the stub-shape pages, nothing else
    const forgiven = results.every((r) => r.status === "in-sync" || r.status === "ahead" || (r.status === "error" && r.errorKind === "stub-shape"));
    expect(reconcileVerdict(results, true).code).toBe(forgiven ? 0 : 2);
    if (results.every((r) => r.status === "in-sync")) expect([code, reconcileVerdict(results, true).verdict]).toEqual([0, "PASS"]);
  }, 120_000);

  it("STALE: a fresh model in which one widget's class differs → exactly one stale difference", async (ctx) => {
    const p = picked;
    if (!p) return notHere(ctx, NO_PAGE);
    const { code, results } = await reconcile(files(p, "stale", freshWithClass(p, "btn-extra")));
    expect(code).toBe(1);
    expect(results[0]!.status).toBe("stale");
    expect(results[0]!.differences).toHaveLength(1);
    expect(results[0]!.differences[0]).toMatchObject({ class: "stale", widget: p.widget, path: "/appearance/class", ancestor: "", tsx: "", model: "btn-extra" });
    // stale is never forgiven by --allow-ahead
    expect((await reconcile([...files(p, "stale2", freshWithClass(p, "btn-extra")), "--allow-ahead"])).code).toBe(1);
  });

  it("AHEAD: a TSX edit the model does not have → exactly one ahead; --allow-ahead passes it", async (ctx) => {
    const p = picked;
    if (!p) return notHere(ctx, NO_PAGE);
    const { code, results } = await reconcile(files(p, "ahead", undefined, tsxWithClass(p, "btn-extra")));
    expect(code).toBe(1);
    expect(results[0]!.differences).toEqual([expect.objectContaining({ class: "ahead", widget: p.widget, path: "/appearance/class", ancestor: "", tsx: "btn-extra", model: "" })]);
    expect((await reconcile([...files(p, "ahead2", undefined, tsxWithClass(p, "btn-extra")), "--allow-ahead"])).code).toBe(0);
  });

  it("UNEXPLAINED: the model and the TSX changed the same class differently → exactly one unexplained", async (ctx) => {
    const p = picked;
    if (!p) return notHere(ctx, NO_PAGE);
    const { code, results } = await reconcile(files(p, "unexplained", freshWithClass(p, "btn-extra"), tsxWithClass(p, "btn-other")));
    expect(code).toBe(1);
    expect(results[0]!.status).toBe("unexplained");
    expect(results[0]!.differences).toEqual([expect.objectContaining({ class: "unexplained", widget: p.widget, ancestor: "", tsx: "btn-other", model: "btn-extra" })]);
  });

  it("both sides making the SAME change is no difference (a landed patch whose fixture was not re-pulled)", async (ctx) => {
    const p = picked;
    if (!p) return notHere(ctx, NO_PAGE);
    const { code, results } = await reconcile(files(p, "same", freshWithClass(p, "btn-extra"), tsxWithClass(p, "btn-extra")));
    expect([code, results[0]!.status]).toEqual([0, "in-sync"]);
  });

  it("widgets: gone from the fresh model → stale; gone from the TSX → ahead", async (ctx) => {
    const p = picked;
    if (!p) return notHere(ctx, NO_PAGE);
    const f = clone(p.fixture);
    const w = indexWidgets(f).get(p.text)!;
    (getAt(f, w.arrayPointer) as JsonValue[]).splice(w.index, 1);
    const stale = await reconcile(files(p, "w-stale", f));
    expect(stale.results[0]!.differences.map((d) => [d.class, d.widget])).toEqual([["stale", p.text]]);
    const ahead = await reconcile(files(p, "w-ahead", undefined, p.tsx.replace(leafBlock(p.tsx, p.text), "")));
    expect(ahead.results[0]!.differences.map((d) => [d.class, d.widget])).toEqual([["ahead", p.text]]);
  });

  it("Gate 3 finding 3 — K1: the model CHANGED a widget the TSX REMOVED → unexplained (was: ahead)", async (ctx) => {
    const p = picked;
    if (!p) return notHere(ctx, NO_PAGE);
    const f = freshWithClass(p, "btn-extra");
    const tsx = p.tsx.replace(leafBlock(p.tsx, p.widget), "");
    expect(tsx).not.toContain(`name="${p.widget}"`);
    const { code, results } = await reconcile([...files(p, "k1", f, tsx), "--allow-ahead"]);
    expect(code).toBe(1); // never forgiven by --allow-ahead
    expect(results[0]!.status).toBe("unexplained");
    expect(results[0]!.differences.map((d) => [d.class, d.widget])).toEqual([["unexplained", p.widget]]);
    expect(results[0]!.differences[0]!.what).toMatch(/removed in the TSX, but the model changed it since the fixture \(.*appearance\.class/);
  });

  it("Gate 3 finding 3 — K2: the model REMOVED a widget the TSX EDITED → unexplained (was: stale)", async (ctx) => {
    const p = picked;
    if (!p) return notHere(ctx, NO_PAGE);
    const f = clone(p.fixture);
    const w = indexWidgets(f).get(p.text)!;
    (getAt(f, w.arrayPointer) as JsonValue[]).splice(w.index, 1);
    const block = leafBlock(p.tsx, p.text);
    const edited = block.replace(CAPTION, (_s, t: string) => `>\n${t} (edited)\n</Text>`);
    expect(edited).not.toBe(block);
    const tsx = p.tsx.replace(block, edited);
    const { results } = await reconcile(files(p, "k2", f, tsx));
    expect(results[0]!.differences.map((d) => [d.class, d.widget])).toEqual([["unexplained", p.text]]);
    expect(results[0]!.differences[0]!.what).toMatch(/removed from the model since the fixture, but the TSX changed it/);
  });

  it("--fresh <dir>: one pull per page, by file name", async (ctx) => {
    const p = picked;
    if (!p) return notHere(ctx, NO_PAGE);
    const dir = tempDir("fresh-dir");
    // One fresh pull per mirrored page (each its current fixture), the picked page's with one class changed.
    for (const m of MIRRORED_PAGES) {
      const src = resolve(cfg.uiRoot, "fixtures", "model", `${m.name}.json`);
      if (existsSync(src)) copyFileSync(src, resolve(dir, `${m.name}.json`));
    }
    writeFileSync(resolve(dir, `${p.page}.json`), JSON.stringify(freshWithClass(p, "btn-extra")));
    const { code, results } = await reconcile(["--fresh", dir]);
    // 2 when some page cannot be reconciled (an error outranks a difference in the exit code), else 1
    expect(code).toBe(results.some((r) => r.status === "error") ? 2 : 1);
    expect(results.map((r) => r.page)).toEqual(MIRRORED_PAGES.map((m) => m.name));
    const one = results.find((r) => r.page === p.page)!;
    expect([one.status, one.counts]).toEqual(["stale", { stale: 1, ahead: 0, unexplained: 0 }]);
    // every other page's fresh pull IS its fixture: nothing there can be stale or unexplained
    expect(results.filter((r) => r.page !== p.page && (r.counts.stale > 0 || r.counts.unexplained > 0)).map((r) => [r.page, r.status, r.counts])).toEqual([]);
  }, 120_000);

  it("cannot reconcile → exit 2 (a missing fresh file; usage)", async () => {
    const log: string[] = [];
    expect(await runReconcile(["--fresh", resolve(tempDir("missing"), "nope.json")], (s) => log.push(s))).toBe(2);
    expect(await runReconcile(["NotAPage"], (s) => log.push(s))).toBe(2);
  });
});
