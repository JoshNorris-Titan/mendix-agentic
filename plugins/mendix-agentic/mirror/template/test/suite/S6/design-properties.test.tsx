/**
 * S6 — design properties: the model encoding ⇄ the `designProperties` prop, and the classes they
 * resolve to (src/components/designProperties.ts). Suite test (SPB-172): split from Titan Time's and
 * WebCoQuote's test/S6/design-properties.test.tsx.
 *
 * Here, the checks that need no build: the encoding round trip (synthetic values, then every
 * design-property value of this app's corpus and the shipped pages), what is not verified throws, and
 * key order beating definition order — each picked from the checkout's own design-property
 * definitions by property (a widget type with two class-giving option properties, Atlas's "Hide on",
 * "Card style" …); a check whose definition this checkout does not have is NOT RUN.
 *
 * The goldens against the COMPILED pages and the rendered components need the app's build: they are
 * in ./design-properties.cases.tsx, NOT RUN on an app never built.
 */
import { describe, expect, it } from "vitest";
import { definitionsFor, designPropertiesFromModel, designPropertiesToModel, resolveDesignProperties, type DesignProperties } from "../../../src/components/designProperties.ts";
import { casesWhenBuilt } from "../S4/build.ts";
import { notHere } from "../support/not-here.ts";
import { corpus, defs, SHIPPED_FILES } from "./helpers.ts";

/** Does the checkout define `property` (with `option`, when given) for `widgetType`? */
function defines(widgetType: string, property: string, option?: string): boolean {
  const d = definitionsFor(defs, widgetType).find((x) => x.name === property) as unknown as { options?: Array<{ name: string }> } | undefined;
  if (!d) return false;
  return option === undefined || (d.options ?? []).some((o) => o.name === option);
}

describe("the prop encoding ⇄ the model encoding", () => {
  it("drops the kind prefixes and keeps key order; back is exact", () => {
    const model = { "compound:Spacing": { "option:margin-bottom": "None", "option:padding-bottom": "None" }, "option:Color": "Detail color", "toggle:Full width": true };
    const prop = designPropertiesFromModel(model);
    expect(prop).toEqual({ Spacing: { "margin-bottom": "None", "padding-bottom": "None" }, Color: "Detail color", "Full width": true });
    expect(Object.keys(prop)).toEqual(["Spacing", "Color", "Full width"]);
    expect(JSON.stringify(designPropertiesToModel(prop))).toBe(JSON.stringify(model));
  });

  it("a key whose prefix does not match its value is kept verbatim (still exact both ways)", () => {
    const model = { "option:Full width": true, "toggle:Size": "Large" };
    const prop = designPropertiesFromModel(model);
    expect(prop).toEqual(model);
    expect(JSON.stringify(designPropertiesToModel(prop))).toBe(JSON.stringify(model));
  });

  it("every design-property value in this app's corpus and the shipped pages converts and back, exactly", () => {
    let n = 0;
    const bad: string[] = [];
    const walk = (v: unknown) => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (v && typeof v === "object") {
        const o = v as Record<string, unknown>;
        if (o.$Type === "Pages$Appearance" && o.designProperties && typeof o.designProperties === "object") {
          const m = o.designProperties as Record<string, unknown>;
          if (JSON.stringify(designPropertiesToModel(designPropertiesFromModel(m))) !== JSON.stringify(m)) bad.push(JSON.stringify(m));
          n++;
        }
        Object.values(o).forEach(walk);
      }
    };
    for (const f of [...SHIPPED_FILES, ...corpus.files]) walk(f.json);
    expect(bad).toEqual([]);
    expect(n).toBeGreaterThan(0); // the shipped pages alone carry some
  });
});

describe("key order, not definition order", () => {
  it("two class-giving option properties of one widget type resolve in the order the value lists them", (ctx) => {
    // Picked from the checkout's definitions: the first widget type with two option properties whose
    // first option gives a class.
    const types = ["DynamicText", "Button", "DivContainer", "Label", "Image", "ListView", "DataView"];
    for (const t of types) {
      const opts = (definitionsFor(defs, t) as unknown as Array<{ name: string; type: string; options?: Array<{ name: string; class?: string }> }>).filter(
        (d) => (d.type === "Dropdown" || d.type === "ToggleButtonGroup") && d.options?.[0]?.class,
      );
      if (opts.length < 2) continue;
      const [a, b] = [opts[0]!, opts[1]!];
      const ab = resolveDesignProperties({ [a.name]: a.options![0]!.name, [b.name]: b.options![0]!.name } as DesignProperties, t, defs).classes;
      const ba = resolveDesignProperties({ [b.name]: b.options![0]!.name, [a.name]: a.options![0]!.name } as DesignProperties, t, defs).classes;
      expect(ab).toBe(`${a.options![0]!.class} ${b.options![0]!.class}`);
      expect(ba).toBe(`${b.options![0]!.class} ${a.options![0]!.class}`);
      return;
    }
    return notHere(ctx, "the checkout's design-property definitions have no widget type with two class-giving option properties");
  });
});

describe("what is not verified throws instead of guessing", () => {
  it("an unknown property, an unknown option, a multi-select value", (ctx) => {
    expect(() => resolveDesignProperties({ "Not a property (suite test)": "x" }, "DivContainer", defs)).toThrow(/not defined/);
    const size = (definitionsFor(defs, "Button") as unknown as Array<{ name: string; options?: unknown[] }>).find((d) => d.options?.length);
    if (size) expect(() => resolveDesignProperties({ [size.name]: "Not an option (suite test)" }, "Button", defs)).toThrow(/no option "Not an option \(suite test\)"/);
    if (!defines("DivContainer", "Hide on", "Phone")) return notHere(ctx, "the checkout defines no Atlas \"Hide on\" (Phone) for a container: the multi-select half is not checked");
    expect(() => resolveDesignProperties({ "Hide on": "Phone,Tablet" }, "DivContainer", defs)).toThrow(/multi-select/);
    expect(resolveDesignProperties({ "Hide on": "Phone" }, "DivContainer", defs).classes).toBe("hide-phone");
  });

  it("a Toggle set to false adds nothing; old names still resolve", (ctx) => {
    if (!defines("DivContainer", "Card style") || !defines("DynamicText", "Weight", "Bold")) return notHere(ctx, "the checkout defines no Atlas \"Card style\" / text \"Weight\"");
    expect(resolveDesignProperties({ "Card style": false }, "DivContainer", defs).classes).toBe("");
    expect(resolveDesignProperties({ "Font Weight": "Bold" }, "DynamicText", defs).classes).toBe("text-bold"); // Weight's oldNames
    expect(resolveDesignProperties({ Transform: "Uppercase" }, "DynamicText", defs).classes).toBe("text-uppercase"); // Letter case: lower/UPPER oldNames
  });

  it('"Widget" design properties apply to every widget, not to layout-grid rows and columns', (ctx) => {
    if (!defines("DynamicText", "Align self")) return notHere(ctx, "the checkout defines no Atlas \"Widget\" property \"Align self\"");
    expect(definitionsFor(defs, "DynamicText").some((d) => d.name === "Align self")).toBe(true);
    expect(definitionsFor(defs, "com.mendix.widget.custom.badge.Badge").some((d) => d.name === "Spacing")).toBe(true);
    expect(definitionsFor(defs, "LayoutGridRow").some((d) => d.name === "Align self")).toBe(false);
  });
});

await casesWhenBuilt("design properties: the compiled pages and the rendered components", () => import("./design-properties.cases.tsx"));
