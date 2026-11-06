/**
 * S8 golden — a Gallery picked from this app against the real Gallery; the cases are in
 * ./gallery.cases.tsx. Suite test (SPB-172): split from Titan Time's test/S8/gallery.test.tsx. The
 * oracle is the real client initialised from the app's build, so on an app never built this is one
 * NOT RUN test.
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S8 Gallery golden", () => import("./gallery.cases.tsx"));
