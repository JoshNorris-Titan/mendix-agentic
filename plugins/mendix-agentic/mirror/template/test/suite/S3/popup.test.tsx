/**
 * S3 — the popup shell against the client's REAL Modal and Overlay (the cases are in
 * ./popup.cases.tsx; they need the app's build, ../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S3 popup shell", () => import("./popup.cases.tsx"));
