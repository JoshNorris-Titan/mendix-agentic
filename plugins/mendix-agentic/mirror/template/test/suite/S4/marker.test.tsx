/**
 * S4 acceptance — the `⚠ unresolved` marker is visible and machine-detectable (the cases are in
 * ./marker.cases.tsx; they need the app's build, ./build.ts).
 */
import { casesWhenBuilt } from "./build.ts";

await casesWhenBuilt("S4 marker", () => import("./marker.cases.tsx"));
