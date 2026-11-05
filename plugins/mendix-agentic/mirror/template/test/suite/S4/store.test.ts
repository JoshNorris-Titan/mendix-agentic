/**
 * Gate 3 R5 and R10 — the sample-data store.
 *
 * R5: an owner-Both association may be stored on either side; both directions must read it, and an
 * owner-Both Reference is one-to-one (single both ways). The mirror used to accept a child-side
 * value and then return [] from both sides, and report a list from the child side.
 * R10: a sample value an attribute cannot hold (an enumeration typo like "Aproved") is rejected
 * with a clear error when the object is added, instead of rendering as if it were a value.
 *
 * Runs on the synthetic domain in ./sample-domain.ts. The enumeration cases need an enumeration the
 * store can check against, which only the app has (src/data/enumerations.ts): they put a synthetic
 * attribute on one of the app's enumerations, and are NOT RUN in an app that has none.
 */
import { describe, expect, it } from "vitest";
import { ENUMERATIONS } from "../../../src/data/enumerations.ts";
import { DataStore } from "../../../src/data/store.ts";
import { notHere } from "../support/not-here.ts";
import { SAMPLE, sampleDomain } from "./sample-domain.ts";

const ASSOC = "Sample.Helper_Partner"; // Reference, owner Both: Helper → Partner

describe("R5 owner-Both associations", () => {
  it("stored on the CHILD side: both directions find the pair, each single", () => {
    const store = new DataStore(SAMPLE, {
      "Sample.Helper": [{ $id: "h1" }, { $id: "h2" }],
      "Sample.Partner": [{ $id: "m1", [ASSOC]: "h1" }],
    });
    const h1 = store.require("h1");
    const m1 = store.require("m1");
    expect(store.follow(h1, ASSOC)).toEqual({ objects: [m1], isList: false });
    expect(store.follow(m1, ASSOC)).toEqual({ objects: [h1], isList: false });
    expect(store.follow(store.require("h2"), ASSOC)).toEqual({ objects: [], isList: false });
  });

  it("stored on the PARENT side: the same, and the child side is single too", () => {
    const store = new DataStore(SAMPLE, {
      "Sample.Helper": [{ $id: "h1", [ASSOC]: "m1" }],
      "Sample.Partner": [{ $id: "m1" }],
    });
    expect(store.follow(store.require("h1"), ASSOC)).toEqual({ objects: [store.require("m1")], isList: false });
    expect(store.follow(store.require("m1"), ASSOC)).toEqual({ objects: [store.require("h1")], isList: false });
  });

  it("an owner-Default Reference followed from its target is still a list (many owners can point at one)", () => {
    const store = new DataStore(SAMPLE, {
      "Sample.Project": [{ $id: "a1" }],
      "Sample.Entry": [
        { $id: "e1", "Sample.Entry_Project": "a1" },
        { $id: "e2", "Sample.Entry_Project": "a1" },
      ],
    });
    const back = store.follow(store.require("a1"), "Sample.Entry_Project");
    expect(back.isList).toBe(true);
    expect(back.objects.map((o) => o.$id)).toEqual(["e1", "e2"]);
    expect(store.follow(store.require("e1"), "Sample.Entry_Project")).toEqual({ objects: [store.require("a1")], isList: false });
  });
});

/** One of the app's enumerations with at least one value, and a synthetic entity whose Status is of it. */
function withEnumeration(): { enumeration: string; values: string[]; domain: ReturnType<typeof sampleDomain> } | undefined {
  const found = Object.entries(ENUMERATIONS).find(([, values]) => values.length > 0);
  if (!found) return undefined;
  const [enumeration, values] = found;
  return {
    enumeration,
    values: values.map((v) => v.value),
    domain: sampleDomain("Sample", [{ name: "Item", attributes: [{ name: "Status", kind: "Enumeration", enumeration }] }], []),
  };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("R10 the store rejects values an attribute cannot hold", () => {
  it("an enumeration value that is not in the enumeration", (ctx) => {
    const e = withEnumeration();
    if (!e) return notHere(ctx, "the app has no enumeration with a value (fixtures/data/enumerations.json)");
    const typo = `${e.values[0]}_typo`;
    expect(e.values).not.toContain(typo);
    expect(() => new DataStore(e.domain, { "Sample.Item": [{ $id: "t1", Status: typo }] })).toThrow(
      new RegExp(`sample object t1\\.Status: "${escapeRe(typo)}" is not a value of ${escapeRe(e.enumeration)} \\(.*${escapeRe(e.values[0]!)}.*\\)`),
    );
  });

  it("… while a real value, and an empty one, are kept", (ctx) => {
    const e = withEnumeration();
    if (!e) return notHere(ctx, "the app has no enumeration with a value (fixtures/data/enumerations.json)");
    const store = new DataStore(e.domain, { "Sample.Item": [{ $id: "t1", Status: e.values[0] }, { $id: "t2", Status: "" }] });
    expect(store.value(store.require("t1"), "Status")).toBe(e.values[0]);
    expect(store.value(store.require("t2"), "Status")).toBeUndefined();
  });

  it("a number or a date that is not one", () => {
    expect(() => new DataStore(SAMPLE, { "Sample.Project": [{ $id: "t1", TotalHours: "forty" }] })).toThrow();
    expect(() => new DataStore(SAMPLE, { "Sample.Project": [{ $id: "t1", StartDate: 20260906 }] })).toThrow(/t1\.StartDate: 20260906 is not a date string/);
  });
});
