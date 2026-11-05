// @vitest-environment node
/**
 * P2 step 4 — the post-write classifier, its two permitted normalizations, and `ped_check_errors`.
 *
 * EDITED / ORIGINAL / NEITHER, compared modulo **exactly two** known normalizations, each reported:
 * **W2** design-property key order and **W6** a parameter mapping Studio Pro stored for a parameter
 * the page left implicit. Anything else is a failure. `ped_check_errors` is parsed per **G9**.
 */
import { describe, expect, it } from "vitest";
import { asNormalization, classifyWrite, differences, explain, newErrors, parseCheckErrors } from "../../../translator/port/classify.ts";
import type { JsonValue } from "../../../translator/index.ts";
import { notHere } from "../support/not-here.ts";
import { copy, fixture, PAGES } from "./helpers.ts";

/** A real page of this app whose title is plain text: the first mirrored page that has one. */
const TITLED = PAGES.find((p) => typeof (fixture(p) as { title?: unknown }).title === "string");
const page = (): JsonValue => fixture(TITLED!);
const NO_PAGE = "this app has no mirrored page with a plain-text title in fixtures/model/";

/** A page whose designProperties keys are the same values in another order. */
function withDesign(keys: readonly string[]): JsonValue {
  const dp: Record<string, JsonValue> = {};
  for (const k of keys) dp[k] = k === "compound:Spacing" ? { "option:margin-bottom": "M" } : "Center";
  return { title: "T", layout: "L", parameters: [], variables: [], widgets: [{ $Type: "Pages$DivContainer", name: "c", appearance: { $Type: "Pages$Appearance", class: "", designProperties: dp } }] };
}

/** The W6 shape: a data source that maps one of its flow's two parameters. */
function withMappings(mapped: readonly string[]): JsonValue {
  return {
    title: "T",
    layout: "L",
    parameters: [],
    variables: [],
    widgets: [
      {
        $Type: "Pages$DataView",
        name: "dvExample",
        dataSource: {
          $Type: "Pages$MicroflowSource",
          microflowSettings: {
            $Type: "Pages$MicroflowSettings",
            microflow: "Sample.DS_Example_Get",
            parameterMappings: mapped.map((p) => ({
              $Type: "Pages$MicroflowParameterMapping",
              variable: { $Type: "Pages$PageVariable", widget: "cbExample" },
              parameter: `Sample.DS_Example_Get.${p}`,
            })),
          },
        },
      },
    ],
  };
}

describe("differences — key order counts", () => {
  it("finds nothing between a page and itself", (ctx) => {
    if (!TITLED) return notHere(ctx, NO_PAGE);
    expect(differences(page(), page())).toEqual([]);
  });

  it("reports a value change at the narrowest pointer", (ctx) => {
    if (!TITLED) return notHere(ctx, NO_PAGE);
    const a = page();
    const b = copy(a);
    const title = (a as { title: string }).title;
    (b as { title: string }).title = `${title} (other)`;
    expect(differences(a, b)).toEqual([{ pointer: "/title", kind: "value", a: title, b: `${title} (other)` }]);
  });

  it("reports a key-ORDER change that deepEqual would miss", () => {
    const a = { x: { p: 1, q: 2 } };
    const b = { x: { q: 2, p: 1 } };
    expect(differences(a, b).map((d) => [d.pointer, d.kind])).toEqual([["/x", "key-order"]]);
  });

  it("reports an array length change at the array", () => {
    expect(differences({ xs: [1, 2] }, { xs: [1, 2, 3] }).map((d) => [d.pointer, d.kind])).toEqual([["/xs", "length"]]);
  });
});

describe("W2 — design-property key order is a reported normalization", () => {
  const sent = withDesign(["option:Weight", "compound:Spacing", "option:Alignment"]);
  const after = withDesign(["compound:Spacing", "option:Alignment", "option:Weight"]);

  it("is recognised, and says what moved", () => {
    const e = explain(sent, after);
    expect(e.unexplained).toEqual([]);
    expect(e.normalizations.map((n) => n.kind)).toEqual(["design-property-key-order"]);
    expect(e.normalizations[0]!.detail).toContain("re-sorted on write (W2)");
    expect(e.normalizations[0]!.detail).toContain("compiled class order follows the model key order");
  });

  it("classifies the page as EDITED, not exact", () => {
    const c = classifyWrite({ sent, before: withDesign(["option:Alignment"]), after });
    expect([c.state, c.exact, c.normalizations.length, c.unexplained.length]).toEqual(["EDITED", false, 1, 0]);
  });

  it("a key-order change OUTSIDE designProperties is NOT a normalization", () => {
    const a = { widgets: [{ $Type: "Pages$DivContainer", name: "c", x: 1, y: 2 }] };
    const b = { widgets: [{ $Type: "Pages$DivContainer", name: "c", y: 2, x: 1 }] };
    expect(explain(a, b).unexplained.map((d) => d.kind)).toEqual(["key-order"]);
  });

  it("a design-property VALUE change is not a normalization either", () => {
    const x = withDesign(["option:Weight"]);
    const y = withDesign(["option:Weight"]);
    ((y as never as { widgets: Array<{ appearance: { designProperties: Record<string, string> } }> }).widgets[0]!.appearance.designProperties)["option:Weight"] = "Bold";
    expect(explain(x, y).normalizations).toEqual([]);
    expect(explain(x, y).unexplained.length).toBe(1);
  });
});

describe("W6 — a parameter mapping Studio Pro added is a reported normalization", () => {
  const sent = withMappings(["ExampleHelper"]);
  const after = withMappings(["ExampleHelper", "Account"]);

  it("is recognised, and says the page can no longer be restored over MCP", () => {
    const e = explain(sent, after);
    expect(e.unexplained).toEqual([]);
    expect(e.normalizations.map((n) => n.kind)).toEqual(["added-parameter-mapping"]);
    expect(e.normalizations[0]!.detail).toContain("Sample.DS_Example_Get.Account");
    expect(e.normalizations[0]!.detail).toContain("the exact revert is git");
    expect(e.normalizations[0]!.detail).toContain("R-W6");
  });

  it("classifies the write EDITED, so the port does not revert a good write", () => {
    const c = classifyWrite({ sent, before: sent, after });
    expect([c.state, c.exact]).toEqual(["EDITED", false]);
    expect(c.normalizations).toHaveLength(1);
  });

  it("a mapping that was REMOVED is not a normalization", () => {
    expect(explain(withMappings(["ExampleHelper", "Account"]), withMappings(["ExampleHelper"])).normalizations).toEqual([]);
  });

  it("a mapping whose existing entry CHANGED is not a normalization", () => {
    const changed = withMappings(["ExampleHelper", "Account"]);
    const first = ((changed as never as { widgets: Array<{ dataSource: { microflowSettings: { parameterMappings: Array<{ variable: { widget: string } }> } } }> }).widgets[0]!.dataSource.microflowSettings.parameterMappings)[0]!;
    first.variable.widget = "somethingElse";
    expect(explain(withMappings(["ExampleHelper"]), changed).normalizations).toEqual([]);
  });

  it("an added mapping for a parameter that was ALREADY mapped is not a normalization", () => {
    const after2 = withMappings(["ExampleHelper", "ExampleHelper"]);
    expect(asNormalization(differences(withMappings(["ExampleHelper"]), after2)[0]!)).toBeUndefined();
  });

  it("a length change on any other array is not a normalization", () => {
    expect(asNormalization({ pointer: "/widgets", kind: "length", a: [], b: [1] })).toBeUndefined();
  });
});

describe("EDITED / ORIGINAL / NEITHER", () => {
  const before = TITLED ? page() : null;
  const sent = (() => {
    const s = copy(before);
    if (s) (s as { title: string }).title = "Edited";
    return s;
  })();

  it("EDITED, byte-exact, when the re-read is what was sent", (ctx) => {
    if (!before || !sent) return notHere(ctx, NO_PAGE);
    const c = classifyWrite({ sent, before, after: copy(sent) });
    expect([c.state, c.exact, c.normalizations, c.unexplained]).toEqual(["EDITED", true, [], []]);
    expect(c.detail).toContain("byte-identical");
  });

  it("ORIGINAL when the write did not land", (ctx) => {
    if (!before || !sent) return notHere(ctx, NO_PAGE);
    const c = classifyWrite({ sent, before, after: copy(before) });
    expect([c.state, c.exact]).toEqual(["ORIGINAL", true]);
    expect(c.unexplained.length).toBe(1);
    expect(c.detail).toContain("the write did not land");
  });

  it("NEITHER when the page is something else — the dangerous one", (ctx) => {
    if (!before || !sent) return notHere(ctx, NO_PAGE);
    const after = copy(before);
    (after as { title: string }).title = "Something else entirely";
    const c = classifyWrite({ sent, before, after });
    expect(c.state).toBe("NEITHER");
    expect(c.unexplained.map((d) => d.pointer)).toEqual(["/title"]);
    expect(c.detail).toContain("neither what was sent nor what was there before");
  });

  it("an identity write is EDITED, not ORIGINAL", (ctx) => {
    if (!before || !sent) return notHere(ctx, NO_PAGE);
    const c = classifyWrite({ sent: before, before, after: copy(before) });
    expect(c.state).toBe("EDITED");
  });

  it("W3's shape — a `type` silently reset — is NEITHER, not a normalization", () => {
    const b = { widgets: [{ $Type: "CustomWidgets$CustomWidget", name: "p", object: { type: "expression", expressionCurrentValue: "$currentObject/Completion" } }] };
    const s = copy(b);
    const after = { widgets: [{ $Type: "CustomWidgets$CustomWidget", name: "p", object: { type: "static" } }] };
    const c = classifyWrite({ sent: s, before: b, after });
    expect(c.state).toBe("NEITHER");
    expect(c.normalizations).toEqual([]);
  });
});

describe("ped_check_errors — G9", () => {
  it("clean is EXACTLY `No errors found.`", () => {
    expect(parseCheckErrors("No errors found.")).toEqual({ clean: true, entries: [], raw: "No errors found." });
    expect(parseCheckErrors("  No errors found.\n").clean).toBe(true);
  });

  it("strips the <system-reminder> trailer, which is tool output and not data", () => {
    const raw = "Sample.X: The list widget points to a widget that no longer exists\n<system-reminder>CAREFULLY ANALYZE THE ERRORS BEFORE PLANNING THE NEXT STEPS.</system-reminder>";
    const r = parseCheckErrors(raw);
    expect(r.clean).toBe(false);
    expect(r.entries).toEqual(["Sample.X: The list widget points to a widget that no longer exists"]);
    expect(r.raw).toBe(raw);
  });

  it("is not fooled by a trailer on a clean result", () => {
    expect(parseCheckErrors("No errors found.\n<system-reminder>anything at all</system-reminder>\n").clean).toBe(true);
  });

  it("does not parse by line count", () => {
    const r = parseCheckErrors("a\nb\n\n   \nc");
    expect(r.entries).toEqual(["a", "b", "c"]);
  });

  it("newErrors reports only entries that were not there before — W5", () => {
    const before = parseCheckErrors("old one\nshared");
    const after = parseCheckErrors("shared\nold one\nUnknown option Nonsense for design property Align items X");
    expect(newErrors(before, after)).toEqual(["Unknown option Nonsense for design property Align items X"]);
    expect(newErrors(after, before)).toEqual([]);
  });

  it("counts multiplicity: the same message twice where it was there once is new", () => {
    expect(newErrors(parseCheckErrors("x"), parseCheckErrors("x\nx"))).toEqual(["x"]);
  });

  it("a page that was clean and now is not gives every entry as new", () => {
    expect(newErrors(parseCheckErrors("No errors found."), parseCheckErrors("a\nb"))).toEqual(["a", "b"]);
  });
});
