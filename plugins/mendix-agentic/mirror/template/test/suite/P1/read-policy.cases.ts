/**
 * The runtime cases of read-policy.test.ts, which loads this file only when the app has a build (the
 * runtime reads the build's system texts). On the synthetic app in ./sample.ts.
 *
 * The runtime's Pages$DatabaseSource and its XPath constraint go through the database-read seam; an
 * in-memory read (a data view on the page parameter) sees the working value under either policy.
 */
import { describe, expect, it } from "vitest";
import type { ObjectScope, WidgetRef } from "../../../src/context.ts";
import { DATABASE_READ_POLICIES } from "../../../src/data/read-policy.ts";
import { createRuntime } from "../../../src/data/runtime.ts";
import type { MirrorWorld } from "../../../src/data/world.ts";
import { dirtyWorld, POLICY_DATA } from "./read-policy.world.ts";
import { CONSULTANT, SAMPLE_PAGE } from "./sample.ts";

const widget: WidgetRef = { name: "listCustomers", widgetId: `p.${SAMPLE_PAGE}.listCustomers` };
const customers = (xpath = "") => ({
  $Type: "Pages$DatabaseSource",
  entityRef: { $Type: "DomainModels$DirectEntityRef", entity: "Sample.Customer" },
  sortBar: { sortItems: [{ attributeRef: { attribute: "Sample.Customer.CompanyName" }, sortDirection: "Ascending" }] },
  xPathConstraint: xpath,
});

describe("the runtime: Pages$DatabaseSource and its XPath constraint go through the seam", () => {
  const listed = (w: MirrorWorld, xpath?: string) => {
    const rt = createRuntime({ page: SAMPLE_PAGE, role: CONSULTANT, dataset: POLICY_DATA, world: w });
    const scopes = rt.resolver.list({ dataSource: customers(xpath), widget, scope: undefined });
    const shown = (s: ObjectScope) =>
      rt.resolver.attribute({ attribute: "Sample.Customer.CompanyName", formattingInfo: undefined, widget, scope: s, raw: undefined }).displayValue;
    return { names: scopes.map(shown), registry: rt.registry };
  };

  it('"committed": the list shows the committed names, sorted by them; the new customer is not listed', () => {
    const r = listed(dirtyWorld("committed"));
    expect(r.names).toEqual(["Acme Corp", "Meridian Labs", "Zenith Industries"]);
    expect(r.registry.size).toBe(0);
  });

  it('"membership-committed-values-working": the working names, in the committed order; the new customer is not listed', () => {
    expect(listed(dirtyWorld("membership-committed-values-working")).names).toEqual(["Acme Corp", "Meridian Labs", "Zenith (unsaved)"]);
  });

  for (const policy of DATABASE_READ_POLICIES) {
    it(`${policy}: an XPath constraint on the unsaved value matches nothing until it is committed`, () => {
      const w = dirtyWorld(policy);
      expect(listed(w, "[CompanyName = 'Zenith (unsaved)']").names).toEqual([]);
      w.objects.commit();
      expect(listed(w, "[CompanyName = 'Zenith (unsaved)']").names).toEqual(["Zenith (unsaved)"]);
    });
  }

  it("an in-memory read (a data view on the page parameter) sees the working value under either policy", () => {
    for (const policy of DATABASE_READ_POLICIES) {
      const w = dirtyWorld(policy);
      const rt = createRuntime({ page: SAMPLE_PAGE, role: CONSULTANT, dataset: POLICY_DATA, world: w });
      const dv = rt.resolver.object({
        dataSource: { $Type: "Pages$DataViewSource", entityRef: { entity: "Sample.Customer" }, sourceVariable: { pageParameter: "Customer" } },
        widget: { name: "dataView1", widgetId: `p.${SAMPLE_PAGE}.dataView1` },
        scope: undefined,
      });
      expect(rt.resolver.attribute({ attribute: "Sample.Customer.CompanyName", formattingInfo: undefined, widget, scope: dv, raw: undefined }).displayValue, policy).toBe("Zenith (unsaved)");
    }
  });
});
