/**
 * Gate 3 R2 — a pluggable widget's attribute is formatted by the client's DEFAULT formatter.
 *
 * No compiled ListAttributeProperty carries a `formatting` (none in deployment/web/pages/*.js), so
 * the client builds the attribute's formatter with `createFormatterByType(type, …, {})` and a list
 * attribute's `displayValue` is `formatter.format(value)` (install mendix/ListAttributeProperty.js):
 * a Decimal 520 is "520" and 7.5 is "7.5" (DefaultNumberFormatter({ groupDigits: false })) — the
 * mirror showed "520.00", the 2-decimal default of a core input's Pages$FormattingInfo.
 *
 * ORACLE: the client's own formatter (found by name in whichever Mendix version the app uses,
 * ../S4/client-chunks.ts; the client initialised by ./client-env.ts, with the enumerations the mirror reads), over the same values — for
 * every attribute of every object of the synthetic System dataset (./world.ts) and of the app's own
 * sample data, and for a set of edge values per attribute type. The mirror side is the adapter's
 * ListAttributeValue / AttributeMetaData (src/components/composites/values.ts) over the DataResolver.
 *
 * What it formats is picked from this app's domain by attribute TYPE: System's members give String,
 * Boolean, Integer, Long and DateTime in every app; a Decimal and an Enumeration attribute come from
 * the app's own modules, and their cases are NOT RUN where the domain has none.
 */
import Big from "big.js";
import { describe, expect, it, type TestContext } from "vitest";
import { attributeMetaData, ItemRegistry, listAttribute } from "../../../src/components/composites/values.ts";
import { appDomain, createRuntime, SAMPLE_DATA, type Dataset } from "../../../src/data/index.ts";
import type { AttributeInfo } from "../../../src/data/domain.ts";
import { ENUMERATIONS } from "../../../src/data/enumerations.ts";
import "./client-env.ts";
import { clientExports } from "../S4/client-chunks.ts";
import { notHere } from "../support/not-here.ts";
import { PAGE, ROLE, WORLD } from "./world.ts";

const { createFormatterByType } = await clientExports(["createFormatterByType"]);
const CLIENT_TYPE: Readonly<Record<string, string>> = { Enumeration: "Enum" };
const clientFormatter = (info: AttributeInfo): { format(v: unknown): string; type?: string; config?: unknown } =>
  createFormatterByType(CLIENT_TYPE[info.kind] ?? info.kind, () => info.enumeration, {});
const ENUMS = ENUMERATIONS;

/** The first attribute of `kind` in the app's domain (System's members last), qualified, or undefined. */
function attributeOfKind(kind: string, accept: (info: AttributeInfo) => boolean = () => true): string | undefined {
  const entities = [...appDomain().entities.values()].sort((a, b) => Number(!!a.builtin) - Number(!!b.builtin));
  for (const e of entities) {
    for (const info of e.attributes.values()) if (info.kind === kind && accept(info)) return `${e.qualifiedName}.${info.name}`;
  }
  return undefined;
}

const DECIMAL = attributeOfKind("Decimal");
const ENUMERATION = attributeOfKind("Enumeration", (info) => !!info.enumeration && (ENUMS[info.enumeration]?.length ?? 0) > 0);

/** The edge values per attribute type; Enumeration's are its first two keys (from the app's enumerations). */
const EDGE_VALUES: Readonly<Record<string, () => unknown[]>> = {
  Decimal: () => [new Big("520"), new Big("7.5"), new Big("0.1"), new Big("-1234.5"), new Big("0"), new Big("1234567.891"), undefined],
  Integer: () => [new Big("520"), new Big("7"), new Big("0"), new Big("-1234"), new Big("1234567"), undefined],
  Long: () => [new Big("520"), new Big("0"), new Big("-1234"), new Big("123456789012"), undefined],
  DateTime: () => [new Date(2026, 8, 6), new Date(2026, 0, 31, 23, 59), undefined],
  Enumeration: () => [...ENUMS[appDomain().attributeByQualifiedName(ENUMERATION!)!.info.enumeration!]!.slice(0, 2).map((v) => v.value), undefined],
  String: () => ["Ada", "", undefined],
  Boolean: () => [true, false, undefined],
};

/** The attribute each type's cases use, or undefined (→ NOT RUN) where the app's domain has none. */
const BY_KIND: Readonly<Record<string, string | undefined>> = {
  Decimal: DECIMAL,
  Integer: attributeOfKind("Integer"),
  Long: attributeOfKind("Long"),
  DateTime: attributeOfKind("DateTime"),
  Enumeration: ENUMERATION,
  String: attributeOfKind("String"),
  Boolean: attributeOfKind("Boolean"),
};

function attributeFor(ctx: TestContext, kind: string): string {
  const attribute = BY_KIND[kind];
  if (!attribute) notHere(ctx, `this app's domain has no ${kind} attribute${kind === "Enumeration" ? " whose enumeration the mirror has values for" : ""}`);
  return attribute!;
}

/** Every attribute of every object in `data` whose entity the domain knows: mirror display text vs the client's. */
function compareAll(data: Dataset): { diffs: string[]; compared: number } {
  const parts = createRuntime({ page: PAGE, role: ROLE, dataset: data });
  const widget = { name: "dg", widgetId: `p.${PAGE}.dg` };
  const diffs: string[] = [];
  let compared = 0;
  for (const [entity, objects] of Object.entries(data.objects)) {
    const e = appDomain().entity(entity);
    if (!e) continue;
    for (const info of e.attributes.values()) {
      if (info.kind === "Binary" || info.kind === "HashString") continue;
      const qualified = `${entity}.${info.name}`;
      const reg = new ItemRegistry();
      const la = listAttribute({ attribute: qualified, resolver: parts.resolver, widget, dataSourceKey: `r2/${qualified}` }, reg) as {
        get(i: unknown): { displayValue: string };
      };
      objects.forEach((raw, i) => {
        const o = parts.store.require(raw.$id);
        const mirror = la.get(reg.add({ object: o }, i)).displayValue;
        const client = clientFormatter(info).format(parts.store.value(o, info.name));
        compared++;
        if (mirror !== client) diffs.push(`${raw.$id}.${info.name} (${info.kind}): mirror ${JSON.stringify(mirror)}, client ${JSON.stringify(client)}`);
      });
    }
  }
  return { diffs, compared };
}

describe("R2 list attributes: the mirror's display text is the client's default formatter's", () => {
  const parts = createRuntime({ page: PAGE, role: ROLE, dataset: WORLD });
  const widget = { name: "dg", widgetId: `p.${PAGE}.dg` };

  it("the reviewer's case: a Decimal 520 → \"520\" (was \"520.00\")", (ctx) => {
    const attribute = attributeFor(ctx, "Decimal");
    const { entity, info } = appDomain().attributeByQualifiedName(attribute)!;
    const data: Dataset = { ...WORLD, objects: { ...WORLD.objects, [entity]: [{ $id: "r2-dec", [info.name]: 520 }] } };
    const p = createRuntime({ page: PAGE, role: ROLE, dataset: data });
    const reg = new ItemRegistry();
    const item = reg.add({ object: p.store.require("r2-dec") }, 0);
    const la = listAttribute({ attribute, resolver: p.resolver, widget, dataSourceKey: "r2" }, reg) as {
      get(i: unknown): { displayValue: string; value: unknown };
    };
    const v = la.get(item);
    expect(v.displayValue).toBe(clientFormatter(info).format(v.value));
    expect(v.displayValue).toBe("520");
  });

  it("every attribute of every object of the synthetic System dataset", () => {
    const { diffs, compared } = compareAll(WORLD);
    expect(diffs).toEqual([]);
    expect(compared).toBeGreaterThan(20);
  });

  it("every attribute of every object of this app's sample data", (ctx) => {
    const { diffs, compared } = compareAll(SAMPLE_DATA);
    if (!compared) notHere(ctx, "this app's sample data (fixtures/data/sample.json) has no object of an entity in its domain");
    expect(diffs).toEqual([]);
  });

  for (const kind of Object.keys(EDGE_VALUES)) {
    it(`edge values of a ${kind} attribute, through the widget's formatter (AttributeMetaData.formatter.format)`, (ctx) => {
      const attribute = attributeFor(ctx, kind);
      const info = appDomain().attributeByQualifiedName(attribute)!.info;
      const md = attributeMetaData({ attribute, resolver: parts.resolver, widget, dataSourceKey: `r2e/${attribute}` }) as { formatter: { format(v: unknown): string } };
      const diffs: string[] = [];
      for (const v of EDGE_VALUES[kind]!()) {
        const mirror = md.formatter.format(v);
        const client = clientFormatter(info).format(v);
        if (mirror !== client) diffs.push(`${attribute} ${String(v)}: mirror ${JSON.stringify(mirror)}, client ${JSON.stringify(client)}`);
      }
      expect(diffs).toEqual([]);
    });

    it(`the formatter's shape matches the client's for a ${kind} attribute (number / datetime types and configs; none for the rest)`, (ctx) => {
      const attribute = attributeFor(ctx, kind);
      const info = appDomain().attributeByQualifiedName(attribute)!.info;
      const md = attributeMetaData({ attribute, resolver: parts.resolver, widget, dataSourceKey: `r2s/${attribute}` }) as { formatter: { type?: string; config?: unknown } };
      const client = clientFormatter(info);
      expect({ type: md.formatter.type, config: md.formatter.config }, attribute).toEqual({ type: client.type, config: client.config });
    });
  }
});
