/**
 * P1 — WHEN A DATA SOURCE RE-RUNS (src/data/world.ts → `runDataSource`).
 *
 * The rule: a source runs once per EXTERNAL change (a click, a keystroke, a reset) — EXCEPT that a
 * result is kept when one of the objects it returned has been WRITTEN TO since it returned it.
 * Without the exception a login page cannot be typed into: a nanoflow data source makes the empty
 * login helper the form is a data view over, and every keystroke is an external change, so the
 * source would hand the form a NEW empty object per character.
 *
 * The exception has one obvious wrong shape, which this file exists to keep out. Keyed on "is in the
 * uncommitted set", a source that CREATES the object it returns is held from its very first run —
 * `create` writes into the working layer — and never recomputes at all. Apps' own `DS_` microflows
 * do exactly that (one that builds a non-persistable helper holding a week's total and returns it),
 * so the total would freeze at whatever it was when the page first rendered.
 * Keyed on IDENTITY, which is what the code does, it recomputes until somebody types into the helper
 * itself.
 *
 * Every case below is paired with its opposite, so neither half can pass by accident.
 *
 * Everything runs on the synthetic app in ./sample.ts (a `Sample` module, its enumeration and a
 * dataset), not on this app's own domain model or sample data, so it is the same in every mirror.
 */
import { describe, expect, it, vi } from "vitest";
import type { Dataset } from "../../../src/data/dataset.ts";
import type { MirrorObject } from "../../../src/data/store.ts";
import { createWorld } from "../../../src/data/world.ts";
import { SAMPLE_DATASET as SAMPLE } from "./sample.ts";

// The synthetic `Sample` module (./sample.ts) next to the app's own domain model and enumerations.
vi.mock("../../../fixtures/domain/index.ts", async (orig) => (await import("./sample.ts")).withSampleDomain(await orig()));
vi.mock("../../../fixtures/data/enumerations.json", async (orig) => (await import("./sample.ts")).withSampleEnumerations(await orig()));

const SAMPLE_DATASET = SAMPLE as unknown as Dataset;

/** A world, and a source that CREATES the object it returns — the shape the bad rule froze. */
function creatingSource() {
  const world = createWorld(SAMPLE_DATASET);
  let runs = 0;
  const run = () => {
    runs++;
    return world.objects.create("Sample.LoginHelper", { Username: `run-${runs}` });
  };
  return { world, run, runs: () => runs };
}

describe("a source that creates the object it returns", () => {
  it("re-runs on an external change, so a recomputing DS_ keeps recomputing", () => {
    const { world, run, runs } = creatingSource();
    const first = world.runDataSource("k", run) as MirrorObject;
    expect(runs()).toBe(1);
    // Cached within the same external version: no re-run.
    world.runDataSource("k", run);
    expect(runs()).toBe(1);
    // An external change somewhere ELSE — nothing touched what the source returned.
    world.objects.create("Sample.LoginHelper", {});
    const second = world.runDataSource("k", run) as MirrorObject;
    expect(runs(), "the source must have run again").toBe(2);
    expect(second.$id).not.toBe(first.$id);
  });

  it("but is held once somebody writes to the object it returned — the login form", () => {
    const { world, run, runs } = creatingSource();
    const helper = world.runDataSource("k", run) as MirrorObject;
    expect(runs()).toBe(1);
    // A keystroke into what the source returned. This IS an external change.
    world.objects.set(helper.$id, "Username", "demo_HR");
    const again = world.runDataSource("k", run) as MirrorObject;
    expect(runs(), "the source must NOT have run again").toBe(1);
    expect(again.$id, "the same object, so the typing survives").toBe(helper.$id);
    expect(String(world.objects.working().value(world.objects.working().require(again.$id), "Username"))).toBe("demo_HR");
  });

  it("and runs again once that object is gone", () => {
    const { world, run, runs } = creatingSource();
    const helper = world.runDataSource("k", run) as MirrorObject;
    world.objects.set(helper.$id, "Username", "typed");
    world.runDataSource("k", run);
    expect(runs()).toBe(1);
    world.objects.delete(helper.$id);
    world.runDataSource("k", run);
    expect(runs(), "a deleted result cannot be preserved").toBe(2);
  });
});

describe("a source that only reads", () => {
  it("re-runs per external change, and is cached within one", () => {
    const world = createWorld(SAMPLE_DATASET);
    let runs = 0;
    const run = () => {
      runs++;
      return world.objects.working().all("Sample.Project");
    };
    world.runDataSource("list", run);
    world.runDataSource("list", run);
    expect(runs).toBe(1);
    world.objects.create("Sample.LoginHelper", {});
    world.runDataSource("list", run);
    expect(runs).toBe(2);
  });
});
