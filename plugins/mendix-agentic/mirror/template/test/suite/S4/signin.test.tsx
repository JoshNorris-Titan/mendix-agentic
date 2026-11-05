/**
 * S4 — SIGNING IN: who you are, and what that decides (the cases are in ./signin.cases.tsx; they need
 * the app's build, ./build.ts).
 *
 * The login set is derived from the sample dataset, so the cases run on ./signin-world.ts's synthetic
 * dataset (this app's account entity and roles, made-up people), swapped in for the module that holds
 * the dataset.
 */
import { vi } from "vitest";
import { casesWhenBuilt } from "./build.ts";

vi.mock("../../../fixtures/data/sample.json", async () => ({ default: (await import("./signin-world.ts")).WORLD }));

await casesWhenBuilt("S4 signing in", () => import("./signin.cases.tsx"));
