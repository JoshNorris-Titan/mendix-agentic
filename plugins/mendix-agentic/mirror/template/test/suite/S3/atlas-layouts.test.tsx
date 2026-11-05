/**
 * S3 — the stock Atlas layouts against this app's build of them (the cases are in
 * ./atlas-layouts.cases.tsx; they need the app's build, ../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S3 Atlas layouts", () => import("./atlas-layouts.cases.tsx"));
