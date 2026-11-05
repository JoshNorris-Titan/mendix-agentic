/**
 * Gate 3 R1 — a caption template is ONE expression (the cases are in ./caption-template.cases.tsx;
 * they render real widgets against the app's build, ./build.ts).
 */
import { casesWhenBuilt } from "./build.ts";

await casesWhenBuilt("R1 a caption template is one expression", () => import("./caption-template.cases.tsx"));
