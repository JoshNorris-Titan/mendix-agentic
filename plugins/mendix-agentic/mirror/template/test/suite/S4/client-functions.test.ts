/**
 * Gate 3 R10 — the mirror's expression functions against the client's own (the cases are in
 * ./client-functions.cases.ts; they need the app's build, ./build.ts).
 */
import { casesWhenBuilt } from "./build.ts";

await casesWhenBuilt("R10 mirror FUNCTIONS vs the client's expression functions", () => import("./client-functions.cases.ts"));
