/**
 * S4 — the expression oracle can fail, and the function census.
 *
 * 1. The oracle (src/expr/oracle.ts) can fail: an expression the model has and the compiled page does
 *    not is not a match; a lowering that drops a rule does not equal the compiled shape; a role gate is
 *    stripped before comparing.
 * 2. Every function the app's compiled pages use in a client expression is implemented by the
 *    evaluator (src/expr/evaluate.ts → FUNCTIONS, or one of its special forms).
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S4/oracle.test.ts. Which pages'
 * expressions match, the known gaps and the corpus counts are each app's own and stay there. Picks from
 * the app: every compiled page (deployment/web/pages) for the census; for the "can fail" case, a
 * mirrored page's model fixture (fixtures/model) whose oracle report is empty and which has a widget
 * with an appearance to tamper with — NOT RUN when the app has no build or no such page.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { appDomain } from "../../../src/data/domain.ts";
import { exprEquals, functionNames, type ExprNode } from "../../../src/expr/ast.ts";
import { compiledFileNames, readCompiledFile } from "../../../src/expr/compiled-files.ts";
import { expressionsIn } from "../../../src/expr/compiled.ts";
import { FUNCTIONS } from "../../../src/expr/evaluate.ts";
import { compileExpression } from "../../../src/expr/lower.ts";
import { runOracle, splitRoleGate } from "../../../src/expr/oracle.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { notHere } from "../support/not-here.ts";
import { NO_BUILD } from "./build.ts";

const cfg = loadConfig();

/**
 * Calls the evaluator implements as special forms, not in FUNCTIONS: `_catchEmptyVar(a, b)`, the
 * compiler's wrapper for a caption with a fallback text (src/expr/evaluate.ts; SPB-174).
 */
const SPECIAL_FORMS: ReadonlySet<string> = new Set(["_catchEmptyVar"]);
const WEB = join(cfg.checkout, "deployment", "web");

/** The first widget (depth-first) with an `appearance` object, or undefined. */
function widgetWithAppearance(v: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(v)) {
    for (const x of v) {
      const w = widgetWithAppearance(x);
      if (w) return w;
    }
    return undefined;
  }
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.name === "string" && o.appearance && typeof o.appearance === "object") return o;
    for (const x of Object.values(o)) {
      const w = widgetWithAppearance(x);
      if (w) return w;
    }
  }
  return undefined;
}

describe("S4 oracle — it can fail", () => {
  it("an expression the model has and the compiled page does not is not a match (control: the unedited page has none)", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    for (const { name } of MIRRORED_PAGES) {
      const fixture = resolve(cfg.uiRoot, "fixtures", "model", `${name}.json`);
      if (!existsSync(fixture) || !existsSync(join(WEB, "pages", `${name}.js`))) continue;
      const json = JSON.parse(readFileSync(fixture, "utf8")) as Record<string, unknown>;
      const compiled = readCompiledFile(WEB, `pages/${name}.js`);
      if (runOracle(json, compiled, appDomain()).cases.length !== 0) continue;
      const tampered = JSON.parse(JSON.stringify(json)) as Record<string, unknown>;
      const w = widgetWithAppearance(tampered);
      if (!w) continue;
      // Synthetic: a dynamic class the build never compiled, on a widget of the page.
      (w.appearance as { dynamicClasses?: string }).dynamicClasses = "if true then 'a' else 'b'";
      const r = runOracle(tampered, compiled, appDomain());
      expect(r.cases.length, `${name}.${String(w.name)}`).toBe(1);
      expect(r.cases[0]!.status, `${name}.${String(w.name)}`).not.toBe("match");
      return;
    }
    return notHere(ctx, "no mirrored page with a model fixture and a compiled page has an empty oracle report and a widget with an appearance");
  });

  it("a lowering that drops a rule does not equal the compiled shape (`and` as a plain function is not the compiled conditional)", () => {
    const lowered = compileExpression("true and $currentObject/Active");
    expect(lowered.type).toBe("conditional");
    const low = lowered as Extract<ExprNode, { type: "conditional" }>;
    const withoutL1: ExprNode = { type: "function", name: "and", parameters: [low.condition, low.then] };
    expect(exprEquals(withoutL1, lowered)).toBe(false);
    expect(exprEquals(lowered, lowered)).toBe(true);
  });

  it("a role gate is stripped before comparing: splitRoleGate separates the gate from the model's own expression", () => {
    const gate: ExprNode = { type: "function", name: "_hasSomeRole", parameters: [{ type: "literal", value: "SampleRole" }] };
    const own = compileExpression("$currentObject/Active");
    const wrapped: ExprNode = { type: "conditional", condition: gate, then: own, else: { type: "literal", value: false } };
    const { roles, rest } = splitRoleGate(wrapped);
    expect(roles).toEqual(["SampleRole"]);
    expect(JSON.stringify(rest)).toBe(JSON.stringify(own));
  });
});

describe("S4 function census — every function in a compiled client expression is implemented", () => {
  it("implements all of them", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    const files = existsSync(join(WEB, "pages")) ? compiledFileNames(WEB, "pages") : [];
    if (files.length === 0) return notHere(ctx, "the app's build has no compiled page (deployment/web/pages)");
    const exprFns = new Map<string, number>();
    const xpathFns = new Map<string, number>();
    for (const f of files) {
      for (const el of readCompiledFile(WEB, `pages/${f}`).elements) {
        for (const fe of expressionsIn(el)) {
          if (fe.role === "xpathConstraint") collectAny(fe.expression.expr, xpathFns);
          else functionNames(fe.expression.expr, exprFns);
        }
      }
    }
    const missing = [...exprFns.keys()].filter((n) => !(n in FUNCTIONS) && !SPECIAL_FORMS.has(n));
    expect(missing).toEqual([]);
    const fmt = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k} ${v}`).join(", ");
    console.log(
      `\n[S4 functions] ${files.length} compiled pages, ${exprFns.size} distinct functions in client expressions:\n  ${fmt(exprFns)}` +
        `\n  XPath constraints (data sources, not client expressions): ${fmt(xpathFns)}`,
    );
    expect(exprFns.size).toBeGreaterThan(0);
  }, 60_000);
});

function collectAny(v: unknown, into: Map<string, number>): void {
  if (Array.isArray(v)) {
    v.forEach((x) => collectAny(x, into));
    return;
  }
  if (v && typeof v === "object") {
    const o = v as { type?: string; name?: string };
    if (o.type === "function" && typeof o.name === "string") into.set(o.name, (into.get(o.name) ?? 0) + 1);
    for (const x of Object.values(v)) collectAny(x, into);
  }
}
