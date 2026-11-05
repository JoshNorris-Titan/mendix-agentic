/**
 * What S8 added to S4's runtime: `$currentObject` as an XPath value, and an association read as a
 * value — the cases are in ./runtime.cases.ts. The runtime loads the component library, whose system
 * texts read the app's build (deployment/web/index.js), so on an app that has not been built they are
 * one NOT RUN test (../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("runtime: $currentObject and association values", () => import("./runtime.cases.ts"));
