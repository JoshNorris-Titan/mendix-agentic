// @vitest-environment node
/**
 * P0 — every expression in every flow of the build parses and lowers (M5 plan §3i, U5).
 *
 * The census reads the checkout's deployment/model/model.mdp (src/model/mdp.ts) and takes, from every
 * `Microflows$Microflow`, `Microflows$Nanoflow` and `Microflows$Rule` document, each non-blank
 * string in the fifteen expression-bearing fields §3i lists (keyed `<$Type without its prefix>.<field>`).
 * Two scopes:
 *   - the whole app — every flow document;
 *   - the closure — the flows the swept pages reach: every string in their fixtures (the mirrored pages' in
 *     fixtures/model/, plus the app's engine-test pages in test/fixtures/model/ when it has that folder) that
 *     names a flow, then every flow those name, transitively.
 * The counts are the build's, not hard-coded; the test names carry them. A census of zero — model.mdp
 * gone or moved, or the BSON layout changed by a Studio Pro upgrade — fails, never passes vacuously.
 *
 * Suite test (SPB-164): it runs in every app's mirror. A young app's flows need not use all fifteen fields, so only
 * the three every app's flows use (Atlas and the Administration module bring them) must be non-zero; the rest
 * are reported, not asserted. An app that mirrors no page and has no engine-test page has no closure: NOT RUN.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { compileExpression } from "../../../src/expr/lower.ts";
import { parseExpression } from "../../../src/expr/parse.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { objectsIn, readMdp, type MdpDoc } from "../../../src/model/mdp.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();
const MDP_FILE = resolve(cfg.checkout, "deployment", "model", "model.mdp");

/** The expression-bearing fields of a flow (plan §3i), `<$Type without its prefix>.<field>`. */
const FIELDS: readonly string[] = [
  "ChangeActionItem.Value",
  "ExpressionSplitCondition.Expression",
  "ChangeVariableAction.Value",
  "MicroflowCallParameterMapping.Argument",
  "CreateVariableAction.InitialValue",
  "EndEvent.ReturnValue",
  "ChangeListAction.Value",
  "PageParameterMapping.Argument",
  "NanoflowCallParameterMapping.Argument",
  "AggregateAction.Expression",
  "TemplateParameter.Expression",
  "RuleCallParameterMapping.Argument",
  "LogMessageAction.Node",
  "Filter.Expression",
  "FilterByExpression.Expression",
];

const FLOW_TYPES = new Set(["Microflows$Microflow", "Microflows$Nanoflow", "Microflows$Rule"]);

interface Found {
  flow: string;
  field: string;
  source: string;
}

function expressionsOf(doc: MdpDoc): Found[] {
  const out: Found[] = [];
  for (const o of objectsIn(doc)) {
    if (typeof o.$Type !== "string") continue;
    const type = o.$Type.replace(/^[A-Za-z]+\$/, "");
    for (const [k, v] of Object.entries(o)) {
      const field = `${type}.${k}`;
      if (typeof v === "string" && v.trim() !== "" && FIELDS.includes(field)) out.push({ flow: doc.QualifiedName ?? "?", field, source: v });
    }
  }
  return out;
}

function eachString(v: unknown, f: (s: string) => void): void {
  if (typeof v === "string") f(v);
  else if (Array.isArray(v)) v.forEach((x) => eachString(x, f));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => eachString(x, f));
}

/** The swept pages' model fixtures: every mirrored page's, and the app's engine-test pages' when it has any. */
function sweptFixtures(): string[] {
  const testPages = resolve(cfg.uiRoot, "test", "fixtures", "model");
  return [
    ...MIRRORED_PAGES.map((p) => resolve(cfg.uiRoot, "fixtures", "model", `${p.name}.json`)),
    ...(existsSync(testPages) ? readdirSync(testPages).filter((n) => n.endsWith(".json")).map((n) => resolve(testPages, n)) : []),
  ];
}

/** The flows the mirrored pages reach (plan Appendix C): named in a page fixture, then transitively. */
function closureOf(flows: ReadonlyMap<string, MdpDoc>): Set<string> {
  const queue: string[] = [];
  for (const file of sweptFixtures()) {
    const fixture = JSON.parse(readFileSync(file, "utf8")) as unknown;
    eachString(fixture, (s) => {
      if (flows.has(s)) queue.push(s);
    });
  }
  const closure = new Set<string>();
  while (queue.length > 0) {
    const name = queue.pop()!;
    if (closure.has(name)) continue;
    closure.add(name);
    eachString(flows.get(name), (s) => {
      if (flows.has(s) && !closure.has(s)) queue.push(s);
    });
  }
  return closure;
}

/** Parses and lowers each; the failures, one line each. */
function failures(found: readonly Found[]): string[] {
  const out: string[] = [];
  for (const f of found) {
    try {
      compileExpression(f.source);
    } catch (err) {
      out.push(`${f.flow} ${f.field}: ${(err as Error).message}`);
    }
  }
  return out;
}

const perField = (found: readonly Found[]) => new Map(FIELDS.map((k) => [k, found.filter((f) => f.field === k).length]));

describe("P0 — the flows' expressions parse and lower", () => {
  // A checkout Studio Pro never built (no deployment/web/ either) has no model.mdp to read: NOT RUN.
  if (!existsSync(MDP_FILE) && !existsSync(cfg.deploymentWeb)) {
    it("model.mdp is where the census reads it", (ctx) => notHere(ctx, "the checkout has never been built by Studio Pro (no deployment/web/ folder): run the app once (F5)"));
    return;
  }
  // Loud, not vacuous: a built checkout without model.mdp has nothing to count.
  if (!existsSync(MDP_FILE)) {
    it("model.mdp is where the census reads it", () => {
      throw new Error(`no ${MDP_FILE} — the census needs the checkout's last Studio Pro build (F5)`);
    });
    return;
  }
  const mdp = readMdp(cfg);
  const flows = new Map(mdp.documents.filter((d) => FLOW_TYPES.has(d.$Type) && d.QualifiedName).map((d) => [d.QualifiedName!, d]));
  const app = [...flows.values()].flatMap(expressionsOf);
  const closure = closureOf(flows);
  const inClosure = [...closure].flatMap((n) => expressionsOf(flows.get(n)!));

  it(`app-wide: all ${app.length} expressions in ${flows.size} flow documents`, () => {
    expect(flows.size, "flow documents in model.mdp").toBeGreaterThan(0);
    expect(app.length, "expressions found").toBeGreaterThan(0);
    // The census must see the common fields: one read as zero here means the BSON moved under it. (Fields an app
    // has no expression for are not asserted; `perField` lists them for whoever wants the picture.)
    const seen = perField(app);
    for (const k of ["ChangeActionItem.Value", "ExpressionSplitCondition.Expression", "MicroflowCallParameterMapping.Argument"]) {
      expect(seen.get(k), `${k} expressions app-wide`).toBeGreaterThan(0);
    }
    expect(failures(app)).toEqual([]);
  });

  it(`the mirrored pages' closure: all ${inClosure.length} expressions in ${closure.size} flow documents`, (ctx) => {
    if (sweptFixtures().length === 0) return notHere(ctx, "the app mirrors no page yet and has no engine-test page, so no flow is reached from a page");
    expect(closure.size, "flows the swept pages reach").toBeGreaterThan(0);
    expect(inClosure.length, "expressions in the closure").toBeGreaterThan(0);
    expect(failures(inClosure)).toEqual([]);
  });

  it("an association path broken over lines reads as one path", () => {
    const src = "$IteratorLine/Sample.Line_Order/\nSample.Order/Sample.Order_Customer/\r\nSample.Customer/Name";
    expect(compileExpression(src)).toEqual({
      type: "variable",
      variable: "IteratorLine",
      path: "Sample.Line_Order/Sample.Order/Sample.Order_Customer/Sample.Customer/Name",
    });
    expect(compileExpression("$a\n  /Sample.A_B /\n Sample.B/Name = 'x'")).toMatchObject({
      type: "function",
      name: "=",
      parameters: [{ type: "variable", variable: "a", path: "Sample.A_B/Sample.B/Name" }, { type: "literal", value: "x" }],
    });
    // A `/` still needs a step after it.
    expect(() => parseExpression("$a/\n")).toThrow(/expected a name/);
  });
});
