/**
 * S3 — Badge, Image and Tooltip against their real `.mjs` (the cases are in ./marketplace.cases.tsx; they
 * need the app's build, ../S4/build.ts).
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S3/marketplace.test.tsx.
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S3 marketplace widgets (Badge, Image, Tooltip)", () => import("./marketplace.cases.tsx"));
