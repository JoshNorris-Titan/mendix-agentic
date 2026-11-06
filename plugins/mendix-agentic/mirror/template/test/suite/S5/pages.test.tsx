/**
 * S5 — the TSX `materialize` would write for every corpus page is library components only (the cases
 * are in ./pages.cases.tsx; the component library loads the app's build, ../S4/build.ts).
 *
 * Suite test (SPB-172): split from WebCoQuote's test/S5/pages.test.tsx.
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S5 pages — library components only", () => import("./pages.cases.tsx"));
