/**
 * S0 spike 1: the real Datagrid.mjs renders outside the Mendix client — the cases are in ./datagrid.cases.tsx. They load the golden harness, whose Mendix version check reads
 * the app's build (deployment/model/metadata.json), so on an app that has not been built they are one
 * NOT RUN test (../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("spike: Datagrid.mjs renders outside the Mendix client", () => import("./datagrid.cases.tsx"));
