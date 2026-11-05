/**
 * S8's translator change (grant b): the composites seed to their components, their `object`
 * keys mapped from each widget's own XML definitions (translator/specs.ts → compositeSpecs), and
 * a Datagrid's `columns` — a list of CustomWidgets$WidgetObject — seed to an array prop whose
 * items hold JSX (a column's `content` and `filter` widgets): the new `objects` rule
 * (translator/seed.ts, emit.ts, print.ts). `npm run roundtrip` proves the whole corpus still
 * round-trips; this file proves the pieces an EDIT depends on.
 *
 * The Datagrid cases run over a synthetic Data grid 2 (./historic.ts, ./fixtures/datagrid.historic.json):
 * attribute columns, header filters, tooltips and a container inside a column, under `Sample.*` names
 * no app needs. Nothing here needs a compiled oracle: every assertion is seed → TSX → emit against the
 * fixture's own JSON.
 */
import { describe, expect, it } from "vitest";
import { WIDGET_DEFINITIONS } from "../../../src/components/composites/definitions.ts";
import { COMPOSITES, emit, seed, specFor, type Rule } from "../../../translator/index.ts";
import { deepEqual, firstDifference, isPlainObject, type JsonValue } from "../../../translator/ir.ts";
import { prepareEdit } from "../../../translator/patch/edit.ts";
import { compareModels } from "../../../translator/patch/tree.ts";
import { findIn } from "./support.tsx";
import { HISTORIC_PAGE, historicPage, historicWidget } from "./historic.ts";

const PO = HISTORIC_PAGE;

/** The synthetic page around the grid (./historic.ts), and its seed. */
function seeded(page: string) {
  const json = historicPage() as JsonValue;
  return { json, s: seed(json, { page }) };
}

describe("composite specs come from the widget definitions", () => {
  it("every composite widget id has a spec, whose object keys are its XML properties (a text template's with `ct:`)", () => {
    for (const [widgetId, component] of Object.entries(COMPOSITES)) {
      const spec = specFor({ $Type: "CustomWidgets$CustomWidget", widgetId })!;
      expect(spec.component).toBe(component);
      const object = spec.keys.object as Extract<Rule, { t: "object" }>;
      const expected = WIDGET_DEFINITIONS[widgetId]!.properties.map((p) => (p.type === "textTemplate" ? `ct:${p.key}` : p.key));
      expect(Object.keys(object.keys)).toEqual(expected);
      expect(object.strict).toBe(true);
    }
  });

  it("the Combobox also carries its system properties Label and Editability, outside `object`", () => {
    const spec = specFor({ $Type: "CustomWidgets$CustomWidget", widgetId: "com.mendix.widget.web.combobox.Combobox" })!;
    expect(Object.keys(spec.keys)).toEqual(expect.arrayContaining(["ct:labelTemplate", "editable", "conditionalEditabilitySettings"]));
  });
});

describe("a Datagrid's columns: an array prop with JSX in its items", () => {
  it("seeds each column as an object; content and filter widgets as elements inside it", () => {
    const { s } = seeded(PO);
    expect(s.tsx).toMatch(/columns=\{\[\n\s+\{\n\s+showContentAs: "attribute",\n\s+attribute: "Sample\.Project\.Name",/);
    expect(s.tsx).toMatch(/filter: \(\n\s+<DatagridTextFilter\n\s+name="textFilter1"/);
    expect(s.tsx).toMatch(/content: \(\n\s+<Container name="cntPOG2"/);
    const tpl = JSON.stringify(s.sidecar.dataGrid2_1);
    expect(tpl).toContain('{"$tsx":"columns.0.header","as":"caption"}');
    expect(tpl).toContain('{"$tsx":"columns.1.content","as":"widgets"}');
    expect(tpl).toContain('{"$tsx":"columns.1.filter","as":"widgets"}');
  });

  it("an edited column header emits exactly that change", () => {
    const { json, s } = seeded(PO);
    const tsx = s.tsx.replace('header: "Name",', 'header: "Project name",');
    expect(tsx).not.toBe(s.tsx);
    const out = emit(tsx, JSON.parse(JSON.stringify(s.sidecar))).json;
    const d = firstDifference(out, json);
    expect(d?.path).toMatch(/\.object\.columns\[0\]\.ct:header\.t:template\.translations\[0\]\.text$/);
    expect(d?.a).toBe("Project name");
    // …and nothing else: patching the one value back makes them equal
    const grid = findIn(out, (o) => o.name === "dataGrid2_1") as Record<string, JsonValue>;
    const col = ((grid.object as Record<string, JsonValue>).columns as Array<Record<string, JsonValue>>)[0]!;
    ((col["ct:header"] as Record<string, JsonValue>)["t:template"] as { translations: Array<{ text: string }> }).translations[0]!.text = "Name";
    expect(deepEqual(out, json)).toBe(true);
  });

  it("a key the model's column does not have is an error, not silently lost", () => {
    const { s } = seeded(PO);
    const tsx = s.tsx.replace('header: "Name",', 'header: "Name",\n                    notAProperty: 1,');
    expect(() => emit(tsx, JSON.parse(JSON.stringify(s.sidecar)))).toThrow(/columns has a value no sidecar hole reads \(columns\.0\.notAProperty\)/);
  });

  it("a DEFINED property the model's column does not store yet (a Dynamic cell class) is added, in definition order (ST-04)", () => {
    const { json, s } = seeded(PO);
    const expr = "'sample-status-cell sample-status--' + getKey($currentObject/Status)";
    const tsx = s.tsx.replace('header: "Name",', `header: "Name",\n                    columnClass: ${JSON.stringify(expr)},`);
    expect(tsx).not.toBe(s.tsx);
    const out = emit(tsx, JSON.parse(JSON.stringify(s.sidecar))).json;
    const grid = findIn(out, (o) => o.name === "dataGrid2_1") as Record<string, JsonValue>;
    const col = ((grid.object as Record<string, JsonValue>).columns as Array<Record<string, JsonValue>>)[0]!;
    expect(col.columnClass).toBe(expr);
    // where the model stores it: after `alignment`, before `wrapText` (the widget XML's order)
    const keys = Object.keys(col);
    expect(keys.indexOf("columnClass")).toBe(keys.indexOf("alignment") + 1);
    expect(keys.indexOf("wrapText")).toBe(keys.indexOf("columnClass") + 1);
    // …and nothing else moved: without the new key the page is the model again
    delete col.columnClass;
    expect(deepEqual(out, json)).toBe(true);
  });

  it("an empty caption stays in the TSX (`tooltip: \"\"`); removing the prop removes the model key — the compiler then uses the XML default", () => {
    const { json, s } = seeded(PO);
    expect(s.tsx).toContain('tooltip: "",');
    const out = emit(s.tsx.replace('tooltip: "",', ""), JSON.parse(JSON.stringify(s.sidecar))).json;
    const col0 = (((findIn(out, (o) => o.name === "dataGrid2_1") as Record<string, JsonValue>).object as Record<string, JsonValue>).columns as JsonValue[])[0];
    expect(isPlainObject(col0) && "ct:tooltip" in col0).toBe(false);
    expect(firstDifference(out, json)?.path).toMatch(/columns\[0\]\.ct:tooltip$/);
  });

  it("S7's edit sees a class change on a widget INSIDE a column as that widget's own change", () => {
    const { json, s } = seeded(PO);
    const tsx = s.tsx.replace('<Container name="cntPOG2" class="sample-stack sample-page"', '<Container name="cntPOG2" class="sample-stack sample-page sample-gap-s"');
    expect(tsx).not.toBe(s.tsx);
    const edited = prepareEdit({ page: PO, baseline: json, tsx, tsxFile: "edited.tsx" });
    expect(edited.refusals).toEqual([]);
    const diff = compareModels(json, edited.editedForDiff!);
    expect(diff.props.map((p) => `${p.widget}${p.path}`)).toEqual(["cntPOG2/appearance/class"]);
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
  });
});

describe("a composite's attribute property carries an association path (M5 P3 closed this gap)", () => {
  it("an attribute reached through an association (`entityRef`) stays a Datagrid column, and round-trips", () => {
    const grid = historicWidget("dataGrid2_1") as Record<string, JsonValue>;
    const col = ((grid.object as Record<string, JsonValue>).columns as Array<Record<string, JsonValue>>)[0]!;
    const entityRef = { $Type: "DomainModels$IndirectEntityRef", steps: [{ $Type: "DomainModels$EntityRefStep", association: "Sample.Project_Customer", destinationEntity: "Sample.Customer" }] };
    col.attribute = { $Type: "DomainModels$AttributeRef", entityRef, attribute: "Sample.Customer.CompanyName" };
    const s = seed(grid);
    // §3i's first coverage gap, and the reason every Data grid 2 whose column reaches an attribute through an association
    // were unmodelled: the codec now carries the steps beside the attribute name.
    expect(s.root.name).toBe("Datagrid");
    expect(s.report.refused).toEqual([]);
    expect(s.tsx).toContain(`attribute: {
            attribute: "Sample.Customer.CompanyName",`);
    expect(emit(s.tsx, JSON.parse(JSON.stringify(s.sidecar))).json).toEqual(grid);
  });

  it("an attribute reference with a key beyond $Type/entityRef/attribute is still refused", () => {
    const grid = historicWidget("dataGrid2_1") as Record<string, JsonValue>;
    const col = ((grid.object as Record<string, JsonValue>).columns as Array<Record<string, JsonValue>>)[0]!;
    col.attribute = { $Type: "DomainModels$AttributeRef", attribute: "Sample.Customer.CompanyName", somethingNew: true } as unknown as JsonValue;
    const s = seed(grid);
    expect(s.root.name).toBe("Unmodelled");
    expect(s.report.refused[0]).toMatchObject({ widget: "dataGrid2_1", type: "com.mendix.widget.web.datagrid.Datagrid" });
    expect(emit(s.tsx, JSON.parse(JSON.stringify(s.sidecar))).json).toEqual(grid);
  });
});
