/**
 * S8 golden — a ListView on data against the real ListView; the cases are in ./listview.cases.tsx.
 * Suite test (SPB-172): split from Titan Time's test/S8/listview.test.tsx. The oracle is the real
 * client initialised from the app's build, so on an app never built this is one NOT RUN test.
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S8 ListView on data", () => import("./listview.cases.tsx"));
