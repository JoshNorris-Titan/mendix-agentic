// @vitest-environment node
/**
 * P2 step 5's git path — finding a page's `.mxunit` in the checkout so the exact revert can be
 * printed. Read-only, against the configured checkout. Nothing here runs git.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { describe, expect, it } from "vitest";
import { listPages, readPage } from "../../../src/model/read.ts";
import type { JsonValue } from "../../../translator/index.ts";
import { findPageUnit, GUID, mxunitGitPath, mxunitPath, readMxunitHeader, readPageDocuments, widgetNamesOf } from "../../../translator/port/mxunit.ts";
import { notHere } from "../support/not-here.ts";
import { cfg, fixture, PAGES } from "./helpers.ts";

const NO_PAGES = "this app has no mirrored page with a fixture in fixtures/model/";
const shortName = (q: string) => q.split(".").slice(1).join(".");

/** Page names two modules share, with the qualified names that share them (from the .mpr's index). */
function sharedNames(): Map<string, string[]> {
  const byName = new Map<string, string[]>();
  for (const q of listPages(cfg.checkout)) byName.set(shortName(q), [...(byName.get(shortName(q)) ?? []), q]);
  return new Map([...byName].filter(([, qs]) => qs.length > 1));
}

describe("the .mxunit locator", () => {
  it("reads every Forms$Page document in the checkout", () => {
    const pages = readPageDocuments(cfg.checkout);
    // This must not silently read nothing: every page the .mpr's index lists has a document.
    const indexed = listPages(cfg.checkout);
    expect(indexed.length).toBeGreaterThan(0);
    expect(pages.length).toBeGreaterThanOrEqual(indexed.length);
    const names = new Set(pages.map((p) => p.name));
    expect(indexed.map(shortName).filter((n) => !names.has(n))).toEqual([]);
    expect(pages.every((p) => GUID.test(p.id))).toBe(true);
  });

  it("finds each mirrored page, and the file really is that page's document", (ctx) => {
    if (PAGES.length === 0) return notHere(ctx, NO_PAGES);
    for (const page of PAGES) {
      // The page as the checkout holds it NOW (the disk reader, as a fixture pull writes it): a committed
      // fixture can be a save behind, and a widget renamed since would make the cross-check below lie.
      const read = readPage(cfg.checkout, page) as unknown as JsonValue;
      const unit = findPageUnit(cfg.checkout, page, read);
      expect(unit.gitPath, page).toBe(mxunitGitPath(unit.id));
      expect(unit.file, page).toBe(mxunitPath(cfg.checkout, unit.id));
      expect(basename(unit.file), page).toBe(`${unit.id}.mxunit`);
      const header = readMxunitHeader(readFileSync(unit.file));
      expect([header.$Type, header.Name], page).toEqual(["Forms$Page", shortName(page)]);
      // …and it carries the page's own widgets, which is what makes the answer checkable.
      const bytes = readFileSync(unit.file).toString("latin1");
      for (const n of widgetNamesOf(read, 5)) expect(bytes.includes(n), `${page} / ${n}`).toBe(true);
    }
  });

  it("the git path is checkout-relative with forward slashes — what `git checkout --` takes", (ctx) => {
    const shared = sharedNames();
    const page = PAGES.find((p) => !shared.has(shortName(p)));
    if (!page) return notHere(ctx, "no mirrored page has a name no other module's page shares");
    const unit = findPageUnit(cfg.checkout, page, fixture(page));
    expect(unit.gitPath).toMatch(/^mprcontents\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f-]{36}\.mxunit$/);
    expect(unit.gitPath.startsWith(`mprcontents/${unit.id.slice(0, 2)}/${unit.id.slice(2, 4)}/`)).toBe(true);
    expect(unit.how).toBe("unique name");
  });

  it("same-named pages in two modules are told apart by the .mpr index, never guessed", (ctx) => {
    const [name, qs] = [...sharedNames()][0] ?? [];
    if (!name || !qs) return notHere(ctx, "no two modules of this app have a page with the same name");
    const names = readPageDocuments(cfg.checkout).map((p) => p.name);
    expect(names.filter((n) => n === name).length).toBeGreaterThanOrEqual(qs.length);
    const units = qs.map((q) => findPageUnit(cfg.checkout, q));
    expect(units.map((u) => u.how)).toEqual(qs.map(() => "name + .mpr index"));
    expect(new Set(units.map((u) => u.id)).size).toBe(qs.length);
  });

  it("throws rather than guess — an ambiguous answer must never reach git checkout", (ctx) => {
    const [name] = [...sharedNames()][0] ?? [];
    if (!name) return notHere(ctx, "no two modules of this app have a page with the same name");
    // A module that owns none of them: the index has no such page, and without a read there is
    // nothing else to tell the documents apart.
    expect(() => findPageUnit(cfg.checkout, `NoSuchModule.${name}`)).toThrow(/carries no module containment/);
  });

  it("throws on a page that is not in the checkout, and on a bad name", () => {
    expect(() => findPageUnit(cfg.checkout, "Sample.NoSuchPageAnywhere")).toThrow(/no Forms\$Page named/);
    expect(() => findPageUnit(cfg.checkout, "NotQualified")).toThrow(/not a qualified page name/);
    expect(() => mxunitGitPath("not-a-guid")).toThrow(/not a document id/);
  });

  it("widgetNamesOf takes distinct widget names from a read", (ctx) => {
    const page = PAGES.find((p) => widgetNamesOf(fixture(p), 100).length >= 4);
    if (!page) return notHere(ctx, "no mirrored page has four named widgets");
    const names = widgetNamesOf(fixture(page), 4);
    expect(names.length).toBe(4);
    expect(new Set(names).size).toBe(4);
    expect(names.every((n) => typeof n === "string" && n.length > 0)).toBe(true);
  });
});
