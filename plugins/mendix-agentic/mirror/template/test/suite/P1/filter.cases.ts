/**
 * The cases of filter.test.ts, which loads this file only when the app has a build (see there).
 *
 * P1 step 4 — a Data grid 2 / Gallery filter is APPLIED (src/data/filter.ts): the client's
 * FilterCondition, built here with the REAL `mendix/filters/builders` over attribute ids the mirror
 * registered as a widget's (src/components/composites/values.ts → attributeMetaData), becomes a
 * predicate; the runtime applies it in the same place as the data source's XPath constraint — for a
 * database source inside the one read seam, so it reads committed values like the rest of the query.
 *
 * Everything runs on the synthetic app in ./sample.ts (a `Sample` module, its enumeration, a dataset
 * and its page), not on this app's own domain model or sample data, so it is the same in every mirror.
 */
import Big from "big.js";
import { and, attribute, contains, dayGreaterThanOrEqual, empty, endsWith, equals, greaterThan, lessThanOrEqual, literal, not, notEqual, or, startsWith } from "mendix/filters/builders";
import { describe, expect, it } from "vitest";
import { attributeMetaData } from "../../../src/components/composites/values.ts";
import type { WidgetRef } from "../../../src/context.ts";
import { attributeNameOf } from "../../../src/data/attribute-ids.ts";
import type { Dataset } from "../../../src/data/dataset.ts";
import { createRuntime } from "../../../src/data/runtime.ts";
import type { MirrorObject } from "../../../src/data/store.ts";
import { createWorld } from "../../../src/data/world.ts";
import { filterPredicate, FilterUnsupportedError } from "../../../src/data/filter.ts";
import { CONSULTANT, SAMPLE_DATASET, SAMPLE_PAGE } from "./sample.ts";

const dataset = SAMPLE_DATASET as unknown as Dataset;

const PAGE = SAMPLE_PAGE;
const gallery: WidgetRef = { name: "galTimesheetHistory", widgetId: `p.${PAGE}.galTimesheetHistory` };
const rt = createRuntime({ page: PAGE, role: CONSULTANT, dataset });

/** A registered attribute id, as a filter widget gets it from its linked attribute. */
const id = (qualified: string) => attributeMetaData({ attribute: qualified, resolver: rt.resolver, widget: gallery, dataSourceKey: `${gallery.widgetId}/datasource` }).id as Parameters<typeof attribute>[0];
const status = attribute(id("Sample.Timesheet.Status"));
const start = attribute(id("Sample.Timesheet.StartDate"));
const total = attribute(id("Sample.Timesheet.TotalHours"));

const timesheets = rt.store.all("Sample.Timesheet").filter((t) => t["Sample.Timesheet_Account"] === "acct-marcus");
const matching = (condition: unknown) => {
  const p = filterPredicate(condition, attributeNameOf)!;
  return timesheets.filter((t) => p(t, rt.store)).map((t) => t.$id.replace("ts-marcus-", ""));
};

describe("FilterCondition → predicate", () => {
  it("no filter filters nothing", () => {
    expect(filterPredicate(undefined, attributeNameOf)).toBeUndefined();
  });

  it("equals / notEqual on an enumeration; `= empty` holds for an empty value", () => {
    expect(matching(equals(status, literal("Approved")))).toEqual(["0816"]);
    expect(matching(notEqual(status, literal("Approved")))).toEqual(["0906", "0830", "0823", "0809", "0802"]);
    expect(matching(equals(status, empty()))).toEqual(["0802"]);
  });

  it("and / or / not", () => {
    expect(matching(or(equals(status, literal("Draft")), equals(status, literal("Rejected"))))).toEqual(["0906", "0830"]);
    expect(matching(and(notEqual(status, literal("Draft")), greaterThan(total, literal(new Big(39)))))).toEqual(["0830", "0823", "0816", "0809"]);
    expect(matching(not(equals(status, literal("Draft"))))).toEqual(["0830", "0823", "0816", "0809", "0802"]);
  });

  it("ordered comparisons on numbers (0802 has no TotalHours: the default, 0) and on dates, by the day", () => {
    expect(matching(lessThanOrEqual(total, literal(new Big(28))))).toEqual(["0906", "0802"]);
    expect(matching(dayGreaterThanOrEqual(start, literal(new Date(2026, 7, 23, 17, 45))))).toEqual(["0906", "0830", "0823"]);
  });

  it("contains / starts-with / ends-with are case-insensitive", () => {
    const company = attribute(attributeMetaData({ attribute: "Sample.Customer.CompanyName", resolver: rt.resolver, widget: gallery, dataSourceKey: "p1/customers" }).id as Parameters<typeof attribute>[0]);
    const names = (c: unknown) => {
      const p = filterPredicate(c, attributeNameOf)!;
      return rt.store.all("Sample.Customer").filter((o) => p(o, rt.store)).map((o: MirrorObject) => o.$id);
    };
    expect(names(contains(company, literal("ZEN")))).toEqual(["cust-zenith"]);
    expect(names(startsWith(company, literal("acme")))).toEqual(["cust-acme"]);
    expect(names(endsWith(company, literal("LABS")))).toEqual(["cust-meridian"]);
  });

  it("an association filter is not reproduced: it throws, and the runtime marks the list", () => {
    expect(() => filterPredicate({ type: "function", name: "=", arg1: { type: "association", associationId: "assoc_1" }, arg2: { type: "literal", value: undefined } }, attributeNameOf)).toThrow(
      FilterUnsupportedError,
    );
  });
});

describe("the runtime applies a list's filter (ObjectRequest.filter)", () => {
  const source = { $Type: "CustomWidgets$CustomWidgetXPathSource", entityRef: { entity: "Sample.Timesheet" }, xPathConstraint: "[Sample.Timesheet_Account = '[%CurrentUser%]']" };

  it("on a database source, next to its XPath constraint", () => {
    const r = createRuntime({ page: PAGE, role: CONSULTANT, dataset });
    const ids = (filter?: unknown) => r.resolver.list({ dataSource: source, widget: gallery, scope: undefined, ...(filter ? { filter } : {}) }).map((s) => (s.object as MirrorObject).$id);
    expect(ids()).toHaveLength(6);
    expect(ids(equals(status, literal("Rejected")))).toEqual(["ts-marcus-0830"]);
    expect(r.registry.size).toBe(0);
  });

  it("as part of the query: it reads the COMMITTED values under the default policy", () => {
    const world = createWorld(dataset);
    world.objects.set("ts-marcus-0906", "Status", "Rejected"); // not committed
    const r = createRuntime({ page: PAGE, role: CONSULTANT, dataset, world });
    const rejected = equals(status, literal("Rejected"));
    expect(r.resolver.list({ dataSource: source, widget: gallery, scope: undefined, filter: rejected }).map((s) => (s.object as MirrorObject).$id)).toEqual(["ts-marcus-0830"]);
    world.objects.commit();
    const after = createRuntime({ page: PAGE, role: CONSULTANT, dataset, world });
    expect(after.resolver.list({ dataSource: source, widget: gallery, scope: undefined, filter: rejected }).map((s) => (s.object as MirrorObject).$id)).toEqual(["ts-marcus-0906", "ts-marcus-0830"]);
  });

  it("on a list from a sample binding, afterwards", () => {
    const r = createRuntime({ page: PAGE, role: CONSULTANT, dataset, bindings: { lvAll: ["ts-marcus-0906", "ts-marcus-0830", "ts-marcus-0816"] } });
    const out = r.resolver.list({ dataSource: { $Type: "Pages$MicroflowSource" }, widget: { name: "lvAll", widgetId: `p.${PAGE}.lvAll` }, scope: undefined, filter: notEqual(status, literal("Approved")) });
    expect(out.map((s) => (s.object as MirrorObject).$id)).toEqual(["ts-marcus-0906", "ts-marcus-0830"]);
  });

  it("an unsupported filter marks the list instead of guessing", () => {
    const r = createRuntime({ page: PAGE, role: CONSULTANT, dataset });
    const bad = { type: "function", name: "=", arg1: { type: "association", associationId: "assoc_1" }, arg2: { type: "literal", value: undefined } };
    expect(r.resolver.list({ dataSource: source, widget: gallery, scope: undefined, filter: bad })).toEqual([]);
    expect(r.registry.entries()[0]).toMatchObject({ kind: "dataSource", reason: "a filter on an association (assoc_1)" });
  });
});
