// @vitest-environment node
/**
 * P2 — the `.mpk` reader (translator/port/mpk.ts), which is where **W3**'s defaults come from.
 * Read against the real widgets in the configured checkout: no stubs. Badge and ProgressBar are the
 * two marketplace widgets W3 was measured on; a checkout without them reports those cases NOT RUN.
 */
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseWidgetXml, readMpkWidgetXml, type WidgetPropertyDef } from "../../../translator/port/mpk.ts";
import { pluggableTypeFindings, typeProperties } from "../../../translator/port/preflight.ts";
import { notHere } from "../support/not-here.ts";
import { BADGE, cfg, DATAGRID, fixture, PAGES, PROGRESS, repointed, widgetDefs } from "./helpers.ts";

const missing = (id: string) => (widgetDefs[id] ? undefined : `${id} has no .mpk in this checkout's widgets/`);

describe("the .mpk reader", () => {
  it("opens every .mpk in the checkout and finds the widgets the pages use", (ctx) => {
    const mpks = readdirSync(resolve(cfg.checkout, "widgets")).filter((f) => f.endsWith(".mpk"));
    expect(mpks.length).toBeGreaterThan(0);
    // Every .mpk holds at least one widget, so there are at least as many definitions as packages.
    expect(Object.keys(widgetDefs).length).toBeGreaterThanOrEqual(mpks.length);
    // Every pluggable widget the mirrored pages instantiate must have a definition.
    const used = new Set<string>();
    const visit = (v: unknown): void => {
      if (Array.isArray(v)) return v.forEach(visit);
      if (typeof v !== "object" || v === null) return;
      const o = v as Record<string, unknown>;
      if (o.$Type === "CustomWidgets$CustomWidget" && typeof o.widgetId === "string") used.add(o.widgetId);
      Object.values(o).forEach(visit);
    };
    for (const p of PAGES) visit(fixture(p));
    if (used.size === 0) return notHere(ctx, "no mirrored page instantiates a pluggable widget");
    expect([...used].filter((id) => widgetDefs[id] === undefined)).toEqual([]);
  });

  it("reads Badge's `type` default from its own XML (W3's Badge case)", (ctx) => {
    const why = missing(BADGE);
    if (why) return notHere(ctx, why);
    const def = widgetDefs[BADGE]!;
    expect(def.name).toBe("Badge");
    const type = def.properties.find((p) => p.key === "type")!;
    expect([type.type, type.defaultValue, type.enumerationValues]).toEqual(["enumeration", "badge", ["badge", "label"]]);
  });

  it("reads ProgressBar's `type` default from its own XML (W3's ProgressBar case)", (ctx) => {
    const why = missing(PROGRESS);
    if (why) return notHere(ctx, why);
    const def = widgetDefs[PROGRESS]!;
    const type = def.properties.find((p) => p.key === "type")!;
    expect([type.defaultValue, type.enumerationValues]).toEqual(["static", ["static", "dynamic", "expression"]]);
    // The properties `type: "expression"` hides — the ones W3 saw DROPPED on an identity write.
    for (const k of ["expressionCurrentValue", "expressionMinValue", "expressionMaxValue"]) expect(def.properties.some((p) => p.key === k)).toBe(true);
  });

  it("nests an `object` property's own properties, and Data Grid 2 has no property keyed `type`", (ctx) => {
    const why = missing(DATAGRID);
    if (why) return notHere(ctx, why);
    const dg = widgetDefs[DATAGRID]!;
    const columns = dg.properties.find((p) => p.key === "columns")!;
    expect(columns.type).toBe("object");
    expect(columns.properties?.length ?? 0).toBeGreaterThan(5);
    const keysOf = (list: readonly WidgetPropertyDef[] | undefined): string[] => (list ?? []).flatMap((p) => [p.key, ...keysOf(p.properties)]);
    expect(keysOf(dg.properties)).not.toContain("type");
  });

  it("parses a widget XML with comments, self-closing tags and entities", () => {
    const xml = [
      '<?xml version="1.0" encoding="utf-8" ?>',
      '<widget id="test.Widget" pluginWidget="true">',
      "  <name>A &amp; B</name>",
      "  <description />",
      "  <!-- a comment with <angle> brackets -->",
      "  <properties>",
      '    <propertyGroup caption="General">',
      '      <property key="type" type="enumeration" defaultValue="one">',
      "        <enumerationValues>",
      '          <enumerationValue key="one">One</enumerationValue>',
      '          <enumerationValue key="two">Two</enumerationValue>',
      "        </enumerationValues>",
      "      </property>",
      '      <property key="rows" type="object" isList="true">',
      "        <properties>",
      '          <propertyGroup caption="Row">',
      '            <property key="type" type="enumeration" defaultValue="plain" />',
      "          </propertyGroup>",
      "        </properties>",
      "      </property>",
      "    </propertyGroup>",
      "  </properties>",
      "</widget>",
    ].join("\n");
    const def = parseWidgetXml(xml)!;
    expect([def.id, def.name]).toEqual(["test.Widget", "A & B"]);
    expect(def.properties.map((p) => p.key)).toEqual(["type", "rows"]);
    expect(def.properties[0]!.defaultValue).toBe("one");
    expect(def.properties[1]!.isList).toBe(true);
    expect(def.properties[1]!.properties).toEqual([{ key: "type", type: "enumeration", defaultValue: "plain" }]);
  });

  it("readMpkWidgetXml skips package.xml and returns the widget XML", (ctx) => {
    const file = resolve(cfg.checkout, "widgets", "Badge.mpk");
    if (missing(BADGE)) return notHere(ctx, missing(BADGE)!);
    const xmls = readMpkWidgetXml(file);
    expect(xmls.length).toBe(1);
    expect(xmls[0]).toContain(`<widget id="${BADGE}"`);
    expect(xmls[0]).not.toContain("<package");
  });
});

describe("W3 — which pages hold a non-default pluggable `type`", () => {
  it("every `type` a mirrored page holds is judged against its own widget's XML default", (ctx) => {
    const found = PAGES.flatMap((p) => typeProperties(fixture(p), widgetDefs).map((f) => ({ ...f, page: p })));
    if (found.length === 0) return notHere(ctx, "no mirrored page holds a pluggable widget with a property keyed `type`");
    for (const f of found) {
      const def = widgetDefs[f.widgetId];
      if (!def) {
        expect(f.why, `${f.page} / ${f.widget}`).toBe("no-definition");
        continue;
      }
      // The XML's own default for this `type`, found by walking the definition along the pointer's keys.
      const keys = f.pointer.split("/object/").pop()!.split("/").filter((k) => !/^\d+$/.test(k));
      let list: readonly WidgetPropertyDef[] | undefined = def.properties;
      let d: WidgetPropertyDef | undefined;
      for (const k of keys) {
        d = list?.find((x) => x.key === k);
        list = d?.properties;
      }
      if (d?.defaultValue === undefined) expect(f.why, `${f.page} / ${f.widget}`).toBe("no-default");
      else expect([f.default, f.why], `${f.page} / ${f.widget}`).toEqual([d.defaultValue, f.value === d.defaultValue ? "default" : "non-default"]);
    }
    // …and only the ones not at their default are findings.
    for (const p of PAGES) expect(pluggableTypeFindings(fixture(p), widgetDefs), p).toEqual(typeProperties(fixture(p), widgetDefs).filter((f) => f.why !== "default"));
  });

  // Constructed: the first pluggable widget of a portable page is re-pointed at Badge or ProgressBar.
  const NO_WIDGET = "no portable mirrored page holds a pluggable widget to re-point";

  it("…and the check really does look: a Badge at its default is seen and passes", (ctx) => {
    if (missing(BADGE)) return notHere(ctx, missing(BADGE)!);
    const c = repointed(BADGE, "badge");
    if (!c) return notHere(ctx, NO_WIDGET);
    const seen = typeProperties(c.request, widgetDefs).filter((f) => f.widget === c.widget);
    expect(seen.map((f) => [f.widget, f.value, f.default, f.why])).toEqual([[c.widget, "badge", "badge", "default"]]);
    expect(pluggableTypeFindings(c.request, widgetDefs).filter((f) => f.widget === c.widget)).toEqual([]);
  });

  it("a ProgressBar whose `type` is expression is the finding", (ctx) => {
    if (missing(PROGRESS)) return notHere(ctx, missing(PROGRESS)!);
    const c = repointed(PROGRESS, "expression");
    if (!c) return notHere(ctx, NO_WIDGET);
    const findings = pluggableTypeFindings(c.request, widgetDefs).filter((f) => f.widget === c.widget);
    expect(findings.map((f) => [f.widget, f.value, f.default, f.why])).toEqual([[c.widget, "expression", "static", "non-default"]]);
  });

  it("a Badge whose `type` is label is a finding too, so only the widget id and its `type` decide", (ctx) => {
    if (missing(BADGE)) return notHere(ctx, missing(BADGE)!);
    const c = repointed(BADGE, "label");
    if (!c) return notHere(ctx, NO_WIDGET);
    const findings = pluggableTypeFindings(c.request, widgetDefs).filter((f) => f.widget === c.widget);
    expect(findings.map((f) => [f.widgetId, f.value, f.default])).toEqual([[BADGE, "label", "badge"]]);
  });
});
