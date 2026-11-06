/**
 * S5 — library components only: for every page of the app's corpus (the page fixtures the translator
 * reads, translator/corpus.ts), the TSX `materialize` would write (translator → seed) uses only library
 * components — every JSX element is a capitalised name imported from the components, layouts or data
 * index, never raw HTML and never a local component.
 *
 * Suite test (SPB-172): split from WebCoQuote's test/S5/pages.test.tsx. Picks from the app: every page
 * of its corpus — NOT RUN when the corpus has none.
 */
import { parse } from "@babel/parser";
import { describe, expect, it } from "vitest";
import * as components from "../../../src/components/index.ts";
import { loadConfig } from "../../../src/config.ts";
import * as data from "../../../src/data/index.ts";
import * as layouts from "../../../src/layouts/index.ts";
import { corpusPageName, readCorpus } from "../../../translator/corpus.ts";
import { loadDesignDefinitions } from "../../../translator/design-defs.ts";
import { seed } from "../../../translator/index.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();

describe("S5 pages — library components only", () => {
  const exported = new Set([...Object.keys(components), ...Object.keys(layouts), ...Object.keys(data)]);
  const corpus = readCorpus(cfg.uiRoot, cfg.corpusFolders);
  const pages = corpus.files.filter((x) => x.kind === "page");
  if (pages.length === 0) it("the TSX of every corpus page", (ctx) => notHere(ctx, "the app's corpus has no page (translator/corpus.ts)"));
  const defs = loadDesignDefinitions(cfg.checkout);
  for (const f of pages) {
    it(`the TSX of ${f.path}: every JSX element is a library component (no raw HTML, no local component)`, () => {
      // `Unmodelled` is the library's own marker for a widget it has no component for yet.
      const src = seed(f.json, { page: corpusPageName(f), importBase: "../../src", designDefinitions: defs }).tsx;
      const ast = parse(src, { sourceType: "module", plugins: ["jsx", "typescript"] });
      const imported = new Set<string>();
      const used: string[] = [];
      const walk = (n: unknown) => {
        if (Array.isArray(n)) return n.forEach(walk);
        if (!n || typeof n !== "object") return;
        const node = n as { type?: string; [k: string]: unknown };
        if (node.type === "ImportDeclaration") {
          const from = (node.source as { value: string }).value;
          if (/\/(components|layouts|data)\/index\.ts$/.test(from)) {
            for (const s of node.specifiers as Array<{ local: { name: string } }>) imported.add(s.local.name);
          }
        }
        if (node.type === "JSXOpeningElement") {
          const name = node.name as { type: string; name?: string };
          used.push(name.type === "JSXIdentifier" ? name.name! : name.type);
        }
        for (const [k, v] of Object.entries(node)) if (k !== "loc" && k !== "start" && k !== "end") walk(v);
      };
      walk(ast.program);
      expect(used.length).toBeGreaterThan(0);
      for (const u of used) {
        expect(/^[A-Z]/.test(u), `<${u}> is not raw HTML`).toBe(true);
        expect(imported.has(u) && exported.has(u), `<${u}> comes from the library (components / layouts / data index)`).toBe(true);
      }
    });
  }
});
