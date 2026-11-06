/**
 * S4 — the sample data and the data resolver (the cases are in ./data.cases.tsx; they render through
 * the golden harness, which needs the app's build, ./build.ts).
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S4/data.test.tsx.
 */
import { casesWhenBuilt } from "./build.ts";

await casesWhenBuilt("S4 sample data and the data resolver", () => import("./data.cases.tsx"));
