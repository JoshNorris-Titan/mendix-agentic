/**
 * P1 — the ONE database-read seam (src/data/read-policy.ts) under BOTH policies: the policy in force,
 * the seam itself, and (on a built app) the runtime's Pages$DatabaseSource / XPath list sources and an
 * in-memory data view going through it. The runtime cases are in ./read-policy.cases.ts.
 *
 * The acceptance line "an uncommitted change does not appear in a database-sourced list" holds under
 * "committed" (D6 as written). Under "membership-committed-values-working" (what P1 step 0 measured
 * against a running app) a changed object shows its working values — but a new one is still not listed,
 * and membership, constraint and order still come from the committed values.
 *
 * Suite test (SPB-172): split from Titan Time's test/P1/read-policy.test.tsx, whose whole-page check
 * (one of its pages, a changed-but-uncommitted week) stays in its own file. Nothing is picked from the
 * app: everything runs on the synthetic app in ./sample.ts, the same in every mirror. The runtime cases
 * need the app's build (the runtime reads the build's system texts) and are NOT RUN without one.
 */
import { describe, expect, it, vi } from "vitest";
import type { Dataset } from "../../../src/data/dataset.ts";
import { databaseRetrieve, DATABASE_READ_POLICIES, DATABASE_READ_POLICY } from "../../../src/data/read-policy.ts";
import type { MirrorObject } from "../../../src/data/store.ts";
import { createWorld } from "../../../src/data/world.ts";
import { casesWhenBuilt } from "../S4/build.ts";
import { dirtyWorld, name } from "./read-policy.world.ts";
import { SAMPLE_DATASET } from "./sample.ts";

// The synthetic `Sample` module (./sample.ts) next to the app's own domain model and enumerations.
vi.mock("../../../fixtures/domain/index.ts", async (orig) => (await import("./sample.ts")).withSampleDomain(await orig()));
vi.mock("../../../fixtures/data/enumerations.json", async (orig) => (await import("./sample.ts")).withSampleEnumerations(await orig()));

describe("the policy in force is the one measured against the running app", () => {
  // P1 step 0, settled 2026-09-15 against a running app (the header of src/data/read-policy.ts): an
  // XPath retrieve matches on the DATABASE values but hands back the client's own object, unsaved
  // changes included; a never-committed object is not listed. So D6 as written ("committed only") is
  // right about membership and wrong about values.
  it(`DATABASE_READ_POLICY is "membership-committed-values-working"`, () => {
    expect(DATABASE_READ_POLICY).toBe("membership-committed-values-working");
    expect(DATABASE_READ_POLICIES).toEqual(["committed", "membership-committed-values-working"]);
    expect(createWorld(SAMPLE_DATASET as unknown as Dataset).databaseReadPolicy).toBe("membership-committed-values-working");
  });
});

describe("the seam: databaseRetrieve", () => {
  it('"committed": the committed version of each member — the unsaved name and the new object are not there', () => {
    const w = dirtyWorld("committed");
    const list = databaseRetrieve(w.objects, { entity: "Sample.Customer" }, "committed");
    expect(list.map((o) => o.$id)).toEqual(["cust-zenith", "cust-acme", "cust-meridian"]);
    expect(list.map((o) => o.CompanyName)).toEqual(["Zenith Industries", "Acme Corp", "Meridian Labs"]);
  });

  it('"membership-committed-values-working": the same members, their working values; still no new object', () => {
    const w = dirtyWorld("membership-committed-values-working");
    const list = databaseRetrieve(w.objects, { entity: "Sample.Customer" }, "membership-committed-values-working");
    expect(list.map((o) => o.$id)).toEqual(["cust-zenith", "cust-acme", "cust-meridian"]);
    expect(list.map((o) => name(o, w))).toEqual(["Zenith (unsaved)", "Acme Corp", "Meridian Labs"]);
  });

  for (const policy of DATABASE_READ_POLICIES) {
    it(`${policy}: the constraint and the order are evaluated on the committed values`, () => {
      const w = dirtyWorld(policy);
      const byName = (list: readonly MirrorObject[], view: { value(o: MirrorObject, a: string): unknown }) =>
        [...list].sort((a, b) => String(view.value(a, "CompanyName")).localeCompare(String(view.value(b, "CompanyName"))));
      const unsaved = databaseRetrieve(w.objects, { entity: "Sample.Customer", where: (o, v) => v.value(o, "CompanyName") === "Zenith (unsaved)" }, policy);
      expect(unsaved, "the unsaved value matches nothing").toEqual([]);
      const committed = databaseRetrieve(w.objects, { entity: "Sample.Customer", where: (o, v) => v.value(o, "CompanyName") === "Zenith Industries" }, policy);
      expect(committed.map((o) => o.$id)).toEqual(["cust-zenith"]);
      // An unsaved rename to "Aardvark" must not move it first: the order is the committed names'.
      w.objects.set("cust-zenith", "CompanyName", "Aardvark");
      expect(databaseRetrieve(w.objects, { entity: "Sample.Customer", sort: byName }, policy).map((o) => o.$id)).toEqual(["cust-acme", "cust-meridian", "cust-zenith"]);
    });

    it(`${policy}: after commit the change and the new object are listed; a microflow's own commits are seen at once`, () => {
      const w = dirtyWorld(policy);
      w.objects.commit();
      const list = databaseRetrieve(w.objects, { entity: "Sample.Customer" }, policy);
      expect(list.map((o) => name(o, w))).toEqual(["Zenith (unsaved)", "Acme Corp", "Meridian Labs", "Brand New Co"]);
    });
  }
});

await casesWhenBuilt("the runtime: Pages$DatabaseSource and its XPath constraint go through the seam", () => import("./read-policy.cases.ts"));
