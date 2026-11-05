// @vitest-environment node
/**
 * S7 acceptance 3 — `lint` rejects a page with a raw <div>, a computed prop, and a non-library
 * import. Each is a fixture under ./lint/ (`.page.txt`, so neither tsc nor the default lint run reads
 * it), linted with the REAL config (eslint.config.js) as if it were a file in src/pages/ — which is
 * where the page rules apply. A control (clean.page.txt, the same page without the violation) must
 * pass, so each failure is its one violation and nothing else.
 *
 * The real pages: this app's page files in src/pages/ (what `materialize` wrote), and the TSX
 * `materialize` would write for every other page — the seed of every corpus page and of the pages the
 * suite ships — linted as if it sat in src/pages/.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { corpusPageName, readCorpus } from "../../../translator/corpus.ts";
import { loadDesignDefinitions } from "../../../translator/design-defs.ts";
import { seed } from "../../../translator/index.ts";
import { readPageTsxIndex } from "../../../translator/patch/pages.ts";
import { SHIPPED } from "../S6/shipped.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();
const corpus = readCorpus(cfg.uiRoot, cfg.corpusFolders);
const defs = loadDesignDefinitions(cfg.checkout);
const eslint = new ESLint({ cwd: cfg.uiRoot, overrideConfigFile: resolve(cfg.uiRoot, "eslint.config.js") });
/**
 * The first test pays ESLint's cold start (loading the config and typescript-eslint's parser):
 * 1.1 s alone, over Vitest's 5 s default in the full parallel suite (2026-09-12), and over 30 s with
 * four mirrors' suites running at once (2026-11-05). Bounded work, sized, not retried. Linting every
 * seeded page of a large app takes longer still.
 */
const COLD_ESLINT_TIMEOUT = 90_000;
const ALL_PAGES_TIMEOUT = 180_000;
/** Where the fixtures pretend to live: inside the page rules' glob. */
const AS_PAGE = resolve(cfg.uiRoot, "src", "pages", "LintFixture.tsx");
const LINT_DIR = resolve(cfg.uiRoot, "test", "suite", "S7", "lint");

async function lintFixture(name: string): Promise<Array<{ ruleId: string | null; message: string; line: number }>> {
  const code = readFileSync(resolve(LINT_DIR, name), "utf8");
  const [result] = await eslint.lintText(code, { filePath: AS_PAGE });
  return result!.messages.map((m) => ({ ruleId: m.ruleId, message: m.message, line: m.line }));
}

describe("the page rules (src/pages/**/*.tsx)", () => {
  it("apply to a page file", async () => {
    const config = (await eslint.calculateConfigForFile(resolve(cfg.uiRoot, "src/pages/AnyPage.tsx"))) as { rules: Record<string, unknown> };
    for (const r of ["mirror/page-imports", "mirror/library-components", "mirror/no-raw-html", "mirror/literal-props"]) expect(config.rules[r], r).toBeDefined();
  }, COLD_ESLINT_TIMEOUT);

  it("this app's page files in src/pages/ pass them", async (ctx) => {
    const files = [...readPageTsxIndex(cfg.uiRoot).files.values()];
    if (files.length === 0) return notHere(ctx, "the app has no page file in src/pages/ (every mirrored page is interpreted)");
    const results = await eslint.lintFiles(files);
    expect(results.flatMap((r) => r.messages.map((m) => `${r.filePath}:${m.line} ${m.ruleId}: ${m.message}`))).toEqual([]);
  }, ALL_PAGES_TIMEOUT);

  it("the TSX materialize would write passes them: every shipped page and every page of this app's corpus, seeded", async () => {
    const pages = [...SHIPPED.map((p) => ({ path: p.fixture, page: p.page, json: JSON.parse(readFileSync(resolve(cfg.uiRoot, p.fixture), "utf8")) as unknown })), ...corpus.files.filter((x) => x.kind === "page").map((f) => ({ path: f.path, page: corpusPageName(f), json: f.json }))];
    const messages: string[] = [];
    for (const f of pages) {
      const s = seed(f.json, { page: f.page, importBase: "..", designDefinitions: defs });
      const [result] = await eslint.lintText(s.tsx, { filePath: resolve(cfg.uiRoot, "src", "pages", "Seeded.tsx") });
      messages.push(...result!.messages.map((m) => `${f.path}:${m.line} ${m.ruleId}: ${m.message}`));
    }
    expect(messages).toEqual([]);
  }, ALL_PAGES_TIMEOUT);

  it("do not apply outside src/pages (registry.ts is plain data; the chrome is code)", async () => {
    for (const f of ["src/pages/registry.ts", "src/app/Chrome.tsx"]) {
      const config = (await eslint.calculateConfigForFile(resolve(cfg.uiRoot, f))) as { rules: Record<string, unknown> };
      expect(config.rules["mirror/no-raw-html"], f).toBeUndefined();
    }
  });

  it("CONTROL: clean.page.txt passes", async () => {
    expect(await lintFixture("clean.page.txt")).toEqual([]);
  });

  it("rejects a raw <div>", async () => {
    const m = await lintFixture("raw-div.page.txt");
    expect(m.map((x) => x.ruleId)).toEqual(["mirror/no-raw-html"]);
    expect(m[0]!.message).toContain("raw HTML element <div>");
  });

  it("rejects a computed prop", async () => {
    const m = await lintFixture("computed-prop.page.txt");
    expect(m.map((x) => x.ruleId)).toEqual(["mirror/literal-props"]);
    expect(m[0]!.message).toMatch(/prop "class" is computed \(a CallExpression\)/);
  });

  it("rejects a non-library import (and the element it provides)", async () => {
    const m = await lintFixture("non-library-import.page.txt");
    expect(m.map((x) => x.ruleId).sort()).toEqual(["mirror/library-components", "mirror/page-imports"]);
    expect(m.find((x) => x.ruleId === "mirror/page-imports")!.message).toContain('"../app/Chrome.tsx" is not a library module');
  });

  it("the other literal-prop and import shapes fail too (spread, variable, template substitution, value import from react, a non-MirrorRuntime src/data import)", async () => {
    const clean = readFileSync(resolve(LINT_DIR, "clean.page.txt"), "utf8");
    const cases: Array<[string, string, string]> = [
      ["spread props", clean.replace('<Container name="cntPage"', '<Container {...{ name: "cntPage" }}'), "mirror/literal-props"],
      ["a variable", clean.replace("tabIndex={0}", "tabIndex={LINT_FIXTURE.length}"), "mirror/literal-props"],
      ["a template substitution", clean.replace('class="card"', "class={`t-${LINT_FIXTURE}`}"), "mirror/literal-props"],
      ["a value import from react", clean.replace('import type { ReactNode } from "react";', 'import { type ReactNode, useState } from "react";\nvoid useState;'), "mirror/page-imports"],
      ["another src/data export", clean.replace('import { MirrorRuntime } from "../data/index.ts";', 'import { MirrorRuntime, storeFor } from "../data/index.ts";'), "mirror/page-imports"],
    ];
    for (const [what, code, rule] of cases) {
      expect(code, what).not.toBe(clean);
      const [r] = await eslint.lintText(code, { filePath: AS_PAGE });
      expect(r!.messages.map((x) => x.ruleId), what).toContain(rule);
    }
  });

  it("object / array literals and a top-level literal const are allowed (raw={…}, designProperties={…}, page={CONST})", async () => {
    const clean = readFileSync(resolve(LINT_DIR, "clean.page.txt"), "utf8");
    expect(clean).toContain("raw={{ tabIndex: 0");
    expect(clean).toContain("designProperties={{");
    expect(clean).toContain("page={LINT_FIXTURE}");
    const [r] = await eslint.lintText(clean.replace("tabIndex={0}", "tabIndex={-1}"), { filePath: AS_PAGE });
    expect(r!.messages).toEqual([]);
  });
});
