/**
 * S6 — design properties against the app's BUILD (loaded by ./design-properties.test.tsx on a built
 * app only). Suite test (SPB-172): split from Titan Time's and WebCoQuote's
 * test/S6/design-properties.test.tsx.
 *
 * THE RULE (src/components/designProperties.ts): static class = `mx-name-{name} {Class} {design
 * classes}`, the design classes in the model's KEY ORDER; then the compiler's own classes (a data
 * view's form orientation, an input's form-group type) and the dynamic classes at runtime.
 *
 * 1. golden: every widget with design properties on this app's corpus pages that the build compiled
 *    (picked by property: a named page file whose deployment/web/pages/<page>.js exists, a widget whose
 *    compiled element is there; layout grids are the layout tests') — exact static class tokens and
 *    style vs the compiled page. NOT RUN where no such widget exists;
 * 2. the browser's definitions (import.meta.glob through @checkout) are the Node loader's;
 * 3. rendered (synthetic widgets, Atlas definitions; NOT RUN where the checkout lacks them): design
 *    classes sit between Class and the dynamic classes; a variable option merges after *Style*;
 * 4. a component that declares no design-property widget type throws.
 */
import { afterEach, describe, expect, it } from "vitest";
import { Container, DESIGN_DEFINITIONS, resolveDesignProperties, definitionsFor, type DesignProperties } from "../../../src/components/index.ts";
import { readCompiledFileIfAny } from "../../../src/expr/compiled-files.ts";
import type { CompiledPage } from "../../../src/expr/compiled.ts";
import { render, type Rendered } from "../../golden/harness.ts";
import { notHere } from "../support/not-here.ts";
import { cfg, corpus, defs } from "./helpers.ts";

interface ModelWidget {
  $Type: string;
  name: string;
  widgetId?: string;
  appearance: { class: string; style: string; designProperties: Record<string, unknown> };
}

/** The design-property widget type of a model widget (the definitions' key). */
const TYPE: Record<string, string> = {
  Pages$DivContainer: "DivContainer",
  Pages$DynamicText: "DynamicText",
  Pages$ActionButton: "Button",
  Pages$ListView: "ListView",
  Pages$Label: "Label",
  Pages$DataView: "DataView",
  Pages$GroupBox: "GroupBox",
  Pages$StaticImageViewer: "StaticImageViewer",
  Pages$TextBox: "TextBox",
  Pages$DatePicker: "DatePicker",
  Pages$TextArea: "TextArea",
};
const designType = (w: ModelWidget) => (w.$Type === "CustomWidgets$CustomWidget" ? w.widgetId : TYPE[w.$Type]);

const compiledCache = new Map<string, CompiledPage | undefined>();
function compiledPage(page: string): CompiledPage | undefined {
  if (!compiledCache.has(page)) compiledCache.set(page, readCompiledFileIfAny(cfg.deploymentWeb, `pages/${page}.js`));
  return compiledCache.get(page);
}

/** The static class string the compiler wrote for a widget (`class={"…"}` or DynamicClassProperty's staticClasses). */
function compiledStaticClass(page: CompiledPage, widgetId: string): string | undefined {
  const el = page.byId.get(widgetId) ?? page.byId.get(`${widgetId}$formGroup`);
  const cls = el?.props.class as unknown;
  if (typeof cls === "string") return cls;
  if (cls && typeof cls === "object" && (cls as { $call?: string }).$call === "DynamicClassProperty") return String((cls as { arg: { staticClasses: string } }).arg.staticClasses);
  return undefined;
}

/** The classes the compiler adds after the model's: a data view's form orientation. */
function compilerClasses(w: ModelWidget): string[] {
  return w.$Type === "Pages$DataView" ? ["form-horizontal", "form-vertical"] : [];
}

/** Every design-property widget of a named corpus page the build compiled, once per page and widget. */
function widgetsWithDesign(): Array<{ file: string; page: string; w: ModelWidget }> {
  const out: Array<{ file: string; page: string; w: ModelWidget }> = [];
  const seen = new Set<string>();
  for (const f of corpus.files) {
    if (!f.page || f.kind !== "page") continue;
    const compiled = compiledPage(f.page);
    if (!compiled) continue;
    const walk = (v: unknown) => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (v && typeof v === "object") {
        const o = v as Record<string, unknown>;
        const a = o.appearance as ModelWidget["appearance"] | undefined;
        if (typeof o.name === "string" && o.$Type !== "Pages$LayoutGrid" && a && a.designProperties && Object.keys(a.designProperties).length > 0) {
          const w = o as unknown as ModelWidget;
          const key = `${f.page}.${w.name}`;
          if (designType(w) && !seen.has(key) && compiledStaticClass(compiled, `p.${key}`) !== undefined) {
            seen.add(key);
            out.push({ file: f.path, page: f.page!, w });
          }
        }
        Object.values(o).forEach(walk);
      }
    };
    walk(f.json);
  }
  return out;
}

const WIDGETS = widgetsWithDesign();
const NONE = "no corpus page of this app that the build compiled has a widget with design properties";

describe("golden: this app's design-property widgets vs the compiled pages", () => {
  it("finds design-property widgets on the compiled corpus pages", (ctx) => {
    if (WIDGETS.length === 0) return notHere(ctx, NONE);
    expect(WIDGETS.length).toBeGreaterThan(0);
  });

  for (const { file, page, w } of WIDGETS) {
    it(`${page}.${w.name} (${file}): ${JSON.stringify(w.appearance.designProperties)}`, () => {
      const compiled = compiledPage(page)!;
      const r = resolveDesignProperties(w.appearance.designProperties as DesignProperties, designType(w)!, defs);
      // What is checked is the design-property rule, not the rest of the widget's model: a corpus file
      // may be older than the build in its Class or Style, so those are not compared. The compiled
      // class is `mx-name-{name}`, then Class, then the design classes in key order (each once: the
      // compiler drops a design class Class already has), then the compiler's own classes.
      const formGroupType = /^mx-(textbox|datepicker|textarea|combobox|checkbox|radiobuttons|referenceselector)$/;
      const compilerOwn = new Set(compilerClasses(w));
      const tokens = (compiledStaticClass(compiled, `p.${page}.${w.name}`) ?? "").split(/\s+/).filter((c) => c && !formGroupType.test(c) && !compilerOwn.has(c));
      expect(tokens[0]).toBe(`mx-name-${w.name}`);
      const design = [...new Set(r.classes.split(/\s+/).filter(Boolean))];
      const at = design.map((c) => tokens.lastIndexOf(c));
      expect(design.filter((_, k) => at[k]! < 0), `the design classes ${r.classes} are all in ${tokens.join(" ")}`).toEqual([]);
      // A design class the widget's Class already has is written once, in Class's place.
      const own = new Set((w.appearance.class ?? "").split(/\s+/).filter(Boolean));
      const after = design.filter((c) => !own.has(c));
      expect(tokens.slice(tokens.length - after.length), "the design classes close the static class, in key order").toEqual(after);
      const el = compiled.byId.get(`p.${page}.${w.name}`) ?? compiled.byId.get(`p.${page}.${w.name}$formGroup`);
      expect((el!.props.style as Record<string, string> | undefined) ?? {}).toMatchObject(r.style);
    });
  }

  it("the browser's definitions (import.meta.glob through @checkout) are the Node loader's", () => {
    expect(JSON.stringify(DESIGN_DEFINITIONS)).toBe(JSON.stringify(defs));
  });
});

let mounted: Rendered | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
});

const defines = (type: string, name: string) => definitionsFor(defs, type).some((d) => d.name === name);

describe("rendered: the library components place the design classes and style", () => {
  it("design classes sit between Class and the dynamic classes", async (ctx) => {
    if (!defines("DivContainer", "Card style")) return notHere(ctx, "the checkout defines no Atlas \"Card style\" for a container");
    const card = resolveDesignProperties({ "Card style": true }, "DivContainer", defs).classes;
    mounted = await render(<Container name="c" class="k" dynamicClass="'dyn'" designProperties={{ "Card style": true }} />);
    expect(mounted.container.firstElementChild!.getAttribute("class")).toBe(`mx-name-c k ${card} dyn`);
  });

  it("a variable option merges after *Style*", async (ctx) => {
    if (!defines("DivContainer", "Item gap")) return notHere(ctx, "the checkout defines no Atlas \"Item gap\" for a container");
    const r = resolveDesignProperties({ "Item gap": "Small" }, "DivContainer", defs);
    mounted = await render(<Container name="c" style={{ color: "red", gap: "8px" }} designProperties={{ "Item gap": "Small" }} />);
    const el = mounted.container.firstElementChild as HTMLElement;
    expect(el.style.getPropertyValue("color")).toBe("red");
    for (const [k, v] of Object.entries(r.style)) expect(el.style.getPropertyValue(k)).toBe(v);
    expect(Object.keys(r.style).length).toBeGreaterThan(0);
  });

  it("a component that declares no design-property widget type throws", async () => {
    // The ScrollContainer: the layouts own it.
    const { ScrollContainer } = await import("../../../src/layouts/index.ts");
    await expect(render(<ScrollContainer name="g" centerRegion={{}} designProperties={{ "Card style": "Single" }} />)).rejects.toThrow(/does not declare a design-property widget type/);
  });
});
