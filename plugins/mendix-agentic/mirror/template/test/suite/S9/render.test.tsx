/**
 * S9 — the mirrored pages render through the REAL runtime. Suite test (SPB-172): split from Titan
 * Time's and WebCoQuote's test/S9/render.test.tsx. The cases are in ./render.cases.tsx; they render
 * pages with the components, which read the app's build, so on an app never built they are one
 * NOT RUN test (../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S9: the mirrored pages render through the real runtime", () => import("./render.cases.tsx"));
