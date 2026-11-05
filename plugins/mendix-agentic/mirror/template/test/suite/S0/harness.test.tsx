/**
 * Self-tests for the golden harness — the cases are in ./harness.cases.tsx. They load the golden harness, whose Mendix version check reads
 * the app's build (deployment/model/metadata.json), so on an app that has not been built they are one
 * NOT RUN test (../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("harness self-tests", () => import("./harness.cases.tsx"));
