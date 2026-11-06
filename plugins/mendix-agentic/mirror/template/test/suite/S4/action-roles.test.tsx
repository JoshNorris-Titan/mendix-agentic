/**
 * Gate 3 R3 — an action's `canExecute` depends on the viewing role (the cases are in
 * ./action-roles.cases.tsx; they render the real Container through the golden harness, so they need
 * the app's build, ./build.ts).
 *
 * Suite test (SPB-172): split from the R3 half of WebCoQuote's test/S4/gates.test.tsx (Titan Time's
 * test/S4/action-roles.test.tsx keeps its own pinned cases).
 */
import { casesWhenBuilt } from "./build.ts";

await casesWhenBuilt("R3 canExecute follows the client's rule, per role", () => import("./action-roles.cases.tsx"));
