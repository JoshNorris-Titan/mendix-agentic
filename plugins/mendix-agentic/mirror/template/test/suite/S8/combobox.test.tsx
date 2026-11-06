/**
 * S8 golden — a Combo box picked from this app, in its form group and data view, against the real
 * widgets; the cases are in ./combobox.cases.tsx. Suite test (SPB-172): split from Titan Time's and
 * WebCoQuote's test/S8/combobox.test.tsx. The oracle is the real client initialised from the app's
 * build, so on an app never built this is one NOT RUN test.
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S8 Combobox golden", () => import("./combobox.cases.tsx"));
