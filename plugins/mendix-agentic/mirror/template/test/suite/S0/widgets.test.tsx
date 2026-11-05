/**
 * S0 spikes 3–5: DataView, TextBox and the build's own widgets render outside the client — the cases are in ./widgets.cases.tsx. They load the golden harness, whose Mendix version check reads
 * the app's build (deployment/model/metadata.json), so on an app that has not been built they are one
 * NOT RUN test (../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("spike: real widgets outside the client", () => import("./widgets.cases.tsx"));
