/**
 * S0 golden spike: Container and Text against the real widgets — the cases are in ./golden-tier0.cases.tsx. They load the golden harness, whose Mendix version check reads
 * the app's build (deployment/model/metadata.json), so on an app that has not been built they are one
 * NOT RUN test (../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("tier-0 goldens: Container and Text", () => import("./golden-tier0.cases.tsx"));
