/**
 * P1 step 1 — D6's session over the frozen seed (src/data/object-session.ts) and the world that
 * holds it outside React (src/data/world.ts): the two layers, every operation, the version counter,
 * savepoints, the sessionStorage mirror and reset — and that nothing leaks through the cached seed.
 *
 * Everything runs on the synthetic app in ./sample.ts (a `Sample` module, its enumeration and a
 * dataset), not on this app's own domain model or sample data, so it is the same in every mirror.
 */
import Big from "big.js";
import { describe, expect, it, vi } from "vitest";
import type { Dataset } from "../../../src/data/dataset.ts";
import { ObjectSession, seedFingerprint, SessionReadOnlyError } from "../../../src/data/object-session.ts";
import { createWorld, STORAGE_KEY, storeFor, type WorldStorage } from "../../../src/data/world.ts";
import { SAMPLE_DATASET as SAMPLE } from "./sample.ts";

// The synthetic `Sample` module (./sample.ts) next to the app's own domain model and enumerations.
vi.mock("../../../fixtures/domain/index.ts", async (orig) => (await import("./sample.ts")).withSampleDomain(await orig()));
vi.mock("../../../fixtures/data/enumerations.json", async (orig) => (await import("./sample.ts")).withSampleEnumerations(await orig()));

const SAMPLE_DATASET = SAMPLE as unknown as Dataset;

const seed = storeFor(SAMPLE_DATASET);
const session = () => new ObjectSession(seed);

/** An in-memory Web Storage. */
function memoryStorage(): WorldStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

describe("the seed is frozen, and cached alone", () => {
  it("storeFor caches ONE seed per dataset; it is sealed once built and its objects are frozen", () => {
    expect(storeFor(SAMPLE_DATASET)).toBe(seed);
    expect(() => (seed as unknown as { add(o: object): void }).add({ $id: "x", $entity: "Sample.Customer" })).toThrow(/seed store is frozen/);
    expect(Object.isFrozen(seed.require("cust-zenith"))).toBe(true);
  });

  it("two sessions over the same seed share nothing; the seed never changes", () => {
    const a = session();
    const b = session();
    a.set("cust-zenith", "CompanyName", "Changed in A");
    a.commit();
    expect(a.working().value(a.working().require("cust-zenith"), "CompanyName")).toBe("Changed in A");
    expect(b.working().value(b.working().require("cust-zenith"), "CompanyName")).toBe("Zenith Industries");
    expect(seed.value(seed.require("cust-zenith"), "CompanyName")).toBe("Zenith Industries");
  });
});

describe("two layers: working over committed over the seed", () => {
  it("set writes the working layer only; the object is a new frozen snapshot; the version bumps", () => {
    const s = session();
    const before = s.working().require("cust-zenith");
    const v0 = s.version();
    const after = s.set("cust-zenith", "CompanyName", "Zenith Holdings");
    expect(s.version()).toBe(v0 + 1);
    expect(after).not.toBe(before);
    expect(Object.isFrozen(after)).toBe(true);
    expect(s.working().value(s.working().require("cust-zenith"), "CompanyName")).toBe("Zenith Holdings");
    expect(s.committed().value(s.committed().require("cust-zenith"), "CompanyName")).toBe("Zenith Industries");
    expect(s.changes()).toEqual({ uncommitted: ["cust-zenith"], committed: [] });
  });

  it("a write that changes nothing is not a change (no new version)", () => {
    const s = session();
    const v0 = s.version();
    s.set("cust-zenith", "CompanyName", "Zenith Industries");
    s.set("ts-marcus-0906", "TotalHours", new Big("28.00"));
    expect(s.version()).toBe(v0);
    expect(s.changes().uncommitted).toEqual([]);
  });

  it("values are typed and checked like sample objects (a number, a date, an enumeration value)", () => {
    const s = session();
    s.set("ts-marcus-0906", "TotalHours", new Big("31.5"));
    s.set("ts-marcus-0906", "StartDate", new Date(2026, 8, 13));
    s.set("ts-marcus-0906", "Status", "Approved");
    const o = s.working().require("ts-marcus-0906");
    expect(s.working().value(o, "TotalHours")).toEqual(new Big("31.5"));
    expect(s.working().value(o, "StartDate")).toEqual(new Date(2026, 8, 13));
    expect(s.working().value(o, "Status")).toBe("Approved");
    expect(() => s.set("ts-marcus-0906", "Status", "Aproved")).toThrow(/not a value of Sample\.ENUM_TimesheetStatus/);
    expect(() => s.set("ts-marcus-0906", "Nope", "x")).toThrow(/has no attribute Nope/);
    expect(() => s.set("ts-marcus-0906", "Projects", new Big("1.5"))).toThrow(/not a whole number/);
    expect(() => s.set("nobody", "Status", "Draft")).toThrow(/nobody/);
  });

  it("an association is set by id, ids or object — on its owner, to the right entity", () => {
    const s = session();
    s.set("proj-titan", "Sample.Project_Customer", "cust-acme");
    expect(s.working().follow(s.working().require("proj-titan"), "Sample.Project_Customer").objects.map((o) => o.$id)).toEqual(["cust-acme"]);
    s.set("proj-titan", "Sample.Project_Customer", s.working().require("cust-meridian"));
    expect(s.working().require("proj-titan")["Sample.Project_Customer"]).toBe("cust-meridian");
    s.set("proj-titan", "Sample.Project_Customer", null);
    expect(s.working().follow(s.working().require("proj-titan"), "Sample.Project_Customer").objects).toEqual([]);
    expect(() => s.set("proj-titan", "Sample.Project_Customer", "proj-zephyr")).toThrow(/is a Sample\.Project, not a Sample\.Customer/);
    expect(() => s.set("cust-acme", "Sample.Project_Customer", "cust-acme")).toThrow(/does not own/);
  });

  it("validation feedback sits on the working copy; setting the attribute clears it", () => {
    const s = session();
    s.setValidation("cust-zenith", "CompanyName", "Required");
    expect(s.working().require("cust-zenith").$validation).toEqual({ CompanyName: "Required" });
    s.set("cust-zenith", "CompanyName", "Zenith Two");
    expect(s.working().require("cust-zenith").$validation).toBeUndefined();
  });
});

describe("create, commit, rollback, delete", () => {
  it("create: a new object in working, $new, a deterministic id; listed after the seed's objects", () => {
    const s = session();
    const c = s.create("Sample.Customer", { CompanyName: "Nova Ltd" });
    expect(c).toMatchObject({ $id: "new:Sample.Customer:1", $entity: "Sample.Customer", $new: true, CompanyName: "Nova Ltd" });
    expect(s.working().all("Sample.Customer").map((o) => o.$id)).toEqual(["cust-zenith", "cust-acme", "cust-meridian", "new:Sample.Customer:1"]);
    expect(s.committed().get(c.$id)).toBeUndefined();
    expect(() => s.create("Sample.Nothing")).toThrow(/unknown entity/);
  });

  it("commit moves working into committed (all, or the ids named); a committed object is no longer new", () => {
    const s = session();
    const c = s.create("Sample.Customer", { CompanyName: "Nova Ltd" });
    s.set("cust-acme", "CompanyName", "Acme Two");
    s.commit(c.$id);
    expect(s.committed().require(c.$id).$new).toBeUndefined();
    expect(s.changes()).toEqual({ uncommitted: ["cust-acme"], committed: [c.$id] });
    s.commit();
    expect(s.committed().value(s.committed().require("cust-acme"), "CompanyName")).toBe("Acme Two");
    expect(s.changes().uncommitted).toEqual([]);
  });

  it("rollback drops working changes; a rolled-back NEW object is gone, a committed one stays", () => {
    const s = session();
    const kept = s.create("Sample.Customer", { CompanyName: "Kept" });
    s.commit();
    const gone = s.create("Sample.Customer", { CompanyName: "Gone" });
    s.set("cust-zenith", "CompanyName", "Discarded");
    s.set(kept.$id, "CompanyName", "Kept, edited");
    s.rollback();
    expect(s.working().get(gone.$id)).toBeUndefined();
    expect(s.working().value(s.working().require("cust-zenith"), "CompanyName")).toBe("Zenith Industries");
    expect(s.working().value(s.working().require(kept.$id), "CompanyName")).toBe("Kept");
  });

  it("delete is immediate in both layers, and clears every reference to the object", () => {
    const s = session();
    const pointing = seed.all("Sample.Project").filter((p) => p["Sample.Project_Customer"] === "cust-zenith").map((p) => p.$id);
    expect(pointing.length).toBeGreaterThan(0);
    s.set(pointing[0]!, "Name", "edited, uncommitted");
    s.delete("cust-zenith");
    expect(s.working().get("cust-zenith")).toBeUndefined();
    expect(s.committed().get("cust-zenith")).toBeUndefined();
    for (const id of pointing) {
      expect(s.working().require(id)["Sample.Project_Customer"], id).toBeNull();
      expect(s.committed().require(id)["Sample.Project_Customer"], id).toBeNull();
    }
    expect(s.working().value(s.working().require(pointing[0]!), "Name")).toBe("edited, uncommitted");
  });
});

describe("savepoints, versions, read-only", () => {
  it("restore undoes the commits and changes made since the savepoint; a new version", () => {
    const s = session();
    s.set("cust-acme", "CompanyName", "before the flow");
    const sp = s.savepoint();
    s.set("cust-zenith", "CompanyName", "committed by the flow");
    s.commit();
    s.create("Sample.Customer");
    const v = s.version();
    s.restore(sp);
    expect(s.version()).toBe(v + 1);
    expect(s.committed().value(s.committed().require("cust-zenith"), "CompanyName")).toBe("Zenith Industries");
    expect(s.working().value(s.working().require("cust-acme"), "CompanyName")).toBe("before the flow");
    expect(s.working().all("Sample.Customer")).toHaveLength(3);
  });

  it("every change notifies subscribers synchronously; views are cached per version", () => {
    const s = session();
    const seen: number[] = [];
    const off = s.subscribe(() => seen.push(s.version()));
    const w1 = s.working();
    expect(s.working()).toBe(w1);
    s.set("cust-zenith", "CompanyName", "x");
    expect(seen).toEqual([1]);
    expect(s.working()).not.toBe(w1);
    off();
    s.set("cust-zenith", "CompanyName", "y");
    expect(seen).toEqual([1]);
  });

  it("readOnly refuses every change (a data source runs while the page renders)", () => {
    const s = session();
    expect(() => s.readOnly(() => s.set("cust-zenith", "CompanyName", "x"))).toThrow(SessionReadOnlyError);
    expect(() => s.readOnly(() => s.create("Sample.Customer"))).toThrow(SessionReadOnlyError);
    expect(() => s.readOnly(() => s.commit())).not.toThrow(); // nothing to commit is no change
    expect(s.readOnly(() => s.working().require("cust-zenith").$id)).toBe("cust-zenith");
    s.set("cust-zenith", "CompanyName", "after");
    expect(s.version()).toBe(1);
  });
});

describe("the world: sessionStorage mirror and reset", () => {
  it("the committed layer is written after every commit and read back by a new world; uncommitted changes are not", () => {
    const storage = memoryStorage();
    const w = createWorld(SAMPLE_DATASET, { storage });
    w.objects.set("cust-zenith", "CompanyName", "Committed name");
    expect(storage.map.has(STORAGE_KEY)).toBe(false);
    w.objects.commit();
    w.objects.set("cust-acme", "CompanyName", "Uncommitted name");
    expect(JSON.parse(storage.map.get(STORAGE_KEY)!)).toMatchObject({ schema: 1, seed: seedFingerprint(seed), committed: [["cust-zenith", expect.objectContaining({ CompanyName: "Committed name" })]] });

    const reloaded = createWorld(SAMPLE_DATASET, { storage });
    const v = reloaded.objects.working();
    expect(v.value(v.require("cust-zenith"), "CompanyName")).toBe("Committed name");
    expect(v.value(v.require("cust-acme"), "CompanyName")).toBe("Acme Corp");
    expect(reloaded.status()).toMatchObject({ committed: 1, uncommitted: 0 });
  });

  it("reset drops both layers, the effect log and the stored session", () => {
    const storage = memoryStorage();
    const w = createWorld(SAMPLE_DATASET, { storage });
    w.objects.set("cust-zenith", "CompanyName", "x");
    w.objects.commit();
    w.objects.set("cust-acme", "CompanyName", "y");
    w.effectsFor("test").closePage();
    w.reset();
    expect(storage.map.has(STORAGE_KEY)).toBe(false);
    expect(w.status()).toMatchObject({ committed: 0, uncommitted: 0, effects: 0 });
    expect(w.objects.working().value(w.objects.working().require("cust-zenith"), "CompanyName")).toBe("Zenith Industries");
  });

  it("a stored session of another seed, or one that no longer checks, is dropped with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const storage = memoryStorage();
      storage.setItem(STORAGE_KEY, JSON.stringify({ schema: 1, seed: "other", created: 0, committed: [] }));
      expect(createWorld(SAMPLE_DATASET, { storage }).status().committed).toBe(0);
      expect(storage.map.has(STORAGE_KEY)).toBe(false);
      storage.setItem(STORAGE_KEY, JSON.stringify({ schema: 1, seed: seedFingerprint(seed), created: 0, committed: [["cust-zenith", { $entity: "Sample.Customer", Nope: 1 }]] }));
      expect(createWorld(SAMPLE_DATASET, { storage }).status().committed).toBe(0);
      storage.setItem(STORAGE_KEY, "{not json");
      expect(createWorld(SAMPLE_DATASET, { storage }).status().committed).toBe(0);
      expect(warn).toHaveBeenCalledTimes(3);
    } finally {
      warn.mockRestore();
    }
  });

  it("a world without storage writes nothing anywhere; ids stay unique across a reload", () => {
    const storage = memoryStorage();
    const w = createWorld(SAMPLE_DATASET, { storage });
    w.objects.create("Sample.Customer");
    w.objects.commit();
    const again = createWorld(SAMPLE_DATASET, { storage });
    expect(again.objects.create("Sample.Customer").$id).toBe("new:Sample.Customer:2");
    const bare = createWorld(SAMPLE_DATASET);
    bare.objects.set("cust-zenith", "CompanyName", "x");
    bare.objects.commit();
    expect(bare.status().committed).toBe(1);
  });
});
