/**
 * S4 — role gates and `?role=` (the cases are in ./gates.cases.tsx; they render through the golden
 * harness, which needs the app's build, ./build.ts).
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S4/gates.test.tsx.
 */
import { casesWhenBuilt } from "./build.ts";

await casesWhenBuilt("S4 role gates and ?role=", () => import("./gates.cases.tsx"));
