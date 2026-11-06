/**
 * P1 step 3 — check boxes and radio buttons write a typed value at once, through <MirrorRuntime> into
 * the world's session (src/data/world.ts): a Boolean through a check box and a radio button, an
 * enumeration through a radio button; the change is uncommitted, and nothing is marked unresolved.
 * The cases are in ./writable.cases.tsx.
 *
 * Suite test (SPB-172): split from Titan Time's test/P1/writable.test.tsx, whose typing, Cancel / Save,
 * remount and button checks on its own pages stay in its own file. Nothing is picked from the app: it
 * renders a synthetic data view on the synthetic app in ./sample.ts (with a Boolean on Sample.Customer,
 * ./writable.domain.ts). The components read the app's build, so an app with none is NOT RUN.
 */
import { vi } from "vitest";
import { casesWhenBuilt } from "../S4/build.ts";

// The synthetic `Sample` module (./sample.ts, plus a Boolean) next to the app's own domain model and enumerations.
vi.mock("../../../fixtures/domain/index.ts", async (orig) => (await import("./writable.domain.ts")).withWritableDomain(await orig()));
vi.mock("../../../fixtures/data/enumerations.json", async (orig) => (await import("./sample.ts")).withSampleEnumerations(await orig()));

await casesWhenBuilt("check boxes and radio buttons write a typed value at once", () => import("./writable.cases.tsx"));
