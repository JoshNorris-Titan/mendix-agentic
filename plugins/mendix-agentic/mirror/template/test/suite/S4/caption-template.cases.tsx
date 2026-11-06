/**
 * Gate 3 R1 — a caption template is ONE expression.
 *
 * The page compiler flattens a template into a single `+` expression (src/expr/template.ts, proved
 * against the compiled pages by S4's oracle). A parameter read through an EMPTY variable
 * (`$currentObject` in a data view with no object) makes the client's evaluation throw
 * EmptyVariableAccessError, so the whole caption is unavailable — no literal pieces — and a Text
 * renders U+00A0. An empty VALUE (the object is there; the attribute, or an association step on
 * the way, is empty) keeps the literal pieces.
 *
 * ORACLE: the client's own code — `evaluateFormExpression` and the expression functions
 * (found by name in the install, ./client-chunks.ts) run on the compiled tree, and the real Text widget
 * (mendix/widgets/web/Text) renders the result.
 */
import { Text as MxText } from "mendix/widgets/web/Text";
import { afterEach, describe, expect, it } from "vitest";
import { DataView, EMPTY_CAPTION, Text } from "../../../src/components/index.ts";
import { DataContext, ExpressionContext, ObjectContext, PageContext, staticDataResolver, type AttributeState } from "../../../src/context.ts";
import { appDomain, createRuntime, MirrorRuntime, storeFor, type Dataset } from "../../../src/data/index.ts";
import { templateTree, type RawClientTemplate } from "../../../src/expr/template.ts";
import { golden, render, type Rendered } from "../../golden/harness.ts";
import * as S from "../../golden/stubs.ts";
import { clientExports } from "./client-chunks.ts";
import "./client-env.ts";

const { evaluateFormExpression, getExpressionFunction } = await clientExports(["evaluateFormExpression", "getExpressionFunction"]);

// Synthetic: a page and role the runtime only uses as names, and System members every domain has
// (src/data/domain.ts adds System.User and System.Language to every app's domain).
const PAGE = "Sample.CaptionPage";
const ROLE = "SampleRole";
const NO_OBJECT_SOURCE = { $Type: "Pages$MicroflowSource", microflowSettings: { microflow: "Sample.DS_X" } };

/** The model's Pages$ClientTemplate for a mirror caption (what templateTree reads). */
function raw(template: string, parameters: RawClientTemplate["parameters"]): RawClientTemplate {
  return { "t:template": { translations: [{ languageCode: "en_US", text: template }] }, parameters };
}

/** The client's verdict on a compiled tree: its value, or the error class it throws. */
function clientEvaluate(tree: unknown, currentObject: unknown): { value?: unknown; error?: string } {
  try {
    return { value: evaluateFormExpression({ expr: tree, args: {} }, { currentObject: () => currentObject }) };
  } catch (e) {
    return { error: (e as Error).constructor.name };
  }
}

/** A client expression function (`+`, `_format`, …). */
function fn(name: string): (...args: unknown[]) => unknown {
  const f = getExpressionFunction(name);
  return typeof f === "function" ? f : f.fn;
}

const TOTAL = { attribute: "System.User.FailedLogins", formattingInfo: { decimalPrecision: 2 } };
const TOTAL_RAW = [{ attributeRef: { attribute: TOTAL.attribute }, formattingInfo: TOTAL.formattingInfo }];

describe("R1 the client: an empty variable makes the WHOLE template unavailable", () => {
  it("templateTree('Total: {1} hrs') with an empty $currentObject throws EmptyVariableAccessError in the client", () => {
    const tree = templateTree(raw("Total: {1} hrs", TOTAL_RAW), appDomain());
    expect(clientEvaluate(tree, undefined)).toEqual({ error: "EmptyVariableAccessError" });
  });

  it("… while an empty VALUE keeps the literal pieces: `+` and `_format` of an empty value (the client's functions)", () => {
    const plus = fn("+");
    const format = fn("_format");
    expect(plus(plus("Total: ", format(undefined, '{"decimalPrecision":2}')), " hrs")).toBe("Total:  hrs");
    expect(plus("By: ", undefined)).toBe("By: ");
  });
});

// The DOM, against the real Text widget — a Text in a data view with no object (scope null).
golden({
  name: "R1 Text 'Total: {1} hrs' with NO object — the whole caption is unavailable (real Text, caption unavailable → U+00A0)",
  oracle: () => <MxText renderMode="span" class="mx-name-txtX" caption={{ status: "unavailable", value: undefined }} />,
  mirror: () => (
    <MirrorRuntime page={PAGE} role={ROLE} banner={false} data={EMPTY_TS}>
      <ObjectContext.Provider value={null}>
        <Text name="txtX">{{ template: "Total: {1} hrs", parameters: [TOTAL] }}</Text>
      </ObjectContext.Provider>
    </MirrorRuntime>
  ),
});

golden({
  name: "R1 Text 'Week of {1}' (an expression parameter) with NO object — unavailable as a whole",
  oracle: () => <MxText renderMode="span" class="mx-name-txtWeek" caption={{ status: "unavailable", value: undefined }} />,
  mirror: () => (
    <MirrorRuntime page={PAGE} role={ROLE} banner={false} data={EMPTY_TS}>
      <ObjectContext.Provider value={null}>
        <Text name="txtWeek">{{ template: "Week of {1}", parameters: [{ expression: "formatDateTime($currentObject/LastLogin, 'MMM d')" }] }}</Text>
      </ObjectContext.Provider>
    </MirrorRuntime>
  ),
});

// A user whose FailedLogins is EMPTY and who has no language: the object is there, its values are not.
const EMPTY_TS: Dataset = {
  now: "2026-09-09T10:30:00",
  defaultRole: ROLE,
  users: {},
  objects: { "System.User": [{ $id: "ts-r1-empty", Name: "empty", FailedLogins: "" }], "System.Language": [{ $id: "lang-en", Code: "en_US", Description: "English" }] },
  pages: {},
};

golden({
  name: "R1 Text 'Total: {1} hrs' with an object whose FailedLogins is EMPTY — the literal pieces stay",
  oracle: () => <MxText renderMode="span" class="mx-name-txtX" caption={S.text("Total:  hrs")} />,
  mirror: () => (
    <MirrorRuntime page={PAGE} role={ROLE} banner={false} data={EMPTY_TS}>
      <ObjectContext.Provider value={{ object: storeFor(EMPTY_TS).require("ts-r1-empty") }}>
        <Text name="txtX">{{ template: "Total: {1} hrs", parameters: [TOTAL] }}</Text>
      </ObjectContext.Provider>
    </MirrorRuntime>
  ),
});

describe("R1 the mirror's DOM", () => {
  let mounted: Rendered | undefined;
  afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
  });

  it("an association path that reaches nothing is an empty VALUE: 'By: {1}' → 'By: '", async () => {
    const byAccount = {
      attribute: "System.Language.Description",
      entityRef: { $Type: "DomainModels$IndirectEntityRef", steps: [{ association: "System.User_Language", destinationEntity: "System.Language" }] },
    };
    mounted = await render(
      <MirrorRuntime page={PAGE} role={ROLE} banner={false} data={EMPTY_TS} bindings={{ dvX: "ts-r1-empty" }}>
        <DataView name="dvX" labelWidth={0} dataSource={NO_OBJECT_SOURCE}>
          <Text name="txtBy">{{ template: "By: {1}", parameters: [byAccount] }}</Text>
        </DataView>
      </MirrorRuntime>,
    );
    expect(mounted.container.querySelector(".mx-name-txtBy")!.textContent).toBe("By: ");
  });

  it("evaluateTemplate: the same rule for every widget's caption (a button's, a label's): unavailable → \"\"", async () => {
    const parts = createRuntime({ page: PAGE, role: ROLE, dataset: EMPTY_TS });
    const widget = { name: "btnX", widgetId: `p.${PAGE}.btnX` };
    expect(parts.evaluator.evaluateTemplate!({ template: "Save {1} hrs", parameters: [TOTAL], widget, scope: null })).toBe("");
    expect(parts.evaluator.evaluateTemplate!({ template: "Save {1} hrs", parameters: [{ expression: "'x'" }], widget, scope: null })).toBe("Save x hrs");
  });
});

describe("a caption's fallback text (SPB-174): the client's _catchEmptyVar, and the mirror's two paths agree", () => {
  const FALLBACK = "No total";
  const withFb = (t: string) => ({ ...raw(t, TOTAL_RAW), "t:fallback": { translations: [{ languageCode: "en_US", text: FALLBACK }] } });

  it("the client: unavailable → the fallback; an empty value → the literal pieces, not the fallback", () => {
    const tree = templateTree(withFb("Total: {1} hrs"), appDomain());
    expect((tree as { name?: string }).name).toBe("_catchEmptyVar");
    expect(clientEvaluate(tree, undefined)).toEqual({ value: FALLBACK });
  });

  it("the runtime's evaluateTemplate and the parameter-by-parameter path give the same", async () => {
    const parts = createRuntime({ page: PAGE, role: ROLE, dataset: EMPTY_TS });
    const widget = { name: "txtX", widgetId: `p.${PAGE}.txtX` };
    const req = { template: "Total: {1} hrs", parameters: [TOTAL], fallback: FALLBACK, widget };
    expect(parts.evaluator.evaluateTemplate!({ ...req, scope: null })).toBe(FALLBACK);
    expect(parts.evaluator.evaluateTemplate!({ ...req, scope: { object: parts.store.require("ts-r1-empty") } })).toBe("Total:  hrs");
    for (const [state, want] of [
      [{ displayValue: "", unavailable: true }, FALLBACK],
      [{ displayValue: "" }, "Total:  hrs"],
    ] as const) {
      const r = await render(
        <PageContext.Provider value={{ qualifiedName: PAGE }}>
          <DataContext.Provider value={staticDataResolver({ attributes: { [TOTAL.attribute]: state } })}>
            <ExpressionContext.Provider value={{ evaluate: () => "" }}>
              <Text name="txtX">{{ template: "Total: {1} hrs", parameters: [TOTAL], fallback: FALLBACK }}</Text>
            </ExpressionContext.Provider>
          </DataContext.Provider>
        </PageContext.Provider>,
      );
      expect(r.container.querySelector(".mx-name-txtX")!.textContent).toBe(want);
      await r.unmount();
    }
  });
});

describe("R1 attribute parameters report UNAVAILABLE apart from an empty value", () => {
  it("DataResolver.attribute: no object → unavailable; an empty attribute → an empty value, not unavailable", () => {
    const { resolver, store } = createRuntime({ page: PAGE, role: ROLE, dataset: EMPTY_TS });
    const widget = { name: "t", widgetId: `p.${PAGE}.t` };
    const none = resolver.attribute({ attribute: TOTAL.attribute, formattingInfo: TOTAL.formattingInfo, widget, scope: null, raw: undefined });
    expect(none).toMatchObject({ displayValue: "", unavailable: true });
    const empty = resolver.attribute({ attribute: TOTAL.attribute, formattingInfo: TOTAL.formattingInfo, widget, scope: { object: store.require("ts-r1-empty") }, raw: undefined });
    expect(empty.displayValue).toBe("");
    expect(empty.unavailable).toBeUndefined();
  });

  it("without the runtime's evaluator (parameter by parameter), an unavailable attribute still empties the whole caption", async () => {
    const state = (unavailable: boolean): AttributeState => (unavailable ? { displayValue: "", unavailable: true } : { displayValue: "8.00" });
    for (const [unavailable, want] of [
      [true, EMPTY_CAPTION],
      [false, "Total: 8.00 hrs"],
    ] as const) {
      const r = await render(
        <PageContext.Provider value={{ qualifiedName: PAGE }}>
          <DataContext.Provider value={staticDataResolver({ attributes: { [TOTAL.attribute]: state(unavailable) } })}>
            <ExpressionContext.Provider value={{ evaluate: () => "" }}>
              <Text name="txtX">{{ template: "Total: {1} hrs", parameters: [TOTAL] }}</Text>
            </ExpressionContext.Provider>
          </DataContext.Provider>
        </PageContext.Provider>,
      );
      expect(r.container.querySelector(".mx-name-txtX")!.textContent).toBe(want);
      await r.unmount();
    }
  });
});
