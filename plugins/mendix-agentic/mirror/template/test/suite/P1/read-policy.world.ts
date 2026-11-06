/**
 * The world read-policy.test.ts and read-policy.cases.ts read: the synthetic app (./sample.ts) with one
 * changed-but-uncommitted customer and one new customer, under a given database read policy. Its page
 * also takes `Customer` (cust-zenith), for the in-memory data view.
 */
import type { Dataset } from "../../../src/data/dataset.ts";
import type { DatabaseReadPolicy } from "../../../src/data/read-policy.ts";
import type { MirrorObject } from "../../../src/data/store.ts";
import { createWorld, type MirrorWorld } from "../../../src/data/world.ts";
import { SAMPLE_DATASET, SAMPLE_PAGE } from "./sample.ts";

/** The synthetic dataset, its page also taking the customer the data view shows. */
export const POLICY_DATA = {
  ...SAMPLE_DATASET,
  pages: { [SAMPLE_PAGE]: { parameters: { ...SAMPLE_DATASET.pages[SAMPLE_PAGE].parameters, Customer: "cust-zenith" } } },
} as unknown as Dataset;

/** A world with one changed-but-uncommitted customer and one new customer. */
export function dirtyWorld(policy: DatabaseReadPolicy): MirrorWorld {
  const world = createWorld(POLICY_DATA, { databaseReadPolicy: policy });
  world.objects.set("cust-zenith", "CompanyName", "Zenith (unsaved)");
  world.objects.create("Sample.Customer", { CompanyName: "Brand New Co" });
  return world;
}

export const name = (o: MirrorObject, w: MirrorWorld) => w.objects.working().value(o, "CompanyName");
