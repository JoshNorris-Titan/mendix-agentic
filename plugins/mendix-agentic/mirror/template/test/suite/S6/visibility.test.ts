/**
 * S6 — visibility as expression strings. Suite test (SPB-172): split from Titan Time's and
 * WebCoQuote's test/S6/visibility.test.ts.
 *
 * An attribute-based visibility condition (`conditionalVisibilitySettings.attribute` + conditions) has
 * no expression in the model, so seed writes the expression the page compiler makes of it into
 * `visible` (and pins the model form in the sidecar, so it round-trips).
 *
 * What it picks from this app, by property:
 * - the compiled oracle: every widget with an attribute-based condition, on this app's named corpus
 *   pages (fixtures/model, fixtures/expr, `mirror.corpusFolders`) whose compiled page the build has,
 *   whose attribute the app's domain knows. The synthesized expression, parsed and lowered by S4's
 *   engine, must equal the compiled `$visibility` tree of the same widget (role gate stripped, S4 rule
 *   N3). NOT RUN on an app never built, or where no such widget has a compiled wrapper;
 * - the seed check: the first such widget of the corpus (built or not);
 * - expression visibility and dynamic classes: the suite's shipped pages (./shipped.ts), the same in
 *   every app; the dynamic class is added synthetically.
 */
import { describe, expect, it } from "vitest";
import { exprEquals, type CompiledExpression } from "../../../src/expr/ast.ts";
import { isCall, type CompiledPage } from "../../../src/expr/compiled.ts";
import { readCompiledFileIfAny } from "../../../src/expr/compiled-files.ts";
import { compileExpression } from "../../../src/expr/lower.ts";
import { splitRoleGate } from "../../../src/expr/oracle.ts";
import { appDomain } from "../../../src/data/domain.ts";
import { attributeVisibilityExpression, JsxElement, JsxExpression, JsxFragment, parseModule, seed, type CodecEnv } from "../../../translator/index.ts";
import { NO_BUILD } from "../S4/build.ts";
import { notHere } from "../support/not-here.ts";
import { ACCOUNT_EDIT, ACCOUNT_OVERVIEW, cfg, corpus, corpusFile, corpusPageName, defs, findIn } from "./helpers.ts";

const domain = appDomain();
const env: CodecEnv = {
  attribute(q) {
    const f = domain.attributeByQualifiedName(q);
    return f ? { kind: f.info.kind, ...(f.info.enumeration ? { enumeration: f.info.enumeration } : {}) } : undefined;
  },
};

interface Found {
  file: string;
  page: string;
  widget: string;
  attribute: string;
  source: string;
}

/** Every attribute-visibility widget of the named corpus pages whose attribute the domain knows. */
function attributeVisibilityWidgets(): Found[] {
  const out: Found[] = [];
  const seen = new Set<string>();
  for (const f of corpus.files) {
    if (!f.page || f.kind !== "page") continue;
    const walk = (v: unknown) => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (!v || typeof v !== "object") return;
      const o = v as Record<string, unknown>;
      const cvs = o.conditionalVisibilitySettings as Record<string, never> | undefined;
      if (cvs && typeof cvs.attribute === "string" && typeof o.name === "string" && env.attribute(cvs.attribute) && !seen.has(`${f.page}.${o.name}`)) {
        seen.add(`${f.page}.${o.name}`);
        try {
          out.push({ file: f.path, page: f.page!, widget: o.name, attribute: cvs.attribute, source: attributeVisibilityExpression(cvs, env) });
        } catch {
          // a condition the codec cannot write: not this test's pick
        }
      }
      Object.values(o).forEach(walk);
    };
    walk(f.json);
  }
  return out;
}

const FOUND = attributeVisibilityWidgets();
const compiledCache = new Map<string, CompiledPage | undefined>();
const compiledPage = (page: string) => {
  if (!compiledCache.has(page)) compiledCache.set(page, readCompiledFileIfAny(cfg.deploymentWeb, `pages/${page}.js`));
  return compiledCache.get(page);
};

/** The element named `name` anywhere in a seeded tree (props and children). */
function element(v: unknown, name: string): JsxElement | undefined {
  if (v instanceof JsxElement && v.prop("name") === name) return v;
  const parts: unknown[] =
    v instanceof JsxElement ? [...v.props.map(([, x]) => x), ...v.children] : v instanceof JsxExpression ? [v.value] : v instanceof JsxFragment ? v.children : Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : [];
  for (const x of parts) {
    const r = element(x, name);
    if (r) return r;
  }
  return undefined;
}

describe("attribute-based visibility → the compiler's expression", () => {
  it("matches the compiled tree wherever the build has the widget's wrapper — and never mismatches", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    const matched: string[] = [];
    const mismatched: string[] = [];
    for (const c of FOUND) {
      const w = compiledPage(c.page)?.byId.get(`p.${c.page}.${c.widget}$visibility`);
      if (!w || !isCall(w.props.visible, "ExpressionProperty")) continue;
      const ce = (w.props.visible.arg as { expression: CompiledExpression }).expression;
      const { roles, rest } = splitRoleGate(ce.expr);
      const tree = rest ?? (roles ? undefined : ce.expr);
      if (tree && exprEquals(compileExpression(c.source), tree)) matched.push(`${c.page}.${c.widget}`);
      else mismatched.push(`${c.page}.${c.widget} (${c.file}): ${c.source}`);
    }
    if (matched.length + mismatched.length === 0) return notHere(ctx, "no attribute-visibility widget of this app's corpus pages has a compiled visibility wrapper");
    expect(mismatched).toEqual([]);
    expect(matched.length).toBeGreaterThan(0);
  });

  it("seed puts it in `visible` and pins the model form", (ctx) => {
    const c = FOUND[0];
    if (!c) return notHere(ctx, "no widget of this app's corpus pages has an attribute-based visibility condition on an attribute the domain knows");
    const f = corpusFile(c.file);
    const s = seed(f.json, { page: corpusPageName(f), designDefinitions: defs });
    const el = element(parseModule(s.tsx).root, c.widget);
    expect(el, `${c.page}.${c.widget} is in the seeded TSX`).toBeDefined();
    expect(el!.prop("visible")).toBe(c.source);
    const hole = (s.sidecar[c.widget] as Record<string, { pin?: { model: unknown } }>).conditionalVisibilitySettings;
    expect(hole.pin!.model).toMatchObject({ attribute: c.attribute });
  });

  it("an expression condition goes into `visible` as the model's own string", (ctx) => {
    const f = corpusFile(ACCOUNT_EDIT.fixture);
    const w = findIn(f.json, (o) => typeof o.name === "string" && typeof (o.conditionalVisibilitySettings as { expression?: unknown } | undefined)?.expression === "string" && (o.conditionalVisibilitySettings as { expression: string }).expression !== "");
    if (!w) return notHere(ctx, "the shipped Account_Edit has no expression visibility condition");
    const s = seed(f.json, { page: ACCOUNT_EDIT.page, designDefinitions: defs });
    expect(element(parseModule(s.tsx).root, String(w.name))!.prop("visible")).toBe((w.conditionalVisibilitySettings as { expression: string }).expression);
  });

  it("a dynamic class goes into the TSX as the model's own string (synthetic, on a shipped page)", () => {
    const json = JSON.parse(JSON.stringify(corpusFile(ACCOUNT_OVERVIEW.fixture).json)) as unknown;
    const text = findIn(json, (o) => o.$Type === "Pages$DynamicText" && typeof o.name === "string") as { name: string; appearance: { dynamicClasses: string } };
    text.appearance.dynamicClasses = "if 1 = 1 then 'a' else 'b'";
    const s = seed(json, { page: ACCOUNT_OVERVIEW.page, designDefinitions: defs });
    expect(element(parseModule(s.tsx).root, text.name)!.prop("dynamicClass")).toBe("if 1 = 1 then 'a' else 'b'");
    expect(s.sidecar[text.name]).toMatchObject({ appearance: { $macro: "appearance" } });
  });
});
