/**
 * S8 goldens — the filter widgets this app uses, each in a real Datagrid host, against the real
 * filters; the cases are in ./filters.cases.tsx. Suite test (SPB-172): split from Titan Time's and
 * WebCoQuote's test/S8/filters.test.tsx. The oracle is the real client initialised from the app's
 * build, so on an app never built this is one NOT RUN test.
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S8 filter goldens", () => import("./filters.cases.tsx"));
