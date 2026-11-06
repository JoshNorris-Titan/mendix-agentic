/**
 * S8 golden — a Data grid 2 picked from this app against the real Datagrid; the cases are in
 * ./datagrid.cases.tsx. Suite test (SPB-172): split from Titan Time's and WebCoQuote's
 * test/S8/datagrid.test.tsx. The oracle is the real client initialised from the app's build, so on an
 * app never built this is one NOT RUN test.
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S8 Datagrid golden", () => import("./datagrid.cases.tsx"));
