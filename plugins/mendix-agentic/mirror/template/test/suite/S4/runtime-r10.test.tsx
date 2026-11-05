/**
 * Gate 3 R10 — two runtime nits (the cases are in ./runtime-r10.cases.tsx; they need the app's
 * build, ./build.ts).
 */
import { casesWhenBuilt } from "./build.ts";

await casesWhenBuilt("Gate 3 R10 runtime nits", () => import("./runtime-r10.cases.tsx"));
